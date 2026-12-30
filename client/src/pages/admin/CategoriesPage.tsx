import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type AdminCategory } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

export default function CategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setCategories(await api.listCategories());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load categories');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api.createCategory({ name: newName.trim() });
      setCategories((current) => [...current, created]);
      setNewName('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the category');
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(category: AdminCategory) {
    setBusyId(category.id);
    setError(null);
    try {
      const updated = await api.updateCategory(category.id, { isActive: !category.isActive });
      setCategories((current) => current.map((row) => (row.id === category.id ? updated : row)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the category');
    } finally {
      setBusyId(null);
    }
  }

  async function saveName(category: AdminCategory) {
    const name = editName.trim();
    if (!name || name === category.name) {
      setEditingId(null);
      return;
    }
    setBusyId(category.id);
    setError(null);
    try {
      const updated = await api.updateCategory(category.id, { name });
      setCategories((current) => current.map((row) => (row.id === category.id ? updated : row)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not rename the category');
    } finally {
      setBusyId(null);
    }
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;

    const reordered = [...categories];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    setCategories(reordered);

    try {
      await api.reorderCategories(reordered.map((category) => category.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the new order');
      void load();
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Categories</h1>
        <p className="mt-1 text-sm text-neutral-400">
          The order here is the order customers see. Hiding a category removes it from the public menu.
        </p>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      <form onSubmit={handleCreate} className="flex flex-wrap gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
        <input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="New category name, e.g. Desserts"
          aria-label="New category name"
          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-yellow-500"
        />
        <button
          type="submit"
          disabled={creating || !newName.trim()}
          className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-50"
        >
          {creating ? 'Adding…' : 'Add category'}
        </button>
      </form>

      {loading && <Loading label="Loading categories…" />}

      {!loading && categories.length === 0 && !error && (
        <EmptyState title="No categories yet" hint="Add the first one above." />
      )}

      <ul className="space-y-2">
        {categories.map((category, index) => (
          <li
            key={category.id}
            className={`flex flex-wrap items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3 ${
              category.isActive ? '' : 'opacity-60'
            }`}
          >
            <div className="flex flex-col">
              <button
                type="button"
                aria-label={`Move ${category.name} up`}
                disabled={index === 0}
                onClick={() => void move(index, -1)}
                className="text-xs text-neutral-500 transition hover:text-yellow-400 disabled:opacity-30"
              >
                ▲
              </button>
              <button
                type="button"
                aria-label={`Move ${category.name} down`}
                disabled={index === categories.length - 1}
                onClick={() => void move(index, 1)}
                className="text-xs text-neutral-500 transition hover:text-yellow-400 disabled:opacity-30"
              >
                ▼
              </button>
            </div>

            <div className="min-w-0 flex-1">
              {editingId === category.id ? (
                <div className="flex gap-2">
                  <input
                    value={editName}
                    autoFocus
                    onChange={(event) => setEditName(event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-1 text-sm outline-none focus:border-yellow-500"
                  />
                  <button
                    type="button"
                    onClick={() => void saveName(category)}
                    className="rounded-lg bg-yellow-500 px-3 py-1 text-xs font-semibold text-neutral-950"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-lg border border-neutral-700 px-3 py-1 text-xs text-neutral-300"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  <p className="font-medium">{category.name}</p>
                  <p className="text-xs text-neutral-500">
                    /{category.slug} · {category.itemCount ?? 0} item{(category.itemCount ?? 0) === 1 ? '' : 's'}
                  </p>
                </>
              )}
            </div>

            {editingId !== category.id && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(category.id);
                    setEditName(category.name);
                  }}
                  className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-neutral-500"
                >
                  Rename
                </button>
                <button
                  type="button"
                  disabled={busyId === category.id}
                  onClick={() => void toggleActive(category)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                    category.isActive
                      ? 'border-neutral-700 text-neutral-300 hover:border-neutral-500'
                      : 'border-emerald-800 text-emerald-300 hover:border-emerald-600'
                  }`}
                >
                  {category.isActive ? 'Hide' : 'Show'}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
