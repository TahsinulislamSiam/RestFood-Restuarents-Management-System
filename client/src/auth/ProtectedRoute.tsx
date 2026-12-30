import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from './AuthContext';
import type { StaffRole } from '../lib/api';
import DashboardShell from '../components/DashboardShell';

/**
 * Route guard. The server also enforces every role on every request — this is
 * only here so the UI shows the right screens and never flashes the wrong data.
 */
export default function ProtectedRoute({ allow }: { allow?: StaffRole[] }) {
  const { staff, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-neutral-950 text-neutral-400">
        Checking your session…
      </div>
    );
  }

  if (!staff) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allow && !allow.includes(staff.role)) {
    return (
      <DashboardShell>
        <div className="rounded-xl border border-yellow-900/60 bg-yellow-950/40 p-6">
          <h1 className="text-lg font-semibold text-yellow-200">Not available for your role</h1>
          <p className="mt-2 text-sm text-yellow-200/80">
            You are signed in as <span className="font-mono">{staff.role}</span>, which cannot open this page.
          </p>
          <Link
            to={HOME_BY_ROLE[staff.role] ?? '/dashboard'}
            className="mt-4 inline-block rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400"
          >
            Go to my dashboard
          </Link>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell>
      <Outlet />
    </DashboardShell>
  );
}
