const Order = require('../models/Order');
const Asset = require('../models/Asset');
const Wallet = require('../models/Wallet');
const { getOrderQueue } = require('../queues/orderQueue');

// --- PLACE ORDER ----------------------------------------------
const placeOrder = async (req, res) => {
  try {
    const { assetId, type, orderType, quantity, price } = req.body;
    const resolvedOrderType = orderType || 'market';
    const userId = req.user._id;

    if (!assetId || !type || !quantity) {
      return res.status(400).json({ status: 'error', message: 'assetId, type and quantity are required.' });
    }

    if (!['buy', 'sell'].includes(type)) {
      return res.status(400).json({ status: 'error', message: 'Order type must be buy or sell.' });
    }

    if (quantity <= 0) {
      return res.status(400).json({ status: 'error', message: 'Quantity must be a positive number.' });
    }

    const asset = await Asset.findById(assetId);
    if (!asset || !asset.isActive) {
      return res.status(404).json({ status: 'error', message: 'Asset not found or inactive.' });
    }

    if (asset.isTradingHalted) {
      return res.status(400).json({ status: 'error', message: `Trading is currently halted for ${asset.symbol}.` });
    }

    const wallet = await Wallet.findOne({ user: userId });
    if (!wallet) {
      return res.status(404).json({ status: 'error', message: 'Wallet not found.' });
    }

    const effectivePrice = resolvedOrderType === 'market'
      ? asset.currentPrice
      : (price || asset.currentPrice);

    const orderValue = quantity * effectivePrice;

    if (type === 'buy') {
      if (!wallet.canAfford(orderValue)) {
        return res.status(400).json({
          status: 'error',
          message: `Insufficient funds. Required: $${orderValue.toFixed(2)}, Available: $${(wallet.balance - wallet.lockedBalance).toFixed(2)}`,
        });
      }
      wallet.lockedBalance += orderValue;
      await wallet.save();
    } else if (type === 'sell') {
      if (!wallet.hasEnoughAsset(assetId, quantity)) {
        return res.status(400).json({
          status: 'error',
          message: `Insufficient holdings. You do not have ${quantity} units of ${asset.symbol}.`,
        });
      }
    }

    const order = await Order.create({
      user:      userId,
      asset:     assetId,
      type,
      orderType: resolvedOrderType,
      quantity,
      price:     effectivePrice,
      status:    'pending',
      queuedAt:  new Date(),
    });

    const queue = getOrderQueue();
    const job = await queue.add(
      'process-order',
      {
        orderId:    order._id.toString(),
        userId:     userId.toString(),
        assetId:    assetId.toString(),
        type,
        quantity,
        price:      effectivePrice,
        orderValue,
      },
      { jobId: order._id.toString() }
    );

    order.queueJobId = job.id;
    order.status     = 'queued';
    await order.save();

    res.status(201).json({
      status: 'success',
      message: 'Order placed and queued for processing.',
      data: {
        order: {
          id:        order._id,
          type:      order.type,
          orderType: order.orderType,
          quantity:  order.quantity,
          price:     order.price,
          orderValue,
          status:    order.status,
          asset: { symbol: asset.symbol, name: asset.name },
        },
      },
    });

  } catch (error) {
    console.error('placeOrder error:', error);
    res.status(500).json({ status: 'error', message: 'Server error placing order.' });
  }
};

// --- GET MY ORDERS --------------------------------------------
const getMyOrders = async (req, res) => {
  try {
    const { status, type, limit = 20, page = 1 } = req.query;
    const filter = { user: req.user._id };
    if (status) filter.status = status;
    if (type)   filter.type   = type;

    const skip   = (page - 1) * limit;
    const orders = await Order.find(filter)
      .populate('asset', 'symbol name currentPrice type')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip(skip);

    const total = await Order.countDocuments(filter);

    res.status(200).json({
      status:  'success',
      results: orders.length,
      total,
      page:    parseInt(page),
      pages:   Math.ceil(total / limit),
      data:    { orders },
    });
  } catch (error) {
    console.error('getMyOrders error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

// --- GET SINGLE ORDER -----------------------------------------
const getOrder = async (req, res) => {
  try {
    const order = await Order.findOne({
      _id:  req.params.id,
      user: req.user._id,
    }).populate('asset', 'symbol name currentPrice type');

    if (!order) {
      return res.status(404).json({ status: 'error', message: 'Order not found.' });
    }

    res.status(200).json({ status: 'success', data: { order } });
  } catch (error) {
    console.error('getOrder error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

// --- CANCEL ORDER ---------------------------------------------
const cancelOrder = async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });

    if (!order) {
      return res.status(404).json({ status: 'error', message: 'Order not found.' });
    }

    if (!['pending', 'queued'].includes(order.status)) {
      return res.status(400).json({
        status: 'error',
        message: `Cannot cancel order with status: ${order.status}`,
      });
    }

    if (order.type === 'buy') {
      const wallet     = await Wallet.findOne({ user: req.user._id });
      const orderValue = order.quantity * order.price;
      wallet.lockedBalance = Math.max(0, wallet.lockedBalance - orderValue);
      await wallet.save();
    }

    order.status = 'cancelled';
    await order.save();

    res.status(200).json({ status: 'success', message: 'Order cancelled successfully.', data: { order } });
  } catch (error) {
    console.error('cancelOrder error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

// --- GET ORDER BOOK -------------------------------------------
const getOrderBook = async (req, res) => {
  try {
    const { assetId } = req.params;
    const [bids, asks] = await Promise.all([
      Order.find({ asset: assetId, type: 'buy',  status: { $in: ['pending', 'queued'] }, orderType: 'limit' })
        .select('price quantity createdAt').sort({ price: -1 }).limit(20),
      Order.find({ asset: assetId, type: 'sell', status: { $in: ['pending', 'queued'] }, orderType: 'limit' })
        .select('price quantity createdAt').sort({ price: 1  }).limit(20),
    ]);
    res.status(200).json({ status: 'success', data: { bids, asks } });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

module.exports = { placeOrder, getMyOrders, getOrder, cancelOrder, getOrderBook };