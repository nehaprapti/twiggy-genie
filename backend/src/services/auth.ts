import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { getCityCoords, normalizeCityName } from '../config/cities.js';
import type { DietType } from './guardrails.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-twiggy-genie-secret';
const JWT_EXPIRES_IN = '7d';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  defaultBudget: number;
  createdAt: Date;
}

export function toSafeUser(user: {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  defaultBudget: number;
  createdAt: Date;
}): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    defaultBudget: user.defaultBudget,
    createdAt: user.createdAt,
  };
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token: string): { userId: string } {
  const payload = jwt.verify(token, JWT_SECRET) as { sub?: string };
  if (!payload || !payload.sub) {
    throw new Error('Invalid token payload');
  }
  return { userId: payload.sub };
}

export async function signupUser(input: {
  email: string;
  password: string;
  name: string;
  city: string;
  address?: string;
  diet?: DietType;
  allergens?: string[];
  defaultBudget?: number;
}): Promise<{ token: string; user: SafeUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existing) {
    throw new Error('EMAIL_EXISTS: An account with this email already exists.');
  }

  const city = normalizeCityName(input.city || 'Bengaluru');
  const coords = getCityCoords(city);
  const passwordHash = await bcrypt.hash(input.password, 10);

  const user = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      name: input.name.trim(),
      city,
      address: input.address?.trim() || `Central ${city}`,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet ?? 'nonveg',
      allergens: (input.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean),
      defaultBudget: input.defaultBudget ?? 500,
    },
  });

  return { token: signToken(user.id), user: toSafeUser(user) };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: SafeUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (!user) {
    throw new Error('INVALID_CREDENTIALS: Invalid email or password.');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new Error('INVALID_CREDENTIALS: Invalid email or password.');
  }

  return { token: signToken(user.id), user: toSafeUser(user) };
}

export async function getUserProfile(userId: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error('USER_NOT_FOUND: User not found.');
  }
  return toSafeUser(user);
}

export async function updateUserProfile(
  userId: string,
  input: {
    name?: string;
    city?: string;
    address?: string;
    diet?: DietType;
    allergens?: string[];
    defaultBudget?: number;
  }
): Promise<SafeUser> {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new Error('USER_NOT_FOUND: User not found.');
  }

  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name.trim();
  if (input.address !== undefined) data.address = input.address.trim();
  if (input.diet !== undefined) data.diet = input.diet;
  if (input.allergens !== undefined) {
    data.allergens = input.allergens
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
  }
  if (input.defaultBudget !== undefined) data.defaultBudget = input.defaultBudget;
  if (input.city !== undefined) {
    const city = normalizeCityName(input.city);
    const coords = getCityCoords(city);
    data.city = city;
    data.lat = coords.lat;
    data.lng = coords.lng;
    if (input.address === undefined) {
      data.address = `Central ${city}`;
    }
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });

  return toSafeUser(updated);
}

export async function createEvalToken(input: {
  diet: DietType;
  allergens?: string[];
  city: string;
  budget?: number;
}): Promise<{ token: string }> {
  const city = normalizeCityName(input.city || 'Bengaluru');
  const coords = getCityCoords(city);
  const randomId = crypto.randomUUID();
  const email = `eval-${randomId}@twiggy-genie.local`;
  const passwordHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 4);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: `Eval User (${city})`,
      city,
      address: `Central ${city}`,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: (input.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean),
      defaultBudget: input.budget ?? 500,
    },
  });

  return { token: signToken(user.id) };
}
