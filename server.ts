import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createExpense,
  createGroup,
  createLocalUser,
  deleteExpense,
  getGroupDashboard,
  getMonthlyReport,
  getUserGroups,
  getUserWithPasswordByEmail,
  HttpError,
  isGroupMember,
  joinGroupByInviteCode,
  leaveGroup,
  updateExpense,
  updateUserName,
  UserRecord,
} from './src/db/queries.ts';
import { hashPassword, signSessionToken, verifyPassword } from './src/lib/session.ts';
import { isSpecialUserEmail } from './src/lib/specialUser.ts';
import {
  AuthRequest,
  requireAuth,
  resolveUserFromToken,
  SESSION_COOKIE_NAME,
} from './src/middleware/auth.ts';

function serializeUser(user: UserRecord) {
  return {
    ...user,
    isSpecial: isSpecialUserEmail(user.email),
  };
}

function setSessionCookie(res: Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

const PORT = 3000;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  user: UserRecord | null;
  groupIds: Set<number>;
}

const clients = new Map<WebSocket, ClientMeta>();

function broadcastToGroup(
  groupId: number,
  event: string,
  payload: Record<string, unknown> = {}
) {
  const message = JSON.stringify({
    type: 'group:changed',
    groupId,
    event,
    ...payload,
    timestamp: Date.now(),
  });

  for (const [ws, meta] of clients.entries()) {
    if (
      ws.readyState === WebSocket.OPEN &&
      meta.user !== null &&
      meta.groupIds.has(groupId)
    ) {
      ws.send(message);
    }
  }
}

wss.on('connection', (ws) => {
  clients.set(ws, { user: null, groupIds: new Set() });

  ws.on('message', async (raw) => {
    try {
      const data = JSON.parse(raw.toString()) as {
        type?: string;
        token?: string;
        groupId?: number;
      };
      const meta = clients.get(ws);
      if (!meta) return;

      if (data.type === 'auth' && typeof data.token === 'string') {
        const user = await resolveUserFromToken(data.token);
        if (user) {
          meta.user = user;
          ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
        } else {
          ws.send(JSON.stringify({ type: 'auth:error' }));
        }
        return;
      }

      if (data.type === 'subscribe' && typeof data.groupId === 'number') {
        if (!meta.user) return;
        const allowed = await isGroupMember(data.groupId, meta.user.id);
        if (allowed) {
          meta.groupIds.add(data.groupId);
          ws.send(JSON.stringify({ type: 'subscribed', groupId: data.groupId }));
        }
        return;
      }

      if (data.type === 'unsubscribe' && typeof data.groupId === 'number') {
        meta.groupIds.delete(data.groupId);
      }
    } catch {
      // Ignore malformed WebSocket frames
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

function parseGroupId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Invalid group identifier.');
  }
  return id;
}

function parseExpenseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Invalid expense identifier.');
  }
  return id;
}

// --- Authentication Routes ---

app.post('/api/auth/signup', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, email, password } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
      throw new HttpError(400, 'Please enter your name (1 to 80 characters).');
    }
    if (
      typeof email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      throw new HttpError(400, 'Please enter a valid email address.');
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      throw new HttpError(400, 'Password must be between 8 and 128 characters.');
    }

    const passwordHash = await hashPassword(password);
    const user = await createLocalUser({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
    });

    const token = signSessionToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
    });

    setSessionCookie(res, token);
    res.status(201).json({ token, user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || !email.trim()) {
      throw new HttpError(400, 'Email is required.');
    }
    if (typeof password !== 'string' || !password) {
      throw new HttpError(400, 'Password is required.');
    }

    const found = await getUserWithPasswordByEmail(email);
    if (!found || !found.passwordHash) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const user: UserRecord = {
      id: found.id,
      uid: found.uid,
      name: found.name,
      email: found.email,
      createdAt: found.createdAt,
    };

    const token = signSessionToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
    });

    setSessionCookie(res, token);
    res.json({ token, user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: serializeUser(req.dbUser!) });
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name } = req.body ?? {};
    if (typeof name !== 'string') {
      throw new HttpError(400, 'Name is required.');
    }
    const updated = await updateUserName(req.dbUser!.id, name);
    const userGroups = await getUserGroups(req.dbUser!.id);
    for (const g of userGroups) {
      broadcastToGroup(g.id, 'member:updated', { actorName: updated.name, actorId: updated.id });
    }
    res.json({ user: serializeUser(updated) });
  } catch (err) {
    next(err);
  }
});

