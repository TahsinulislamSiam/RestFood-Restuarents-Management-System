import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, type GuestOrder } from '../../lib/api';
import { ErrorBanner, Loading } from '../../components/States';
import { useToast } from '../../components/Toast';

const METHOD_LABEL: Record<string, string> = {
  BKASH: 'bKash',
  NAGAD: 'Nagad',
  DBBL_CARD: 'DBBL card',
  ONLINE: 'Online payment',
  CASH: 'Cash on Hand',
};

const METHOD_HINT: Record<string, string> = {
  BKASH: 'You will be sent to bKash to confirm the payment from your bKash balance.',
  NAGAD: 'You will be sent to Nagad to confirm the payment from your Nagad balance.',
  DBBL_CARD: 'Enter your DBBL card details to approve the payment.',
  ONLINE: 'Confirm the online payment to send your order to the kitchen.',
};

/**
 * Payment screen for a mobile-banking / card order.
 *
 * The order is already created as PENDING_PAYMENT. Approving here (demo
 * gateway) moves it to PAID, which is what lets the kitchen see it.
 */
export default function PayPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noSession, setNoSession] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNoSession(false);
    try {
      const data = await api.guestOrders();
      const found = data.orders.find((row) => row.id === orderId) ?? null;
      setOrder(found);
      if (!found) setError('This order could not be found.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setNoSession(true);
      else setError(err instanceof ApiError ? err.message : 'Could not load the order.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pay() {
    if (!order || paying) return;
    setPaying(true);
    setError(null);
    try {
      await api.payGuestOrder(order.id);
      toast.show(`Payment confirmed — order #${order.code} is on its way to the kitchen`, 'success');
      navigate('/order/status', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment could not be completed. Please try again.');
    } finally {
      setPaying(false);
    }
  }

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
      <div className="mx-auto max-w-md px-4 pt-8 sm:px-6 md:max-w-xl">
        <p className="text-xs uppercase tracking-widest text-cyan-400">Payment</p>
        <h1 className="mt-1 text-2xl font-semibold">
          {order ? `${METHOD_LABEL[order.paymentMethod ?? ''] ?? 'Online payment'}` : 'Pay for your order'}
        </h1>

        {loading && <Loading label="Loading the order…" />}
        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {order && !loading && (
          <>
            <div className="mt-5 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-neutral-400">Order</span>
                <span className="font-mono">#{order.code}</span>
              </div>
              <ul className="mt-3 space-y-1 border-t border-neutral-800 pt-3 text-sm">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-mono text-xs text-neutral-500">{item.quantity}×</span> {item.name}
                    </span>
                    <span className="font-mono text-neutral-300">৳{item.lineTotal}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between border-t border-neutral-800 pt-3">
                <span className="text-sm text-neutral-400">Amount to pay</span>
                <span className="font-mono text-xl font-semibold">৳{order.total}</span>
              </div>
            </div>

            {order.status === 'PENDING_PAYMENT' ? (
              <>
                <p className="mt-4 text-sm text-neutral-400">{METHOD_HINT[order.paymentMethod ?? ''] ?? METHOD_HINT.ONLINE}</p>
                <button
                  type="button"
                  onClick={() => void pay()}
                  disabled={paying}
                  className="mt-4 w-full rounded-xl bg-cyan-500 px-4 py-3 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {paying ? 'Processing payment…' : `Pay ৳${order.total} with ${METHOD_LABEL[order.paymentMethod ?? ''] ?? 'online'}`}
                </button>
                <p className="mt-2 text-center text-xs text-neutral-500">
                  Demo gateway — a real bKash / Nagad / DBBL integration replaces this step.
                </p>
                <Link
                  to="/order/status"
                  className="mt-4 inline-block w-full rounded-xl border border-neutral-700 px-4 py-2.5 text-center text-sm font-medium text-neutral-200 transition hover:border-neutral-500"
                >
                  Pay later
                </Link>
              </>
            ) : (
              <>
                <p className="mt-4 rounded-xl border border-emerald-900/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
                  This order is already {order.status === 'PAID' || order.paidAt ? 'paid' : order.status.toLowerCase()} —
                  no payment is needed.
                </p>
                <Link
                  to="/order/status"
                  className="mt-4 inline-block w-full rounded-xl bg-cyan-500 px-4 py-3 text-center text-sm font-semibold text-[#141110] transition hover:bg-cyan-400"
                >
                  View my orders
                </Link>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
