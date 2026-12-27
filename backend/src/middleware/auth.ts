import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../services/auth.js';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  bearerToken?: string;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing Bearer token' });
    return;
  }

  try {
    const { userId } = verifyToken(token);
    req.userId = userId;
    req.bearerToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
}
