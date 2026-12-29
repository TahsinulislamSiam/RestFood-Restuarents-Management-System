import { useEffect, useState } from 'react';

type Health = {
  service: string;
  status: string;
  database: 'up' | 'down';
  timestamp: string;
};

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string;
};

type Category = {
  id: string;
  name: string;
  items: MenuItem[];
};

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [menu, setMenu] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/health')
      .then((res) => res.json())
      .then((body) => setHealth(body.data))
      .catch(() => setError('API unreachable'));

    fetch('/api/v1/menu')
      .then((res) => res.json())
      .then((body) => {
        if (body.success) setMenu(body.data);
        else setError('Menu endpoint failed');
      })
      .catch(() => setError('API unreachable'));
  }, []);

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-3xl px-6 py-12">
        <header className="mb-10">
          <p className="text-sm font-medium uppercase tracking-widest text-amber-400">
            RestFood · Module 1
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Foundation is running</h1>
          <p className="mt-2 text-neutral-400">
            Vite + React + Tailwind client talking to the Express API.
          </p>
        </header>

        <section className="mb-8 rounded-xl border border-neutral-800 bg-neutral-900 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">API status</h2>
          {error && <p className="mt-3 text-red-400">{error}</p>}
          {!health && !error && <p className="mt-3 text-neutral-500">Checking…</p>}
          {health && (
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-neutral-500">Service</dt>
              <dd>{health.service}</dd>
              <dt className="text-neutral-500">Database</dt>
              <dd className={health.database === 'up' ? 'text-emerald-400' : 'text-red-400'}>
                {health.database}
              </dd>
              <dt className="text-neutral-500">Checked at</dt>
              <dd>{new Date(health.timestamp).toLocaleTimeString()}</dd>
            </dl>
          )}
        </section>

        <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Seeded menu
          </h2>
          {menu.length === 0 && <p className="mt-3 text-neutral-500">No menu loaded yet.</p>}
          <div className="mt-4 space-y-6">
            {menu.map((category) => (
              <div key={category.id}>
                <h3 className="font-medium text-amber-300">{category.name}</h3>
                <ul className="mt-2 divide-y divide-neutral-800">
                  {category.items.map((item) => (
                    <li key={item.id} className="flex items-baseline justify-between gap-4 py-2">
                      <span>
                        <span className="block">{item.name}</span>
                        {item.description && (
                          <span className="block text-xs text-neutral-500">{item.description}</span>
                        )}
                      </span>
                      <span className="font-mono text-sm text-neutral-300">৳{item.price}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
