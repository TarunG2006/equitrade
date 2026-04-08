const Asset = require('../models/Asset');

const getAllAssets = async (req, res) => {
  try {
    const { type, search } = req.query;
    const filter = { isActive: true };
    if (type) filter.type = type;
    if (search) {
      filter.$or = [
        { symbol: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
      ];
    }
    const assets = await Asset.find(filter)
      .select('-priceHistory -bids -asks')
      .sort({ volume24h: -1 });

    res.status(200).json({ status: 'success', results: assets.length, data: { assets } });
  } catch (error) {
    console.error('getAllAssets error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

const getAsset = async (req, res) => {
  try {
    const asset = await Asset.findOne({
      symbol: req.params.symbol.toUpperCase(),
      isActive: true,
    });
    if (!asset) {
      return res.status(404).json({ status: 'error', message: `Asset ${req.params.symbol} not found.` });
    }
    res.status(200).json({ status: 'success', data: { asset } });
  } catch (error) {
    console.error('getAsset error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

const seedAssets = async (req, res) => {
  try {
    const assets = [
      { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', currentPrice: 189.50, previousPrice: 187.20, high24h: 191.00, low24h: 186.50, volume24h: 52000000, marketCap: 2950000000000, totalSupply: 15550000000 },
      { symbol: 'TSLA', name: 'Tesla Inc.', type: 'stock', currentPrice: 242.80, previousPrice: 238.10, high24h: 245.00, low24h: 235.00, volume24h: 31000000, marketCap: 770000000000, totalSupply: 3170000000 },
      { symbol: 'GOOGL', name: 'Alphabet Inc.', type: 'stock', currentPrice: 175.30, previousPrice: 172.80, high24h: 177.00, low24h: 171.50, volume24h: 18000000, marketCap: 2180000000000, totalSupply: 12400000000 },
      { symbol: 'MSFT', name: 'Microsoft Corp.', type: 'stock', currentPrice: 415.60, previousPrice: 411.20, high24h: 418.00, low24h: 409.00, volume24h: 22000000, marketCap: 3090000000000, totalSupply: 7430000000 },
      { symbol: 'AMZN', name: 'Amazon.com Inc.', type: 'stock', currentPrice: 198.40, previousPrice: 195.70, high24h: 200.50, low24h: 194.00, volume24h: 28000000, marketCap: 2090000000000, totalSupply: 10540000000 },
      { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', currentPrice: 67450.00, previousPrice: 65200.00, high24h: 68000.00, low24h: 64800.00, volume24h: 28000000000, marketCap: 1320000000000, totalSupply: 19600000 },
      { symbol: 'ETH', name: 'Ethereum', type: 'crypto', currentPrice: 3520.00, previousPrice: 3380.00, high24h: 3600.00, low24h: 3350.00, volume24h: 14000000000, marketCap: 423000000000, totalSupply: 120000000 },
      { symbol: 'SOL', name: 'Solana', type: 'crypto', currentPrice: 185.40, previousPrice: 178.90, high24h: 188.00, low24h: 176.00, volume24h: 3800000000, marketCap: 85000000000, totalSupply: 458000000 },
    ];

    const results = await Promise.all(
      assets.map((asset) =>
        Asset.findOneAndUpdate({ symbol: asset.symbol }, asset, { upsert: true, new: true })
      )
    );

    res.status(200).json({
      status: 'success',
      message: `${results.length} assets seeded successfully.`,
      data: { assets: results.map((a) => ({ symbol: a.symbol, price: a.currentPrice })) },
    });
  } catch (error) {
    console.error('seedAssets error:', error);
    res.status(500).json({ status: 'error', message: 'Seed failed.' });
  }
};

module.exports = { getAllAssets, getAsset, seedAssets };