import { useState } from 'react';
import api from '../../api/axiosInstance.js';
import Button from '../common/Button.jsx';
import Alert from '../common/Alert.jsx';
import { formatPrice } from '../../utils/format.js';
import { loadRazorpay } from '../../utils/razorpay.js';

/**
 * Takes the payment. `checkout` comes from the server (amount, order id, mode, public key id).
 * The browser never sees any secret, and the server re-verifies every result.
 *  - mode "razorpay": opens Razorpay's checkout window
 *  - mode "demo": a built-in practice gateway (no real money) that follows the same verify flow
 */
export default function CheckoutForm({ checkout, prefill, onPaid }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const verify = async (trio) => {
    const res = await api.post('/payments/verify', { paymentId: checkout.paymentId, ...trio });
    onPaid(res.data.payment);
  };

  const payDemo = async (outcome) => {
    setBusy(true); setError('');
    try {
      const res = await api.post('/payments/demo/pay', { orderId: checkout.orderId, outcome });
      if (outcome === 'failure') { setError('Demo: the card was declined. You can try again.'); return; }
      await verify({ razorpay_order_id: res.data.razorpay_order_id, razorpay_payment_id: res.data.razorpay_payment_id, razorpay_signature: res.data.razorpay_signature });
    } catch (e) { setError(e.userMessage); } finally { setBusy(false); }
  };

  const payRazorpay = async () => {
    setBusy(true); setError('');
    try {
      const Razorpay = await loadRazorpay();
      const rz = new Razorpay({
        key: checkout.keyId,
        order_id: checkout.orderId,
        amount: checkout.amountPaise,
        currency: checkout.currency,
        name: 'Unfazed',
        description: checkout.description,
        prefill,
        theme: { color: '#12312d' },
        handler: async (resp) => {
          try { await verify(resp); } catch (e) { setError(e.userMessage); } finally { setBusy(false); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rz.on('payment.failed', (r) => { setError(r.error?.description || 'The payment failed. Please try again.'); setBusy(false); });
      rz.open();
    } catch (e) { setError(e.message || e.userMessage); setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {checkout.mode === 'demo' && (
        <Alert type="info"><strong>Practice mode.</strong> No real money moves. This stands in for Razorpay until test keys are added.</Alert>
      )}
      <Alert type="error">{error}</Alert>
      <dl className="rounded-xl bg-mist-100 p-4">
        <div className="flex items-baseline justify-between"><dt className="text-sm text-slate-soft">{checkout.description}</dt><dd className="font-display text-2xl font-bold text-pine-900">{formatPrice(checkout.amountPaise)}</dd></div>
      </dl>
      {checkout.mode === 'demo' ? (
        <div className="flex flex-wrap gap-2">
          <Button size="lg" loading={busy} onClick={() => payDemo('success')}>Pay {formatPrice(checkout.amountPaise)} (demo)</Button>
          <Button size="lg" variant="secondary" disabled={busy} onClick={() => payDemo('failure')}>Simulate a declined card</Button>
        </div>
      ) : (
        <Button size="lg" loading={busy} onClick={payRazorpay}>Pay {formatPrice(checkout.amountPaise)}</Button>
      )}
    </div>
  );
}
