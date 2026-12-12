import { useState } from 'react';
import Button from '../common/Button.jsx';
import Logo from '../common/Logo.jsx';

function initials(name) {
  return name.replace(/^dr\.?\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

export default function Hero({ therapist }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: ignore */ }
  };

  return (
    <header className="bg-pine-900 text-white">
      <div className="mx-auto max-w-5xl px-4 pb-14 pt-6 sm:px-6">
        <div className="mb-12 flex items-center justify-between"><Logo light /></div>
        <div className="flex flex-col gap-8 sm:flex-row sm:items-end">
          {therapist.photoUrl ? (
            <img src={therapist.photoUrl} alt={`Portrait of ${therapist.name}`} className="h-32 w-32 rounded-2xl object-cover sm:h-40 sm:w-40" />
          ) : (
            <div aria-hidden="true" className="flex h-32 w-32 items-center justify-center rounded-2xl bg-marigold-400 font-display text-4xl font-bold text-pine-950 sm:h-40 sm:w-40">
              {initials(therapist.name)}
            </div>
          )}
          <div className="max-w-2xl">
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl">{therapist.name}</h1>
            {therapist.title && <p className="mt-2 text-lg text-marigold-300">{therapist.title}</p>}
            {therapist.tagline && <p className="mt-4 text-lg text-moss-300">{therapist.tagline}</p>}
            <p className="mt-4 text-sm text-moss-300">
              {[therapist.city, therapist.languages.length ? `Speaks ${therapist.languages.join(', ')}` : null].filter(Boolean).join(' - ')}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {therapist.services.length > 0 && <Button to={`/${therapist.slug}/book`} variant="accent">Book a session</Button>}
              <Button variant="secondary" onClick={copy}>{copied ? 'Link copied' : 'Copy page link'}</Button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
