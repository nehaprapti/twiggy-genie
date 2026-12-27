import { Router } from 'express';
import { z } from 'zod';
import {
  createEvalToken,
  getUserProfile,
  loginUser,
  signupUser,
  updateUserProfile,
} from '../services/auth.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

export const authRouter = Router();

const dietEnum = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1),
  city: z.string().min(1),
  address: z.string().optional(),
  diet: dietEnum.optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  diet: dietEnum.optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().optional(),
});

const evalTokenSchema = z.object({
  diet: dietEnum,
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().min(1),
  budget: z.number().int().positive().optional(),
});

authRouter.post('/auth/signup', async (req, res) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
      return;
    }
    const result = await signupUser(parsed.data);
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Signup failed';
    const status = message.startsWith('EMAIL_EXISTS') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

authRouter.post('/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
      return;
    }
    const result = await loginUser(parsed.data);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    const status = message.startsWith('INVALID_CREDENTIALS') ? 401 : 500;
    res.status(status).json({ error: message });
  }
});

authRouter.get('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await getUserProfile(req.userId!);
    res.json({ user: profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load profile';
    res.status(404).json({ error: message });
  }
});

authRouter.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
      return;
    }
    const profile = await updateUserProfile(req.userId!, parsed.data);
    res.json({ user: profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update profile';
    res.status(400).json({ error: message });
  }
});

authRouter.post('/eval/token', async (req, res) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid eval token payload', details: parsed.error.flatten() });
      return;
    }
    const result = await createEvalToken(parsed.data);
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create eval token';
    res.status(500).json({ error: message });
  }
});
