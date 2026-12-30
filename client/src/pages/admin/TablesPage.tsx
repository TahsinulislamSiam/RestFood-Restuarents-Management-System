import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, downloadQr, fetchQrBlob, type TableRow } from '../../lib/api';

const EMPTY_FORM = { number: '', seats: 4, location: '' };

/** QR preview: the PNG comes from an authenticated endpoint, so it is fetched as a blob. */
function QrPreview({ table }: { table: TableRow }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;

    fetchQrBlob(table.id, 'png')
      .then((blob) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => setFailed(true));

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [table.id, table.qrImageUrl]);

  if (failed) return <div className="grid h-40 w-40 place-items-center rounded-lg bg-neutral-800 text-xs text-neutral-500">QR unavailable</div>;
  if (!src) return <div className="grid h-40 w-40 place-items-center rounded-lg bg-neutral-800 text-xs text-neutral-500">Loading…</div>;

  return <img src={src} alt={`QR code for table ${table.number}`} className="h-40 w-40 rounded-lg bg-white p-1" />;
}

export default function TablesPage() {
  const [tables, setTables] = useState<TableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrVersion, setQrVersion] = useState(0);

  async function load() {
    try {
      setTables(await api.listTables());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load tables');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const created = await api.createTable({
        number: form.number,
        seats: form.seats,
        location: form.location || undefined,
      });
      setTables((current) => [...current, created].sort((a, b) => a.number.localeCompare(b.number)));
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the table');
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(table: TableRow) {
    setError(null);
    setBusyId(table.id);
    try {
      const updated = await api.updateTable(table.id, { isActive: !table.isActive });
      setTables((current) => current.map((row) => (row.id === table.id ? updated : row)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the table');
    } finally {
      setBusyId(null);
    }
  }

  async function regenerate(table: TableRow) {
    const confirmed = window.confirm(
      `Regenerate the QR code for table ${table.number}?\n\nThe current printed code stops working immediately.`,
    );
    if (!confirmed) return;

    setError(null);
    setBusyId(table.id);
    try {
      const updated = await api.regenerateQr(table.id);
      setTables((current) => current.map((row) => (row.id === table.id ? updated : row)));
      setQrVersion((version) => version + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not regenerate the QR code');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(table: TableRow, format: 'png' | 'svg') {
    setError(null);
    try {
      await downloadQr(table.id, table.number, format);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not download the QR code');
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Tables & QR codes</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Each QR encodes a link with the table's random token — never its number or id. Regenerating invalidates the old code.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      <form onSubmit={handleCreate} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">Add a table</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Table number</span>
            <input
              required
              value={form.number}
              onChange={(event) => setForm({ ...form, number: event.target.value })}
              placeholder="T6"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Seats</span>
            <input
              required
              type="number"
              min={1}
              max={50}
              value={form.seats}
              onChange={(event) => setForm({ ...form, seats: Number(event.target.value) })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Location (optional)</span>
            <input
              value={form.location}
              onChange={(event) => setForm({ ...form, location: event.target.value })}
              placeholder="Terrace"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="mt-4 rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-60"
        >
          {creating ? 'Creating…' : 'Create table'}
        </button>
      </form>

      {loading && <p className="text-sm text-neutral-500">Loading tables…</p>}

      <div key={qrVersion} className="grid gap-6 md:grid-cols-2">
        {tables.map((table) => (
          <article
            key={table.id}
            className={`rounded-2xl border border-neutral-800 bg-neutral-900 p-5 ${table.isActive ? '' : 'opacity-60'}`}
          >
            <div className="flex gap-5">
              <QrPreview table={table} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">Table {table.number}</h3>
                    <p className="text-sm text-neutral-400">
                      {table.seats} seats{table.location ? ` · ${table.location}` : ''}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      table.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-neutral-700/40 text-neutral-400'
                    }`}
                  >
                    {table.isActive ? 'Active' : 'Disabled'}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownload(table, 'png')}
                    className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-yellow-500 hover:text-yellow-300"
                  >
                    Download PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(table, 'svg')}
                    className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-yellow-500 hover:text-yellow-300"
                  >
                    Download SVG (print)
                  </button>
                  <button
                    type="button"
                    disabled={busyId === table.id}
                    onClick={() => void regenerate(table)}
                    className="rounded-lg border border-yellow-800 px-3 py-1.5 text-xs font-medium text-yellow-300 transition hover:border-yellow-600 disabled:opacity-50"
                  >
                    Regenerate QR
                  </button>
                  <button
                    type="button"
                    disabled={busyId === table.id}
                    onClick={() => void toggleActive(table)}
                    className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500 disabled:opacity-50"
                  >
                    {table.isActive ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
