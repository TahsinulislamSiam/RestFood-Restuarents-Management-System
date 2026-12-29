/**
 * Thin fetch wrapper around the RestFood API.
 *
 * Security rules encoded here:
 *  - `credentials: 'include'` so the httpOnly session cookie travels with every call
 *  - the session cookie is never read or stored by JavaScript (it is httpOnly)
 *  - the CSRF token is read from the readable `rf_csrf` cookie and echoed in the
 *    `X-CSRF-Token` header on every state-changing request
 *  - nothing is kept in localStorage
 */
const API_BASE = '/api/v1';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type StaffRole = 'ADMIN' | 'RECEPTIONIST' | 'CHEF' | 'HELPER';

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
};

export type TableRow = {
  id: string;
  number: string;
  seats: number;
  location: string | null;
  isActive: boolean;
  qrImageUrl: string;
};

export function readCsrfCookie(): string | null {
  const match = document.cookie.split('; ').find((part) => part.startsWith('rf_csrf='));
  return match ? decodeURIComponent(match.slice('rf_csrf='.length)) : null;
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined>;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};

  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = readCsrfCookie();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let url = `${API_BASE}${path}`;
  if (options.query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  let payload: any = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed (${response.status})`,
      payload?.error?.details,
    );
  }

  return (payload?.data ?? payload) as T;
}

export const api = {
  // ── auth ──────────────────────────────────────────────────────
  login: (email: string, password: string) =>
    request<{ staff: StaffUser; csrfToken: string }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    }),

  logout: () => request<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }),

  me: () => request<{ staff: StaffUser; csrfToken: string | null; expiresAt: string | null }>('/auth/me'),

  // ── admin: staff ──────────────────────────────────────────────
  listStaff: () => request<StaffUser[]>('/admin/staff'),

  createStaff: (input: { name: string; email: string; password: string; role: StaffRole }) =>
    request<StaffUser>('/admin/staff', { method: 'POST', body: input }),

  updateStaff: (id: string, input: { name?: string; role?: StaffRole; isActive?: boolean }) =>
    request<StaffUser>(`/admin/staff/${id}`, { method: 'PATCH', body: input }),

  deactivateStaff: (id: string) => request<{ id: string; isActive: boolean }>(`/admin/staff/${id}/deactivate`, { method: 'POST' }),

  // ── admin: tables ─────────────────────────────────────────────
  listTables: () => request<TableRow[]>('/admin/tables'),

  createTable: (input: { number: string; seats: number; location?: string }) =>
    request<TableRow>('/admin/tables', { method: 'POST', body: input }),

  updateTable: (id: string, input: { number?: string; seats?: number; location?: string | null; isActive?: boolean }) =>
    request<TableRow>(`/admin/tables/${id}`, { method: 'PATCH', body: input }),

  regenerateQr: (id: string) => request<TableRow>(`/admin/tables/${id}/qr/regenerate`, { method: 'POST' }),
};

/** Fetches a table's QR image as a Blob (the endpoint needs the session cookie). */
export async function fetchQrBlob(tableId: string, format: 'png' | 'svg' = 'png'): Promise<Blob> {
  const response = await fetch(`${API_BASE}/admin/tables/${tableId}/qr.${format}`, {
    credentials: 'include',
  });
  if (!response.ok) throw new ApiError(response.status, 'QR_FAILED', 'Could not load the QR code');
  return response.blob();
}

/** Triggers a browser download of the table's QR code. */
export async function downloadQr(tableId: string, tableNumber: string, format: 'png' | 'svg' = 'png') {
  const blob = await fetchQrBlob(tableId, format);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `table-${tableNumber.replace(/[^a-z0-9_-]/gi, '')}-qr.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
