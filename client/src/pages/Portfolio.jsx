// client/src/pages/Portfolio.jsx

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import api from '../services/api';

export default function Portfolio() {
  const { user }                    = useAuth();
  const navigate                    = useNavigate();
  const [wallet,   setWallet]       = useState(null);
  const [orders,   setOrders]       = useState([]);
  const [assets,   setAssets]       = useState({});
  const [loading,  setLoading]      = useState(true);
  const [error,    setError]        = useState('');
  const [tab,      setTab]          = useState('holdings');
const [cancelling, setCancelling] = useState(null);

const handleCancel = async (orderId) => {
  setCancelling(orderId);
  try {
    await api.patch(`/orders/${orderId}/cancel`);
    setOrders(prev => prev.map(o => o._id === orderId ? { ...o, status: 'cancelled' } : o));
  } catch (err) {
    alert(err.response?.data?.message || 'Cancel failed');
  } finally {
    setCancelling(null);
  }
};

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const [walletRes, ordersRes, assetsRes] = await Promise.all([
          api.get('/wallet'),
          api.get('/orders'),
          api.get('/assets'),
        ]);

        const w = walletRes.data.data?.wallet || walletRes.data.data;
        setWallet(w);

        const o = ordersRes.data.data?.orders || ordersRes.data.data || [];
        setOrders(Array.isArray(o) ? o : []);

        // Build asset lookup map by _id
        const assetList = assetsRes.data.data?.assets || [];
        const assetMap  = {};
        assetList.forEach((a) => { assetMap[a._id] = a; });
        setAssets(assetMap);

      } catch (err) {
        setError('Failed to load portfolio data.');
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex items-center justify-center">
        <div className="text-primary animate-pulse">Loading portfolio...</div>
      </div>
    );
  }

  // ── Calculate portfolio stats ───────────────────────────────
  const holdings     = wallet?.holdings || [];
  const cashBalance  = wallet?.balance  || 0;
  const lockedBalance = wallet?.lockedBalance || 0;

  let totalHoldingsValue = 0;
  const enrichedHoldings = holdings.map((h) => {
  const asset        = h.asset;                          // ✅ already populated object
  const currentPrice = asset?.currentPrice || 0;
  const marketValue  = h.quantity * currentPrice;
  const costBasis    = h.quantity * (h.averageBuyPrice || 0);  // ✅ correct field
  const pnl          = marketValue - costBasis;
  const pnlPct       = costBasis > 0 ? (pnl / costBasis) * 100 : 0;
  totalHoldingsValue += marketValue;
  return { ...h, asset, currentPrice, marketValue, costBasis, pnl, pnlPct };
});

  const totalPortfolioValue = cashBalance + totalHoldingsValue;
  const totalPnL = enrichedHoldings.reduce((sum, h) => sum + h.pnl, 0);

  return (
    <div className="min-h-screen bg-[#0B0E11]">
      <Navbar />

      <div className="pt-14 px-6 py-6 max-w-7xl mx-auto">

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">Portfolio</h1>
          <p className="text-muted text-sm mt-1">
            Welcome back, <span className="text-white">{user?.username}</span>
          </p>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Stats cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            {
              label: 'Total Value',
              value: `$${totalPortfolioValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              color: 'text-white',
            },
            {
              label: 'Cash Balance',
              value: `$${cashBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              color: 'text-white',
            },
            {
              label: 'Holdings Value',
              value: `$${totalHoldingsValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              color: 'text-white',
            },
            {
              label: 'Total P&L',
              value: `${totalPnL >= 0 ? '+' : ''}$${totalPnL.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              color: totalPnL >= 0 ? 'text-success' : 'text-danger',
            },
          ].map(({ label, value, color }) => (
            <div key={label} className="card">
              <div className="text-muted text-xs mb-1">{label}</div>
              <div className={`text-xl font-mono font-bold ${color}`}>{value}</div>
            </div>
          ))}
        </div>

        {/* Locked balance notice */}
        {lockedBalance > 0 && (
          <div className="mb-4 px-4 py-2 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 text-xs">
            ${lockedBalance.toFixed(2)} locked in pending orders
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-6 border-b border-border mb-4">
          {['holdings', 'orders'].map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-3 text-sm font-medium capitalize transition-colors duration-150
                ${tab === t ? 'tab-active' : 'tab-inactive'}`}
            >
              {t === 'holdings' ? `Holdings (${holdings.length})` : `Order History (${orders.length})`}
            </button>
          ))}
        </div>

        {/* Holdings table */}
        {tab === 'holdings' && (
          <div className="card overflow-hidden p-0">
            {enrichedHoldings.length === 0 ? (
              <div className="text-center text-muted py-12 text-sm">
                No holdings yet.{' '}
                <button
                  onClick={() => navigate('/dashboard')}
                  className="text-primary hover:underline"
                >
                  Start trading
                </button>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    {['Asset', 'Quantity', 'Avg Buy', 'Current', 'Market Value', 'P&L', ''].map((h) => (
                      <th key={h} className="text-left text-xs text-muted font-medium px-4 py-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {enrichedHoldings.map((h, i) => (
                    <tr
                      key={i}
                      className="border-b border-border/50 hover:bg-elevated transition-colors duration-150"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{h.asset?.symbol || '—'}</div>
                        <div className="text-xs text-muted">{h.asset?.name || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-white">
                        {h.quantity.toFixed(6)}
                      </td>
                    
<td className="px-4 py-3 font-mono text-white">
  ${(h.averageBuyPrice || 0).toFixed(2)}   {/* ✅ */}
</td>
                      <td className="px-4 py-3 font-mono text-white">
                        ${h.currentPrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-mono text-white">
                        ${h.marketValue.toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <div className={`font-mono font-medium
                          ${h.pnl >= 0 ? 'text-success' : 'text-danger'}`}>
                          {h.pnl >= 0 ? '+' : ''}${h.pnl.toFixed(2)}
                        </div>
                        <div className={`text-xs
                          ${h.pnlPct >= 0 ? 'text-success' : 'text-danger'}`}>
                          {h.pnlPct >= 0 ? '+' : ''}{h.pnlPct.toFixed(2)}%
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => navigate(`/trade/${h.asset?.symbol}`)}
                          className="text-xs text-primary hover:underline"
                        >
                          Trade
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Orders table */}
        {tab === 'orders' && (
          <div className="card overflow-hidden p-0">
            {orders.length === 0 ? (
              <div className="text-center text-muted py-12 text-sm">
                No orders yet.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    {['Asset', 'Type', 'Quantity', 'Price', 'Status', 'Date', ''].map((h) => (
                      <th key={h} className="text-left text-xs text-muted font-medium px-4 py-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o, i) => (
                    <tr
                      key={i}
                      className="border-b border-border/50 hover:bg-elevated transition-colors"
                    >
                     <td className="px-4 py-3 font-semibold text-white">
  {o.asset?.symbol || '—'}               {/* ✅ directly from populated object */}
</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded
                          ${o.type === 'buy'
                            ? 'bg-success/15 text-success'
                            : 'bg-danger/15  text-danger'}`}>
                          {o.type.toUpperCase()}
                        </span>
                        <span className="text-xs text-muted ml-1">{o.orderType}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-white">
                        {o.quantity}
                      </td>
                     <td className="px-4 py-3 font-mono text-white">
  {o.executedPrice                        // ✅ correct schema field
    ? `$${o.executedPrice.toFixed(2)}`
    : o.price
    ? `$${o.price.toFixed(2)}`
    : 'Market'}
</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded
                          ${o.status === 'settled'   ? 'bg-success/15 text-success'  : ''}
                          ${o.status === 'pending'   ? 'bg-yellow-500/15 text-yellow-400' : ''}
                          ${o.status === 'failed'    ? 'bg-danger/15  text-danger'   : ''}
                          ${o.status === 'cancelled' ? 'bg-gray-500/15 text-muted'   : ''}
                          ${o.status === 'queued'    ? 'bg-blue-500/15 text-blue-400': ''}
                          ${o.status === 'matched'   ? 'bg-purple-500/15 text-purple-400': ''}`}>
                          {o.status}
                        </span>
                      </td>
                    <td className="px-4 py-3 text-muted text-xs">
        {new Date(o.createdAt).toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        })}
      </td>
      <td className="px-4 py-3">
        {['pending','queued'].includes(o.status) && (
          <button
            onClick={() => handleCancel(o._id)}
            disabled={cancelling === o._id}
            className="text-xs px-2 py-1 rounded border border-danger/40 text-danger hover:bg-danger/10 disabled:opacity-50 transition-colors"
          >
            {cancelling === o._id ? '...' : 'Cancel'}
          </button>
        )}
      </td>
    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}