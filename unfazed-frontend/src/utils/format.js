/** Money is stored in paise; show it as rupees. */
export function formatPrice(paise) {
  const rupees = (paise || 0) / 100;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(rupees);
}

export const splitList = (text) =>
  String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function brandedLink(slug) {
  return `${window.location.origin}/${slug}`;
}

export function shareLink(slug) {
  const api = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
  return `${api.replace(/\/api\/?$/, '')}/share/${slug}`;
}

const API_BASE = () => import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

/** Direct link to a PDF the browser can open without a login header (payer receipt token or portal token). */
export const publicInvoiceUrl = (paymentId, receiptToken) => `${API_BASE()}/payments/public/${paymentId}/invoice?rt=${encodeURIComponent(receiptToken)}`;
export const portalInvoiceUrl = (portalToken, paymentId) => `${API_BASE()}/portal/${portalToken}/payments/${paymentId}/invoice`;

/** Socket.IO lives on the same server as the API (VITE_API_BASE_URL without the trailing /api). */
export const socketUrl = () => API_BASE().replace(/\/api\/?$/, '');

/** Turns a plan's limits/features data into readable lines. The plan's content is data; this only words it. */
export function describePlan(tier) {
  const lines = [];
  const cap = tier.limits?.maxActiveClients;
  lines.push(cap === null || cap === undefined ? 'Unlimited active clients' : `Up to ${cap} active clients`);
  const months = tier.limits?.analyticsHistoryMonths;
  if (months) lines.push(`${months} month${months === 1 ? '' : 's'} of analytics history`);
  if (tier.features?.noteTemplates) lines.push('SOAP and DAP note templates');
  if (tier.features?.advancedAnalytics) lines.push('Advanced analytics');
  if (tier.features?.leadDistribution) lines.push('New client enquiries from Unfazed');
  lines.push(`${(tier.platformFeeBps / 100).toString()}% platform fee on payments`);
  return lines;
}
