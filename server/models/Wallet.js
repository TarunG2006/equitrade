const mongoose = require('mongoose');

const walletSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true, // one wallet per user, strictly
    },
    balance: {
      type: Number,
      default: 10000, // every new user starts with $10,000 paper money
      min: [0, 'Balance cannot go negative'], // database-level protection
    },
    holdings: [
      {
        asset: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Asset',
          required: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: [0, 'Quantity cannot go negative'],
        },
        averageBuyPrice: {
          type: Number,
          required: true,
          default: 0,
        },
      },
    ],
    lockedBalance: {
      type: Number,
      default: 0,
      min: [0, 'Locked balance cannot go negative'],
    },
    totalDeposited: {
      type: Number,
      default: 10000,
    },
    totalWithdrawn: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: '__v', // OCC - the SHIELD against double-spend attacks
    optimisticConcurrency: true, // tells mongoose to enforce version checks on save
  }
);

// ─── VIRTUAL: calculate total portfolio value ──────────────────────────────
walletSchema.virtual('totalPortfolioValue').get(function () {
  return this.holdings.reduce((total, holding) => {
    return total + holding.quantity * holding.averageBuyPrice;
  }, 0);
});

// ─── VIRTUAL: available balance (not locked) ──────────────────────────────
walletSchema.virtual('availableBalance').get(function () {
  return this.balance - this.lockedBalance;
});

// ─── METHOD: check if user can afford a buy order ─────────────────────────
walletSchema.methods.canAfford = function (amount) {
  return this.availableBalance >= amount;
};

// ─── METHOD: check if user has enough of an asset to sell ─────────────────
walletSchema.methods.hasEnoughAsset = function (assetId, quantity) {
  const holding = this.holdings.find(
    (h) => h.asset.toString() === assetId.toString()
  );
  if (!holding) return false;
  return holding.quantity >= quantity;
};

// ─── METHOD: get a specific holding by assetId ────────────────────────────
walletSchema.methods.getHolding = function (assetId) {
  return this.holdings.find(
    (h) => h.asset.toString() === assetId.toString()
  );
};

module.exports = mongoose.model('Wallet', walletSchema);