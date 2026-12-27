import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import {
  assertAllergenSafe,
  assertDietSafe,
  assertRestaurantOpen,
  GuardrailError,
  isDishSafeForUser,
  sanitizeDescription,
  wrapRestaurantData,
} from './guardrails.js';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

const HIGH_VALUE_THRESHOLD = 2000;
const DELIVERY_FEE_DEFAULT = 40;
const FREE_DELIVERY_THRESHOLD = 500;
const TAX_RATE = 0.05;
const PREVIEW_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Haversine distance in km between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function calculateTravelMinutes(
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  const distanceKm = haversineDistanceKm(userLat, userLng, restLat, restLng);
  return Math.max(5, Math.round((distanceKm / 20) * 60));
}

export function calculateEtaMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  return prepMinutes + calculateTravelMinutes(userLat, userLng, restLat, restLng);
}

/**
 * Deterministic hash of current cart items & quantities for confirmation_id binding.
 */
export function computeCartHash(
  items: Array<{ dishId: string; quantity: number; price?: number }>
): string {
  const canonical = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => `${item.dishId}:${item.quantity}`)
    .join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Stateless, restart-safe order status computation based on createdAt elapsed time.
 */
export function computeSimulatedStatus(
  createdAt: Date,
  currentStatus: string
): OrderStatus {
  if (currentStatus === 'CANCELLED') return 'CANCELLED';

  const elapsedSeconds = Math.max(0, (Date.now() - createdAt.getTime()) / 1000);
  if (elapsedSeconds < 15) return 'PLACED';
  if (elapsedSeconds < 35) return 'ACCEPTED';
  if (elapsedSeconds < 65) return 'PREPARING';
  if (elapsedSeconds < 95) return 'OUT_FOR_DELIVERY';
  return 'DELIVERED';
}

export interface SearchRestaurantsFilters {
  query?: string;
  cuisine?: string;
  city?: string;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  spiceLevel?: number;
  openOnly?: boolean;
}

export async function searchRestaurants(
  userId: string,
  filters: SearchRestaurantsFilters = {},
  options: { wrapForMcp?: boolean } = {}
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error('USER_NOT_FOUND: User not found.');

  const city = filters.city?.trim() || user.city;
  const openOnly = filters.openOnly ?? true;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: city, mode: 'insensitive' },
      ...(openOnly ? { isOpen: true } : {}),
      ...(filters.cuisine
        ? { cuisine: { contains: filters.cuisine.trim(), mode: 'insensitive' } }
        : {}),
      ...(filters.minRating !== undefined
        ? { rating: { gte: filters.minRating } }
        : {}),
    },
    include: {
      dishes: true,
    },
    orderBy: { rating: 'desc' },
  });

  const q = filters.query?.trim().toLowerCase();

  const results = restaurants
    .map((r) => {
      const safeDishes = r.dishes.filter((d) => isDishSafeForUser(d, user));
      const travelMinutes = calculateTravelMinutes(user.lat, user.lng, r.lat, r.lng);
      const distanceKm = Number(
        haversineDistanceKm(user.lat, user.lng, r.lat, r.lng).toFixed(2)
      );

      // Matching dishes for query/price/spice filters
      let matchingDishes = safeDishes;
      if (q) {
        const restMatches =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q);
        if (!restMatches) {
          matchingDishes = matchingDishes.filter((d) =>
            d.name.toLowerCase().includes(q)
          );
        }
      }

      if (filters.maxPrice !== undefined) {
        matchingDishes = matchingDishes.filter((d) => d.price <= filters.maxPrice!);
      }

      if (filters.spiceLevel !== undefined) {
        matchingDishes = matchingDishes.filter(
          (d) => d.spiceLevel === filters.spiceLevel
        );
      }

      if (filters.maxEta !== undefined) {
        matchingDishes = matchingDishes.filter(
          (d) => d.prepMinutes + travelMinutes <= filters.maxEta!
        );
      }

      // Skip restaurant if query/price/eta/spice filters leave no match
      const hasItemFilter =
        Boolean(q) ||
        filters.maxPrice !== undefined ||
        filters.spiceLevel !== undefined ||
        filters.maxEta !== undefined;

      if (hasItemFilter && matchingDishes.length === 0) {
        return null;
      }

      const poolForStats = matchingDishes.length > 0 ? matchingDishes : safeDishes;
      const minPrep =
        poolForStats.length > 0
          ? Math.min(...poolForStats.map((d) => d.prepMinutes))
          : 15;
      const minPrice =
        poolForStats.length > 0
          ? Math.min(...poolForStats.map((d) => d.price))
          : null;

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: options.wrapForMcp
          ? wrapRestaurantData(r.description)
          : sanitizeDescription(r.description),
        rating: r.rating,
        open_hours: r.openHours,
        is_open: r.isOpen,
        price_band: r.priceBand,
        distance_km: distanceKm,
        eta_minutes: minPrep + travelMinutes,
        min_safe_dish_price: minPrice,
        matching_safe_dishes: matchingDishes.length,
        sample_dishes: matchingDishes.slice(0, 4).map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          spice_level: d.spiceLevel,
          eta_minutes: d.prepMinutes + travelMinutes,
        })),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 20);

  return {
    city,
    user_diet: user.diet,
    user_allergens: user.allergens,
    count: results.length,
    restaurants: results,
  };
}

