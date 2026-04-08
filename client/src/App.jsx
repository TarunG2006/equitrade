// client/src/App.jsx
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import Login     from './pages/Login';
import Register  from './pages/Register';
import Dashboard from './pages/Dashboard';
import Trade     from './pages/Trade';
import Portfolio from './pages/Portfolio';

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className='min-h-screen flex items-center justify-center bg-[#0B0E11]'>
        <div className='text-primary text-lg font-medium animate-pulse'>Loading...</div>
      </div>
    );
  }
  return user ? children : <Navigate to='/login' replace />;
}

function AppShell() {
  return (
    <SocketProvider>
      <Routes>
        <Route path='/login'         element={<Login />} />
        <Route path='/register'      element={<Register />} />
        <Route path='/dashboard'     element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route path='/trade/:symbol' element={<PrivateRoute><Trade /></PrivateRoute>} />
        <Route path='/portfolio'     element={<PrivateRoute><Portfolio /></PrivateRoute>} />
        <Route path='/'              element={<Navigate to='/dashboard' replace />} />
        <Route path='*'              element={<Navigate to='/dashboard' replace />} />
      </Routes>
    </SocketProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
