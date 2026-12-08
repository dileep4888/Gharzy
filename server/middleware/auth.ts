import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.ts';

export interface AdminJwtPayload {
  sub: string;
  email: string;
  role: string;
}

export interface AdminRequest extends Request {
  admin?: AdminJwtPayload;
}

export function signAdminToken(payload: AdminJwtPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: '12h',
    issuer: 'gharzy-api',
  });
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret, { issuer: 'gharzy-api' }) as AdminJwtPayload;
    if (!decoded || decoded.role !== 'admin') {
      res.status(403).json({ error: 'Insufficient permissions.' });
      return;
    }
    req.admin = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}