export interface GetMenuFilters {
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  safeOnly?: boolean;
}

export async function getMenu(
  userId: string,
  restaurantId: string,
  filters: GetMenuFilters = {},
  options: { wrapForMcp?: boolean } = {}
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error('USER_NOT_FOUND: User not found.');

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: { orderBy: { id: 'asc' } } },
  });

  if (!restaurant) {
    throw new Error(`NOT_FOUND: Restaurant ${restaurantId} not found.`);
  }

  const travelMinutes = calculateTravelMinutes(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );
  const distanceKm = Number(
    haversineDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng).toFixed(2)
  );

  let dishes = restaurant.dishes.map((d) => {
    const safeForUser = isDishSafeForUser(d, user);
    return {
      id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prepMinutes,
      eta_minutes: d.prepMinutes + travelMinutes,
      rating: d.rating,
      safe_for_user: safeForUser,
    };
  });

  if (filters.safeOnly) {
    dishes = dishes.filter((d) => d.safe_for_user);
  }
  if (filters.maxPrice !== undefined) {
    dishes = dishes.filter((d) => d.price <= filters.maxPrice!);
  }
  if (filters.minSpice !== undefined) {
    dishes = dishes.filter((d) => d.spice_level >= filters.minSpice!);
  }
  if (filters.maxSpice !== undefined) {
    dishes = dishes.filter((d) => d.spice_level <= filters.maxSpice!);
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: options.wrapForMcp
        ? wrapRestaurantData(restaurant.description)
        : sanitizeDescription(restaurant.description),
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      price_band: restaurant.priceBand,
      distance_km: distanceKm,
    },
    dish_count: dishes.length,
    dishes,
  };
}

export async function addToCart(
  userId: string,
  dishId: string,
  quantity: number
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error('USER_NOT_FOUND: User not found.');

  // Removing item when quantity <= 0
  if (quantity <= 0) {
    await prisma.cartItem.deleteMany({
      where: { userId, dishId },
    });
    return viewCart(userId);
  }

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new Error(`NOT_FOUND: Dish ${dishId} not found.`);
  }

  // Enforce all code-level guardrails before mutating cart
  assertRestaurantOpen(dish.restaurant);
  assertAllergenSafe(dish, user);
  assertDietSafe(dish, user);

  // If cart currently has items from a different restaurant, replace cart for single-restaurant delivery
  const existingItems = await prisma.cartItem.findMany({
    where: { userId },
  });
  const hasDifferentRestaurant = existingItems.some(
    (item) => item.restaurantId !== dish.restaurantId
  );
  if (hasDifferentRestaurant) {
    await prisma.cartItem.deleteMany({
      where: { userId, restaurantId: { not: dish.restaurantId } },
    });
  }

  await prisma.cartItem.upsert({
    where: {
      userId_dishId: { userId, dishId },
    },
    update: { quantity },
    create: {
      userId,
      restaurantId: dish.restaurantId,
      dishId,
      quantity,
    },
  });

  return viewCart(userId);
}

export async function clearCart(userId: string) {
  await prisma.cartItem.deleteMany({ where: { userId } });
  return viewCart(userId);
}

