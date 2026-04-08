// server/sockets/orderBookSocket.js
// ─────────────────────────────────────────────────────────────
// Broadcasts order book state to all clients subscribed to
// a specific asset room after any of these events:
//   - A trade is settled (price changed, book updated)
//   - A new order is placed (book depth changed)
//   - An order is cancelled (book depth changed)
//
// Rooms follow the convention set in config/socket.js:
//   asset_SYMBOL  → e.g. asset_AAPL, asset_BTC
//   user_USERID   → e.g. user_64abc123...
// ─────────────────────────────────────────────────────────────

const Asset = require('../models/Asset');
const Order = require('../models/Order');

// ─────────────────────────────────────────────────────────────
// emitOrderBookUpdate
//
// Fetches fresh order book from MongoDB and broadcasts to
// everyone in the asset room.
//
// @param {Object} io      - Socket.io server instance
// @param {string} symbol  - Asset symbol e.g. 'AAPL'
// ─────────────────────────────────────────────────────────────
async function emitOrderBookUpdate(io, symbol) {
  try {
    const asset = await Asset.findOne({ symbol: symbol.toUpperCase() })
      .select('symbol currentPrice bids asks high24h low24h change24h volume24h')
      .lean();

    if (!asset) {
      console.warn(`[OrderBookSocket] Asset not found: ${symbol}`);
      return;
    }

    // ── Build aggregated order book from live orders ──────────
    // We pull live pending orders from MongoDB rather than
    // relying solely on the embedded bids/asks on Asset,
    // so the book always reflects the true resting order state.
    const [liveBids, liveAsks] = await Promise.all([
      _aggregateSide('buy',  asset._id),
      _aggregateSide('sell', asset._id),
    ]);

    // ── Emit to all subscribers of this asset ─────────────────
   io.to(`asset:${symbol.toUpperCase()}`).emit('orderbook-update', {
      symbol:      asset.symbol,
      currentPrice: asset.currentPrice,
      high24h:     asset.high24h,
      low24h:      asset.low24h,
      change24h:   asset.change24h,
      volume24h:   asset.volume24h,
      bids:        liveBids,   // [ { price, quantity, total }, ... ]
      asks:        liveAsks,
      timestamp:   new Date().toISOString(),
    });

    console.log(
      `[OrderBookSocket] 📡 orderbook_update emitted → asset_${symbol} | ` +
      `Bids: ${liveBids.length} levels | Asks: ${liveAsks.length} levels`
    );

  } catch (err) {
    console.error('[OrderBookSocket] emitOrderBookUpdate error:', err.message);
  }
}

// ─────────────────────────────────────────────────────────────
// emitPriceUpdate
//
// Broadcasts a lightweight price ticker to the asset room.
// Called after every settlement — fast and cheap.
//
// @param {Object} io       - Socket.io server instance
// @param {Object} asset    - Mongoose asset document
// @param {number} prevPrice - Price before this trade
// ─────────────────────────────────────────────────────────────
function emitPriceUpdate(io, asset, prevPrice) {
  try {
    const changePercent = prevPrice > 0
      ? parseFloat((((asset.currentPrice - prevPrice) / prevPrice) * 100).toFixed(2))
      : 0;

    io.to(`asset:${asset.symbol}`).emit('price_update', {
      symbol:       asset.symbol,
      price:        asset.currentPrice,
      prevPrice,
      changePercent,
      change24h:    asset.change24h,
      high24h:      asset.high24h,
      low24h:       asset.low24h,
      volume24h:    asset.volume24h,
      timestamp:    new Date().toISOString(),
    });

    console.log(
      `[OrderBookSocket] 📡 price_update emitted → asset_${asset.symbol} | ` +
      `$${asset.currentPrice} (${changePercent > 0 ? '+' : ''}${changePercent}%)`
    );

  } catch (err) {
    console.error('[OrderBookSocket] emitPriceUpdate error:', err.message);
  }
}

// ─────────────────────────────────────────────────────────────
// emitOrderStatus
//
// Sends a personal order status update to a specific user.
// Called after place, cancel, settle, or fail events.
//
// @param {Object} io     - Socket.io server instance
// @param {string} userId - User's Mongo _id as string
// @param {Object} order  - Mongoose order document
// @param {string} event  - Socket event name
// ─────────────────────────────────────────────────────────────
function emitOrderStatus(io, userId, order, event = 'order_update') {
  try {
    io.to(`user_${userId}`).emit(event, {
      orderId:      order._id,
      type:         order.type,
      orderType:    order.orderType,
      status:       order.status,
      quantity:     order.quantity,
      price:        order.price,
      settledPrice: order.settledPrice,
      settledQty:   order.settledQty,
      fee:          order.fee,
      settledAt:    order.settledAt,
      createdAt:    order.createdAt,
    });

    console.log(
      `[OrderBookSocket] 📡 ${event} emitted → user_${userId} | ` +
      `Order: ${order._id} | Status: ${order.status}`
    );

  } catch (err) {
    console.error('[OrderBookSocket] emitOrderStatus error:', err.message);
  }
}

