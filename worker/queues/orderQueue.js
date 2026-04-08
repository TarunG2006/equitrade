// worker/queues/orderQueue.js
// ─────────────────────────────────────────────────────────────
// BullMQ Queue instance for the WORKER (consumer) side.
// The server enqueues jobs; this module gives the worker a
// handle to the same queue so the Worker processor can consume.
// ─────────────────────────────────────────────────────────────

const { Queue } = require('bullmq');

// ── Redis connection options ──────────────────────────────────
// Must match server/.env values exactly so both processes
// talk to the same Redis instance.
const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
};

// ── Queue instance ────────────────────────────────────────────
// 'order-processing' is the shared queue name.
// defaultJobOptions are conservative: 3 attempts, exponential
// backoff starting at 2 s — gives transient failures a chance
// to recover without hammering MongoDB/Redis.
const orderQueue = new Queue('order-processing', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,          // 2s → 4s → 8s
    },
    removeOnComplete: {
      age: 3600,            // keep completed jobs 1 h for auditing
      count: 500,           // cap at 500 entries
    },
    removeOnFail: {
      age: 86400,           // keep failed jobs 24 h for debugging
    },
  },
});

// ── Lifecycle logging ─────────────────────────────────────────
orderQueue.on('error', (err) => {
  console.error('[OrderQueue] Queue error:', err.message);
});

console.log('[OrderQueue] Worker-side queue handle ready → order-processing');

module.exports = orderQueue;