// --- Group Routes ---

app.get('/api/groups', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userGroups = await getUserGroups(req.dbUser!.id);
    res.json({ groups: userGroups });
  } catch (err) {
    next(err);
  }
});

app.post('/api/groups', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name } = req.body ?? {};
    if (typeof name !== 'string') {
      throw new HttpError(400, 'Group name is required.');
    }
    const group = await createGroup(req.dbUser!.id, name);
    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
});

app.post('/api/groups/join', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { inviteCode } = req.body ?? {};
    if (typeof inviteCode !== 'string') {
      throw new HttpError(400, 'Invitation code is required.');
    }
    const result = await joinGroupByInviteCode(req.dbUser!.id, inviteCode);
    if (!result.alreadyMember) {
      broadcastToGroup(result.group.id, 'member:joined', {
        actorName: req.dbUser!.name,
        actorId: req.dbUser!.id,
      });
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get('/api/groups/:groupId', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    const dashboard = await getGroupDashboard(groupId, req.dbUser!.id);
    res.json(dashboard);
  } catch (err) {
    next(err);
  }
});

app.post('/api/groups/:groupId/leave', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    await leaveGroup(groupId, req.dbUser!.id);
    broadcastToGroup(groupId, 'member:left', {
      actorName: req.dbUser!.name,
      actorId: req.dbUser!.id,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Expense Routes ---

app.post('/api/groups/:groupId/expenses', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    const { amount, description, expenseDate, idempotencyKey, paidByUserId } = req.body ?? {};

    const numericAmount = typeof amount === 'number' ? amount : Number(amount);
    if (typeof description !== 'string' || typeof expenseDate !== 'string') {
      throw new HttpError(400, 'Amount, description, and date are required.');
    }

    const parsedPaidBy =
      typeof paidByUserId === 'number' && Number.isInteger(paidByUserId)
        ? paidByUserId
        : undefined;

    const result = await createExpense({
      groupId,
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      paidByUserId: parsedPaidBy,
      amount: numericAmount,
      description,
      expenseDate,
      idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
    });

    if (!result.deduplicated) {
      broadcastToGroup(groupId, 'expense:created', {
        actorName: req.dbUser!.name,
        actorId: req.dbUser!.id,
        expense: result.expense,
      });
    }

    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/groups/:groupId/expenses/:expenseId', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    const expenseId = parseExpenseId(String(req.params.expenseId));
    const { amount, description, expenseDate } = req.body ?? {};

    const numericAmount = typeof amount === 'number' ? amount : Number(amount);
    if (typeof description !== 'string' || typeof expenseDate !== 'string') {
      throw new HttpError(400, 'Amount, description, and date are required.');
    }

    const expense = await updateExpense({
      groupId,
      expenseId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      amount: numericAmount,
      description,
      expenseDate,
    });

    broadcastToGroup(groupId, 'expense:updated', {
      actorName: req.dbUser!.name,
      actorId: req.dbUser!.id,
      expense,
    });

    res.json({ expense });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/groups/:groupId/expenses/:expenseId', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    const expenseId = parseExpenseId(String(req.params.expenseId));

    await deleteExpense({
      groupId,
      expenseId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
    });

    broadcastToGroup(groupId, 'expense:deleted', {
      actorName: req.dbUser!.name,
      actorId: req.dbUser!.id,
      expenseId,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Monthly Reports Route ---

app.get('/api/groups/:groupId/reports', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const groupId = parseGroupId(String(req.params.groupId));
    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : defaultMonth;

    const report = await getMonthlyReport(groupId, req.dbUser!.id, month);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

// --- Error Handler ---

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  const message =
    err instanceof Error && err.message
      ? err.message
      : 'An unexpected error occurred. Please try again.';
  res.status(500).json({ error: message });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
