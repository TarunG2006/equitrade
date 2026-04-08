// server/sockets/priceSocket.js
// ─────────────────────────────────────────────────────────────
// Price ticker broadcaster.
// Two responsibilities:
//   1. startPriceTicker() — interval loop that broadcasts
//      current prices for ALL assets every N seconds.
//      Keeps dashboards alive even with no trades happening.
//   2. emitSinglePrice() — called after each settlement to
//      push an immediate price update for the traded asset.
// ─────────────────────────────────────────────────────────────

const Asset = require('../models/Asset');

// ── Ticker state ──────────────────────────────────────────────
let tickerInterval = null;
const TICKER_INTERVAL_MS = 5000; // broadcast every 5 seconds

// ─────────────────────────────────────────────────────────────
// startPriceTicker
//
// Starts a repeating interval that fetches all assets from
// MongoDB and broadcasts price_update to each asset room.
// Call once at server boot.
//
// @param {Object} io - Socket.io server instance
// ─────────────────────────────────────────────────────────────
function startPriceTicker(io) {
  if (tickerInterval) {
    console.warn('[PriceSocket] Ticker already running — skipping duplicate start');
    return;
  }

  console.log(`[PriceSocket] 🟢 Price ticker started (every ${TICKER_INTERVAL_MS / 1000}s)`);

  tickerInterval = setInterval(async () => {
    try {
      // Only fetch fields we need — lean() for raw JS objects (fast)
      const assets = await Asset.find({})
        .select('symbol currentPrice change24h high24h low24h volume24h priceHistory')
        .lean();

      if (!assets.length) return;

      for (const asset of assets) {
        // Check if anyone is subscribed to this room before emitting
        const room = io.sockets.adapter.rooms.get(`asset:${asset.symbol}`);
        if (!room || room.size === 0) continue; // skip empty rooms

        // Get last two price history entries to compute tick change
        const history      = asset.priceHistory || [];
        const latestPrice  = asset.currentPrice;
        const prevPrice    = history.length >= 2
          ? history[history.length - 2].price
          : latestPrice;

        
        
          const drift = 1 + (Math.random() - 0.5) * 0.002;
const newPrice = parseFloat((latestPrice * drift).toFixed(2));

Asset.findByIdAndUpdate(asset._id, {
  $push: { priceHistory: { $each: [{ price: newPrice, timestamp: new Date(), volume: 0 }], $slice: -500 } },
  $set: { currentPrice: newPrice, previousPrice: latestPrice }
}).catch(e => console.error('[PriceSocket] DB update error:', e.message));

const tickChange = prevPrice > 0
  ? parseFloat((((newPrice - prevPrice) / prevPrice) * 100).toFixed(2))
  : 0;
       io.to(`asset:${asset.symbol}`).emit('price_update', {
          symbol:       asset.symbol,
          price:        latestPrice,
          prevPrice,
          change24h:    asset.change24h,
          changePercent: tickChange,
          high24h:      asset.high24h,
          low24h:       asset.low24h,
          volume24h:    asset.volume24h,
          timestamp:    new Date().toISOString(),
        });
      }

    } catch (err) {
      console.error('[PriceSocket] Ticker error:', err.message);
      // Do NOT clear the interval — a single DB blip shouldn't kill the ticker
    }
  }, TICKER_INTERVAL_MS);
}

// ─────────────────────────────────────────────────────────────
// stopPriceTicker
//
// Clears the interval. Call on graceful server shutdown.
// ─────────────────────────────────────────────────────────────
function stopPriceTicker() {
  if (tickerInterval) {
    clearInterval(tickerInterval);
    tickerInterval = null;
    console.log('[PriceSocket] 🔴 Price ticker stopped');
  }
}

// ─────────────────────────────────────────────────────────────
// emitSinglePrice
//
// Immediate one-shot price broadcast for a specific asset.
// Called right after a trade settles — no need to wait for
// the next ticker interval.
//
// @param {Object} io      - Socket.io server instance
// @param {string} symbol  - Asset symbol e.g. 'AAPL'
// ─────────────────────────────────────────────────────────────
async function emitSinglePrice(io, symbol) {
  try {
    const asset = await Asset.findOne({ symbol: symbol.toUpperCase() })
      .select('symbol currentPrice change24h high24h low24h volume24h priceHistory')
      .lean();

    if (!asset) {
      console.warn(`[PriceSocket] emitSinglePrice: asset not found — ${symbol}`);
      return;
    }

    const history     = asset.priceHistory || [];
    const prevPrice   = history.length >= 2
      ? history[history.length - 2].price
      : asset.currentPrice;

    const changePercent = prevPrice > 0
      ? parseFloat((((asset.currentPrice - prevPrice) / prevPrice) * 100).toFixed(2))
      : 0;

   io.to(`asset:${asset.symbol}`).emit('price_update', {
  symbol:       asset.symbol,
  price:        newPrice,
      prevPrice,
      change24h:     asset.change24h,
      changePercent,
      high24h:       asset.high24h,
      low24h:        asset.low24h,
      volume24h:     asset.volume24h,
      timestamp:     new Date().toISOString(),
    });

    console.log(
      `[PriceSocket] 📡 Immediate price_update → asset_${symbol} | ` +
      `$${asset.currentPrice} (${changePercent > 0 ? '+' : ''}${changePercent}%)`
    );

  } catch (err) {
    console.error('[PriceSocket] emitSinglePrice error:', err.message);
  }
}


// ─────────────────────────────────────────────────────────────
// registerPriceHandlers
//
// Called from config/socket.js during server boot.
// Starts the ticker and wires up client-initiated requests.
//
// @param {Object} io - Socket.io server instance
// ─────────────────────────────────────────────────────────────
function registerPriceHandlers(io) {
  // Start the global price ticker
  startPriceTicker(io);

  // Per-connection: client can request an immediate price snapshot
  io.on('connection', (socket) => {

    // Client just loaded dashboard — send all current prices immediately
    socket.on('request_all_prices', async () => {
      try {
        const assets = await Asset.find({})
          .select('symbol currentPrice change24h high24h low24h volume24h')
          .lean();

        socket.emit('all_prices', {
          assets: assets.map((a) => ({
            symbol:    a.symbol,
            price:     a.currentPrice,
            change24h: a.change24h,
            high24h:   a.high24h,
            low24h:    a.low24h,
            volume24h: a.volume24h,
          })),
          timestamp: new Date().toISOString(),
        });

        console.log(`[PriceSocket] all_prices snapshot sent to ${socket.id}`);

      } catch (err) {
        console.error('[PriceSocket] request_all_prices error:', err.message);
      }
    });

  });

  console.log('[PriceSocket] ✅ Price socket handlers registered');
}

module.exports = {
  registerPriceHandlers,
  startPriceTicker,
  stopPriceTicker,
  emitSinglePrice,
};
