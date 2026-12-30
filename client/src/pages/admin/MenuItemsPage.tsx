import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type AdminCategory, type AdminMenuItem } from '../../lib/api';
import { EmptyState, ErrorBanner, Loading } from '../../components/States';

type FormState = {
  id: string | null;
  name: string;
  description: string;
  price: string;
  categoryId: string;
  imageUrl: string;
  isAvailable: boolean;
};

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  description: '',
  price: '',
  categoryId: '',
  imageUrl: '',
  isAvailable: true,
};

export default function MenuItemsPage() {
  const [items, setItems] = useState<AdminMenuItem[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filterCategory, setFilterCategory] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [categoryRows, itemRows] = await Promise.all([
        api.listCategories(),
        api.listMenuItems({ includeArchived: showArchived }),
      ]);
      setCategories(categoryRows);
      setItems(itemRows);
      setForm((current) => (current.categoryId ? current : { ...current, categoryId: categoryRows[0]?.id ?? '' }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the menu');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchived]);

  const visibleItems = useMemo(
    () => (filterCategory === 'all' ? items : items.filter((item) => item.categoryId === filterCategory)),
    [items, filterCategory],
  );

  const categoryName = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );

  async function handleFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const stored = await api.uploadImage(file);
      setForm((current) => ({ ...current, imageUrl: stored.url }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      if (form.id) {
        const updated = await api.updateMenuItem(form.id, {
          name: form.name,
          description: form.description || null,
          price: form.price,
          categoryId: form.categoryId,
          imageUrl: form.imageUrl || null,
          isAvailable: form.isAvailable,
        });
        setItems((current) => current.map((row) => (row.id === form.id ? updated : row)));
        setNotice(`“${updated.name}” saved.`);
      } else {
        const created = await api.createMenuItem({
          name: form.name,
          description: form.description || undefined,
          price: form.price,
          categoryId: form.categoryId,
          imageUrl: form.imageUrl || undefined,
          isAvailable: form.isAvailable,
        });
        setItems((current) => [...current, created]);
        setNotice(`“${created.name}” added to the menu.`);
      }
      setForm({ ...EMPTY_FORM, categoryId: form.categoryId });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the item');
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item: AdminMenuItem) {
    const confirmed = window.confirm(`Remove “${item.name}” from the menu?`);
    if (!confirmed) return;

    setBusyId(item.id);
    setError(null);
    setNotice(null);
    try {
      const result = await api.deleteMenuItem(item.id);
      if (result.archived) {
        setItems((current) =>
          current.map((row) =>
            row.id === item.id ? { ...row, archivedAt: new Date().toISOString(), isAvailable: false } : row,
          ),
        );
        setNotice(`“${item.name}” is used in past orders, so it was archived rather than deleted.`);
      } else {
        setItems((current) => current.filter((row) => row.id !== item.id));
        setNotice(`“${item.name}” was deleted.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove the item');
    } finally {
      setBusyId(null);
    }
  }

  async function restoreItem(item: AdminMenuItem) {
    setBusyId(item.id);
    setError(null);
    try {
      const restored = await api.restoreMenuItem(item.id);
      setItems((current) => current.map((row) => (row.id === item.id ? restored : row)));
      setNotice(`“${item.name}” is back on the menu.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not restore the item');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Menu items</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Add dishes, change prices and upload photos. Items that appear in an order are archived, never deleted.
        </p>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && (
        <p className="rounded-lg border border-emerald-900/60 bg-emerald-950/40 px-4 py-2 text-sm text-emerald-300">{notice}</p>
      )}

      <form onSubmit={handleSubmit} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">
          {form.id ? 'Edit item' : 'Add an item'}
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Name</span>
            <input
              required
              minLength={2}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>

          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Price</span>
            <input
              required
              inputMode="decimal"
              value={form.price}
              onChange={(event) => setForm({ ...form, price: event.target.value })}
              placeholder="250.00"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono outline-none focus:border-yellow-500"
            />
          </label>

          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block text-neutral-400">Description</span>
            <textarea
              rows={2}
              maxLength={400}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>

          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Category</span>
            <select
              required
              value={form.categoryId}
              onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            >
              <option value="" disabled>
                Choose a category
              </option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              checked={form.isAvailable}
              onChange={(event) => setForm({ ...form, isAvailable: event.target.checked })}
              className="h-4 w-4 accent-yellow-500"
            />
            <span className="text-neutral-300">Available (not sold out)</span>
          </label>

          <div className="text-sm sm:col-span-2">
            <span className="mb-1 block text-neutral-400">Photo (JPG, PNG or WebP — max 2 MB)</span>
            <div className="flex flex-wrap items-center gap-4">
              {form.imageUrl ? (
                <img src={form.imageUrl} alt="" className="h-16 w-16 rounded-xl object-cover" />
              ) : (
                <div className="grid h-16 w-16 place-items-center rounded-xl bg-neutral-800 text-xs text-neutral-600">
                  none
                </div>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
                className="text-xs text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-1.5 file:text-xs file:text-neutral-200"
              />
              {uploading && <span className="text-xs text-neutral-500">Uploading…</span>}
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, imageUrl: '' })}
                  className="text-xs text-neutral-400 underline-offset-4 hover:underline"
                >
                  Remove image
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 flex gap-3">
          <button
            type="submit"
            disabled={saving || !form.categoryId}
            className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-60"
          >
            {saving ? 'Saving…' : form.id ? 'Save changes' : 'Add to menu'}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm({ ...EMPTY_FORM, categoryId: form.categoryId })}
              className="rounded-lg border border-neutral-700 px-4 py-2 text-sm text-neutral-300 transition hover:border-neutral-500"
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterCategory}
            onChange={(event) => setFilterCategory(event.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-yellow-500"
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-neutral-400">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
              className="h-4 w-4 accent-yellow-500"
            />
            Show archived
          </label>
        </div>

        {loading && <Loading label="Loading menu items…" />}

        {!loading && visibleItems.length === 0 && !error && (
          <EmptyState title="No items here yet" hint="Use the form above to add the first dish." />
        )}

        <ul className="space-y-2">
          {visibleItems.map((item) => (
            <li
              key={item.id}
              className={`flex flex-wrap items-center gap-4 rounded-xl border border-neutral-800 bg-neutral-900 p-3 ${
                item.archivedAt ? 'opacity-60' : ''
              }`}
            >
              {item.imageUrl ? (
                <img src={item.imageUrl} alt="" className="h-14 w-14 rounded-lg object-cover" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-lg bg-neutral-800 text-[10px] text-neutral-600">
                  no img
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {item.name}
                  {item.archivedAt && (
                    <span className="ml-2 rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] uppercase tracking-wide text-neutral-400">
                      archived
                    </span>
                  )}
                  {!item.isAvailable && !item.archivedAt && (
                    <span className="ml-2 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-red-300">
                      sold out
                    </span>
                  )}
                </p>
                <p className="text-xs text-neutral-500">
                  {categoryName.get(item.categoryId) ?? 'Unknown category'} · <span className="font-mono">৳{item.price}</span>
                </p>
              </div>

              <div className="flex gap-2">
                {item.archivedAt ? (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void restoreItem(item)}
                    className="rounded-lg border border-emerald-800 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:border-emerald-600 disabled:opacity-50"
                  >
                    Restore
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          id: item.id,
                          name: item.name,
                          description: item.description ?? '',
                          price: item.price,
                          categoryId: item.categoryId,
                          imageUrl: item.imageUrl ?? '',
                          isAvailable: item.isAvailable,
                        })
                      }
                      className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-yellow-500"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void removeItem(item)}
                      className="rounded-lg border border-red-900 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:border-red-600 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
