import { NextFunction, Request, Response } from 'express';
import {
  getOrCreateGoogleUser,
  getUserByUid,
  UserRecord,
} from '../db/queries.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session.ts';

export interface AuthRequest extends Request {
  dbUser?: UserRecord;
}

export async function resolveUserFromToken(token: string): Promise<UserRecord | null> {
  if (!token) return null;

  if (token.startsWith('local.')) {
    const payload = verifySessionToken(token);
    if (!payload) return null;
    return await getUserByUid(payload.uid);
  }

  const decoded = await adminAuth.verifyIdToken(token);
  if (!decoded.uid || !decoded.email) {
    return null;
  }

  return await getOrCreateGoogleUser({
    uid: decoded.uid,
    email: decoded.email,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  });
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
    req.dbUser = user;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
};
