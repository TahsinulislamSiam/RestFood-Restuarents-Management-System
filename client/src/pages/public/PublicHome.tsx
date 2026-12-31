import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, type PublicCategory, type RestaurantInfo } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';
import OrderPage from '../customer/OrderPage';

function formatPrice(price: string) {
  return `৳${price}`;
}

export default function PublicHome() {
  const [info, setInfo] = useState<RestaurantInfo | null>(null);
  const [menu, setMenu] = useState<PublicCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  // A guest who already scanned a table QR (session cookie present) goes
  // straight into the interactive ordering menu instead of the browse view.
  const [hasSession, setHasSession] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .guestSession()
      .then(() => setHasSession(true))
      .catch(() => setHasSession(false));
  }, []);

  /**
   * "Add to cart" from the public page: make sure this browser has a table
   * session first (scan cookie, or a dev demo session) so /order never lands
   * on the "session ended" screen.
   */
  async function openOrdering() {
    try {
      await api.guestSession();
    } catch {
      try {
        await api.demoGuestSession();
      } catch {
        // fall through — /order shows the scan instructions
      }
    }
    navigate('/order');
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [restaurant, categories] = await Promise.all([api.publicRestaurant(), api.publicMenu()]);
      setInfo(restaurant);
      setMenu(categories);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the restaurant. Check your connection.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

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

  if (hasSession) return <OrderPage />;

  return (
    <div className="min-h-screen app-bg text-neutral-100">
      <div className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 lg:max-w-5xl">
        {/* Restaurant header */}
        <header className="flex items-start gap-4">
          {info?.logoUrl ? (
            <img
              src={info.logoUrl}
              alt=""
              className="h-14 w-14 shrink-0 rounded-2xl border border-neutral-800 bg-neutral-900 object-cover"
            />
          ) : (
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-cyan-500 font-bold text-[#141110]">
              RF
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold">{info?.name ?? 'Loading…'}</h1>
            {info?.about && <p className="mt-1 text-sm text-neutral-400">{info.about}</p>}
          </div>
        </header>

        {info && (
          <dl className="mt-5 grid gap-2 text-sm text-neutral-400 sm:grid-cols-2">
            {info.address && (
              <div className="flex gap-2">
                <dt className="text-neutral-500">Address</dt>
                <dd className="text-neutral-300">{info.address}</dd>
              </div>
            )}
            {info.phone && (
              <div className="flex gap-2">
                <dt className="text-neutral-500">Phone</dt>
                <dd>
                  <a href={`tel:${info.phone}`} className="text-cyan-400 underline-offset-4 hover:underline">
                    {info.phone}
                  </a>
                </dd>
              </div>
            )}
            {info.openingHours && (
              <div className="flex gap-2 sm:col-span-2">
                <dt className="text-neutral-500">Hours</dt>
                <dd className="text-neutral-300">{info.openingHours}</dd>
              </div>
            )}
          </dl>
        )}

        {info?.socialLinks && Object.keys(info.socialLinks).length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {Object.entries(info.socialLinks).map(([name, url]) => (
              <li key={name}>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="rounded-full border border-neutral-800 px-3 py-1 text-neutral-300 transition hover:border-cyan-500 hover:text-cyan-300"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        )}

        {/* Menu */}
        <section className="mt-10">
          <h2 className="text-lg font-semibold">Menu</h2>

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
                    : 'border border-neutral-800 text-neutral-300 hover:border-neutral-600'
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
                      : 'border border-neutral-800 text-neutral-300 hover:border-neutral-600'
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

          <div className="mt-4 space-y-8">
            {visible.map((category) => (
              <div key={category.id}>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-cyan-400">{category.name}</h3>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {category.items.map((item) => (
                    <li
                      key={item.id}
                      className={`flex gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3 transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/60 hover:bg-neutral-800/80 hover:shadow-lg hover:shadow-black/30 ${
                        item.isAvailable ? '' : 'opacity-60'
                      }`}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt=""
                          loading="lazy"
                          className="h-20 w-20 shrink-0 rounded-xl bg-neutral-800 object-cover"
                        />
                      ) : (
                        <div className="grid h-20 w-20 shrink-0 place-items-center rounded-xl bg-neutral-800 text-xs text-neutral-600">
                          no image
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{item.name}</p>
                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-neutral-400">{item.description}</p>
                        )}
                        {!item.isAvailable && (
                          <span className="mt-2 inline-block rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300">
                            Sold out
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-base font-bold text-cyan-300">
                          {formatPrice(item.price)}
                        </span>
                        {item.isAvailable && (
                          <button
                            type="button"
                            onClick={() => void openOrdering()}
                            className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-[#141110] transition hover:bg-cyan-400"
                          >
                            Add to cart
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <footer className="mt-14 border-t border-neutral-800 pt-6 text-xs text-neutral-500">
          <p>Scan the QR code on your table to order — no waiter needed.</p>
          <div className="mt-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-[#141110] transition hover:bg-cyan-400"
            >
              Staff sign in
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
