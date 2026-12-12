export default function Logo({ light = false }) {
  return (
    <span className="inline-flex items-center gap-2 font-display text-xl font-bold">
      <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill={light ? '#f2b84b' : '#12312d'} />
        <path d="M20 18v18a12 12 0 0 0 24 0V18" fill="none" stroke={light ? '#12312d' : '#f2b84b'} strokeWidth="7" strokeLinecap="round" />
      </svg>
      <span className={light ? 'text-white' : 'text-pine-900'}>Unfazed</span>
    </span>
  );
}
