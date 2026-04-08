const express = require('express');
const router = express.Router();
const { getAllAssets, getAsset, seedAssets } = require('../controllers/assetController');
const { protect, restrictTo } = require('../middleware/authMiddleware');

router.get('/', getAllAssets);
router.get('/:symbol', getAsset);
router.post('/admin/seed', protect, restrictTo('admin'), seedAssets);
//router.post('/admin/seed', seedAssets);

module.exports = router;