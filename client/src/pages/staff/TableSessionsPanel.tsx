import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

type SessionTable = {
  id: string;
  number: string;
  seats: number;
  location: string | null;
  isActive: boolean;
  openSessions: number;
};

/**
 * Reception panel: which tables still have open customer sessions, and a
 * one-tap way to close them all when the guests leave. Closed sessions stop
 * working immediately — every phone that scanned that table must scan again.
 */
export default function TableSessionsPanel() {
  const [tables, setTables] = useState<SessionTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setTables(await api.listSessionTables());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the tables');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function closeSessions(table: SessionTable) {
    setBusyId(table.id);
    setError(null);
    try {
      await api.closeTableSessions(table.id);
      setTables((current) =>
        current.map((row) => (row.id === table.id ? { ...row, openSessions: 0 } : row)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not close the sessions');
    } finally {
      setBusyId(null);
    }
  }

  const openCount = tables.filter((table) => table.openSessions > 0).length;

  return (
    <section className="space-y-4">
      <header>
        <h2 className="text-xl font-semibold">Table sessions</h2>
        <p className="mt-1 text-sm text-neutral-400">
          Close a table when the guests leave. Every phone that scanned it stops working immediately.
        </p>
        {!loading && (
          <p className="mt-2 text-xs text-neutral-500">
            {openCount} table{openCount === 1 ? '' : 's'} with open sessions
          </p>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {loading && <Loading label="Loading tables…" />}

      {!loading && tables.length === 0 && !error && (
        <EmptyState title="No tables yet" hint="An admin can add tables from the admin area." />
      )}

      <ul className="space-y-2">
        {tables.map((table) => (
          <li
            key={table.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                Table {table.number}
                {!table.isActive && <span className="ml-2 text-xs text-neutral-500">(disabled)</span>}
              </p>
              <p className="text-xs text-neutral-500">
                {table.seats} seats{table.location ? ` · ${table.location}` : ''}
              </p>
            </div>

            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                table.openSessions > 0
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-neutral-700/40 text-neutral-400'
              }`}
            >
              {table.openSessions} open
            </span>

            <button
              type="button"
              disabled={busyId === table.id || table.openSessions === 0}
              onClick={() => void closeSessions(table)}
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-yellow-600 hover:text-yellow-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busyId === table.id ? 'Closing…' : 'Close sessions'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
