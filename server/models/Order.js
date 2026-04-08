const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    asset: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Asset',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['buy', 'sell'],
      required: [true, 'Order type is required'],
    },
    orderType: {
      type: String,
      enum: ['market', 'limit'],
      default: 'market',
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.000001, 'Minimum order quantity is 0.000001'],
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price must be positive'],
    },
    executedPrice: {
      type: Number,
      default: null,
    },
    totalValue: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'queued', 'matched', 'settled', 'cancelled', 'failed', 'rejected'],
      default: 'pending',
      index: true,
    },
    matchedWith: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    matchedAt: { type: Date, default: null },
    settledAt: { type: Date, default: null },
    failReason: { type: String, default: null },
    parentOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    queueJobId: { type: String, default: null },
    queuedAt: { type: Date, default: null },
    failureReason: { type: String, default: null },
    retryCount: { type: Number, default: 0 },
    fee: { type: Number, default: 0 },
    netValue: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    versionKey: '__v',
  }
);

orderSchema.index({ user: 1, status: 1 });
orderSchema.index({ asset: 1, type: 1, status: 1 });
orderSchema.index({ asset: 1, orderType: 1, status: 1, price: 1 });

orderSchema.virtual('settlementLatency').get(function () {
  if (!this.settledAt || !this.createdAt) return null;
  return this.settledAt - this.createdAt;
});

orderSchema.virtual('isActive').get(function () {
  return ['pending', 'queued', 'matched'].includes(this.status);
});

orderSchema.methods.calculateFee = function (feePercent = 0.001) {
  this.totalValue = this.quantity * this.executedPrice;
  this.fee = parseFloat((this.totalValue * feePercent).toFixed(8));
  this.netValue = parseFloat((this.totalValue - this.fee).toFixed(8));
};

orderSchema.methods.markSettled = function (executedPrice, matchedOrderId) {
  this.status = 'settled';
  this.executedPrice = executedPrice;
  this.matchedWith = matchedOrderId;
  this.matchedAt = new Date();
  this.settledAt = new Date();
  this.calculateFee();
};

orderSchema.methods.markFailed = function (reason) {
  this.status = 'failed';
  this.failureReason = reason;
};

orderSchema.statics.getOpenOrders = function (assetId) {
  return this.find({
    asset: assetId,
    status: { $in: ['pending', 'queued'] },
  })
    .populate('user', 'username')
    .sort({ createdAt: -1 });
};

module.exports = mongoose.model('Order', orderSchema);