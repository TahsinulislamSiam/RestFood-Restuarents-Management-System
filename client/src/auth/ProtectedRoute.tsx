import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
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
        <div className="rounded-xl border border-amber-900/60 bg-amber-950/40 p-6">
          <h1 className="text-lg font-semibold text-amber-200">Not available for your role</h1>
          <p className="mt-2 text-sm text-amber-200/80">
            You are signed in as <span className="font-mono">{staff.role}</span>, which cannot open this page.
          </p>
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
