// client/src/pages/Dashboard.jsx

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import api from '../services/api';

// ── Sparkline using canvas ────────────────────────────────────
function Sparkline({ data = [], positive }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;
    const ctx    = canvas.getContext('2d');
    const w      = canvas.width;
    const h      = canvas.height;
    const min    = Math.min(...data);
    const max    = Math.max(...data);
    const range  = max - min || 1;

    ctx.clearRect(0, 0, w, h);

    const gradient = ctx.createLinearGradient(0, 0, w, 0);
    gradient.addColorStop(0, positive ? '#00C805' : '#FF5000');
    gradient.addColorStop(1, positive ? '#00C805' : '#FF5000');

    ctx.beginPath();
    ctx.strokeStyle = positive ? '#00C805' : '#FF5000';
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';

    data.forEach((val, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((val - min) / range) * h * 0.8 - h * 0.1;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });

    ctx.stroke();
  }, [data, positive]);

  return <canvas ref={canvasRef} width={80} height={32} className="opacity-80" />;
}

// ── Asset card ────────────────────────────────────────────────
function AssetCard({ asset, onClick }) {
  const [price,    setPrice]    = useState(asset.currentPrice);
  const [change,   setChange]   = useState(asset.change24h || 0);
  const [flash,    setFlash]    = useState('');
  const prevPrice               = useRef(asset.currentPrice);

  // Accept live price updates via prop
  useEffect(() => {
    if (asset.currentPrice !== prevPrice.current) {
      const up = asset.currentPrice > prevPrice.current;
      setFlash(up ? 'up' : 'down');
      setTimeout(() => setFlash(''), 600);
      prevPrice.current = asset.currentPrice;
    }
    setPrice(asset.currentPrice);
    setChange(asset.change24h || 0);
  }, [asset.currentPrice, asset.change24h]);

  const positive   = change >= 0;
  const priceHistory = (asset.priceHistory || []).slice(-20).map((p) => p.price);

  return (
    <div
      onClick={onClick}
      className={`card cursor-pointer hover:border-primary/50 hover:bg-elevated
                  transition-all duration-200 animate-fade-in
                  ${flash === 'up'   ? 'border-success/40 bg-success/5'  : ''}
                  ${flash === 'down' ? 'border-danger/40  bg-danger/5'   : ''}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-white font-bold text-lg">{asset.symbol}</span>
            <span className={`text-xs font-medium px-1.5 py-0.5 rounded
              ${positive ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'}`}>
              {positive ? '▲' : '▼'} {Math.abs(change).toFixed(2)}%
            </span>
          </div>
          <div className="text-muted text-xs mt-0.5 truncate max-w-[140px]">
            {asset.name}
          </div>
        </div>
        <Sparkline data={priceHistory} positive={positive} />
      </div>

      {/* Price */}
      <div className={`text-2xl font-mono font-semibold
        ${flash === 'up' ? 'text-success' : flash === 'down' ? 'text-danger' : 'text-white'}`}>
        ${price >= 1000
          ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          : price.toFixed(2)}
      </div>

      {/* 24h stats */}
      <div className="flex items-center gap-3 mt-2 text-xs text-muted">
        <span>H: <span className="text-white">${(asset.high24h || price).toFixed(2)}</span></span>
        <span>L: <span className="text-white">${(asset.low24h  || price).toFixed(2)}</span></span>
      </div>
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────
export default function Dashboard() {
  const { user }                  = useAuth();
  const navigate                  = useNavigate();
  const [assets,   setAssets]     = useState([]);
  const [loading,  setLoading]    = useState(true);
  const [error,    setError]      = useState('');
  const socketRef                 = useRef(null);

  // ── Fetch assets on mount ───────────────────────────────────
  useEffect(() => {
    const fetchAssets = async () => {
      try {
        const res = await api.get('/assets');
        setAssets(res.data.data.assets || []);
      } catch (err) {
        setError('Failed to load assets. Please refresh.');
      } finally {
        setLoading(false);
      }
    };
    fetchAssets();
  }, []);

  // ── Socket.io — live price updates ─────────────────────────
  useEffect(() => {
    if (!user) return;

    const socket = io(
      import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000',
      { transports: ['websocket', 'polling'] }
    );

    socketRef.current = socket;

    socket.on('connect', () => {
      // Join all asset rooms
      ['AAPL','TSLA','GOOGL','MSFT','AMZN','BTC','ETH','SOL'].forEach((sym) => {
        socket.emit('join-asset', sym);
      });
      socket.emit('request_all_prices');
    });

    // Live price ticker updates
    socket.on('all_prices', ({ assets: livePrices }) => {
      setAssets((prev) =>
        prev.map((a) => {
          const live = livePrices.find((l) => l.symbol === a.symbol);
          return live ? { ...a, currentPrice: live.price, change24h: live.change24h } : a;
        })
      );
    });

    socket.on('price_update', (data) => {
      setAssets((prev) =>
        prev.map((a) =>
          a.symbol === data.symbol
            ? { ...a, currentPrice: data.price, change24h: data.change24h }
            : a
        )
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [user]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex items-center justify-center">
        <div className="text-primary animate-pulse text-lg">Loading markets...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E11]">
      <Navbar />

      {/* Page content — offset for fixed navbar */}
      <div className="pt-14 px-6 py-6 max-w-7xl mx-auto">

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">Markets</h1>
          <p className="text-muted text-sm mt-1">
            Live prices · Updates every 5s
          </p>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Asset grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {assets.map((asset) => (
            <AssetCard
              key={asset._id || asset.symbol}
              asset={asset}
              onClick={() => navigate(`/trade/${asset.symbol}`)}
            />
          ))}
        </div>

        {assets.length === 0 && !loading && (
          <div className="text-center text-muted mt-20">
            No assets found.{' '}
            <button
              onClick={() => api.post('/assets/admin/seed')}
              className="text-primary hover:underline"
            >
              Seed assets
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
