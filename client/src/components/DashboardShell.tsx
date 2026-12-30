import { Link, NavLink, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';

type NavItem = { to: string; label: string };

const NAV_BY_ROLE: Record<string, NavItem[]> = {
  ADMIN: [
    { to: '/admin', label: 'Overview' },
    { to: '/admin/categories', label: 'Categories' },
    { to: '/admin/menu', label: 'Menu items' },
    { to: '/admin/restaurant', label: 'Restaurant info' },
    { to: '/admin/staff', label: 'Staff' },
    { to: '/admin/tables', label: 'Tables & QR' },
  ],
  RECEPTIONIST: [{ to: '/reception', label: 'Sold out board' }],
  CHEF: [{ to: '/kitchen', label: 'Sold out board' }],
  HELPER: [{ to: '/helper', label: 'Deliveries' }],
};

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin',
  RECEPTIONIST: 'Receptionist',
  CHEF: 'Chef',
  HELPER: 'Helper',
};

/** Shared layout for every role's dashboard: sidebar + top bar + content. */
export default function DashboardShell({ children }: { children: ReactNode }) {
  const { staff, logout } = useAuth();
  const navigate = useNavigate();
  const navItems = staff ? (NAV_BY_ROLE[staff.role] ?? []) : [];

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <header className="sticky top-0 z-10 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <Link to="/" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-yellow-500 text-sm font-bold text-neutral-950">
              RF
            </span>
            <span className="font-semibold tracking-tight">RestFood</span>
          </Link>

          <div className="flex items-center gap-4 text-sm">
            <div className="text-right">
              <div className="font-medium">{staff?.name}</div>
              <div className="text-xs uppercase tracking-wide text-yellow-400">
                {staff ? (ROLE_LABEL[staff.role] ?? staff.role) : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm font-medium text-neutral-300 transition hover:border-neutral-500 hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8 md:flex-row">
        <nav className="flex shrink-0 gap-2 md:w-52 md:flex-col">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.split('/').length <= 2}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-yellow-500/15 text-yellow-300'
                    : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
