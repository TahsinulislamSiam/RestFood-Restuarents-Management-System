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

/** CSRF cookie for a customer's table session (readable by our own JS only). */
export function readGuestCsrfCookie(): string | null {
  const match = document.cookie.split('; ').find((part) => part.startsWith('rf_guest_csrf='));
  return match ? decodeURIComponent(match.slice('rf_guest_csrf='.length)) : null;
}

export type PublicMenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
};

export type PublicCategory = {
  id: string;
  name: string;
  slug: string;
  items: PublicMenuItem[];
};

export type RestaurantInfo = {
  name: string;
  logoUrl: string | null;
  about: string | null;
  address: string | null;
  phone: string | null;
  openingHours: string | null;
  socialLinks: Record<string, string> | null;
};

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  itemCount?: number;
};

export type AdminMenuItem = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
  archivedAt: string | null;
};

export type StaffMenuItem = {
  id: string;
  name: string;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  categoryId: string;
  categoryName: string;
  categoryIsActive: boolean;
};

// ── customer table session + orders ────────────────────────────

export type GuestSessionInfo = {
  tableNumber: string;
  openedAt: string;
  expiresAt: string;
};

export type GuestOrderItem = {
  id: string;
  menuItemId: string;
  name: string;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  note: string | null;
};

export type KitchenOrderItem = {
  id: string;
  name: string;
  quantity: number;
  note: string | null;
};

export type KitchenOrder = {
  id: string;
  code: string;
  status: string;
  tableNumber: string | null;
  note: string | null;
  sentToKitchenAt: string | null;
  createdAt: string;
  items: KitchenOrderItem[];
};

export type GuestOrder = {
  id: string;
  code: string;
  status: string;
  subtotal: string;
  serviceFee: string;
  total: string;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
  paymentMethod: 'ONLINE' | 'CASH' | 'BKASH' | 'NAGAD' | 'DBBL_CARD' | null;
  paymentStatus: string | null;
  items: GuestOrderItem[];
};

export type GuestOrderInput = {
  items: Array<{ menuItemId: string; quantity: number; note?: string }>;
  paymentMethod: 'BKASH' | 'NAGAD' | 'DBBL_CARD' | 'CASH' | 'ONLINE';
  note?: string;
  idempotencyKey: string;
};

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  query?: Record<string, string | number | undefined>;
  /** Which CSRF cookie to echo: the staff one (default) or the customer one. */
  csrf?: 'staff' | 'guest';
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};

  if (options.body !== undefined && !options.form) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = options.csrf === 'guest' ? readGuestCsrfCookie() : readCsrfCookie();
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
    body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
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
    // A staff session that expired or was revoked: let the app send the user to
    // the login screen instead of leaving them on a page that keeps failing.
    if (response.status === 401 && options.csrf !== 'guest') {
      window.dispatchEvent(new Event('rf:session-expired'));
    }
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

  // ── public (no auth) ─────────────────────────────────────────
  publicMenu: () => request<PublicCategory[]>('/public/menu'),
  publicRestaurant: () => request<RestaurantInfo>('/public/restaurant'),

  // ── admin: categories ────────────────────────────────────────
  listCategories: () => request<AdminCategory[]>('/admin/categories'),

  createCategory: (input: { name: string; slug?: string }) =>
    request<AdminCategory>('/admin/categories', { method: 'POST', body: input }),

  updateCategory: (id: string, input: { name?: string; slug?: string; isActive?: boolean; sortOrder?: number }) =>
    request<AdminCategory>(`/admin/categories/${id}`, { method: 'PATCH', body: input }),

  reorderCategories: (ids: string[]) =>
    request<AdminCategory[]>('/admin/categories/reorder', { method: 'POST', body: { ids } }),

  // ── admin: menu items ────────────────────────────────────────
  listMenuItems: (params?: { categoryId?: string; includeArchived?: boolean }) =>
    request<AdminMenuItem[]>('/admin/menu-items', {
      query: {
        categoryId: params?.categoryId,
        includeArchived: params?.includeArchived ? '1' : undefined,
      },
    }),

  createMenuItem: (input: {
    name: string;
    description?: string;
    price: string;
    categoryId: string;
    imageUrl?: string;
    isAvailable?: boolean;
  }) => request<AdminMenuItem>('/admin/menu-items', { method: 'POST', body: input }),

  updateMenuItem: (
    id: string,
    input: {
      name?: string;
      description?: string | null;
      price?: string;
      categoryId?: string;
      imageUrl?: string | null;
      isAvailable?: boolean;
    },
  ) => request<AdminMenuItem>(`/admin/menu-items/${id}`, { method: 'PATCH', body: input }),

  deleteMenuItem: (id: string) =>
    request<{ id: string; archived: boolean; deleted: boolean }>(`/admin/menu-items/${id}`, { method: 'DELETE' }),

  restoreMenuItem: (id: string) =>
    request<AdminMenuItem>(`/admin/menu-items/${id}/restore`, { method: 'POST' }),

  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request<{ key: string; url: string }>('/admin/uploads/image', { method: 'POST', form });
  },

  // ── admin: restaurant info ───────────────────────────────────
  getRestaurant: () => request<RestaurantInfo>('/admin/restaurant'),

  updateRestaurant: (input: Partial<Omit<RestaurantInfo, 'logoUrl'>> & { logoUrl?: string | null }) =>
    request<RestaurantInfo>('/admin/restaurant', { method: 'PATCH', body: input }),

  uploadLogo: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request<RestaurantInfo>('/admin/restaurant/logo', { method: 'POST', form });
  },

  // ── staff: sold-out toggle ───────────────────────────────────
  createGuestSession: (token: string) =>
    request<GuestSessionInfo>('/public/session', { method: 'POST', body: { token }, csrf: 'guest' }),

  guestSession: () => request<GuestSessionInfo>('/public/session'),

  /** Dev helper: open a session at the first active table without a QR scan. */
  demoGuestSession: () => request<GuestSessionInfo>('/public/session/demo', { method: 'POST', csrf: 'guest' }),

  guestOrders: () =>
    request<{ tableNumber: string; sessionExpiresAt: string; orders: GuestOrder[] }>('/public/session/orders'),

  createGuestOrder: (input: GuestOrderInput) =>
    request<GuestOrder>('/public/session/orders', { method: 'POST', body: input, csrf: 'guest' }),

  payGuestOrder: (orderId: string) =>
    request<GuestOrder>(`/public/session/orders/${orderId}/pay`, { method: 'POST', csrf: 'guest' }),

  listStaffMenuItems: () => request<StaffMenuItem[]>('/staff/menu-items'),

  // ── staff: kitchen queue ─────────────────────────────────────
  listKitchenOrders: () => request<KitchenOrder[]>('/staff/orders'),

  markOrderReady: (id: string) =>
    request<{ id: string; code: string; status: string; readyAt: string | null }>(`/staff/orders/${id}/ready`, {
      method: 'POST',
    }),

  listSessionTables: () =>
    request<Array<{ id: string; number: string; seats: number; location: string | null; isActive: boolean; openSessions: number }>>(
      '/staff/tables',
    ),

  closeTableSessions: (id: string) =>
    request<{ tableId: string; closed: number }>(`/staff/tables/${id}/close-sessions`, { method: 'POST' }),

  setItemAvailability: (id: string, isAvailable: boolean) =>
    request<{ id: string; isAvailable: boolean }>(`/staff/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: { isAvailable },
    }),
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
