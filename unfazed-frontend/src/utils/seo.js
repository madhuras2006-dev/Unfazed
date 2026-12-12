/** Sets <title> and Open Graph tags. Social crawlers that skip JavaScript use the backend /share/:slug link instead. */
export function setPageMeta({ title, description, image, url }) {
  document.title = title;
  const set = (attr, key, value) => {
    if (!value) return;
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  };
  set('name', 'description', description);
  set('property', 'og:title', title);
  set('property', 'og:description', description);
  set('property', 'og:image', image);
  set('property', 'og:url', url);
  set('property', 'og:type', 'profile');
}
