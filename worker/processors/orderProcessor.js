// worker/processors/orderProcessor.js
// ─────────────────────────────────────────────────────────────
// BullMQ processor — consumed by the Worker in worker.js.
// Responsible for:
//   1. Loading the incoming order from MongoDB
//   2. Finding a matching opposing order
//   3. Locking balances on both sides
//   4. Calling atomicSettlement to execute the ACID trade
//   5. Handling partial fills, failures, and retries
// ─────────────────────────────────────────────────────────────

const mongoose = require('mongoose');

const Order               = require('../../server/models/Order');
const Asset               = require('../../server/models/Asset');
const Wallet              = require('../../server/models/Wallet');
const { executeSettlement } = require('../settlement/atomicSettlement');

// ─────────────────────────────────────────────────────────────
// MAIN PROCESSOR FUNCTION
// BullMQ calls this with (job, token) for every dequeued job.
// If this throws, BullMQ marks the job failed and retries
// according to the defaultJobOptions set in orderQueue.js.
// ─────────────────────────────────────────────────────────────
async function processOrder(job) {
  const { orderId } = job.data;

  console.log(`\n[Processor] ▶ Processing job ${job.id} | Order: ${orderId}`);

  // ── Step 1: Load the order ──────────────────────────────────
  const order = await Order.findById(orderId);

  if (!order) {
    // Job data is corrupt — do not retry, just discard
    console.error(`[Processor] Order ${orderId} not found — discarding job`);
    return { status: 'discarded', reason: 'order_not_found' };
  }

  // Guard: skip if already settled/cancelled (duplicate job?)
  if (['settled', 'cancelled', 'failed'].includes(order.status)) {
    console.warn(`[Processor] Order ${orderId} already ${order.status} — skipping`);
    return { status: 'skipped', reason: order.status };
  }

  // ── Step 2: Mark order as queued ───────────────────────────
  order.status = 'queued';
  await order.save();
  await job.updateProgress(10);

  // ── Step 3: Load the asset ─────────────────────────────────
  const asset = await Asset.findById(order.asset);
  if (!asset) {
    await _failOrder(order, 'Asset not found');
    throw new Error(`Asset not found for order ${orderId}`);
  }

  console.log(
    `[Processor] Order details — ` +
    `${order.type.toUpperCase()} ${order.quantity} ${asset.symbol} ` +
    `@ ${order.orderType === 'market' ? 'MARKET' : '$' + order.price}`
  );

  // ── Step 4: Find a matching order ──────────────────────────
  let matchedOrder = null;

  try {
    matchedOrder = await _findMatch(order, asset);
  } catch (matchErr) {
    await _failOrder(order, `Match search failed: ${matchErr.message}`);
    throw matchErr;
  }

  if (!matchedOrder) {
    if (order.orderType === 'market') {
      // Market orders must execute immediately or fail
      await _failOrder(order, 'No matching order found');

      // 🚨 FIX: Refund the locked balance / assets
      try {
        if (order.type === 'buy') {
          // Refund cash to balance from lockedBalance
          // Note: using (order.price || asset.currentPrice) depending on how controller locked it
          const lockedAmount = order.quantity * (order.price || asset.currentPrice); 

          await Wallet.findOneAndUpdate(
            { user: order.user },
            { 
              $inc: { 
                lockedBalance: -lockedAmount, 
                balance: lockedAmount 
              } 
            }
          );
          console.log(`[Processor] Refunded $${lockedAmount} to cash balance for failed market BUY.`);
        } else if (order.type === 'sell') {
          // Refund the locked asset quantity back to the user's holdings
          await Wallet.findOneAndUpdate(
            { user: order.user, "holdings.asset": order.asset },
            { 
              $inc: { 
                "holdings.$.quantity": order.quantity 
              } 
            }
          );
          console.log(`[Processor] Refunded ${order.quantity} units to holdings for failed market SELL.`);
        }
      } catch (refundErr) {
        console.error(`[Processor] CRITICAL: Failed to refund wallet for failed order ${order._id}:`, refundErr);
      }

      return { status: 'no_match', orderId };
    }
    
    // Limit orders stay pending — waiting for counterparty
    order.status = 'pending';
    await order.save();
    return { status: 'no_match', orderId };
  }

  console.log(
    `[Processor] ✓ Match found — opposing order ${matchedOrder._id} ` +
    `from user ${matchedOrder.user}`
  );

  await job.updateProgress(40);

  // ── Step 5: Determine settled price and qty ─────────────────
  // Price: use the resting order's price (the one already in book)
  // Qty:   minimum of both order quantities (partial fill support)
  const settledPrice = _determinePrice(order, matchedOrder, asset);
  const settledQty   = Math.min(order.quantity, matchedOrder.quantity);

  console.log(
    `[Processor] Settled: ${settledQty} units @ $${settledPrice}`
  );

  // ── Step 6: Identify buyer and seller ──────────────────────
  const buyOrder  = order.type === 'buy'  ? order        : matchedOrder;
  const sellOrder = order.type === 'sell' ? order        : matchedOrder;

  // ── Step 7: Mark both orders as matched ────────────────────
  buyOrder.status  = 'matched';
  sellOrder.status = 'matched';

  await Promise.all([
    buyOrder.save(),
    sellOrder.save(),
  ]);

  await job.updateProgress(60);

  // ── Step 8: Execute the ACID settlement ────────────────────
  let result;
  try {
    result = await executeSettlement({
      buyOrderId:   buyOrder._id,
      sellOrderId:  sellOrder._id,
      settledPrice,
      settledQty,
      io: global.io || null,   // socket.io injected by worker.js
    });
  } catch (settlementErr) {
    // Settlement rolled back — reset both orders to failed
    console.error(`[Processor] Settlement failed: ${settlementErr.message}`);
    await Promise.all([
      _failOrder(buyOrder,  settlementErr.message),
      _failOrder(sellOrder, settlementErr.message),
    ]);
    throw settlementErr; // triggers BullMQ retry
  }

  await job.updateProgress(90);

  // ── Step 9: Handle partial fills ───────────────────────────
  // If qty was less than either order's full amount,
  // create a new residual order for the remainder
  if (settledQty < order.quantity) {
    await _createResidualOrder(order, settledQty);
  }
  if (settledQty < matchedOrder.quantity) {
    await _createResidualOrder(matchedOrder, settledQty);
  }

  await job.updateProgress(100);

  console.log(
    `[Processor] ✅ Job ${job.id} complete — ` +
    `${asset.symbol} ${settledQty} @ $${settledPrice}`
  );

  return {
    status:       'settled',
    orderId:      order._id,
    matchedOrderId: matchedOrder._id,
    settledPrice,
    settledQty,
    symbol:       asset.symbol,
  };
}

