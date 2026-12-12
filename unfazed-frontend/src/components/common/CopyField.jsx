import { useState } from 'react';
import Button from './Button.jsx';

export default function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };
  return (
    <div>
      {label && <p className="mb-1.5 text-sm font-medium text-pine-900">{label}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly value={value} aria-label={label || 'Link'} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-mist-200 bg-mist-50 px-3 py-2 text-sm" />
        <Button variant="secondary" onClick={copy} type="button">{copied ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  );
}
