// client/src/context/SocketContext.jsx
// ─────────────────────────────────────────────────────────────
// Provides a single Socket.io connection for the entire app.
// Connects only when user is logged in, disconnects on logout.
// ─────────────────────────────────────────────────────────────

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user }            = useAuth();
  const socketRef           = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) {
      // Not logged in — disconnect if socket exists
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
      return;
    }

    // ── Create socket connection ────────────────────────────────
    const socket = io(
      import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000',
      {
        transports:       ['websocket', 'polling'],
        reconnection:     true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 10,
      }
    );

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[Socket] Connected:', socket.id);
      setConnected(true);

      // Join personal user room for order/wallet updates
      socket.emit('join_user', user._id);

      // Request all current prices on connect
      socket.emit('request_all_prices');
    });

    socket.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      console.error('[Socket] Connection error:', err.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected }}>
      {children}
    </SocketContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}