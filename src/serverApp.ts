import express, { type NextFunction, type Request, type Response } from 'express';
import {
  claimAdminPasscode,
  createExpense,
  createGroup,
  createLocalUser,
  deleteExpense,
  getAdminOverview,
  getAdminPasscodeRecord,
  getGroupDashboard,
  getMonthlyReport,
  getUserGroups,
  getUserWithPasswordByEmail,
  HttpError,
  joinGroupByInviteCode,
  leaveGroup,
  updateExpense,
  updateUserName,
  type UserRecord,
} from './db/queries.ts';
import {
  hashPassword,
  signAdminToken,
  signSessionToken,
  verifyAdminToken,
  verifyPassword,
  verifyTimingSafeSecret,
} from './lib/session.ts';
import { isSpecialUserEmail } from './lib/specialUser.ts';
import {
  type AuthRequest,
  requireAuth,
  SESSION_COOKIE_NAME,
} from './middleware/auth.ts';

const adminAttemptTracker = new Map<number, { count: number; resetAt: number }>();

function checkAdminRateLimit(userId: number) {
  const now = Date.now();
  const entry = adminAttemptTracker.get(userId);
  if (entry && entry.resetAt > now && entry.count >= 8) {
    throw new HttpError(429, 'Too many incorrect admin password attempts. Please wait 10 minutes.');
  }
}

function recordFailedAdminAttempt(userId: number) {
  const now = Date.now();
  const entry = adminAttemptTracker.get(userId);
  if (!entry || entry.resetAt <= now) {
    adminAttemptTracker.set(userId, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearAdminAttempts(userId: number) {
  adminAttemptTracker.delete(userId);
}

export type GroupBroadcastFn = (
  groupId: number,
  event: string,
  payload?: Record<string, unknown>
) => void;

function serializeUser(user: UserRecord) {
  return {
    ...user,
    isSpecial: isSpecialUserEmail(user.email),
  };
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=604800; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(req: Request, res: Response) {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attrs}`);
}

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

export function createExpressApp(broadcastToGroup: GroupBroadcastFn = () => {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const dbConfigured = Boolean(
      process.env.SQL_HOST &&
        process.env.SQL_USER &&
        process.env.SQL_PASSWORD &&
        process.env.SQL_DB_NAME
    );
    res.json({ ok: true, dbConfigured });
  });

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

      setSessionCookie(req, res, token);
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

      setSessionCookie(req, res, token);
      res.json({ token, user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ user: serializeUser(req.dbUser!) });
  });

  app.patch(
    '/api/auth/profile',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
      try {
        const { name } = req.body ?? {};
        if (typeof name !== 'string') {
          throw new HttpError(400, 'Name is required.');
        }
        const updated = await updateUserName(req.dbUser!.id, name);
        const userGroups = await getUserGroups(req.dbUser!.id);
        for (const g of userGroups) {
          broadcastToGroup(g.id, 'member:updated', {
            actorName: updated.name,
            actorId: updated.id,
          });
        }
        res.json({ user: serializeUser(updated) });
      } catch (err) {
        next(err);
      }
    }
  );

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

  app.post(
    '/api/groups/join',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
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
    }
  );

  app.get(
    '/api/groups/:groupId',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
      try {
        const groupId = parseGroupId(String(req.params.groupId));
        const dashboard = await getGroupDashboard(groupId, req.dbUser!.id);
        res.json(dashboard);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/groups/:groupId/leave',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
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
    }
  );

  // --- Expense Routes ---

  app.post(
    '/api/groups/:groupId/expenses',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
      try {
        const groupId = parseGroupId(String(req.params.groupId));
        const { amount, description, expenseDate, idempotencyKey, paidByUserId } =
          req.body ?? {};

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
    }
  );

  app.patch(
    '/api/groups/:groupId/expenses/:expenseId',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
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
    }
  );

  app.delete(
    '/api/groups/:groupId/expenses/:expenseId',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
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
    }
  );

  // --- Monthly Reports Route ---

  app.get(
    '/api/groups/:groupId/reports',
    requireAuth,
    async (req: AuthRequest, res: Response, next: NextFunction) => {
      try {
        const groupId = parseGroupId(String(req.params.groupId));
        const now = new Date();
        const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
          2,
          '0'
        )}`;
        const month =
          typeof req.query.month === 'string' && req.query.month
            ? req.query.month
            : defaultMonth;

        const report = await getMonthlyReport(groupId, req.dbUser!.id, month);
        res.json(report);
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Admin Routes ---

  app.get('/api/admin/status', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      const configured = Boolean(envPasscode) || Boolean(await getAdminPasscodeRecord());
      const adminHeader = req.headers['x-admin-token'];
      const unlocked =
        typeof adminHeader === 'string' &&
        Boolean(verifyAdminToken(adminHeader, req.dbUser!.id));
      res.json({ configured, unlocked });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/claim', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        throw new HttpError(403, 'Admin password is already configured on the server.');
      }

      const { password } = req.body ?? {};
      if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
        throw new HttpError(400, 'Admin password must be between 6 and 128 characters.');
      }

      const passcodeHash = await hashPassword(password);
      const claimed = await claimAdminPasscode({
        userId: req.dbUser!.id,
        passcodeHash,
      });

      if (!claimed) {
        throw new HttpError(409, 'Admin password has already been set up.');
      }

      const adminToken = signAdminToken(req.dbUser!.id);
      res.status(201).json({ adminToken });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/unlock', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      checkAdminRateLimit(req.dbUser!.id);

      const { password } = req.body ?? {};
      if (typeof password !== 'string' || !password || password.length > 128) {
        throw new HttpError(400, 'Admin password is required.');
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      let valid = false;

      if (envPasscode) {
        valid = verifyTimingSafeSecret(password, envPasscode);
      } else {
        const record = await getAdminPasscodeRecord();
        if (!record) {
          throw new HttpError(400, 'Admin password has not been set up yet.');
        }
        valid = await verifyPassword(password, record.passcodeHash);
      }

      if (!valid) {
        recordFailedAdminAttempt(req.dbUser!.id);
        throw new HttpError(401, 'Incorrect admin password.');
      }

      clearAdminAttempts(req.dbUser!.id);
      const adminToken = signAdminToken(req.dbUser!.id);
      res.json({ adminToken });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/overview', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const adminHeader = req.headers['x-admin-token'];
      if (
        typeof adminHeader !== 'string' ||
        !verifyAdminToken(adminHeader, req.dbUser!.id)
      ) {
        throw new HttpError(403, 'Admin access locked. Please enter the admin password.');
      }

      const overview = await getAdminOverview();
      res.json(overview);
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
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

  return app;
}
