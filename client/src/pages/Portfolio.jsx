// client/src/pages/Portfolio.jsx

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import api from '../services/api';

export default function Portfolio() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [wallet, setWallet] = useState(null);
  const [orders, setOrders] = useState([]);
  const [assets, setAssets] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('holdings');
  const [cancelling, setCancelling] = useState(null);

  const handleCancel = async (orderId) => {
    setCancelling(orderId);
    try {
      await api.patch(`/orders/${orderId}/cancel`);
      setOrders(prev =>
        prev.map(o => o._id === orderId ? { ...o, status: 'cancelled' } : o)
      );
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

        const assetList = assetsRes.data.data?.assets || [];
        const assetMap = {};
        assetList.forEach((a) => { assetMap[a._id] = a; });
        setAssets(assetMap);

      } catch {
        setError('Failed to load portfolio data.');
      } finally {
        setLoading(false);
      }
    };

    fetchAll();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex flex-col items-center justify-center gap-4">
        <div className="w-8 h-8 border-2 border-white/10 border-t-white rounded-full animate-spin"></div>
        <div className="text-muted/70 text-sm">Loading portfolio...</div>
      </div>
    );
  }

  // ── Calculations ─────────────────────────────
  const holdings = wallet?.holdings || [];
  const cashBalance = wallet?.balance || 0;
  const lockedBalance = wallet?.lockedBalance || 0;

  let totalHoldingsValue = 0;

  const enrichedHoldings = holdings.map((h) => {
    const asset = h.asset;
    const currentPrice = asset?.currentPrice || 0;
    const marketValue = h.quantity * currentPrice;
    const costBasis = h.quantity * (h.averageBuyPrice || 0);
    const pnl = marketValue - costBasis;
    const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : 0;

    totalHoldingsValue += marketValue;

    return { ...h, asset, currentPrice, marketValue, costBasis, pnl, pnlPct };
  });

  const totalPortfolioValue = cashBalance + totalHoldingsValue;
  const totalPnL = enrichedHoldings.reduce((sum, h) => sum + h.pnl, 0);

  return (
    <div className="min-h-screen bg-[#0B0E11]
      bg-[radial-gradient(circle_at_20%_0%,rgba(255,255,255,0.05),transparent_40%)]">

      <Navbar />

      <div className="pt-24 pb-12 px-6 max-w-[1400px] mx-auto">

        {/* Header */}
        <div className="mb-10 border-b border-white/5 pb-6">
          <h1 className="text-2xl sm:text-3xl font-semibold text-white">
            Portfolio
          </h1>
          <p className="text-muted/70 text-sm mt-2">
            Welcome back, <span className="text-white">{user?.username}</span>
          </p>
        </div>

        {error && (
          <div className="mb-6 px-4 py-3 rounded-lg bg-red-400/10 border border-red-400/20 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
          {[
            { label: 'Total Value', value: totalPortfolioValue },
            { label: 'Cash', value: cashBalance },
            { label: 'Holdings', value: totalHoldingsValue },
            { label: 'P&L', value: totalPnL },
          ].map((s) => (
            <div key={s.label}
              className="p-5 rounded-xl border border-white/10
                bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.01))]
                backdrop-blur-sm">

              <div className="text-[11px] text-muted/60 uppercase mb-2">
                {s.label}
              </div>

              <div className={`text-xl font-mono tabular-nums
                ${s.label === 'P&L'
                  ? (s.value >= 0 ? 'text-emerald-400' : 'text-red-400')
                  : 'text-white'}`}>
                {s.label === 'P&L' && s.value >= 0 ? '+' : ''}
                ${s.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
          ))}
        </div>

        {/* Locked */}
        {lockedBalance > 0 && (
          <div className="mb-8 px-4 py-3 rounded-lg bg-yellow-400/10 border border-yellow-400/20 text-yellow-400 text-sm">
            ${lockedBalance.toFixed(2)} locked in orders
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-8 border-b border-white/10 mb-6">
          {['holdings', 'orders'].map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-3 text-sm relative
                ${tab === t ? 'text-white' : 'text-muted/60'}`}
            >
              {t}
              {tab === t && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary" />
              )}
            </button>
          ))}
        </div>

        {/* Holdings */}
        {tab === 'holdings' && (
          <div className="rounded-xl border border-white/10 overflow-hidden">

            {enrichedHoldings.length === 0 ? (
              <div className="py-16 text-center text-muted/60">
                No holdings yet
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-white/[0.02] text-muted/60 text-[11px] uppercase">
                  <tr>
                    <th className="px-6 py-4 text-left">Asset</th>
                    <th className="px-6 py-4">Qty</th>
                    <th className="px-6 py-4">Avg</th>
                    <th className="px-6 py-4">Price</th>
                    <th className="px-6 py-4">Value</th>
                    <th className="px-6 py-4">P&L</th>
                  </tr>
                </thead>

                <tbody>
                  {enrichedHoldings.map((h, i) => (
                    <tr key={i} className="border-t border-white/5 hover:bg-white/[0.02]">

                      <td className="px-6 py-4">
                        <div className="text-white font-medium">{h.asset?.symbol}</div>
                        <div className="text-xs text-muted/60">{h.asset?.name}</div>
                      </td>

                      <td className="text-center font-mono">{h.quantity}</td>
                      <td className="text-center font-mono">${h.averageBuyPrice?.toFixed(2)}</td>
                      <td className="text-center font-mono">${h.currentPrice.toFixed(2)}</td>
                      <td className="text-center font-mono">${h.marketValue.toFixed(2)}</td>

                      <td className={`text-center font-mono
                        ${h.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {h.pnl >= 0 ? '+' : ''}${h.pnl.toFixed(2)}
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Orders */}
        {tab === 'orders' && (
          <div className="rounded-xl border border-white/10 overflow-hidden">

            {orders.length === 0 ? (
              <div className="py-16 text-center text-muted/60">
                No orders yet
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-white/[0.02] text-muted/60 text-[11px] uppercase">
                  <tr>
                    <th className="px-6 py-4 text-left">Asset</th>
                    <th className="px-6 py-4">Type</th>
                    <th className="px-6 py-4">Qty</th>
                    <th className="px-6 py-4">Price</th>
                    <th className="px-6 py-4">Status</th>
                  </tr>
                </thead>

                <tbody>
                  {orders.map((o, i) => (
                    <tr key={i} className="border-t border-white/5 hover:bg-white/[0.02]">

                      <td className="px-6 py-4 text-white">{o.asset?.symbol}</td>

                      <td className={`text-center text-xs
                        ${o.type === 'buy' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {o.type}
                      </td>

                      <td className="text-center font-mono">{o.quantity}</td>

                      <td className="text-center font-mono">
                        {o.executedPrice
                          ? `$${o.executedPrice.toFixed(2)}`
                          : 'Market'}
                      </td>

                      <td className="text-center text-muted/70">
                        {o.status}
                      </td>

                      <td className="px-6 py-4 text-right">
                        {['pending','queued'].includes(o.status) && (
                          <button
                            onClick={() => handleCancel(o._id)}
                            disabled={cancelling === o._id}
                            className="text-xs px-3 py-1 rounded border border-red-400/30 text-red-400 hover:bg-red-400/10">
                            Cancel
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