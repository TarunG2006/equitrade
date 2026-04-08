const Wallet = require('../models/Wallet');

const getMyWallet = async (req, res) => {
  try {
    const wallet = await Wallet.findOne({ user: req.user._id })
      .populate('holdings.asset', 'symbol name currentPrice type');

    if (!wallet) {
      return res.status(404).json({ status: 'error', message: 'Wallet not found.' });
    }

    let portfolioValue = 0;
    const enrichedHoldings = wallet.holdings.map((holding) => {
      const currentValue = holding.quantity * holding.asset.currentPrice;
      const costBasis = holding.quantity * holding.averageBuyPrice;
      const profitLoss = currentValue - costBasis;
      const profitLossPercent = costBasis > 0
        ? ((profitLoss / costBasis) * 100).toFixed(2)
        : '0.00';

      portfolioValue += currentValue;

      return {
        asset: holding.asset,
        quantity: holding.quantity,
        averageBuyPrice: holding.averageBuyPrice,
        currentValue: parseFloat(currentValue.toFixed(2)),
        profitLoss: parseFloat(profitLoss.toFixed(2)),
        profitLossPercent,
      };
    });

    res.status(200).json({
      status: 'success',
      data: {
        wallet: {
          id: wallet._id,
          balance: wallet.balance,
          lockedBalance: wallet.lockedBalance,
          availableBalance: wallet.balance - wallet.lockedBalance,
          portfolioValue: parseFloat(portfolioValue.toFixed(2)),
          totalNetWorth: parseFloat((wallet.balance + portfolioValue).toFixed(2)),
          holdings: enrichedHoldings,
        },
      },
    });

  } catch (error) {
    console.error('getMyWallet error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

module.exports = { getMyWallet };