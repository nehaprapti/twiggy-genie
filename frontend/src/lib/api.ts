export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  createdAt: string;
}

export interface CartItem {
  id: string;
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface CartState {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  estimated_total: number;
  eta_minutes: number;
}

export interface OrderPreview {
  confirmation_id: string;
  restaurant: { id: string; name: string; city: string };
  delivery_address: string;
  items: Array<{
    dish_id: string;
    name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
  warning: string | null;
  expires_at: string;
}

export interface TrackedOrder {
  order_id: string;
  restaurant: { id: string; name: string; city: string };
  items: Array<{
    dish_id: string;
    name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  total_amount: number;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  eta_minutes: number;
  created_at: string;
  elapsed_seconds: number;
}

async function request<T>(
  path: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(apiUrl(path), { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  signup(payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address?: string;
    diet: DietType;
    allergens: string[];
    defaultBudget: number;
  }) {
    return request<{ token: string; user: UserProfile }>('/api/auth/signup', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }) {
    return request<{ token: string; user: UserProfile }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getProfile(token: string) {
    return request<{ user: UserProfile }>('/api/profile', token);
  },

  updateProfile(
    token: string,
    payload: Partial<{
      name: string;
      city: string;
      address: string;
      diet: DietType;
      allergens: string[];
      defaultBudget: number;
    }>
  ) {
    return request<{ user: UserProfile }>('/api/profile', token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getCart(token: string) {
    return request<CartState>('/api/cart', token);
  },

  updateCartItem(token: string, dish_id: string, quantity: number) {
    return request<CartState>('/api/cart', token, {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity }),
    });
  },

  clearCart(token: string) {
    return request<CartState>('/api/cart', token, { method: 'DELETE' });
  },

  previewOrder(token: string) {
    return request<OrderPreview>('/api/orders/preview', token, { method: 'POST' });
  },

  placeOrder(token: string, confirmation_id: string, high_value_confirmed = false) {
    return request<{ order_id: string; status: string }>('/api/orders', token, {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    });
  },

  getOrders(token: string) {
    return request<{ orders: TrackedOrder[] }>('/api/orders', token);
  },

  cancelOrder(token: string, orderId: string) {
    return request<{ order_id: string; status: string; message: string }>(
      `/api/orders/${orderId}/cancel`,
      token,
      { method: 'POST' }
    );
  },
};

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
export const COMMON_ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'shellfish', 'soy', 'egg'];
