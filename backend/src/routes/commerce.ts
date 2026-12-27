import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerce.js';
import { GuardrailError } from '../services/guardrails.js';

export const commerceRouter = Router();

commerceRouter.use(requireAuth);

function handleError(res: import('express').Response, err: unknown) {
  if (err instanceof GuardrailError) {
    res.status(400).json({ code: err.code, error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal error';
  if (message.startsWith('NOT_FOUND')) {
    res.status(404).json({ error: message });
    return;
  }
  res.status(500).json({ error: message });
}

commerceRouter.get('/restaurants', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await searchRestaurants(req.userId!, {
      query: req.query.query as string | undefined,
      cuisine: req.query.cuisine as string | undefined,
      city: req.query.city as string | undefined,
      maxPrice: req.query.max_price ? Number(req.query.max_price) : undefined,
      minRating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      maxEta: req.query.max_eta ? Number(req.query.max_eta) : undefined,
      spiceLevel: req.query.spice_level ? Number(req.query.spice_level) : undefined,
      openOnly: req.query.open_only === 'false' ? false : true,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await getMenu(req.userId!, String(req.params.id), {
      maxPrice: req.query.max_price ? Number(req.query.max_price) : undefined,
      minSpice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      maxSpice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
      safeOnly: req.query.safe_only === 'true',
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.get('/cart', async (req: AuthenticatedRequest, res) => {
  try {
    const cart = await viewCart(req.userId!);
    res.json(cart);
  } catch (err) {
    handleError(res, err);
  }
});

const cartUpdateSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int(),
});

commerceRouter.post('/cart', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = cartUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart payload', details: parsed.error.flatten() });
      return;
    }
    const cart = await addToCart(req.userId!, parsed.data.dish_id, parsed.data.quantity);
    res.json(cart);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.delete('/cart', async (req: AuthenticatedRequest, res) => {
  try {
    const cart = await clearCart(req.userId!);
    res.json(cart);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.post('/orders/preview', async (req: AuthenticatedRequest, res) => {
  try {
    const preview = await previewOrder(req.userId!);
    res.json(preview);
  } catch (err) {
    handleError(res, err);
  }
});

const placeOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  high_value_confirmed: z.boolean().optional().default(false),
});

commerceRouter.post('/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order payload', details: parsed.error.flatten() });
      return;
    }
    const order = await placeOrder(
      req.userId!,
      parsed.data.confirmation_id,
      parsed.data.high_value_confirmed
    );
    res.status(201).json(order);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.get('/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await listOrders(req.userId!);
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.get('/orders/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const order = await trackOrder(req.userId!, String(req.params.id));
    res.json(order);
  } catch (err) {
    handleError(res, err);
  }
});

commerceRouter.post('/orders/:id/cancel', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await cancelOrder(req.userId!, String(req.params.id));
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});
