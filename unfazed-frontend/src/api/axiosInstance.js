import axios from 'axios';

export const TOKEN_KEY = 'unfazed_token';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  timeout: 15000,
});

// Attach the JWT to every request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Turn server errors into a readable message and handle expired sessions.
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    const hadToken = Boolean(localStorage.getItem(TOKEN_KEY));
    if (status === 401 && hadToken) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('unfazed:logout'));
    }
    // A plan limit was hit: show the upgrade prompt from anywhere in the app.
    if (status === 403 && error.response?.data?.code === 'ENTITLEMENT_REQUIRED') {
      window.dispatchEvent(new CustomEvent('unfazed:upgrade', { detail: error.response.data.upgrade }));
    }
    error.userMessage =
      error.response?.data?.message ||
      (error.code === 'ERR_NETWORK' ? 'Cannot reach the server. Is the backend running?' : 'Something went wrong. Please try again.');
    return Promise.reject(error);
  }
);

export default api;
