// client/src/pages/Login.jsx

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form.email, form.password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 sm:px-6 relative overflow-hidden
      bg-[#0B0E11]
      bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.06),transparent_40%)]
    ">

      {/* Background glow layers */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[500px] bg-primary/10 rounded-full blur-[120px]"></div>
      <div className="absolute bottom-[-100px] right-[-100px] w-[400px] h-[400px] bg-indigo-500/10 rounded-full blur-[120px]"></div>

      <div className="w-full max-w-[420px] relative z-10">

        {/* Logo */}
        <div className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Equi<span className="text-primary">Trade</span>
          </h1>
          <p className="text-muted/70 mt-3 text-sm">
            Trade smarter. Faster. Cleaner.
          </p>
        </div>

        {/* Card */}
        <div className="rounded-2xl p-8
          bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.015))]
          border border-white/10 backdrop-blur-xl
          shadow-[0_20px_60px_rgba(0,0,0,0.5)]
        ">

          <h2 className="text-lg font-semibold text-white mb-6 text-center">
            Sign in to your account
          </h2>

          {error && (
            <div className="mb-6 px-4 py-3 rounded-lg bg-red-400/10 border border-red-400/20 text-red-400 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Email */}
            <div>
              <label className="block text-xs text-muted/60 mb-2 ml-1">
                EMAIL
              </label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
                required
                className="w-full bg-[#0B0E11]/80 border border-white/10 rounded-lg px-4 py-3
                  text-white placeholder-muted/40
                  focus:outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary
                  transition-all duration-200"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs text-muted/60 mb-2 ml-1">
                PASSWORD
              </label>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={handleChange}
                placeholder="••••••••"
                required
                className="w-full bg-[#0B0E11]/80 border border-white/10 rounded-lg px-4 py-3
                  text-white placeholder-muted/40
                  focus:outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary
                  transition-all duration-200 tracking-wider"
              />
            </div>

            {/* Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg font-medium text-white
                bg-primary hover:bg-primary/90
                transition-all duration-200
                disabled:opacity-60 disabled:cursor-not-allowed
                flex items-center justify-center gap-2
                active:scale-[0.98]"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          {/* Footer */}
          <p className="text-center text-muted/70 text-sm mt-8">
            Don't have an account?{' '}
            <Link
              to="/register"
              className="text-primary hover:text-primary/80 transition font-medium"
            >
              Create one
            </Link>
          </p>
        </div>

        {/* Bottom hint */}
        <p className="text-center text-muted/50 text-xs mt-8">
          Demo account available after registration
        </p>
      </div>
    </div>
  );
}