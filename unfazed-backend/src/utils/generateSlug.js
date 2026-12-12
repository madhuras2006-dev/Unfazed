// Reserved words that can never be a therapist slug because they collide with app routes.
const RESERVED_SLUGS = [
  'login', 'register', 'dashboard', 'api', 'share', 'admin', 'about', 'pricing',
  'book', 'portal', 'payment', 'static', 'assets', 'health', 'unfazed', 'help', 'support',
];

/** Turns any text into a URL-safe slug: "Dr. Asha Sharma" -> "dr-asha-sharma" */
function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}

function isValidSlug(slug) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 50;
}

function isReserved(slug) {
  return RESERVED_SLUGS.includes(slug);
}

/**
 * Generates a UNIQUE slug. `exists` is an async function (slug) => boolean,
 * which keeps this utility independent from the database layer.
 */
async function generateUniqueSlug(name, exists) {
  let base = slugify(name);
  if (base.length < 3) base = `therapist-${base}`.replace(/-+$/g, '');
  if (isReserved(base)) base = `${base}-therapist`;

  let candidate = base;
  let counter = 1;
  while (isReserved(candidate) || (await exists(candidate))) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  return candidate;
}

module.exports = { slugify, isValidSlug, isReserved, generateUniqueSlug, RESERVED_SLUGS };
