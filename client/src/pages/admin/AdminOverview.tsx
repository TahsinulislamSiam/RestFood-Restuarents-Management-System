import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type StaffUser, type TableRow } from '../../lib/api';

export default function AdminOverview() {
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.listStaff(), api.listTables()])
      .then(([staffRows, tableRows]) => {
        setStaff(staffRows);
        setTables(tableRows);
      })
      .catch(() => setError('Could not load the overview. Try refreshing.'));
  }, []);

  const activeStaff = staff.filter((member) => member.isActive).length;
  const activeTables = tables.filter((table) => table.isActive).length;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Module 2: staff accounts, roles and table QR codes are live. Customer scanning arrives in Module 4.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          to="/admin/staff"
          className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5 transition hover:border-yellow-600"
        >
          <div className="text-xs uppercase tracking-wide text-neutral-500">Active staff</div>
          <div className="mt-2 text-3xl font-semibold">{activeStaff}</div>
          <div className="mt-1 text-xs text-neutral-500">{staff.length} accounts in total</div>
        </Link>

        <Link
          to="/admin/tables"
          className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5 transition hover:border-yellow-600"
        >
          <div className="text-xs uppercase tracking-wide text-neutral-500">Active tables</div>
          <div className="mt-2 text-3xl font-semibold">{activeTables}</div>
          <div className="mt-1 text-xs text-neutral-500">{tables.length} tables configured</div>
        </Link>

        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
          <div className="text-xs uppercase tracking-wide text-neutral-500">Printing QR codes</div>
          <p className="mt-2 text-sm text-neutral-400">
            Open <span className="text-neutral-200">Tables &amp; QR</span>, then download PNG or SVG. The SVG stays sharp
            when printed large.
          </p>
        </div>
      </div>
    </div>
  );
}
