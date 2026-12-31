import { Navigate } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from '../auth/AuthContext';
import SoldOutBoard from './staff/SoldOutBoard';
import TableSessionsPanel from './staff/TableSessionsPanel';
import KitchenQueue from './staff/KitchenQueue';

/** Sends a signed-in user to the dashboard that belongs to their role. */
export function RoleHome() {
  const { staff } = useAuth();
  if (!staff) return <Navigate to="/login" replace />;
  return <Navigate to={HOME_BY_ROLE[staff.role]} replace />;
}

function Placeholder({ title, blurb, bullets }: { title: string; blurb: string; bullets: string[] }) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-neutral-400">{blurb}</p>
      </header>
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-6">
        <p className="text-sm text-neutral-400">This screen arrives in a later module.</p>
        <ul className="mt-3 space-y-1 text-sm text-neutral-300">
          {bullets.map((item) => (
            <li key={item}>• {item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ReceptionDashboard() {
  return (
    <div className="space-y-10">
      <SoldOutBoard
        title="Reception"
        blurb="Mark dishes sold out while service is running, and close table sessions when guests leave."
      />
      <TableSessionsPanel />
    </div>
  );
}

export function ChefDashboard() {
  return (
    <div className="space-y-10">
      <KitchenQueue />
      <SoldOutBoard
        title="Sold-out board"
        blurb="Flip anything you have run out of. Sold-out dishes disappear from the customer menu immediately."
      />
    </div>
  );
}

export function HelperDashboard() {
  return (
    <Placeholder
      title="Deliveries"
      blurb="Ready orders waiting to be carried to their table."
      bullets={['Ready tickets with table number', 'Confirm delivery, and collect cash if the order is unpaid']}
    />
  );
}
