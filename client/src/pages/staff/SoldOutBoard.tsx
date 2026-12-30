import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type StaffMenuItem } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

/**
 * Shared sold-out board for Reception and the Kitchen: every menu item with a
 * one-tap toggle. Marking an item sold out hides it as unavailable on the
 * public menu immediately.
 */
export default function SoldOutBoard({ title, blurb }: { title: string; blurb: string }) {
  const [items, setItems] = useState<StaffMenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [onlySoldOut, setOnlySoldOut] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.listStaffMenuItems());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the menu');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggle(item: StaffMenuItem) {
    const next = !item.isAvailable;
    setBusyId(item.id);
    setError(null);

    // Optimistic: flip instantly, roll back if the server refuses.
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isAvailable: next } : row)));

    try {
      await api.setItemAvailability(item.id, next);
    } catch (err) {
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isAvailable: item.isAvailable } : row)));
      setError(err instanceof ApiError ? err.message : 'Could not update availability');
    } finally {
      setBusyId(null);
    }
  }

  const groups = useMemo(() => {
    const text = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (onlySoldOut && item.isAvailable) return false;
      if (!text) return true;
      return item.name.toLowerCase().includes(text) || item.categoryName.toLowerCase().includes(text);
    });

    const map = new Map<string, StaffMenuItem[]>();
    for (const item of filtered) {
      const key = item.categoryName;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()];
  }, [items, query, onlySoldOut]);

  const soldOutCount = items.filter((item) => !item.isAvailable).length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-neutral-400">{blurb}</p>
        {!loading && (
          <p className="mt-2 text-xs text-neutral-500">
            {items.length} items · <span className={soldOutCount > 0 ? 'text-red-300' : ''}>{soldOutCount} sold out</span>
          </p>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search items…"
          aria-label="Search menu items"
          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-yellow-500"
        />
        <label className="flex items-center gap-2 text-sm text-neutral-400">
          <input
            type="checkbox"
            checked={onlySoldOut}
            onChange={(event) => setOnlySoldOut(event.target.checked)}
            className="h-4 w-4 accent-yellow-500"
          />
          Sold out only
        </label>
      </div>

      {loading && <Loading label="Loading the menu…" />}

      {!loading && groups.length === 0 && !error && (
        <EmptyState
          title={onlySoldOut ? 'Nothing is sold out 🎉' : 'No items found'}
          hint={onlySoldOut ? 'Every item is currently available.' : 'Try a different search.'}
        />
      )}

      <div className="space-y-6">
        {groups.map(([categoryName, groupItems]) => (
          <section key={categoryName}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-yellow-400">{categoryName}</h2>
            <ul className="mt-2 space-y-2">
              {groupItems.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3 ${
                    item.isAvailable ? '' : 'border-red-900/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="text-xs text-neutral-500">
                      ৳{item.price}
                      {item.isAvailable ? '' : ' · sold out'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void toggle(item)}
                    aria-pressed={!item.isAvailable}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                      item.isAvailable
                        ? 'border-neutral-700 text-neutral-300 hover:border-red-700 hover:text-red-300'
                        : 'border-emerald-800 text-emerald-300 hover:border-emerald-600'
                    }`}
                  >
                    {busyId === item.id ? 'Saving…' : item.isAvailable ? 'Mark sold out' : 'Mark available'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
