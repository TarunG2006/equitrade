const express = require('express');
const router  = express.Router();
const { placeOrder, getMyOrders, getOrder, cancelOrder, getOrderBook } = require('../controllers/orderController');
const { protect } = require('../middleware/authMiddleware');

// Public
router.get('/book/:assetId', getOrderBook);

// Protected
router.use(protect);
router.post('/',             placeOrder);
router.get('/',              getMyOrders);
router.get('/:id',           getOrder);
router.patch('/:id/cancel',  cancelOrder);

module.exports = router;