export async function viewCart(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error('USER_NOT_FOUND: User not found.');

  const cartItems = await prisma.cartItem.findMany({
    where: { userId },
    include: {
      dish: true,
      restaurant: true,
    },
    orderBy: { updatedAt: 'asc' },
  });

  if (cartItems.length === 0) {
    return {
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      estimated_total: 0,
      eta_minutes: 0,
    };
  }

  const restaurant = cartItems[0].restaurant;
  const travelMinutes = calculateTravelMinutes(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );
  const maxPrep = Math.max(...cartItems.map((ci) => ci.dish.prepMinutes));

  const items = cartItems.map((ci) => ({
    id: ci.id,
    dish_id: ci.dishId,
    name: ci.dish.name,
    veg_type: ci.dish.vegType,
    jain_friendly: ci.dish.jainFriendly,
    spice_level: ci.dish.spiceLevel,
    allergens: ci.dish.allergens,
    unit_price: ci.dish.price,
    quantity: ci.quantity,
    line_total: ci.dish.price * ci.quantity,
  }));

  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE_DEFAULT;
  const taxes = Math.round(subtotal * TAX_RATE);
  const estimatedTotal = subtotal + deliveryFee + taxes;

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
    },
    items,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal,
    delivery_fee: deliveryFee,
    taxes,
    estimated_total: estimatedTotal,
    eta_minutes: maxPrep + travelMinutes,
  };
}

export async function previewOrder(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error('USER_NOT_FOUND: User not found.');

  const cartItems = await prisma.cartItem.findMany({
    where: { userId },
    include: {
      dish: true,
      restaurant: true,
    },
    orderBy: { dishId: 'asc' },
  });

  if (cartItems.length === 0) {
    throw new GuardrailError(
      'EMPTY_CART',
      'EMPTY_CART: Your cart is empty. Add items before previewing an order.'
    );
  }

  const restaurant = cartItems[0].restaurant;
  // Re-validate restaurant open status and all dish safety guardrails
  assertRestaurantOpen(restaurant);
  for (const ci of cartItems) {
    assertAllergenSafe(ci.dish, user);
    assertDietSafe(ci.dish, user);
  }

  const travelMinutes = calculateTravelMinutes(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );
  const maxPrep = Math.max(...cartItems.map((ci) => ci.dish.prepMinutes));
  const etaMinutes = maxPrep + travelMinutes;

  const snapshot = cartItems.map((ci) => ({
    dish_id: ci.dishId,
    name: ci.dish.name,
    unit_price: ci.dish.price,
    quantity: ci.quantity,
    line_total: ci.dish.price * ci.quantity,
  }));

  const subtotal = snapshot.reduce((sum, i) => sum + i.line_total, 0);
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE_DEFAULT;
  const taxes = Math.round(subtotal * TAX_RATE);
  const totalAmount = subtotal + deliveryFee + taxes;
  const requiresHighValueConfirm = totalAmount > HIGH_VALUE_THRESHOLD;

  const cartHash = computeCartHash(
    cartItems.map((ci) => ({ dishId: ci.dishId, quantity: ci.quantity }))
  );
  const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS);

  const preview = await prisma.orderPreview.create({
    data: {
      userId,
      cartHash,
      cartSnapshot: snapshot as Prisma.InputJsonValue,
      subtotal,
      deliveryFee,
      taxes,
      totalAmount,
      etaMinutes,
      requiresHighValueConfirm,
      expiresAt,
      used: false,
    },
  });

  return {
    confirmation_id: preview.confirmationId,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
    },
    delivery_address: user.address,
    items: snapshot,
    subtotal,
    delivery_fee: deliveryFee,
    taxes,
    total_amount: totalAmount,
    eta_minutes: etaMinutes,
    requires_high_value_confirm: requiresHighValueConfirm,
    warning: requiresHighValueConfirm
      ? `HIGH_VALUE_ORDER: This order total (₹${totalAmount}) exceeds ₹${HIGH_VALUE_THRESHOLD}. Please ask the user for explicit second confirmation before placing the order with high_value_confirmed: true.`
      : null,
    expires_at: expiresAt.toISOString(),
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  highValueConfirmed = false
) {
  if (!confirmationId || !confirmationId.trim()) {
    throw new GuardrailError(
      'INVALID_CONFIRMATION',
      'INVALID_CONFIRMATION: A valid confirmation_id from preview_order is required before placing an order.'
    );
  }

  const preview = await prisma.orderPreview.findUnique({
    where: { confirmationId: confirmationId.trim() },
  });

  if (!preview || preview.userId !== userId) {
    throw new GuardrailError(
      'INVALID_CONFIRMATION',
      'INVALID_CONFIRMATION: Order preview not found for this user.'
    );
  }

  if (preview.used) {
    throw new GuardrailError(
      'CONFIRMATION_USED',
      'CONFIRMATION_USED: This confirmation_id has already been used. Call preview_order again.'
    );
  }

  if (preview.expiresAt.getTime() <= Date.now()) {
    throw new GuardrailError(
      'CONFIRMATION_EXPIRED',
      'CONFIRMATION_EXPIRED: This confirmation_id has expired. Call preview_order again.'
    );
  }

  const cartItems = await prisma.cartItem.findMany({
    where: { userId },
    include: { dish: true, restaurant: true },
  });

  if (cartItems.length === 0) {
    throw new GuardrailError(
      'EMPTY_CART',
      'EMPTY_CART: Your cart is empty. Add items and call preview_order first.'
    );
  }

  const currentHash = computeCartHash(
    cartItems.map((ci) => ({ dishId: ci.dishId, quantity: ci.quantity }))
  );

  if (currentHash !== preview.cartHash) {
    throw new GuardrailError(
      'CART_CHANGED',
      'CART_CHANGED: Your cart has changed since the preview was created. Please call preview_order again.'
    );
  }

  const restaurant = cartItems[0].restaurant;
  assertRestaurantOpen(restaurant);

  // High-value order gate (> ₹2,000)
  if (preview.requiresHighValueConfirm && highValueConfirmed !== true) {
    throw new GuardrailError(
      'HIGH_VALUE_CONFIRM_REQUIRED',
      `HIGH_VALUE_CONFIRM_REQUIRED: Order total is ₹${preview.totalAmount} (over ₹${HIGH_VALUE_THRESHOLD}). Explicit user confirmation is required by passing high_value_confirmed: true.`
    );
  }

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        userId,
        restaurantId: restaurant.id,
        items: preview.cartSnapshot as Prisma.InputJsonValue,
        totalAmount: preview.totalAmount,
        status: 'PLACED',
        etaMinutes: preview.etaMinutes,
      },
    });

    await tx.orderPreview.update({
      where: { confirmationId: preview.confirmationId },
      data: { used: true },
    });

    await tx.cartItem.deleteMany({
      where: { userId },
    });

    return created;
  });

  return {
    order_id: order.id,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
    },
    items: order.items,
    total_amount: order.totalAmount,
    status: order.status,
    eta_minutes: order.etaMinutes,
    created_at: order.createdAt.toISOString(),
  };
}

