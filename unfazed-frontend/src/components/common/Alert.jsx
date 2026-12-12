const styles = {
  error: 'bg-danger-soft text-danger border-danger/30',
  success: 'bg-success-soft text-pine-800 border-moss-300',
  info: 'bg-mist-100 text-pine-800 border-mist-200',
};

export default function Alert({ type = 'info', children }) {
  if (!children) return null;
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${styles[type]}`}>
      {children}
    </div>
  );
}
