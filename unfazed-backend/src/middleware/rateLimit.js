/**
 * Small in-memory rate limiter (fixed window), keyed by client IP (+ optional extra key such as the email).
 * Good for a single server. For several servers, swap the Map for Redis. Switched off under NODE_ENV=test
 * unless options.force is set, so ordinary tests are not throttled.
 */
function rateLimit({ windowMs, max, key = () => '', message = 'Too many attempts. Please wait a few minutes and try again', force = false }) {
  const hits = new Map();
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, windowMs);
  sweep.unref();

  return function limiter(req, res, next) {
    if (process.env.NODE_ENV === 'test' && !force) return next();
    const id = `${req.ip}|${key(req)}`;
    const now = Date.now();
    let entry = hits.get(id);
    if (!entry || entry.reset <= now) { entry = { count: 0, reset: now + windowMs }; hits.set(id, entry); }
    entry.count += 1;
    res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ success: false, message });
    }
    return next();
  };
}

module.exports = { rateLimit };
