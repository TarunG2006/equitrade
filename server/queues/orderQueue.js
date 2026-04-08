const { Queue } = require('bullmq');
const { getRedisClient } = require('../config/redis');

let orderQueue = null;

const getOrderQueue = () => {
  if (!orderQueue) {
    orderQueue = new Queue('order-processing', {
      connection: getRedisClient(),
      defaultJobOptions: {
        attempts: 3,               // retry failed jobs 3 times
        backoff: {
          type: 'exponential',
          delay: 1000,             // wait 1s, 2s, 4s between retries
        },
        removeOnComplete: 100,     // keep last 100 completed jobs in Redis
        removeOnFail: 500,         // keep last 500 failed jobs for debugging
      },
    });

    orderQueue.on('error', (err) => {
      console.error('❌ Order queue error:', err);
    });

    console.log('✅ Order queue initialized');
  }
  return orderQueue;
};

module.exports = { getOrderQueue };