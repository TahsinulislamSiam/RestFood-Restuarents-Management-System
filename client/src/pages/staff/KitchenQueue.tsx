import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type KitchenOrder } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

function timeLabel(value: string | null) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Kitchen queue: paid orders waiting to be prepared. Only orders that reached
 * SENT_TO_KITCHEN (i.e. they were paid) appear here — the chef marks a ticket
 * ready when the food is done.
 */
export default function KitchenQueue() {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      setOrders(await api.listKitchenOrders());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the kitchen queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function markReady(order: KitchenOrder) {
    setBusyId(order.id);
    setError(null);
    try {
      await api.markOrderReady(order.id);
      setOrders((current) => current.filter((row) => row.id !== order.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not mark the order ready');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Kitchen queue</h2>
          <p className="mt-1 text-sm text-neutral-400">
            Paid orders waiting to be cooked. Unpaid or cash-pending orders never appear here.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
        >
          Refresh
        </button>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {loading && orders.length === 0 && <Loading label="Loading the queue…" />}

      {!loading && !error && orders.length === 0 && (
        <EmptyState title="No tickets yet" hint="Paid orders appear here as soon as the customer pays." />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {orders.map((order) => (
          <article key={order.id} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-lg font-semibold text-cyan-300">#{order.code}</p>
                <p className="text-xs text-neutral-400">
                  Table {order.tableNumber ?? '—'} · in {timeLabel(order.sentToKitchenAt)}
                </p>
              </div>
              <span className="rounded-full bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-300">
                To cook
              </span>
            </div>

            <ul className="mt-3 space-y-1.5 border-t border-neutral-800 pt-3 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-start gap-2">
                  <span className="w-8 shrink-0 font-mono text-cyan-300">{item.quantity}×</span>
                  <span className="min-w-0 flex-1">
                    {item.name}
                    {item.note && <span className="block text-xs text-neutral-500">Note: {item.note}</span>}
                  </span>
                </li>
              ))}
            </ul>

            {order.note && (
              <p className="mt-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200">
                Order note: {order.note}
              </p>
            )}

            <button
              type="button"
              disabled={busyId === order.id}
              onClick={() => void markReady(order)}
              className="mt-4 w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busyId === order.id ? 'Saving…' : 'Mark ready'}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
