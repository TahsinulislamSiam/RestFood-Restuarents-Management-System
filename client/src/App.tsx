import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import ProtectedRoute from './auth/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import { ChefDashboard, HelperDashboard, ReceptionDashboard, RoleHome } from './pages/Dashboards';
import AdminOverview from './pages/admin/AdminOverview';
import StaffPage from './pages/admin/StaffPage';
import TablesPage from './pages/admin/TablesPage';

function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-neutral-950 px-6 text-center text-neutral-300">
      <div>
        <p className="text-sm uppercase tracking-widest text-amber-400">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">Page not found</h1>
        <Link to="/" className="mt-4 inline-block text-sm text-amber-400 underline-offset-4 hover:underline">
          Go back
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Any signed-in staff member: "/" forwards to their own dashboard. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<RoleHome />} />
          </Route>

          <Route element={<ProtectedRoute allow={['ADMIN']} />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/staff" element={<StaffPage />} />
            <Route path="/admin/tables" element={<TablesPage />} />
          </Route>

          <Route element={<ProtectedRoute allow={['RECEPTIONIST']} />}>
            <Route path="/reception" element={<ReceptionDashboard />} />
          </Route>

          <Route element={<ProtectedRoute allow={['CHEF']} />}>
            <Route path="/kitchen" element={<ChefDashboard />} />
          </Route>

          <Route element={<ProtectedRoute allow={['HELPER']} />}>
            <Route path="/helper" element={<HelperDashboard />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
