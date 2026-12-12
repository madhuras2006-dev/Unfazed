const mongoose = require('mongoose');

let memoryServer = null;

/**
 * Connects to MongoDB.
 * - If MONGO_URI is set (and USE_MEMORY_DB is not "true") we use that database.
 * - Otherwise we start a temporary in-memory MongoDB so the app still runs for demos.
 * Returns { inMemory } so the caller can decide to seed demo data.
 */
async function connectDB() {
  let uri = process.env.MONGO_URI;
  const wantMemory = !uri || process.env.USE_MEMORY_DB === 'true';

  if (wantMemory) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('unfazed');
    console.warn('[db] Using TEMPORARY in-memory MongoDB. Data resets on restart.');
  }

  await mongoose.connect(uri);
  console.log(`[db] Connected (${wantMemory ? 'in-memory' : 'MONGO_URI'})`);
  return { inMemory: wantMemory };
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}

module.exports = { connectDB, disconnectDB };
