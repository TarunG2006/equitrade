// client/src/components/Navbar.jsx

import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate         = useNavigate();
  const location         = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path) => location.pathname === path;

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-[#0B0E11] border-b border-border h-14 flex items-center px-6">
      {/* Logo */}
      <Link to="/dashboard" className="text-xl font-bold text-white tracking-tight mr-8">
        Equi<span className="text-primary">Trade</span>
      </Link>

      {/* Nav links */}
      <div className="flex items-center gap-1 flex-1">
        <Link
          to="/dashboard"
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors duration-150 ${
            isActive('/dashboard')
              ? 'text-white bg-elevated'
              : 'text-muted hover:text-white hover:bg-elevated'
          }`}
        >
          Markets
        </Link>
        <Link
          to="/portfolio"
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors duration-150 ${
            isActive('/portfolio')
              ? 'text-white bg-elevated'
              : 'text-muted hover:text-white hover:bg-elevated'
          }`}
        >
          Portfolio
        </Link>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-4">
        <span className="text-sm text-muted">
          👤 <span className="text-white font-medium">{user?.username}</span>
        </span>
        <button
          onClick={handleLogout}
          className="text-sm text-muted hover:text-danger transition-colors duration-150"
        >
          Sign out
        </button>
      </div>
    </nav>
  );
}