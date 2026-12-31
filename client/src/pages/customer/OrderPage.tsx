import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, type GuestSessionInfo, type PublicCategory } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';
import { useToast } from '../../components/Toast';

type CartLine = { quantity: number; note: string };

/** Same integer-cent arithmetic the server uses — for display totals only. */
function toCents(value: string): number {
  const parts = value.split('.');
  const whole = parts[0] ?? '0';
  const fraction = parts[1] ?? '';
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

function money(cents: number): string {
  return `৳${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/**
 * Customer menu + cart. Mobile-first: everything a guest needs to order from
 * their table. Prices shown here are only a preview — the server recalculates
 * every line from the database when the order is submitted.
 */
export default function OrderPage() {
  const navigate = useNavigate();

  const [session, setSession] = useState<GuestSessionInfo | null>(null);
  const [menu, setMenu] = useState<PublicCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noSession, setNoSession] = useState(false);

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'BKASH' | 'NAGAD' | 'DBBL_CARD' | 'CASH'>('BKASH');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [startingDemo, setStartingDemo] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  /** Demo helper: open a session at the first table without needing a QR scan. */
  async function startDemoSession() {
    setStartingDemo(true);
    setDemoError(null);
    try {
      await api.demoGuestSession();
      await load();
    } catch (err) {
      setDemoError(
        err instanceof ApiError && err.status === 404
          ? 'Demo sessions are disabled on this server. Scan the QR code on your table instead.'
          : err instanceof ApiError
            ? err.message
            : 'Could not open a demo table session.',
      );
    } finally {
      setStartingDemo(false);
    }
  }

  // One key per checkout attempt: a retry or double click reuses it, so the
  // server returns the same order instead of creating a second one.
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNoSession(false);
    try {
      const [sessionInfo, categories] = await Promise.all([api.guestSession(), api.publicMenu()]);
      setSession(sessionInfo);
      setMenu(categories);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setNoSession(true);
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not load the menu. Check your connection.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const itemById = useMemo(() => {
    const map = new Map<string, PublicCategory['items'][number]>()
    for (const category of menu) for (const item of category.items) map.set(item.id, item);
    return map;
  }, [menu]);

  const lines = useMemo(() => {
    return Object.entries(cart)
      .map(([id, line]) => {
        const item = itemById.get(id);
        return item ? { item, quantity: line.quantity, note: line.note } : null;
      })
      .filter((entry): entry is { item: PublicCategory['items'][number]; quantity: number; note: string } => entry !== null);
  }, [cart, itemById]);

  const totalCents = useMemo(
    () => lines.reduce((sum, line) => sum + toCents(line.item.price) * line.quantity, 0),
    [lines],
  );
  const itemCount = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);

  function setQuantity(itemId: string, quantity: number) {
    setCheckoutError(null);
    setCart((current) => {
      const next = { ...current };
      if (quantity <= 0) delete next[itemId];
      else next[itemId] = { quantity: Math.min(quantity, 50), note: current[itemId]?.note ?? '' };
      return next;
    });
  }

  function setNote(itemId: string, note: string) {
    setCart((current) => {
      const line = current[itemId];
      if (!line) return current;
      return { ...current, [itemId]: { ...line, note: note.slice(0, 200) } };
    });
  }

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return menu
      .filter((category) => activeCategory === 'all' || category.id === activeCategory)
      .map((category) => ({
        ...category,
        items: category.items.filter((item) => {
          if (!query) return true;
          return (
            item.name.toLowerCase().includes(query) ||
            (item.description ?? '').toLowerCase().includes(query)
          );
        }),
      }))
      .filter((category) => category.items.length > 0);
  }, [menu, search, activeCategory]);

  const toast = useToast();

  async function placeOrder() {
    if (!session || lines.length === 0 || placing) return;
    setPlacing(true);
    setCheckoutError(null);

    try {
      const order = await api.createGuestOrder({
        items: lines.map((line) => ({
          menuItemId: line.item.id,
          quantity: line.quantity,
          note: line.note.trim() || undefined,
        })),
        paymentMethod,
        note: orderNote.trim() || undefined,
        idempotencyKey: idempotencyKey.current,
      });

      // Success: a fresh key for the next order. Cash goes straight to the
      // status page; the online methods open the payment screen first.
      idempotencyKey.current = crypto.randomUUID();
      setCart({});
      setOrderNote('');
      setCheckoutOpen(false);
      if (paymentMethod === 'CASH') {
        toast.show(`Order #${order.code} placed — pay cash on hand to a staff member`, 'info');
        navigate('/order/status', { replace: true });
      } else {
        navigate(`/order/pay/${order.id}`, { replace: true });
      }
    } catch (err) {
      // Keep the key so a retry cannot create a duplicate order.
      setCheckoutError(err instanceof ApiError ? err.message : 'Could not place the order. Please try again.');
    } finally {
      setPlacing(false);
    }
  }

  if (noSession) {
    return (
      <div className="grid min-h-screen place-items-center app-bg px-6 text-center text-neutral-100">
        <div className="max-w-sm">
          <img src="/logo.png" alt="RestFood" className="mx-auto h-16 w-16 rounded-2xl object-contain" />
          <h1 className="mt-5 text-xl font-semibold">Scan the QR code on your table</h1>
          <p className="mt-2 text-sm text-neutral-400">
            Your table session is missing or has ended. Scan the QR code on your table to start a new one.
          </p>
          <button
            type="button"
            onClick={() => void startDemoSession()}
            disabled={startingDemo}
            className="mt-4 w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400 disabled:opacity-60"
          >
            {startingDemo ? 'Opening a table…' : 'Open a demo table session'}
          </button>
          {demoError && (
            <p role="alert" className="mt-3 text-xs text-red-300">
              {demoError}
            </p>
          )}
          <Link to="/" className="mt-4 inline-block text-sm text-cyan-400 underline-offset-4 hover:underline">
            View the restaurant page
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg pb-32 text-neutral-100">
      <div className="mx-auto max-w-md px-4 pt-6 sm:px-6 md:max-w-2xl lg:max-w-4xl">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-cyan-400">Ordering</p>
            <h1 className="text-xl font-semibold">
              {session ? `Table ${session.tableNumber}` : 'Menu'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
            >
              ← Home
            </Link>
            <Link
              to="/order/status"
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
            >
              My orders
            </Link>
          </div>
        </header>

        <div className="sticky top-2 z-10 mt-4 rounded-2xl border border-neutral-800 bg-neutral-900/85 p-3 shadow-lg shadow-black/20 backdrop-blur">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search dishes…"
            aria-label="Search the menu"
            className="w-full rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-2.5 text-sm outline-none placeholder:text-neutral-500 focus:border-cyan-500"
          />
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                activeCategory === 'all'
                  ? 'bg-cyan-500 text-[#141110]'
                  : 'border border-neutral-800 text-neutral-300'
              }`}
            >
              All
            </button>
            {menu.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveCategory(category.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  activeCategory === category.id
                    ? 'bg-cyan-500 text-[#141110]'
                    : 'border border-neutral-800 text-neutral-300'
                }`}
              >
                {category.name}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}
        {loading && <Loading label="Loading the menu…" />}

        {!loading && !error && visible.length === 0 && (
          <EmptyState
            title={search ? `No dishes match “${search}”` : 'The menu is empty'}
            hint={search ? 'Try a different word or clear the search.' : 'Check back soon.'}
          />
        )}

        <div className="mt-4 space-y-6">
          {visible.map((category) => (
            <section key={category.id}>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-cyan-400">{category.name}</h2>
              <ul className="mt-2 grid gap-2 md:grid-cols-2">
                {category.items.map((item) => {
                  const line = cart[item.id];
                  const quantity = line?.quantity ?? 0;
                  return (
                    <li
                      key={item.id}
                      className={`rounded-2xl border border-neutral-800 bg-neutral-900 p-3 transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/60 hover:bg-neutral-800/80 hover:shadow-lg hover:shadow-black/30 ${
                        item.isAvailable ? '' : 'opacity-50'
                      }`}
                    >
                      <div className="flex gap-3">
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt=""
                            loading="lazy"
                            className="h-16 w-16 shrink-0 rounded-xl bg-neutral-800 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{item.name}</p>
                          {item.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-neutral-400">{item.description}</p>
                          )}
                          {!item.isAvailable && (
                            <span className="mt-2 inline-block rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300">
                              Sold out
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-2">
                          <span className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-base font-bold text-cyan-300">
                            ৳{item.price}
                          </span>

                          {item.isAvailable &&
                            (quantity === 0 ? (
                              <button
                                type="button"
                                onClick={() => setQuantity(item.id, 1)}
                                className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-[#141110] transition hover:bg-cyan-400"
                              >
                                Add to cart
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Remove one ${item.name}`}
                                  onClick={() => setQuantity(item.id, quantity - 1)}
                                  className="grid h-8 w-8 place-items-center rounded-lg border border-neutral-700 text-lg leading-none text-neutral-200"
                                >
                                  −
                                </button>
                                <span className="w-5 text-center font-mono text-sm">{quantity}</span>
                                <button
                                  type="button"
                                  aria-label={`Add one ${item.name}`}
                                  onClick={() => setQuantity(item.id, quantity + 1)}
                                  className="grid h-8 w-8 place-items-center rounded-lg bg-cyan-500 text-lg leading-none text-[#141110]"
                                >
                                  +
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>

                      {quantity > 0 && (
                        <input
                          value={line?.note ?? ''}
                          onChange={(event) => setNote(item.id, event.target.value)}
                          placeholder="Note for this item (e.g. no onions)"
                          aria-label={`Note for ${item.name}`}
                          className="mt-2 w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-xs outline-none placeholder:text-neutral-600 focus:border-cyan-500"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>

      {/* Sticky cart bar */}
      {itemCount > 0 && !checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-800 bg-neutral-900/95 p-4 backdrop-blur">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3 md:max-w-2xl lg:max-w-4xl">
            <div>
              <p className="text-xs text-neutral-400">
                {itemCount} item{itemCount === 1 ? '' : 's'}
              </p>
              <p className="font-mono text-lg font-semibold">{money(totalCents)}</p>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400"
            >
              Review order
            </button>
          </div>
        </div>
      )}

      {/* Checkout sheet */}
      {checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 max-h-[85vh] overflow-y-auto rounded-t-3xl border-t border-neutral-800 bg-neutral-900 p-4">
          <div className="mx-auto max-w-md md:max-w-2xl lg:max-w-4xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Your order</h2>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-lg border border-neutral-700 px-3 py-1 text-xs text-neutral-300"
              >
                Back to menu
              </button>
            </div>

            <ul className="mt-4 space-y-2">
              {lines.map((line) => (
                <li key={line.item.id} className="rounded-xl border border-neutral-800 bg-neutral-950 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{line.item.name}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Remove one ${line.item.name}`}
                        onClick={() => setQuantity(line.item.id, line.quantity - 1)}
                        className="grid h-7 w-7 place-items-center rounded-lg border border-neutral-700 text-neutral-200"
                      >
                        −
                      </button>
                      <span className="w-5 text-center font-mono text-sm">{line.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Add one ${line.item.name}`}
                        onClick={() => setQuantity(line.item.id, line.quantity + 1)}
                        className="grid h-7 w-7 place-items-center rounded-lg bg-cyan-500 text-[#141110]"
                      >
                        +
                      </button>
                    </div>
                    <p className="w-20 shrink-0 text-right font-mono text-sm">
                      {money(toCents(line.item.price) * line.quantity)}
                    </p>
                  </div>
                  {line.note.trim() && (
                    <p className="mt-1 text-xs text-neutral-400">Note: {line.note.trim()}</p>
                  )}
                </li>
              ))}
            </ul>

            <label className="mt-4 block text-xs font-medium text-neutral-400" htmlFor="order-note">
              Note for the kitchen (optional)
            </label>
            <textarea
              id="order-note"
              value={orderNote}
              onChange={(event) => setOrderNote(event.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Allergies, less spicy…"
              className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-cyan-500"
            />

            <fieldset className="mt-4">
              <legend className="text-xs font-medium text-neutral-400">How will you pay?</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'BKASH', label: 'bKash' },
                    { value: 'NAGAD', label: 'Nagad' },
                    { value: 'DBBL_CARD', label: 'DBBL card' },
                    { value: 'CASH', label: 'Cash on Hand' },
                  ] as const
                ).map((option) => (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                      paymentMethod === option.value
                        ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300'
                        : 'border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      value={option.value}
                      checked={paymentMethod === option.value}
                      onChange={() => setPaymentMethod(option.value)}
                      className="h-4 w-4 accent-cyan-500"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-neutral-500">
                {paymentMethod === 'BKASH' && 'You will pay with bKash on the next step. The kitchen starts once payment succeeds.'}
                {paymentMethod === 'NAGAD' && 'You will pay with Nagad on the next step. The kitchen starts once payment succeeds.'}
                {paymentMethod === 'DBBL_CARD' && 'You will pay with your DBBL card on the next step. The kitchen starts once payment succeeds.'}
                {paymentMethod === 'CASH' && 'Pay cash to the staff member who brings your order.'}
              </p>
            </fieldset>

            <div className="mt-4 flex items-center justify-between border-t border-neutral-800 pt-4">
              <span className="text-sm text-neutral-400">Total</span>
              <span className="font-mono text-lg font-semibold">{money(totalCents)}</span>
            </div>

            {checkoutError && <ErrorBanner message={checkoutError} />}

            <button
              type="button"
              onClick={() => void placeOrder()}
              disabled={placing || lines.length === 0}
              className="mt-4 w-full rounded-xl bg-cyan-500 px-4 py-3 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {placing ? 'Placing your order…' : `Place order · ${money(totalCents)}`}
            </button>
            <p className="mt-2 text-center text-xs text-neutral-500">
              Your order is sent to the kitchen as soon as payment is confirmed.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
