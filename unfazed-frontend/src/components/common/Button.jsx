import { Link } from 'react-router-dom';
import Loader from './Loader.jsx';

const variants = {
  primary: 'bg-pine-900 text-white hover:bg-pine-700',
  accent: 'bg-marigold-400 text-pine-950 hover:bg-marigold-500',
  secondary: 'bg-white text-pine-900 border border-mist-200 hover:bg-mist-100',
  ghost: 'text-pine-900 hover:bg-mist-100',
  danger: 'bg-danger text-white hover:opacity-90',
};
const sizes = { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5 text-sm', lg: 'px-6 py-3 text-base' };

export default function Button({ variant = 'primary', size = 'md', loading = false, to, className = '', children, ...props }) {
  const classes = `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`;
  if (to) return <Link to={to} className={classes} {...props}>{children}</Link>;
  return (
    <button className={classes} disabled={loading || props.disabled} {...props}>
      {loading && <Loader size={16} />}
      {children}
    </button>
  );
}
