import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type StaffRole, type StaffUser } from '../../lib/api';
import { useAuth } from '../../auth/AuthContext';

const ROLES: StaffRole[] = ['ADMIN', 'RECEPTIONIST', 'CHEF', 'HELPER'];

const ROLE_BADGE: Record<StaffRole, string> = {
  ADMIN: 'bg-yellow-500/15 text-yellow-300',
  RECEPTIONIST: 'bg-sky-500/15 text-sky-300',
  CHEF: 'bg-emerald-500/15 text-emerald-300',
  HELPER: 'bg-violet-500/15 text-violet-300',
};

const EMPTY_FORM = { name: '', email: '', password: '', role: 'HELPER' as StaffRole };

export default function StaffPage() {
  const { staff: me } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    try {
      setStaff(await api.listStaff());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load staff');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const created = await api.createStaff(form);
      setStaff((current) => [...current, created]);
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the staff member');
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(member: StaffUser) {
    setError(null);
    setBusyId(member.id);
    try {
      if (member.isActive) {
        await api.deactivateStaff(member.id);
        setStaff((current) => current.map((row) => (row.id === member.id ? { ...row, isActive: false } : row)));
      } else {
        const updated = await api.updateStaff(member.id, { isActive: true });
        setStaff((current) => current.map((row) => (row.id === member.id ? updated : row)));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the staff member');
    } finally {
      setBusyId(null);
    }
  }

  async function changeRole(member: StaffUser, role: StaffRole) {
    setError(null);
    setBusyId(member.id);
    try {
      const updated = await api.updateStaff(member.id, { role });
      setStaff((current) => current.map((row) => (row.id === member.id ? updated : row)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the role');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Staff</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Create accounts, change roles and deactivate people. Deactivating someone signs them out everywhere.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      <form onSubmit={handleCreate} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">Add a staff member</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <span className="mb-1 block text-neutral-400">Email</span>
            <input
              required
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Password</span>
            <input
              required
              type="password"
              minLength={8}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
              placeholder="At least 8 characters"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-neutral-400">Role</span>
            <select
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as StaffRole })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-yellow-500"
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="mt-4 rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-yellow-400 disabled:opacity-60"
        >
          {creating ? 'Creating…' : 'Create staff member'}
        </button>
      </form>

      <section className="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-950/60 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Email</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800">
            {loading && (
              <tr>
                <td className="px-5 py-6 text-neutral-500" colSpan={5}>
                  Loading staff…
                </td>
              </tr>
            )}
            {staff.map((member) => (
              <tr key={member.id} className={member.isActive ? '' : 'opacity-60'}>
                <td className="px-5 py-3 font-medium">
                  {member.name}
                  {member.id === me?.id && <span className="ml-2 text-xs text-neutral-500">(you)</span>}
                </td>
                <td className="px-5 py-3 text-neutral-400">{member.email}</td>
                <td className="px-5 py-3">
                  <select
                    value={member.role}
                    disabled={busyId === member.id || member.id === me?.id}
                    onChange={(event) => void changeRole(member, event.target.value as StaffRole)}
                    className={`rounded-lg border border-transparent px-2 py-1 text-xs font-semibold uppercase tracking-wide ${ROLE_BADGE[member.role]}`}
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-5 py-3">
                  <span className={member.isActive ? 'text-emerald-400' : 'text-neutral-500'}>
                    {member.isActive ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td className="px-5 py-3 text-right">
                  <button
                    type="button"
                    disabled={busyId === member.id || member.id === me?.id}
                    onClick={() => void toggleActive(member)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      member.isActive
                        ? 'border-red-900 text-red-300 hover:border-red-700 hover:text-red-200'
                        : 'border-emerald-900 text-emerald-300 hover:border-emerald-700 hover:text-emerald-200'
                    }`}
                  >
                    {member.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
