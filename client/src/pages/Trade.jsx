// client/src/pages/Trade.jsx

import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, ReferenceLine
} from 'recharts';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import api from '../services/api';

// ─────────────────────────────────────────────────────────────
// Custom chart tooltip
// ─────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-elevated border border-border rounded-lg px-3 py-2 text-xs">
      <div className="text-white font-mono font-semibold">
        ${payload[0].value?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </div>
      <div className="text-muted mt-0.5">{payload[0].payload.time}</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Order Book component
// ─────────────────────────────────────────────────────────────
function OrderBook({ bids = [], asks = [], currentPrice }) {
  const maxBidQty = Math.max(...bids.map(b => b.quantity), 1);
  const maxAskQty = Math.max(...asks.map(a => a.quantity), 1);

  return (
    <div className="card h-full">
      <h3 className="text-sm font-semibold text-white mb-3">Order Book</h3>

      {/* Asks */}
      <div className="mb-2">
        <div className="flex justify-between text-xs text-muted mb-1 px-1">
          <span>Price</span>
          <span>Qty</span>
          <span>Total</span>
        </div>
        <div className="space-y-0.5">
          {asks.slice(0, 8).reverse().map((ask, i) => (
            <div key={i} className="relative flex justify-between text-xs px-1 py-0.5 rounded overflow-hidden">
              <div
                className="absolute inset-0 bg-danger/10"
                style={{ width: `${(ask.quantity / maxAskQty) * 100}%` }}
              />
              <span className="relative text-danger font-mono">
                ${ask.price?.toFixed(2)}
              </span>
              <span className="relative text-white font-mono">
                {ask.quantity?.toFixed(4)}
              </span>
              <span className="relative text-muted font-mono">
                ${ask.total?.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Spread */}
      <div className="flex items-center justify-center py-2 border-y border-border my-2">
        <span className="text-white font-mono font-bold text-sm">
          ${currentPrice?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      </div>

      {/* Bids */}
      <div>
        <div className="space-y-0.5">
          {bids.slice(0, 8).map((bid, i) => (
            <div key={i} className="relative flex justify-between text-xs px-1 py-0.5 rounded overflow-hidden">
              <div
                className="absolute inset-0 bg-success/10"
                style={{ width: `${(bid.quantity / maxBidQty) * 100}%` }}
              />
              <span className="relative text-success font-mono">
                ${bid.price?.toFixed(2)}
              </span>
              <span className="relative text-white font-mono">
                {bid.quantity?.toFixed(4)}
              </span>
              <span className="relative text-muted font-mono">
                ${bid.total?.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {bids.length === 0 && asks.length === 0 && (
        <p className="text-muted text-xs text-center mt-4">No open orders</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Order Form component
// ─────────────────────────────────────────────────────────────
function OrderForm({ asset, wallet, onOrderPlaced }) {
  const [side,      setSide]      = useState('buy');
  const [orderType, setOrderType] = useState('market');
  const [quantity,  setQuantity]  = useState('');
  const [price,     setPrice]     = useState('');
  const [loading,   setLoading]   = useState(false);
  const [message,   setMessage]   = useState(null);

  const currentPrice = asset?.currentPrice || 0;
  const estimatedTotal = parseFloat(quantity || 0) *
    (orderType === 'market' ? currentPrice : parseFloat(price || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);

    if (!quantity || parseFloat(quantity) <= 0) {
      setMessage({ type: 'error', text: 'Enter a valid quantity.' });
      return;
    }
    if (orderType === 'limit' && (!price || parseFloat(price) <= 0)) {
      setMessage({ type: 'error', text: 'Enter a valid limit price.' });
      return;
    }

    setLoading(true);
    try {
      await api.post('/orders', {
        assetId:   asset._id,
        type:      side,
        orderType,
        quantity:  parseFloat(quantity),
        price:     orderType === 'limit' ? parseFloat(price) : undefined,
      });

      setMessage({ type: 'success', text: `${side.toUpperCase()} order placed successfully!` });
      setQuantity('');
      setPrice('');
      if (onOrderPlaced) onOrderPlaced();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Failed to place order.',
      });
    } finally {
      setLoading(false);
    }
  };

  const availableFiat   = wallet?.balance || 0;
  const availableAsset = wallet?.holdings?.find(
  h => h.asset?.toString() === asset?._id?.toString()
)?.quantity || 0;
  return (
    <div className="card">
      <h3 className="text-sm font-semibold text-white mb-4">Place Order</h3>

      {/* Buy / Sell tabs */}
      <div className="flex mb-4 bg-[#0B0E11] rounded-lg p-1">
        <button
          onClick={() => setSide('buy')}
          className={`flex-1 py-2 rounded-md text-sm font-semibold transition-all duration-150
            ${side === 'buy' ? 'bg-success text-black' : 'text-muted hover:text-white'}`}
        >
          Buy
        </button>
        <button
          onClick={() => setSide('sell')}
          className={`flex-1 py-2 rounded-md text-sm font-semibold transition-all duration-150
            ${side === 'sell' ? 'bg-danger text-white' : 'text-muted hover:text-white'}`}
        >
          Sell
        </button>
      </div>

      {/* Order type */}
      <div className="flex gap-2 mb-4">
        {['market', 'limit'].map((t) => (
          <button
            key={t}
            onClick={() => setOrderType(t)}
            className={`flex-1 py-1.5 rounded text-xs font-medium border transition-all duration-150
              ${orderType === t
                ? 'border-primary text-primary bg-primary/10'
                : 'border-border text-muted hover:border-gray-500'}`}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Available balance */}
      <div className="flex justify-between text-xs text-muted mb-4 px-1">
        {side === 'buy' ? (
          <>
            <span>Available</span>
            <span className="text-white">${availableFiat.toFixed(2)}</span>
          </>
        ) : (
          <>
            <span>Available</span>
            <span className="text-white">
              {availableAsset.toFixed(6)} {asset?.symbol}
            </span>
          </>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Limit price */}
        {orderType === 'limit' && (
          <div>
            <label className="block text-xs text-muted mb-1">Limit Price (USD)</label>
            <input
              type="number"
              step="any"
              min="0"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={currentPrice.toFixed(2)}
              className="input-field text-sm"
            />
          </div>
        )}

        {/* Quantity */}
        <div>
          <label className="block text-xs text-muted mb-1">
            Quantity ({asset?.symbol})
          </label>
          <input
            type="number"
            step="any"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="0.00"
            className="input-field text-sm"
          />
        </div>

        {/* Estimated total */}
        {estimatedTotal > 0 && (
          <div className="flex justify-between text-xs px-1">
            <span className="text-muted">Estimated Total</span>
            <span className="text-white font-mono">
              ${estimatedTotal.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        )}

        {/* Message */}
        {message && (
          <div className={`px-3 py-2 rounded text-xs
            ${message.type === 'success'
              ? 'bg-success/10 border border-success/30 text-success'
              : 'bg-danger/10  border border-danger/30  text-danger'}`}>
            {message.text}
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={loading}
          className={`w-full py-3 rounded-lg font-semibold text-sm transition-all duration-150
            disabled:opacity-50 disabled:cursor-not-allowed
            ${side === 'buy'
              ? 'bg-success text-black hover:brightness-110'
              : 'bg-danger  text-white hover:brightness-110'}`}
        >
          {loading
            ? 'Placing...'
            : `${side === 'buy' ? 'Buy' : 'Sell'} ${asset?.symbol}`}
        </button>
      </form>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Trade Page
// ─────────────────────────────────────────────────────────────
export default function Trade() {
  const { symbol }               = useParams();
  const { user }                 = useAuth();
  const navigate                 = useNavigate();

  const [asset,    setAsset]     = useState(null);
  const [wallet,   setWallet]    = useState(null);
  const [chartData, setChartData] = useState([]);
  const [bids,     setBids]      = useState([]);
  const [asks,     setAsks]      = useState([]);
  const [loading,  setLoading]   = useState(true);
  const [error,    setError]     = useState('');
  const socketRef                = useRef(null);

  // ── Fetch asset + wallet ──────────────────────────────────
  const fetchData = async () => {
    try {
      const [assetRes, walletRes] = await Promise.all([
        api.get(`/assets/${symbol}`),
        api.get('/wallet'),
      ]);

      const a = assetRes.data.data?.asset || assetRes.data.data;
      setAsset(a);
      setWallet(walletRes.data.data?.wallet || walletRes.data.data);

      // Build chart data from priceHistory
      const history = (a.priceHistory || []).slice(-60);
      setChartData(
        history.map((p) => ({
          price: p.price,
          time:  new Date(p.timestamp).toLocaleTimeString(),
        }))
      );
    } catch (err) {
      setError('Failed to load asset data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [symbol]);

  // ── Socket.io ─────────────────────────────────────────────
 // ── Socket.io ─────────────────────────────────────────────
  useEffect(() => {
    if (!user || !symbol) return;

    const socket = io(
      import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000',
      { transports: ['websocket', 'polling'] }
    );

    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join-asset', symbol);        // ✅ hyphen
      socket.emit('join_user', user._id);
    });

    socket.on('price_update', (data) => {
      if (data.symbol !== symbol) return;
      setAsset((prev) => prev ? {
        ...prev,
        currentPrice: data.price,
        change24h:    data.change24h,
        high24h:      data.high24h,
        low24h:       data.low24h,
      } : prev);
      setChartData((prev) => [
        ...prev.slice(-59),
        { price: data.price, time: new Date().toLocaleTimeString() },
      ]);
    });

    socket.on('orderbook-update', (data) => {   // ✅ hyphen
      if (data.assetId?.toString() !== asset?._id?.toString()) return;
      setBids(data.bids || []);
      setAsks(data.asks || []);
    });

   socket.on('order_settled', (data) => {
  import('react-hot-toast').then(({ default: toast }) => {
    toast.success(`${data.type?.toUpperCase()} ${data.symbol} settled @ $${data.settledPrice?.toFixed(2)}`, { duration: 4000 });
  });
  fetchData();
});
    return () => {
      socket.emit('leave-asset', symbol);       // ✅ hyphen
      socket.disconnect();
    };
  }, [user, symbol]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex items-center justify-center">
        <div className="text-primary animate-pulse">Loading {symbol}...</div>
      </div>
    );
  }

  if (error || !asset) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex items-center justify-center">
        <div className="text-center">
          <div className="text-danger mb-4">{error || 'Asset not found'}</div>
          <button onClick={() => navigate('/dashboard')} className="btn-primary">
            Back to Markets
          </button>
        </div>
      </div>
    );
  }

  const positive     = (asset.change24h || 0) >= 0;
  const firstPrice   = chartData[0]?.price || asset.currentPrice;

  return (
    <div className="min-h-screen bg-[#0B0E11]">
      <Navbar />

      <div className="pt-14 px-4 py-4 max-w-7xl mx-auto">

        {/* Asset header */}
        <div className="flex items-center gap-4 mb-4">
          <button
            onClick={() => navigate('/dashboard')}
            className="text-muted hover:text-white transition-colors text-sm"
          >
            ← Markets
          </button>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white">{asset.symbol}</h1>
            <span className="text-muted text-sm">{asset.name}</span>
            <span className={`text-xs font-medium px-2 py-0.5 rounded
              ${positive ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'}`}>
              {positive ? '▲' : '▼'} {Math.abs(asset.change24h || 0).toFixed(2)}%
            </span>
          </div>
          <div className="ml-auto text-right">
            <div className={`text-2xl font-mono font-bold
              ${positive ? 'text-success' : 'text-danger'}`}>
              ${asset.currentPrice >= 1000
                ? asset.currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })
                : asset.currentPrice.toFixed(2)}
            </div>
            <div className="text-xs text-muted mt-0.5">
              H: ${asset.high24h?.toFixed(2)} · L: ${asset.low24h?.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Main grid */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">

          {/* Chart — spans 3 cols */}
          <div className="lg:col-span-3 card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Price Chart</h3>
              <span className="text-xs text-muted">Last {chartData.length} ticks</span>
            </div>

            {chartData.length < 2 ? (
              <div className="h-64 flex items-center justify-center text-muted text-sm">
                Waiting for price data...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={chartData}>
                  <XAxis
                    dataKey="time"
                    tick={{ fill: '#6B7280', fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: '#6B7280', fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) =>
                      v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v.toFixed(0)}`
                    }
                    width={60}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <ReferenceLine
                    y={firstPrice}
                    stroke="#374151"
                    strokeDasharray="3 3"
                  />
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke={positive ? '#00C805' : '#FF5000'}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: positive ? '#00C805' : '#FF5000' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Order form — 1 col */}
          <div className="lg:col-span-1">
            <OrderForm
              asset={asset}
              wallet={wallet}
              onOrderPlaced={fetchData}
            />
          </div>

          {/* Order book — spans 3 cols */}
          <div className="lg:col-span-3">
            <OrderBook
              bids={bids}
              asks={asks}
              currentPrice={asset.currentPrice}
            />
          </div>

          {/* Asset info — 1 col */}
          <div className="lg:col-span-1 card">
            <h3 className="text-sm font-semibold text-white mb-3">Asset Info</h3>
            <div className="space-y-2 text-xs">
              {[
                ['Type',       asset.type?.toUpperCase()],
                ['Market Cap', `$${(asset.marketCap / 1e9).toFixed(1)}B`],
                ['Volume 24h', `$${(asset.volume24h / 1e9).toFixed(2)}B`],
                ['Supply',     `${(asset.totalSupply / 1e6).toFixed(1)}M`],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between">
                  <span className="text-muted">{label}</span>
                  <span className="text-white font-medium">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}