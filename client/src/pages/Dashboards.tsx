import { Navigate } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from '../auth/AuthContext';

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
    <Placeholder
      title="Reception"
      blurb="Orders grouped by table, waiting to be sent to the kitchen."
      bullets={['Paid orders appear here automatically', 'Send a table order to the chef with one click']}
    />
  );
}

export function ChefDashboard() {
  return (
    <Placeholder
      title="Kitchen queue"
      blurb="Only paid orders sent by reception reach this screen."
      bullets={['Tickets in the order they were sent', 'Mark a ticket as ready for the helper']}
    />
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
