import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import ProtectedRoute from './auth/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import { ChefDashboard, HelperDashboard, ReceptionDashboard, RoleHome } from './pages/Dashboards';
import AdminOverview from './pages/admin/AdminOverview';
import CategoriesPage from './pages/admin/CategoriesPage';
import MenuItemsPage from './pages/admin/MenuItemsPage';
import RestaurantPage from './pages/admin/RestaurantPage';
import StaffPage from './pages/admin/StaffPage';
import TablesPage from './pages/admin/TablesPage';
import PublicHome from './pages/public/PublicHome';
import ScanPage from './pages/customer/ScanPage';
import OrderPage from './pages/customer/OrderPage';
import OrderStatusPage from './pages/customer/OrderStatusPage';
import PayPage from './pages/customer/PayPage';
import TreeBackdrop from './components/TreeBackdrop';
import ButtonDraw from './components/ButtonDraw';
import { ToastProvider } from './components/Toast';

function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center app-bg px-6 text-center text-neutral-300">
      <div>
        <p className="text-sm uppercase tracking-widest text-cyan-400">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">Page not found</h1>
        <Link to="/" className="mt-4 inline-block text-sm text-cyan-400 underline-offset-4 hover:underline">
          Go back
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <TreeBackdrop />
          <ButtonDraw />
          <Routes>
          {/* Public restaurant page: info + menu browsing (no auth). */}
          <Route path="/" element={<PublicHome />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Customer: QR scan creates a private table session (cookie based). */}
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/order" element={<OrderPage />} />
          <Route path="/order/status" element={<OrderStatusPage />} />
          <Route path="/order/pay/:orderId" element={<PayPage />} />

          {/* Signed-in staff: send them to the dashboard for their role. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<RoleHome />} />
          </Route>

          <Route element={<ProtectedRoute allow={['ADMIN']} />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/categories" element={<CategoriesPage />} />
            <Route path="/admin/menu" element={<MenuItemsPage />} />
            <Route path="/admin/restaurant" element={<RestaurantPage />} />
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
      </ToastProvider>
    </BrowserRouter>
  );
}
