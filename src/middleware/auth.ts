import type { NextFunction, Request, Response } from 'express';
import {
  getOrCreateGoogleUser,
  getUserByUid,
  type UserRecord,
} from '../db/queries.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session.ts';

export interface AuthRequest extends Request {
  dbUser?: UserRecord;
}

export const SESSION_COOKIE_NAME = 'hisab_session';

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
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
  let token = '';
  let usedCookie = false;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  }

  if (!token) {
    const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
    if (cookieToken) {
      token = cookieToken;
      usedCookie = true;
    }
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  // CSRF check for cookie-authenticated mutations
  if (usedCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    const xRequestedWith = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    let originHostMatches = false;
    if (origin && host) {
      try {
        originHostMatches = new URL(origin).host === host;
      } catch {
        originHostMatches = false;
      }
    }
    if (xRequestedWith !== 'Hisab' && !originHostMatches) {
      return res.status(403).json({ error: 'Cross-site request rejected.' });
    }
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
