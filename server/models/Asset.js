const mongoose = require('mongoose');

const orderBookEntrySchema = new mongoose.Schema(
  {
    price: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { _id: false } // no separate _id for each order book entry, saves storage
);

const priceHistorySchema = new mongoose.Schema(
  {
    price: { type: Number, required: true },
    timestamp: { type: Date, default: Date.now },
    volume: { type: Number, default: 0 },
  },
  { _id: false }
);

const assetSchema = new mongoose.Schema(
  {
    symbol: {
      type: String,
      required: [true, 'Symbol is required'],
      unique: true,
      uppercase: true, // always stored as "AAPL" not "aapl"
      trim: true,
      maxlength: [10, 'Symbol too long'],
    },
    name: {
      type: String,
      required: [true, 'Asset name is required'],
      trim: true,
    },
    type: {
      type: String,
      enum: ['stock', 'crypto', 'etf'],
      required: true,
    },
    currentPrice: {
      type: Number,
      required: true,
      min: [0.000001, 'Price must be positive'], // supports crypto like BTC fractions
    },
    previousPrice: {
      type: Number,
      default: 0, // used to calculate % change
    },
    priceHistory: {
      type: [priceHistorySchema],
      default: [],
      validate: [
        {
          validator: function (arr) {
            return arr.length <= 500; // keep only last 500 price points
          },
          message: 'Price history cannot exceed 500 entries',
        },
      ],
    },
    // ── Live Order Book ─────────────────────────────────────────────────────
    bids: {
      type: [orderBookEntrySchema], // buy orders sorted high to low
      default: [],
    },
    asks: {
      type: [orderBookEntrySchema], // sell orders sorted low to high
      default: [],
    },
    // ── Market Stats ────────────────────────────────────────────────────────
    volume24h: {
      type: Number,
      default: 0, // total units traded in last 24 hours
    },
    high24h: {
      type: Number,
      default: 0,
    },
    low24h: {
      type: Number,
      default: 0,
    },
    change24h: {
  type: Number,
  default: 0, // percentage change over last 24h
},
    marketCap: {
      type: Number,
      default: 0,
    },
    totalSupply: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true, // can halt trading on an asset if needed
    },
    isTradingHalted: {
      type: Boolean,
      default: false, // emergency circuit breaker
    },
  },
  {
    timestamps: true,
    versionKey: '__v',
  }
);

// ─── VIRTUAL: price change percentage ─────────────────────────────────────
assetSchema.virtual('priceChangePercent').get(function () {
  if (!this.previousPrice || this.previousPrice === 0) return 0;
  return (
    ((this.currentPrice - this.previousPrice) / this.previousPrice) * 100
  ).toFixed(2);
});

// ─── VIRTUAL: price direction (for UI green/red indicator) ────────────────
assetSchema.virtual('priceDirection').get(function () {
  if (this.currentPrice > this.previousPrice) return 'up';
  if (this.currentPrice < this.previousPrice) return 'down';
  return 'neutral';
});

// ─── METHOD: update price and push to history ─────────────────────────────
assetSchema.methods.updatePrice = function (newPrice, volume = 0) {
  this.previousPrice = this.currentPrice;
  this.currentPrice  = newPrice;

  this.priceHistory.push({ price: newPrice, timestamp: new Date(), volume });
  if (this.priceHistory.length > 500) {
    this.priceHistory = this.priceHistory.slice(-500);
  }

  this.volume24h += volume;
  if (newPrice > this.high24h) this.high24h = newPrice;
  if (this.low24h === 0 || newPrice < this.low24h) this.low24h = newPrice;

  // ✅ Calculate 24h change percent
  if (this.previousPrice > 0) {
    this.change24h = parseFloat(
      (((newPrice - this.previousPrice) / this.previousPrice) * 100).toFixed(2)
    );
  }
};

// ─── METHOD: add a bid to the order book ──────────────────────────────────
assetSchema.methods.addBid = function (price, quantity, userId) {
  this.bids.push({ price, quantity, user: userId });
  // sort bids highest price first (best bid on top)
  this.bids.sort((a, b) => b.price - a.price);
};

// ─── METHOD: add an ask to the order book ─────────────────────────────────
assetSchema.methods.addAsk = function (price, quantity, userId) {
  this.asks.push({ price, quantity, user: userId });
  // sort asks lowest price first (best ask on top)
  this.asks.sort((a, b) => a.price - b.price);
};

// ─── INDEX: fast lookup by symbol ─────────────────────────────────────────
// assetSchema.index({ symbol: 1 });
assetSchema.index({ type: 1, isActive: 1 });

module.exports = mongoose.model('Asset', assetSchema);