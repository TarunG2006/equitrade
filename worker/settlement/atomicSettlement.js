const mongoose = require('../../server/node_modules/mongoose');
const Order  = require('../../server/models/Order');
const Wallet = require('../../server/models/Wallet');
const Asset  = require('../../server/models/Asset');

async function executeSettlement({
  buyOrderId,
  sellOrderId,
  settledPrice,
  settledQty,
  io = null,
}) {
  const session = await mongoose.startSession();

  try {
    session.startTransaction({
      readConcern:  { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });

    // ── 1. Load all documents (Sequential to prevent Session conflict) ──
    const buyOrder  = await Order.findById(buyOrderId).session(session);
    const sellOrder = await Order.findById(sellOrderId).session(session);

    if (!buyOrder)  throw new Error(`BUY order not found: ${buyOrderId}`);
    if (!sellOrder) throw new Error(`SELL order not found: ${sellOrderId}`);

    if (!['pending', 'queued', 'matched'].includes(buyOrder.status)) {
      throw new Error(`BUY order ${buyOrderId} not settleable (status: ${buyOrder.status})`);
    }
    if (!['pending', 'queued', 'matched'].includes(sellOrder.status)) {
      throw new Error(`SELL order ${sellOrderId} not settleable (status: ${sellOrder.status})`);
    }

    const buyerWallet  = await Wallet.findOne({ user: buyOrder.user }).session(session);
    const sellerWallet = await Wallet.findOne({ user: sellOrder.user }).session(session);
    const asset        = await Asset.findById(buyOrder.asset).session(session);

    if (!buyerWallet)  throw new Error(`Buyer wallet not found: ${buyOrder.user}`);
    if (!sellerWallet) throw new Error(`Seller wallet not found: ${sellOrder.user}`);
    if (!asset)        throw new Error(`Asset not found: ${buyOrder.asset}`);

    // ── 2. Financials ──────────────────────────────────────
    const totalCost = settledPrice * settledQty;
    const FEE_RATE  = 0.001; // 0.1%
    const buyerFee  = parseFloat((totalCost * FEE_RATE).toFixed(8));
    const sellerFee = parseFloat((totalCost * FEE_RATE).toFixed(8));
    const buyerTotal   = totalCost + buyerFee;
    const sellerNet    = totalCost - sellerFee;

    // ── 3. Validate buyer balance ──────────────────────────
    if (buyerWallet.balance < buyerTotal) {
      throw new Error(
        `Buyer balance insufficient. Has: ${buyerWallet.balance}, Needs: ${buyerTotal}`
      );
    }

    // ── 4. Validate seller holdings ────────────────────────
    const sellerHolding = sellerWallet.holdings.find(
      (h) => h.asset.toString() === asset._id.toString()
    );
    if (!sellerHolding || sellerHolding.quantity < settledQty) {
      throw new Error(
        `Seller holdings insufficient. Has: ${sellerHolding?.quantity || 0}, Needs: ${settledQty}`
      );
    }

    // ── 5. Buyer wallet — deduct cash, release locked, credit asset ──
    buyerWallet.balance = parseFloat((buyerWallet.balance - buyerTotal).toFixed(8));
    
    // NEW FIX: Release the locked balance from when the order was placed!
    buyerWallet.lockedBalance = Math.max(0, buyerWallet.lockedBalance - buyerTotal);

    const buyerHoldingIndex = buyerWallet.holdings.findIndex(
      (h) => h.asset.toString() === asset._id.toString()
    );

    if (buyerHoldingIndex >= 0) {
      const existing = buyerWallet.holdings[buyerHoldingIndex];
      const newQty   = existing.quantity + settledQty;
      buyerWallet.holdings[buyerHoldingIndex].averageBuyPrice = parseFloat(
        ((existing.averageBuyPrice * existing.quantity + settledPrice * settledQty) / newQty).toFixed(8)
      );
      buyerWallet.holdings[buyerHoldingIndex].quantity = parseFloat(newQty.toFixed(8));
    } else {
      buyerWallet.holdings.push({
        asset:           asset._id,
        quantity:        settledQty,
        averageBuyPrice: settledPrice,
      });
    }
    buyerWallet.markModified('holdings');

    // ── 6. Seller wallet — deduct asset, credit cash ───────
    const sIdx = sellerWallet.holdings.findIndex(
      (h) => h.asset.toString() === asset._id.toString()
    );

    sellerWallet.holdings[sIdx].quantity = parseFloat(
      (sellerWallet.holdings[sIdx].quantity - settledQty).toFixed(8)
    );

    if (sellerWallet.holdings[sIdx].quantity <= 0) {
      sellerWallet.holdings.splice(sIdx, 1);
    }

    sellerWallet.balance = parseFloat((sellerWallet.balance + sellerNet).toFixed(8));
    sellerWallet.markModified('holdings');

    // ── 7. Update asset price ──────────────────────────────
    const previousPrice = asset.currentPrice;
    asset.currentPrice  = settledPrice;

    if (typeof asset.updatePrice === 'function') {
      asset.updatePrice(settledPrice);
    } else {
      asset.priceHistory = asset.priceHistory || [];
      asset.priceHistory.push({ price: settledPrice, timestamp: new Date() });
      if (asset.priceHistory.length > 500) asset.priceHistory.shift();
    }

    // ── 8. Mark orders settled ─────────────────────────────
    const now = new Date();

    buyOrder.status        = 'settled';
    buyOrder.executedPrice = settledPrice; 
    buyOrder.totalValue    = totalCost;
    buyOrder.fee           = buyerFee;
    buyOrder.netValue      = totalCost - buyerFee;
    buyOrder.matchedWith   = sellOrderId; 
    buyOrder.matchedAt     = now;
    buyOrder.settledAt     = now;

    sellOrder.status        = 'settled';
    sellOrder.executedPrice = settledPrice; 
    sellOrder.totalValue    = totalCost;
    sellOrder.fee           = sellerFee;
    sellOrder.netValue      = sellerNet;
    sellOrder.matchedWith   = buyOrderId; 
    sellOrder.matchedAt     = now;
    sellOrder.settledAt     = now;

    // ── 9. Persist all writes (Sequentially!) ──────────────
    await buyerWallet.save({ session });
    await sellerWallet.save({ session });
    await asset.save({ session });
    await buyOrder.save({ session });
    await sellOrder.save({ session });

    // ── 10. Commit ─────────────────────────────────────────
    await session.commitTransaction();
    console.log(
      `[Settlement] ✅ COMMITTED — ${asset.symbol} ` +
      `${settledQty} @ $${settledPrice} | ` +
      `Buyer: ${buyOrder.user} | Seller: ${sellOrder.user}`
    );

    // ── 11. Emit socket events (post-commit) ───────────────
    if (io) {
      _emitPostSettlement(io, asset, buyOrder, sellOrder, previousPrice);
    }

    return { success: true, buyOrder, sellOrder, asset, settledPrice, settledQty, totalCost };

  } catch (err) {
    console.error('[Settlement] ❌ ROLLING BACK:', err.message);
    try {
      await session.abortTransaction();
    } catch (abortErr) {
      console.error('[Settlement] Abort error:', abortErr.message);
    }
    throw err;
  } finally {
    session.endSession();
  }
}

function _emitPostSettlement(io, asset, buyOrder, sellOrder, previousPrice) {
  try {
    const priceChange = parseFloat(
      (((asset.currentPrice - previousPrice) / previousPrice) * 100).toFixed(2)
    );

    const assetRoom = `asset:${asset._id}`;

    io.to(assetRoom).emit('price_update', {
      symbol:        asset.symbol,
      assetId:       asset._id,
      price:         asset.currentPrice,
      change24h:     asset.change24h,
      high24h:       asset.high24h,
      low24h:        asset.low24h,
      changePercent: priceChange,
      timestamp:     new Date().toISOString(),
    });

    io.to(assetRoom).emit('orderbook-update', {
      assetId: asset._id,
    });

    io.to(`user_${buyOrder.user}`).emit('order_settled', {
      orderId:      buyOrder._id,
      type:         'buy',
      symbol:       asset.symbol,
      settledPrice: buyOrder.executedPrice,
      settledQty:   buyOrder.quantity,
      fee:          buyOrder.fee,
      settledAt:    buyOrder.settledAt,
    });

    io.to(`user_${sellOrder.user}`).emit('order_settled', {
      orderId:      sellOrder._id,
      type:         'sell',
      symbol:       asset.symbol,
      settledPrice: sellOrder.executedPrice,
      settledQty:   sellOrder.quantity,
      fee:          sellOrder.fee,
      settledAt:    sellOrder.settledAt,
    });

    console.log(`[Settlement] 📡 Socket events emitted for ${asset.symbol}`);
  } catch (socketErr) {
    console.error('[Settlement] Socket emit error (non-critical):', socketErr.message);
  }
}

module.exports = { executeSettlement };