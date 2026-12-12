import api from '../api/axiosInstance.js';

/** Fetches a protected PDF (needs the login header) and opens it in a new tab. */
export async function openTherapistInvoice(paymentId) {
  const res = await api.get(`/payments/${paymentId}/invoice`, { responseType: 'blob' });
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
