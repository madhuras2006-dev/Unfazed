import { Link } from 'react-router-dom';
import Logo from '../../components/common/Logo.jsx';

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-pine-900 p-12 lg:flex">
        <Link to="/" aria-label="Unfazed home"><Logo light /></Link>
        <p className="max-w-md font-display text-3xl font-bold leading-snug text-white">One link for bookings, intake, payments and notes.</p>
        <p className="text-sm text-moss-300">Built for therapists in India.</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 inline-block lg:hidden" aria-label="Unfazed home"><Logo /></Link>
          <h1 className="font-display text-3xl font-bold text-pine-900">{title}</h1>
          <p className="mt-2 text-slate-soft">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-sm text-slate-soft">{footer}</p>
        </div>
      </div>
    </div>
  );
}