// ─────────────────────────────────────────────────────────────
// PRIVATE HELPERS
// ─────────────────────────────────────────────────────────────

/**
 * _findMatch
 * Searches MongoDB for the best opposing order.
 *
 * BUY  order → look for lowest-priced SELL (ask)
 * SELL order → look for highest-priced BUY (bid)
 *
 * Rules:
 * - Must be same asset
 * - Must be opposite side
 * - Status must be pending or queued (not already matched/settled)
 * - Must NOT be from the same user (no self-trading)
 * - Limit orders: price must cross (buy price >= sell price)
 * - Market orders: match at current asset price regardless
 */
async function _findMatch(order, asset) {
  const baseQuery = {
    asset:  order.asset,
    user:   { $ne: order.user },           // no self-trading
    status: { $in: ['pending', 'queued'] },
  };

  if (order.type === 'buy') {
    // We are buying — find a seller
    const query = {
      ...baseQuery,
      type: 'sell',
    };

    if (order.orderType === 'limit') {
      // Only match sellers asking <= our bid price
      query.price = { $lte: order.price };
    }
    // Market orders skip the price filter — match any seller

    // Best ask = lowest sell price first, then oldest (FIFO)
    return await Order.findOne(query).sort({ price: 1, createdAt: 1 });

  } else {
    // We are selling — find a buyer
    const query = {
      ...baseQuery,
      type: 'buy',
    };

    if (order.orderType === 'limit') {
      // Only match buyers bidding >= our ask price
      query.price = { $gte: order.price };
    }

    // Best bid = highest buy price first, then oldest (FIFO)
    return await Order.findOne(query).sort({ price: -1, createdAt: 1 });
  }
}

/**
 * _determinePrice
 * Price discovery — always use the resting (older) order's price.
 * This is standard exchange price-time priority.
 *
 * If both are market orders, use asset's current price.
 */
function _determinePrice(incomingOrder, restingOrder, asset) {
  // If resting order is a limit, use its price
  if (restingOrder.orderType === 'limit' && restingOrder.price) {
    return restingOrder.price;
  }
  // If incoming is limit and resting is market, use incoming price
  if (incomingOrder.orderType === 'limit' && incomingOrder.price) {
    return incomingOrder.price;
  }
  // Both market orders — use current asset price
  return asset.currentPrice;
}

/**
 * _failOrder
 * Marks an order as failed with a reason string.
 * Used when we cannot proceed and should not retry the order itself.
 */
async function _failOrder(order, reason) {
  try {
    order.status    = 'failed';
    order.failReason = reason;
    await order.save();
    console.warn(`[Processor] Order ${order._id} marked FAILED: ${reason}`);
  } catch (err) {
    console.error(`[Processor] Could not mark order ${order._id} as failed:`, err.message);
  }
}

/**
 * _createResidualOrder
 * For partial fills — creates a new pending order for the
 * unfilled remainder so it stays in the book.
 *
 * @param {Object} originalOrder - the order that was partially filled
 * @param {number} filledQty     - how much was just settled
 */
async function _createResidualOrder(originalOrder, filledQty) {
  const remainingQty = parseFloat(
    (originalOrder.quantity - filledQty).toFixed(8)
  );

  if (remainingQty <= 0) return;

  try {
    const residual = new Order({
      user:      originalOrder.user,
      asset:     originalOrder.asset,
      type:      originalOrder.type,
      orderType: originalOrder.orderType,
      quantity:  remainingQty,
      price:     originalOrder.price,
      status:    'pending',
      parentOrderId: originalOrder._id,  // traceability
    });

    await residual.save();

    console.log(
      `[Processor] Residual order created: ${residual._id} ` +
      `(${remainingQty} units remaining)`
    );
  } catch (err) {
    // Log but don't throw — the settled portion is already committed
    console.error('[Processor] Failed to create residual order:', err.message);
  }
}

module.exports = processOrder;