// worker/worker.js
// ─────────────────────────────────────────────────────────────
// Entry point for the EquiTrade order processing worker.
// Runs as a SEPARATE process from the Express server.
//
// Boot sequence:
//   1. Load env vars
//   2. Connect to MongoDB (same replica set as server)
//   3. Verify Redis connection
//   4. Start BullMQ Worker (consume 'order-processing' queue)
//   5. Register graceful shutdown handlers
// ─────────────────────────────────────────────────────────────

require('dotenv').config({ path: '../server/.env' });

const { Worker, QueueEvents } = require('bullmq');
const mongoose = require('../server/node_modules/mongoose');
const processOrder            = require('./processors/orderProcessor');

// ── Redis connection config ───────────────────────────────────
const redisConnection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  maxRetriesPerRequest: null, // required by BullMQ
};

// ─────────────────────────────────────────────────────────────
// 1. CONNECT TO MONGODB
// ─────────────────────────────────────────────────────────────
async function connectMongo() {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    const { host, name } = mongoose.connection;
    console.log(`✅ Worker MongoDB Connected: ${host}`);
    console.log(`✅ Database: ${name}`);
  } catch (err) {
    console.error('❌ Worker MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

// ─────────────────────────────────────────────────────────────
// 2. START BULLMQ WORKER
// ─────────────────────────────────────────────────────────────
function startWorker() {
  const worker = new Worker(
    'order-processing',   // must match queue name exactly
    processOrder,         // processor function
    {
      connection:  redisConnection,
      concurrency: 5,     // process up to 5 jobs simultaneously
      limiter: {
        max:      10,     // max 10 jobs
        duration: 1000,   // per 1000ms — prevents Redis overload
      },
    }
  );

  // ── Worker lifecycle events ─────────────────────────────────
  worker.on('ready', () => {
    console.log('🚀 BullMQ Worker ready — listening on order-processing queue');
  });

  worker.on('active', (job) => {
    console.log(`[Worker] ▶ Job ${job.id} active | Order: ${job.data.orderId}`);
  });

  worker.on('completed', (job, result) => {
    console.log(
      `[Worker] ✅ Job ${job.id} completed | ` +
      `Status: ${result.status} | ` +
      `${result.symbol || ''} ${result.settledQty || ''} @ $${result.settledPrice || ''}`
    );
  });

  worker.on('failed', (job, err) => {
    console.error(
      `[Worker] ❌ Job ${job.id} failed (attempt ${job.attemptsMade}) | ` +
      `Order: ${job.data.orderId} | ` +
      `Error: ${err.message}`
    );
  });

  worker.on('error', (err) => {
    console.error('[Worker] Worker error:', err.message);
  });

  worker.on('stalled', (jobId) => {
    console.warn(`[Worker] ⚠ Job ${jobId} stalled — will be retried`);
  });

  // ── Queue-level events (independent listener) ───────────────
  // QueueEvents gives visibility into jobs across all workers
  const queueEvents = new QueueEvents('order-processing', {
    connection: redisConnection,
  });

  queueEvents.on('waiting', ({ jobId }) => {
    console.log(`[QueueEvents] Job ${jobId} waiting in queue`);
  });

  queueEvents.on('error', (err) => {
    console.error('[QueueEvents] Error:', err.message);
  });

  return worker;
}

// ─────────────────────────────────────────────────────────────
// 3. GRACEFUL SHUTDOWN
// Ensures in-flight jobs finish before process exits.
// ─────────────────────────────────────────────────────────────
function registerShutdownHandlers(worker) {
  async function shutdown(signal) {
    console.log(`\n[Worker] ${signal} received — shutting down gracefully...`);

    try {
      // Stop accepting new jobs, wait for active ones to finish
      await worker.close();
      console.log('[Worker] BullMQ worker closed');

      await mongoose.connection.close();
      console.log('[Worker] MongoDB connection closed');

      console.log('[Worker] Shutdown complete ✅');
      process.exit(0);
    } catch (err) {
      console.error('[Worker] Error during shutdown:', err.message);
      process.exit(1);
    }
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));   // Ctrl+C

  // Catch unhandled promise rejections — log but don't crash
  process.on('unhandledRejection', (reason) => {
    console.error('[Worker] Unhandled rejection:', reason);
  });

  process.on('uncaughtException', (err) => {
    console.error('[Worker] Uncaught exception:', err.message);
    shutdown('uncaughtException');
  });
}

// ─────────────────────────────────────────────────────────────
// 4. BOOT SEQUENCE
// ─────────────────────────────────────────────────────────────
async function boot() {
  console.log('═══════════════════════════════════════');
  console.log('   EquiTrade Order Processing Worker   ');
  console.log('═══════════════════════════════════════');

  await connectMongo();

  const worker = startWorker();
  registerShutdownHandlers(worker);

  console.log('═══════════════════════════════════════');
  console.log('   Worker fully operational ✅          ');
  console.log('═══════════════════════════════════════\n');
}

boot();