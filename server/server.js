const http = require('http');
const app = require('./app');
const { connectRedis } = require('./config/redis');
const { initSocket } = require('./config/socket');
const connectDB = require('./config/db');

require('dotenv').config();

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    // 1. connect to MongoDB first
    await connectDB();

    // 2. connect to Redis
    connectRedis();

    // 3. create HTTP server from express app
    const httpServer = http.createServer(app);

    // 4. attach Socket.io to the HTTP server
    initSocket(httpServer);

    // 5. start listening
    httpServer.listen(PORT, () => {
      console.log(`🚀 EquiTrade server running on port ${PORT}`);
      console.log(`🌍 Environment: ${process.env.NODE_ENV}`);
      console.log(`📡 WebSocket server ready`);
    });

    // ── Graceful shutdown ──────────────────────────────────────────────────
    process.on('SIGTERM', async () => {
      console.log('⚠️  SIGTERM received. Shutting down gracefully...');
      httpServer.close(() => {
        console.log('✅ HTTP server closed');
        process.exit(0);
      });
    });

  } catch (error) {
    console.error(`❌ Server startup failed: ${error.message}`);
    process.exit(1);
  }
};

startServer();