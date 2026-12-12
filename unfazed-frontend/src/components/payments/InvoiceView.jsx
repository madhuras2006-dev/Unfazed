import { formatPrice, publicInvoiceUrl } from '../../utils/format.js';
import { fmtDateTime } from '../../utils/time.js';
import Button from '../common/Button.jsx';

export default function InvoiceView({ payment, receiptToken, timezone }) {
  return (
    <div className="rounded-xl border border-mist-200 bg-white p-5 text-left">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-soft">Receipt</p>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between gap-4"><dt className="text-slate-soft">For</dt><dd className="text-right font-medium text-pine-900">{payment.description}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-slate-soft">Amount paid</dt><dd className="font-display text-lg font-bold text-pine-900">{formatPrice(payment.amountPaise)}</dd></div>
        {payment.paidAt && <div className="flex justify-between gap-4"><dt className="text-slate-soft">Paid on</dt><dd className="text-pine-900">{fmtDateTime(payment.paidAt, timezone)}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-slate-soft">Invoice</dt><dd className="text-pine-900">{payment.invoiceNumber || 'Preparing...'}</dd></div>
      </dl>
      {receiptToken && payment.invoiceNumber && (
        <a href={publicInvoiceUrl(payment.id, receiptToken)} target="_blank" rel="noreferrer"
          className="mt-4 inline-flex rounded-lg bg-pine-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-pine-700">Download invoice (PDF)</a>
      )}
      {!payment.invoiceNumber && <Button className="mt-4" variant="secondary" size="sm" onClick={() => window.location.reload()}>Refresh to get your invoice</Button>}
    </div>
  );
}
