const { Server } = require('socket.io');
const { registerOrderBookHandlers } = require('../sockets/orderBookSocket');
const { registerPriceHandlers } = require('../sockets/priceSocket');
let io = null;

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout:  60000,
    pingInterval: 25000,
    transports: ['websocket', 'polling'],
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    socket.on('join-asset', (assetId) => {
      socket.join(`asset:${assetId}`);
      console.log(`📊 ${socket.id} joined room: asset:${assetId}`);
    });

    socket.on('leave-asset', (assetId) => {
      socket.leave(`asset:${assetId}`);
      console.log(`📊 ${socket.id} left room: asset:${assetId}`);
    });

    socket.on('join_user', (userId) => {
      socket.join(`user_${userId}`);
      console.log(`👤 ${socket.id} joined user room: user_${userId}`);
    });

    socket.on('disconnect', (reason) => {
      console.log(`🔌 Client disconnected: ${socket.id} — reason: ${reason}`);
    });
  });

  registerOrderBookHandlers(io);
  registerPriceHandlers(io);
  return io;
};

const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized. Call initSocket() first.');
  }
  return io;
};

module.exports = { initSocket, getIO };