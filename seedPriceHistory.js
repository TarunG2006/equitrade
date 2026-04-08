db.assets.find({}).forEach(asset => {
  const history = [];
  let price = asset.currentPrice;
  const now = Date.now();
  for (let i = 59; i >= 0; i--) {
    price = price * (1 + (Math.random() - 0.5) * 0.002);
    history.push({ price: parseFloat(price.toFixed(2)), timestamp: new Date(now - i * 5000), volume: 0 });
  }
  db.assets.updateOne({ _id: asset._id }, { $set: { priceHistory: history } });
  print('Seeded: ' + asset.symbol);
});
