const { Redis } = require('ioredis');

let redisClient = null;

const connectRedis = () => {
  redisClient = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    maxRetriesPerRequest: null, // required by BullMQ - must be null
    retryStrategy: (times) => {
      // exponential backoff - wait longer between each retry
      const delay = Math.min(times * 50, 2000);
      console.log(`⏳ Redis retry attempt ${times}, waiting ${delay}ms`);
      return delay;
    },
    reconnectOnError: (err) => {
      console.error(`❌ Redis error: ${err.message}`);
      return true; // always try to reconnect
    },
  });

  redisClient.on('connect', () => {
    console.log('✅ Redis connected successfully');
  });

  redisClient.on('error', (err) => {
    console.error(`❌ Redis client error: ${err.message}`);
  });

  redisClient.on('reconnecting', () => {
    console.warn('⚠️  Redis reconnecting...');
  });

  return redisClient;
};

const getRedisClient = () => {
  if (!redisClient) {
    throw new Error('Redis not initialized. Call connectRedis() first.');
  }
  return redisClient;
};

module.exports = { connectRedis, getRedisClient };