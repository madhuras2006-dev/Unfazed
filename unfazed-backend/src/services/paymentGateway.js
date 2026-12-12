const crypto = require('crypto');
const { getRazorpayClient } = require('../config/razorpay');

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Gateway interface (all drivers implement the same methods):
 *   mode, publicConfig(), createOrder(), verifyPaymentSignature(), verifyWebhookSignature(), refund()
 * The rest of the app only talks to this interface, so Razorpay can be swapped or stubbed.
 */
class RazorpayDriver {
  constructor({ keyId, keySecret, webhookSecret, client }) {
    this.mode = 'razorpay';
    this.keyId = keyId;
    this.keySecret = keySecret;
    this.webhookSecret = webhookSecret;
    this.client = client;
  }

  publicConfig() { return { mode: 'razorpay', keyId: this.keyId, currency: 'INR' }; } // never includes the secret

  async createOrder({ amountPaise, receipt, notes }) {
    const order = await this.client.orders.create({ amount: amountPaise, currency: 'INR', receipt, notes });
    return { id: order.id, amount: order.amount, currency: order.currency };
  }

  // Razorpay's documented check: HMAC_SHA256(order_id + "|" + payment_id, key_secret)
  verifyPaymentSignature({ orderId, paymentId, signature }) {
    if (!orderId || !paymentId || !signature) return false;
    return safeEqual(hmac(this.keySecret, `${orderId}|${paymentId}`), signature);
  }

  // Webhooks: HMAC_SHA256(raw request body, webhook secret) in the X-Razorpay-Signature header.
  verifyWebhookSignature(rawBody, signature) {
    if (!this.webhookSecret || !rawBody || !signature) return false;
    return safeEqual(hmac(this.webhookSecret, rawBody), signature);
  }

  async refund({ paymentId, amountPaise }) {
    const r = await this.client.payments.refund(paymentId, { amount: amountPaise });
    return { id: r.id };
  }
}

/** Local stand-in used when no Razorpay keys exist. Same signing rules, so the same code paths run. */
class DemoDriver {
  constructor(secret) {
    this.mode = 'demo';
    this.secret = secret;
  }

  publicConfig() { return { mode: 'demo', keyId: null, currency: 'INR' }; }

  async createOrder({ amountPaise }) {
    return { id: `order_demo_${crypto.randomBytes(9).toString('hex')}`, amount: amountPaise, currency: 'INR' };
  }

  verifyPaymentSignature({ orderId, paymentId, signature }) {
    if (!orderId || !paymentId || !signature) return false;
    return safeEqual(hmac(this.secret, `${orderId}|${paymentId}`), signature);
  }

  verifyWebhookSignature(rawBody, signature) {
    if (!rawBody || !signature) return false;
    return safeEqual(hmac(this.secret, rawBody), signature);
  }

  async refund() { return { id: `rfnd_demo_${crypto.randomBytes(6).toString('hex')}` }; }

  // --- demo-only helpers: they play the part of Razorpay's servers ---
  signPayment(orderId, paymentId) { return hmac(this.secret, `${orderId}|${paymentId}`); }
  signWebhook(rawBody) { return hmac(this.secret, rawBody); }
  newPaymentId() { return `pay_demo_${crypto.randomBytes(9).toString('hex')}`; }
}

/** Picks the driver from environment variables. Returns null when payments are switched off. */
function getGateway() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (keyId && keySecret) {
    return new RazorpayDriver({ keyId, keySecret, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET, client: getRazorpayClient() });
  }
  // No keys: demo mode, except on a production server unless explicitly allowed.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_PAYMENTS !== 'true') return null;
  return new DemoDriver(process.env.DEMO_GATEWAY_SECRET || 'unfazed-demo-gateway-secret');
}

module.exports = { getGateway, RazorpayDriver, DemoDriver, hmac };
