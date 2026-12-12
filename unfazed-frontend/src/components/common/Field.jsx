import { forwardRef } from 'react';

const base =
  'w-full rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-mist-400 focus:border-moss-500 focus:outline-none';

/** Label + input/textarea + error text. Works with react-hook-form's register(). */
const Field = forwardRef(function Field({ label, error, hint, as = 'input', className = '', ...props }, ref) {
  const Tag = as;
  const id = props.id || props.name;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-pine-900">
          {label}
        </label>
      )}
      <Tag id={id} ref={ref} aria-invalid={Boolean(error)} className={`${base} ${error ? 'border-danger' : ''}`} {...props} />
      {hint && !error && <p className="mt-1 text-xs text-slate-soft">{hint}</p>}
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
});

export default Field;
