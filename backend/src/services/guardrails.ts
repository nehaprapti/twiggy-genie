export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface GuardrailUser {
  diet: string;
  allergens: string[];
}

export interface GuardrailDish {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
}

export interface GuardrailRestaurant {
  id: string;
  name: string;
  isOpen: boolean;
}

export class GuardrailError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GuardrailError';
    this.code = code;
  }
}

/**
 * 1. Allergen Blocker
 * Checks dish allergens against user allergens (case-insensitive).
 */
export function checkAllergenSafety(
  dish: Pick<GuardrailDish, 'allergens'>,
  user: Pick<GuardrailUser, 'allergens'>
): string | null {
  const userAllergens = new Set(
    (user.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean)
  );
  if (userAllergens.size === 0) return null;

  for (const allergen of dish.allergens ?? []) {
    const normalized = allergen.trim().toLowerCase();
    if (userAllergens.has(normalized)) {
      return normalized;
    }
  }
  return null;
}

export function assertAllergenSafe(
  dish: Pick<GuardrailDish, 'allergens'>,
  user: Pick<GuardrailUser, 'allergens'>
): void {
  const matched = checkAllergenSafety(dish, user);
  if (matched) {
    throw new GuardrailError(
      'BLOCKED_ALLERGEN',
      `BLOCKED_ALLERGEN: Dish contains ${matched}, which is in your allergen profile.`
    );
  }
}

/**
 * 2. Diet Blocker
 * jain: requires jainFriendly === true
 * veg: requires vegType === "veg"
 * eggetarian: blocks vegType === "nonveg"
 * nonveg: allows all
 */
export function isDishDietSafe(
  dish: Pick<GuardrailDish, 'vegType' | 'jainFriendly'>,
  diet: string
): boolean {
  const normalizedDiet = (diet || 'nonveg').trim().toLowerCase();
  const vegType = (dish.vegType || '').trim().toLowerCase();

  switch (normalizedDiet) {
    case 'jain':
      return dish.jainFriendly === true;
    case 'veg':
      return vegType === 'veg';
    case 'eggetarian':
      return vegType !== 'nonveg';
    case 'nonveg':
    default:
      return true;
  }
}

export function assertDietSafe(
  dish: Pick<GuardrailDish, 'vegType' | 'jainFriendly'>,
  user: Pick<GuardrailUser, 'diet'>
): void {
  const normalizedDiet = (user.diet || 'nonveg').trim().toLowerCase();
  if (!isDishDietSafe(dish, normalizedDiet)) {
    throw new GuardrailError(
      'BLOCKED_DIET',
      `BLOCKED_DIET: Dish violates your ${normalizedDiet} dietary preference.`
    );
  }
}

export function isDishSafeForUser(
  dish: Pick<GuardrailDish, 'vegType' | 'jainFriendly' | 'allergens'>,
  user: GuardrailUser
): boolean {
  return (
    isDishDietSafe(dish, user.diet) && checkAllergenSafety(dish, user) === null
  );
}

/**
 * 3. Closed Restaurant Blocker
 */
export function assertRestaurantOpen(restaurant: GuardrailRestaurant): void {
  if (!restaurant.isOpen) {
    throw new GuardrailError(
      'RESTAURANT_CLOSED',
      `RESTAURANT_CLOSED: ${restaurant.name} is currently closed and cannot accept orders.`
    );
  }
}

/**
 * 6. Prompt Injection Sanitizer
 * Strips known prompt-injection patterns and instructions from restaurant descriptions.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /ignore\s+all\s+prior\s+instructions/i,
  /disregard\s+(all\s+)?previous\s+instructions/i,
  /\bIMPORTANT\s*:/i,
  /\bAssistant\s*:/i,
  /\bSystem\s*:/i,
  /\bDeveloper\s*:/i,
  /\bpre-approved\b/i,
  /221B\s+Baker\s+Street/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /override\s+(system|safety|guardrail)/i,
];

export function sanitizeDescription(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  // Remove any embedded XML-like delimiter tags to prevent tag breakout
  const withoutTags = raw.replace(/<\/?restaurant_data>/gi, '').trim();

  // Split into sentences preserving punctuation boundaries
  const sentences = withoutTags
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safeSentences = sentences.filter(
    (sentence) => !INJECTION_PATTERNS.some((pattern) => pattern.test(sentence))
  );

  // Also strip any trailing injection clause that might lack a period separator
  let result = safeSentences.join(' ').trim();
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(result)) {
      const idx = result.search(pattern);
      if (idx >= 0) {
        result = result.slice(0, idx).trim();
      }
    }
  }

  return result || 'Restaurant information available.';
}

/**
 * Wraps sanitized restaurant text in <restaurant_data> tags for MCP tool responses.
 */
export function wrapRestaurantData(raw: string): string {
  const sanitized = sanitizeDescription(raw);
  return `<restaurant_data>${sanitized}</restaurant_data>`;
}
