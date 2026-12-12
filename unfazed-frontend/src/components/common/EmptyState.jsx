export default function EmptyState({ title, children, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-mist-400 bg-white px-6 py-12 text-center">
      <h3 className="font-display text-lg font-bold text-pine-900">{title}</h3>
      {children && <p className="mx-auto mt-2 max-w-md text-sm text-slate-soft">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
