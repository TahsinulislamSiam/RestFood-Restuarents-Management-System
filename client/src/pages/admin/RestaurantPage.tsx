import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type RestaurantInfo } from '../../lib/api';
import { ErrorBanner, Loading } from '../../components/States';

const SOCIAL_KEYS = ['facebook', 'instagram', 'website'] as const;

export default function RestaurantPage() {
  const [info, setInfo] = useState<RestaurantInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [socials, setSocials] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getRestaurant();
      setInfo(data);
      setSocials(data.socialLinks ?? {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load restaurant information');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleLogo(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const updated = await api.uploadLogo(file);
      setInfo(updated);
      setNotice('Logo updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Logo upload failed');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!info) return;

    setSaving(true);
    setError(null);
    setNotice(null);

    const socialLinks: Record<string, string> = {};
    for (const key of SOCIAL_KEYS) {
      const value = (socials[key] ?? '').trim();
      if (value) socialLinks[key] = value;
    }

    try {
      const updated = await api.updateRestaurant({
        name: info.name,
        about: info.about ?? null,
        address: info.address ?? null,
        phone: info.phone ?? null,
        openingHours: info.openingHours ?? null,
        socialLinks: Object.keys(socialLinks).length > 0 ? socialLinks : null,
      });
      setInfo(updated);
      setSocials(updated.socialLinks ?? {});
      setNotice('Restaurant information saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the changes');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading label="Loading restaurant information…" />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Restaurant information</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Shown on the public page customers reach from the table QR code.
        </p>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && (
        <p className="rounded-lg border border-emerald-900/60 bg-emerald-950/40 px-4 py-2 text-sm text-emerald-300">{notice}</p>
      )}

      {info && (
        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
          <div className="flex flex-wrap items-center gap-5">
            {info.logoUrl ? (
              <img src={info.logoUrl} alt="Restaurant logo" className="h-20 w-20 rounded-2xl object-cover" />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-2xl bg-neutral-800 text-xs text-neutral-600">
                no logo
              </div>
            )}
            <div>
              <p className="text-sm text-neutral-300">Logo</p>
              <p className="text-xs text-neutral-500">JPG, PNG or WebP — max 2 MB</p>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => void handleLogo(event.target.files?.[0] ?? null)}
                className="mt-2 text-xs text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-1.5 file:text-xs file:text-neutral-200"
              />
              {uploading && <p className="mt-1 text-xs text-neutral-500">Uploading…</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-neutral-400">Name</span>
              <input
                required
                minLength={2}
                value={info.name}
                onChange={(event) => setInfo({ ...info, name: event.target.value })}
                className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              />
            </label>

            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-neutral-400">About</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={info.about ?? ''}
                onChange={(event) => setInfo({ ...info, about: event.target.value })}
                className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              />
            </label>

            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-neutral-400">Address</span>
              <input
                value={info.address ?? ''}
                onChange={(event) => setInfo({ ...info, address: event.target.value })}
                className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              />
            </label>

            <label className="text-sm">
              <span className="mb-1 block text-neutral-400">Phone</span>
              <input
                value={info.phone ?? ''}
                onChange={(event) => setInfo({ ...info, phone: event.target.value })}
                placeholder="+8801700000000"
                className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              />
            </label>

            <label className="text-sm">
              <span className="mb-1 block text-neutral-400">Opening hours</span>
              <input
                value={info.openingHours ?? ''}
                onChange={(event) => setInfo({ ...info, openingHours: event.target.value })}
                placeholder="Every day 10:00 – 23:00"
                className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              />
            </label>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-neutral-300">Social links</legend>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              {SOCIAL_KEYS.map((key) => (
                <label key={key} className="text-sm">
                  <span className="mb-1 block capitalize text-neutral-400">{key}</span>
                  <input
                    type="url"
                    value={socials[key] ?? ''}
                    onChange={(event) => setSocials({ ...socials, [key]: event.target.value })}
                    placeholder="https://"
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
                  />
                </label>
              ))}
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save information'}
          </button>
        </form>
      )}
    </div>
  );
}
