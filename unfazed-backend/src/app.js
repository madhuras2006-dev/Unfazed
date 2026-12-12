const express = require('express');
const cors = require('cors');
const Therapist = require('./models/Therapist');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind Render/Railway's proxy, so req.ip is the visitor's address

// Basic security headers for the API.
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  next();
});

app.use(cors({ origin: (process.env.FRONTEND_URL || 'http://localhost:5173').split(','), credentials: true }));
// Keep the exact bytes of webhook requests: Razorpay's signature is calculated over the raw body.
app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/payments/webhook')) req.rawBody = buf; } }));

app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok', time: new Date().toISOString() }));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/therapists', require('./routes/therapistRoutes'));
app.use('/api/scheduling', require('./routes/schedulingRoutes'));
app.use('/api/clients', require('./routes/clientRoutes'));
app.use('/api/portal', require('./routes/portalRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/notes', require('./routes/noteRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/subscription', require('./routes/subscriptionRoutes'));
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/leads', require('./routes/leadRoutes'));

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Social-share link: chat apps and social sites do not run JavaScript, so they cannot read
 * the React page's meta tags. This route returns real Open Graph tags, then sends people
 * on to the branded page.  Share  <API>/share/<slug>  when you want a rich link preview.
 */
app.get('/share/:slug', async (req, res) => {
  const t = await Therapist.findOne({ slug: req.params.slug.toLowerCase() });
  const front = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0];
  if (!t) return res.redirect(front);
  const url = `${front}/${t.slug}`;
  const title = `${t.name}${t.title ? ` - ${t.title}` : ''}`;
  const desc = t.tagline || (t.bio || '').slice(0, 160) || 'Book a session on Unfazed';
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)} | Unfazed</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="profile"><meta property="og:site_name" content="Unfazed">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">${t.photoUrl ? `<meta property="og:image" content="${esc(t.photoUrl)}">` : ''}
<meta name="twitter:card" content="summary"><meta http-equiv="refresh" content="0; url=${esc(url)}">
</head><body><a href="${esc(url)}">Continue to ${esc(t.name)}</a></body></html>`);
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
