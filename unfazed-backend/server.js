require('dotenv').config();
const http = require('http');
const app = require('./src/app');
const { connectDB } = require('./src/config/db');

const PORT = process.env.PORT || 5000;

async function start() {
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is missing. Copy .env.example to .env and set it.');
    process.exit(1);
  }
  const { inMemory } = await connectDB();
  await require('./src/services/tierConfigService').ensureDefaultTiers();

  // A temporary database is empty on every start, so load the fictional demo data.
  if (inMemory) {
    const { seed } = require('./scripts/seed');
    await seed({ quiet: true });
    console.log('[seed] Demo data loaded. See README for demo logins.');
  }

  // Release time slots whose payment window has run out.
  const { expireHolds } = require('./src/services/paymentService');
  setInterval(() => expireHolds().catch((e) => console.error('[holds]', e.message)), 60 * 1000).unref();

  const server = http.createServer(app);
  require('./src/sockets/chatSocket').initChat(server); // real-time chat on the same port
  require('./src/services/notificationService').startWorker(); // sends due reminders
  server.listen(PORT, () => console.log(`Unfazed API running on http://localhost:${PORT}`));
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