// ─────────────────────────────────────────────────────────────
// emitWalletUpdate
//
// Notifies a user their wallet balance changed after settlement.
//
// @param {Object} io     - Socket.io server instance
// @param {string} userId - User's Mongo _id as string
// @param {Object} wallet - Mongoose wallet document
// ─────────────────────────────────────────────────────────────
function emitWalletUpdate(io, userId, wallet) {
  try {
    io.to(`user_${userId}`).emit('wallet_update', {
      balance:       wallet.balance,
      lockedBalance: wallet.lockedBalance,
      holdingsCount: wallet.holdings.length,
      timestamp:     new Date().toISOString(),
    });

    console.log(
      `[OrderBookSocket] 📡 wallet_update emitted → user_${userId} | ` +
      `Balance: $${wallet.balance}`
    );

  } catch (err) {
    console.error('[OrderBookSocket] emitWalletUpdate error:', err.message);
  }
}

// ─────────────────────────────────────────────────────────────
// PRIVATE — _aggregateSide
//
// Aggregates live pending orders from MongoDB into price levels.
// Groups all orders at the same price into one book level.
//
// @param {string}   side    - 'buy' or 'sell'
// @param {ObjectId} assetId - Asset _id
// @returns {Array}  [ { price, quantity, orderCount }, ... ]
// ─────────────────────────────────────────────────────────────
async function _aggregateSide(side, assetId) {
  try {
    const sortDir = side === 'buy' ? -1 : 1; // bids high→low, asks low→high

    const levels = await Order.aggregate([
      {
        $match: {
          asset:     assetId,
          type:      side,
          status:    { $in: ['pending', 'queued'] },
          orderType: 'limit',   // only limit orders show in book
          price:     { $ne: null },
        },
      },
      {
        $group: {
          _id:        '$price',
          quantity:   { $sum: '$quantity' },
          orderCount: { $sum: 1 },
        },
      },
      {
        $project: {
          _id:        0,
          price:      '$_id',
          quantity:   1,
          orderCount: 1,
          total:      { $multiply: ['$_id', '$quantity'] }, // price × qty
        },
      },
      { $sort: { price: sortDir } },
      { $limit: 20 },  // top 20 price levels per side
    ]);

    return levels;

  } catch (err) {
    console.error(`[OrderBookSocket] _aggregateSide(${side}) error:`, err.message);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────
// registerOrderBookHandlers
//
// Called from config/socket.js during server boot.
// Sets up per-connection handlers for order book subscriptions.
//
// @param {Object} io - Socket.io server instance
// ─────────────────────────────────────────────────────────────
function registerOrderBookHandlers(io) {
  io.on('connection', (socket) => {

    // Client requests a fresh order book snapshot on connect
    socket.on('request_orderbook', async ({ symbol }) => {
      if (!symbol) return;

      console.log(
        `[OrderBookSocket] snapshot requested for ${symbol} ` +
        `by socket ${socket.id}`
      );

      await emitOrderBookUpdate(io, symbol);
    });

    // Client requests latest price snapshot
    socket.on('request_price', async ({ symbol }) => {
      if (!symbol) return;

      try {
        const asset = await Asset.findOne({ symbol: symbol.toUpperCase() })
          .select('symbol currentPrice change24h high24h low24h volume24h')
          .lean();

        if (asset) {
          socket.emit('price_update', {
            symbol:       asset.symbol,
            price:        asset.currentPrice,
            change24h:    asset.change24h,
            high24h:      asset.high24h,
            low24h:       asset.low24h,
            volume24h:    asset.volume24h,
            timestamp:    new Date().toISOString(),
          });
        }
      } catch (err) {
        console.error('[OrderBookSocket] request_price error:', err.message);
      }
    });

  });

  console.log('[OrderBookSocket] ✅ Order book socket handlers registered');
}

module.exports = {
  registerOrderBookHandlers,
  emitOrderBookUpdate,
  emitPriceUpdate,
  emitOrderStatus,
  emitWalletUpdate,
};
