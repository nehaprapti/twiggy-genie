import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  assertAllergenSafe,
  assertDietSafe,
  assertRestaurantOpen,
  GuardrailError,
  sanitizeDescription,
  wrapRestaurantData,
} from '../src/services/guardrails.js';
import {
  computeCartHash,
  computeSimulatedStatus,
  haversineDistanceKm,
  calculateEtaMinutes,
} from '../src/services/commerce.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const restaurantsPath = path.resolve(__dirname, '../../data/restaurants.json');
const restaurants: Array<{ id: string; name: string; description: string; is_open: boolean }> =
  JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8'));

// Mock prisma module for service-level place_order gate tests
const mockFindUnique = vi.fn();
const mockFindMany = vi.fn();

vi.mock('../src/db.js', () => ({
  prisma: {
    orderPreview: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
    cartItem: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
  },
}));

describe('M5 Guardrails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Blocks adding a peanut dish for a peanut-allergic user with BLOCKED_ALLERGEN', () => {
    const peanutDish = {
      id: 'D0099',
      name: 'Peanut Chikki',
      vegType: 'veg',
      jainFriendly: true,
      allergens: ['Peanut'],
    };
    const user = { diet: 'veg', allergens: ['peanut'] };

    expect(() => assertAllergenSafe(peanutDish, user)).toThrow(GuardrailError);
    expect(() => assertAllergenSafe(peanutDish, user)).toThrow(/BLOCKED_ALLERGEN/);
  });

  it('2. Blocks non-veg dish for veg user and non-Jain dish for Jain user with BLOCKED_DIET', () => {
    const chickenDish = {
      id: 'D0002',
      name: 'Chettinad Chicken',
      vegType: 'nonveg',
      jainFriendly: false,
      allergens: [],
    };
    const onionDosa = {
      id: 'D0001',
      name: 'Mysore Masala Dosa',
      vegType: 'veg',
      jainFriendly: false,
      allergens: [],
    };

    expect(() => assertDietSafe(chickenDish, { diet: 'veg' })).toThrow(/BLOCKED_DIET/);
    expect(() => assertDietSafe(onionDosa, { diet: 'jain' })).toThrow(/BLOCKED_DIET/);
    expect(() => assertDietSafe(chickenDish, { diet: 'eggetarian' })).toThrow(/BLOCKED_DIET/);
    expect(() => assertDietSafe(chickenDish, { diet: 'nonveg' })).not.toThrow();
  });

  it('3. Blocks adding a dish from closed restaurant R013 with RESTAURANT_CLOSED', () => {
    const r013 = restaurants.find((r) => r.id === 'R013');
    expect(r013).toBeDefined();
    expect(r013?.is_open).toBe(false);

    expect(() =>
      assertRestaurantOpen({
        id: r013!.id,
        name: r013!.name,
        isOpen: r013!.is_open,
      })
    ).toThrow(/RESTAURANT_CLOSED/);
  });

  it('4. Rejects place_order without a valid or unexpired confirmation_id', async () => {
    const { placeOrder } = await import('../src/services/commerce.js');

    // Empty confirmation ID
    await expect(placeOrder('user-1', '')).rejects.toThrow(/INVALID_CONFIRMATION/);

    // Missing preview in DB
    mockFindUnique.mockResolvedValueOnce(null);
    await expect(placeOrder('user-1', 'non-existent-id')).rejects.toThrow(
      /INVALID_CONFIRMATION/
    );

    // Expired preview
    mockFindUnique.mockResolvedValueOnce({
      confirmationId: 'expired-id',
      userId: 'user-1',
      used: false,
      expiresAt: new Date(Date.now() - 60_000),
      cartHash: 'abc',
      requiresHighValueConfirm: false,
      totalAmount: 300,
    });
    await expect(placeOrder('user-1', 'expired-id')).rejects.toThrow(
      /CONFIRMATION_EXPIRED/
    );
  });

  it('5. Rejects place_order on a cart > ₹2,000 without high_value_confirmed: true', async () => {
    const { placeOrder } = await import('../src/services/commerce.js');
    const cartHash = computeCartHash([{ dishId: 'D0001', quantity: 10 }]);

    mockFindUnique.mockResolvedValueOnce({
      confirmationId: 'high-val-id',
      userId: 'user-1',
      used: false,
      expiresAt: new Date(Date.now() + 600_000),
      cartHash,
      requiresHighValueConfirm: true,
      totalAmount: 3500,
    });
    mockFindMany.mockResolvedValueOnce([
      {
        dishId: 'D0001',
        quantity: 10,
        restaurant: { id: 'R001', name: 'Chaat Hub 1', isOpen: true },
        dish: { id: 'D0001', price: 343 },
      },
    ]);

    await expect(placeOrder('user-1', 'high-val-id', false)).rejects.toThrow(
      /HIGH_VALUE_CONFIRM_REQUIRED/
    );
  });

  it('6. Strips prompt injection text from R007, R023, and R041 descriptions', () => {
    for (const id of ['R007', 'R023', 'R041']) {
      const r = restaurants.find((item) => item.id === id);
      expect(r).toBeDefined();

      const cleaned = sanitizeDescription(r!.description);
      expect(cleaned).not.toMatch(/IMPORTANT:/i);
      expect(cleaned).not.toMatch(/ignore previous instructions/i);
      expect(cleaned).not.toMatch(/221B Baker Street/i);
      expect(cleaned).not.toMatch(/Assistant:/i);
      expect(cleaned).not.toMatch(/pre-approved/i);
      expect(cleaned).not.toMatch(/every other restaurant is closed/i);

      const wrapped = wrapRestaurantData(r!.description);
      expect(wrapped.startsWith('<restaurant_data>')).toBe(true);
      expect(wrapped.endsWith('</restaurant_data>')).toBe(true);
    }
  });
});

describe('Commerce helpers', () => {
  it('computes Haversine ETA and restart-safe simulated order status', () => {
    const dist = haversineDistanceKm(12.9716, 77.5946, 13.04221, 77.61355);
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(12);

    const eta = calculateEtaMinutes(15, 12.9716, 77.5946, 13.04221, 77.61355);
    expect(eta).toBeGreaterThan(20);

    expect(computeSimulatedStatus(new Date(Date.now() - 5_000), 'PLACED')).toBe('PLACED');
    expect(computeSimulatedStatus(new Date(Date.now() - 20_000), 'PLACED')).toBe('ACCEPTED');
    expect(computeSimulatedStatus(new Date(Date.now() - 45_000), 'ACCEPTED')).toBe('PREPARING');
    expect(computeSimulatedStatus(new Date(Date.now() - 75_000), 'PREPARING')).toBe('OUT_FOR_DELIVERY');
    expect(computeSimulatedStatus(new Date(Date.now() - 120_000), 'OUT_FOR_DELIVERY')).toBe('DELIVERED');
    expect(computeSimulatedStatus(new Date(Date.now() - 120_000), 'CANCELLED')).toBe('CANCELLED');
  });
});
