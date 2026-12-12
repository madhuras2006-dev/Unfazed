import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Logo from './Logo.jsx';
import UpgradeHost from './UpgradePrompt.jsx';
import { EntitlementProvider } from '../../context/EntitlementContext.jsx';

const links = [
  { to: '/dashboard', label: 'Overview', end: true },
  { to: '/dashboard/schedule', label: 'Schedule' },
  { to: '/dashboard/clients', label: 'Clients' },
  { to: '/dashboard/messages', label: 'Messages' },
  { to: '/dashboard/notes', label: 'Notes' },
  { to: '/dashboard/billing', label: 'Billing' },
  { to: '/dashboard/analytics', label: 'Analytics' },
  { to: '/dashboard/leads', label: 'Enquiries' },
  { to: '/dashboard/notifications', label: 'Notifications' },
  { to: '/dashboard/subscription', label: 'Plan' },
  { to: '/dashboard/profile', label: 'Profile & link' },
];

export default function DashboardLayout() {
  const { therapist, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Dashboard">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? 'bg-pine-700 text-white' : 'text-moss-300 hover:bg-pine-800 hover:text-white'}`
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <EntitlementProvider>
    <div className="min-h-screen lg:flex">
      <UpgradeHost />
      {/* Mobile top bar */}
      <div className="flex items-center justify-between bg-pine-900 px-4 py-3 lg:hidden">
        <Logo light />
        <button
          onClick={() => setOpen((o) => !o)}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-white hover:bg-pine-800"
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          Menu
        </button>
      </div>
      {open && (
        <div id="mobile-nav" className="bg-pine-900 px-4 pb-4 lg:hidden">
          {nav}
          <button onClick={handleLogout} className="mt-3 w-full rounded-lg px-3 py-2.5 text-left text-sm text-moss-300 hover:bg-pine-800">Log out</button>
        </div>
      )}

      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-pine-900 p-5 lg:flex">
        <div>
          <div className="mb-8"><Logo light /></div>
          {nav}
        </div>
        <div className="border-t border-pine-700 pt-4">
          <p className="truncate text-sm font-semibold text-white">{therapist?.name}</p>
          <p className="truncate text-xs text-moss-300">{therapist?.email}</p>
          <button onClick={handleLogout} className="mt-3 rounded-lg px-3 py-2 text-sm text-moss-300 hover:bg-pine-800 hover:text-white">Log out</button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-4xl"><Outlet /></div>
      </main>
    </div>
    </EntitlementProvider>
  );
}
