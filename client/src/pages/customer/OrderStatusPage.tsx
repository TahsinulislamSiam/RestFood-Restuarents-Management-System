import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, type GuestOrder } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PAID: 'Paid — waiting for the kitchen',
  SENT_TO_KITCHEN: 'Being prepared',
  READY: 'Ready — on its way',
  DELIVERED: 'Delivered',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const STATUS_STYLE: Record<string, string> = {
  PENDING_PAYMENT: 'bg-cyan-500/15 text-cyan-300',
  PAID: 'bg-emerald-500/15 text-emerald-300',
  SENT_TO_KITCHEN: 'bg-sky-500/15 text-sky-300',
  READY: 'bg-emerald-500/15 text-emerald-300',
  DELIVERED: 'bg-emerald-500/15 text-emerald-300',
  COMPLETED: 'bg-neutral-700/40 text-neutral-300',
  CANCELLED: 'bg-red-500/15 text-red-300',
};

const PAYMENT_LABEL: Record<string, string> = {
  BKASH: 'bKash',
  NAGAD: 'Nagad',
  DBBL_CARD: 'DBBL card',
  CASH: 'Cash on Hand',
  ONLINE: 'Online payment',
};

function formatTime(value: string) {
  const date = new Date(value);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Status page: the table number and every order placed in THIS session only.
 * The server derives the session from the httpOnly cookie, so one phone can
 * never see another phone's orders — even at the same table.
 */
export default function OrderStatusPage() {
  const [tableNumber, setTableNumber] = useState<string | null>(null);
  const [orders, setOrders] = useState<GuestOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noSession, setNoSession] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNoSession(false);
    try {
      const data = await api.guestOrders();
      setTableNumber(data.tableNumber);
      setOrders(data.orders);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setNoSession(true);
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not load your orders.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (noSession) {
    return (
      <div className="grid min-h-screen place-items-center app-bg px-6 text-center text-neutral-100">
        <div className="max-w-sm">
          <h1 className="text-xl font-semibold">Scan the QR code on your table</h1>
          <p className="mt-2 text-sm text-neutral-400">
            Your table session is missing or has ended. Scan the QR code on your table to start a new one.
          </p>
          <Link to="/" className="mt-4 inline-block text-sm text-cyan-400 underline-offset-4 hover:underline">
            View the restaurant page
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg pb-16 text-neutral-100">
      <div className="mx-auto max-w-md px-4 pt-6 sm:px-6 md:max-w-3xl">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-cyan-400">Your table</p>
            <h1 className="text-2xl font-semibold">{tableNumber ? `Table ${tableNumber}` : 'Your orders'}</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
            >
              ← Home
            </Link>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
            >
              Refresh
            </button>
          </div>
        </header>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}
        {loading && orders.length === 0 && <Loading label="Loading your orders…" />}

        {!loading && !error && orders.length === 0 && (
          <div className="mt-6">
            <EmptyState
              title="No orders yet"
              hint="Add something from the menu and check out."
              action={
                <Link
                  to="/order"
                  className="inline-block rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400"
                >
                  Browse the menu
                </Link>
              }
            />
          </div>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {orders.map((order) => (
            <article key={order.id} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm text-neutral-400">#{order.code}</p>
                  <p className="text-xs text-neutral-500">Placed {formatTime(order.createdAt)}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    STATUS_STYLE[order.status] ?? 'bg-neutral-700/40 text-neutral-300'
                  }`}
                >
                  {STATUS_LABEL[order.status] ?? order.status}
                </span>
              </div>

              <ul className="mt-3 space-y-1.5 border-t border-neutral-800 pt-3 text-sm">
                {order.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="font-mono text-xs text-neutral-500">{item.quantity}×</span> {item.name}
                      {item.note && <span className="block text-xs text-neutral-500">Note: {item.note}</span>}
                    </span>
                    <span className="shrink-0 font-mono text-neutral-300">৳{item.lineTotal}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex items-center justify-between border-t border-neutral-800 pt-3">
                <span className="text-xs text-neutral-400">
                  {order.paymentMethod === 'CASH'
                    ? 'Cash on Hand'
                    : `Pay with ${PAYMENT_LABEL[order.paymentMethod ?? ''] ?? 'online payment'}`}
                  {order.paymentStatus ? ` · ${order.paymentStatus.toLowerCase()}` : ''}
                </span>
                <span className="font-mono font-semibold">৳{order.total}</span>
              </div>

              {order.status === 'PENDING_PAYMENT' && order.paymentMethod !== 'CASH' && (
                <Link
                  to={`/order/pay/${order.id}`}
                  className="mt-3 block w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-center text-sm font-semibold text-[#141110] transition hover:bg-cyan-400"
                >
                  Pay now · ৳{order.total}
                </Link>
              )}
            </article>
          ))}
        </div>

        <Link
          to="/order"
          className="mt-6 inline-block w-full rounded-xl border border-neutral-700 px-4 py-2.5 text-center text-sm font-medium text-neutral-200 transition hover:border-neutral-500"
        >
          Order more
        </Link>
      </div>
    </div>
  );
}
