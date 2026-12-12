let loading = null;

/** Loads Razorpay's checkout script once. Only used when the server reports mode "razorpay". */
export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve(window.Razorpay);
      s.onerror = () => { loading = null; reject(new Error('Could not load the payment window. Check your connection.')); };
      document.body.appendChild(s);
    });
  }
  return loading;
}