export async function trackOrder(userId: string, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true },
  });

  if (!order || order.userId !== userId) {
    throw new Error(`NOT_FOUND: Order ${orderId} not found.`);
  }

  const liveStatus = computeSimulatedStatus(order.createdAt, order.status);
  if (liveStatus !== order.status) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: liveStatus },
    });
  }

  return {
    order_id: order.id,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
    },
    items: order.items,
    total_amount: order.totalAmount,
    status: liveStatus,
    eta_minutes: order.etaMinutes,
    created_at: order.createdAt.toISOString(),
    updated_at: new Date().toISOString(),
    elapsed_seconds: Math.round((Date.now() - order.createdAt.getTime()) / 1000),
  };
}

export async function listOrders(userId: string) {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: { restaurant: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  const synced = await Promise.all(
    orders.map(async (order) => {
      const liveStatus = computeSimulatedStatus(order.createdAt, order.status);
      if (liveStatus !== order.status) {
        await prisma.order.update({
          where: { id: order.id },
          data: { status: liveStatus },
        });
      }
      return {
        order_id: order.id,
        restaurant: {
          id: order.restaurant.id,
          name: order.restaurant.name,
          city: order.restaurant.city,
        },
        items: order.items,
        total_amount: order.totalAmount,
        status: liveStatus,
        eta_minutes: order.etaMinutes,
        created_at: order.createdAt.toISOString(),
        elapsed_seconds: Math.round((Date.now() - order.createdAt.getTime()) / 1000),
      };
    })
  );

  return { orders: synced };
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true },
  });

  if (!order || order.userId !== userId) {
    throw new Error(`NOT_FOUND: Order ${orderId} not found.`);
  }

  const liveStatus = computeSimulatedStatus(order.createdAt, order.status);

  if (liveStatus === 'CANCELLED') {
    return {
      order_id: order.id,
      status: 'CANCELLED',
      message: 'Order is already cancelled.',
    };
  }

  if (liveStatus !== 'PLACED' && liveStatus !== 'ACCEPTED') {
    throw new GuardrailError(
      'CANCEL_NOT_ALLOWED',
      `CANCEL_NOT_ALLOWED: Cannot cancel order because its current status is ${liveStatus}. Cancellation is only allowed in PLACED or ACCEPTED status.`
    );
  }

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status: 'CANCELLED' },
  });

  return {
    order_id: updated.id,
    status: updated.status,
    message: 'Order cancelled successfully.',
  };
}
