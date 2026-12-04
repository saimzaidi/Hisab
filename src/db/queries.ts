import crypto from 'crypto';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from './index.ts';
import { adminConfig, expenses, groupMembers, groups, users } from './schema.ts';
import { isSpecialUserEmail } from '../lib/specialUser.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface UserRecord {
  id: number;
  uid: string;
  name: string;
  email: string;
  createdAt: Date;
}

export interface GroupSummary {
  id: number;
  name: string;
  inviteCode: string;
  createdBy: number;
  createdAt: Date;
  memberCount: number;
  expenseCount: number;
  totalSpending: number;
}

export interface MemberContribution {
  userId: number;
  name: string;
  email: string;
  totalPaid: number;
  expenseCount: number;
  rank: number;
  sharePercent: number;
  isCurrentMember: boolean;
}

export interface ExpenseEntry {
  id: number;
  groupId: number;
  paidBy: number;
  paidByName: string;
  amount: number;
  description: string;
  expenseDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupDashboardData {
  group: {
    id: number;
    name: string;
    inviteCode: string;
    createdBy: number;
    createdAt: string;
  };
  totalSpending: number;
  expenseCount: number;
  memberCount: number;
  members: Array<{
    userId: number;
    name: string;
    email: string;
    joinedAt: string;
  }>;
  memberRanking: MemberContribution[];
  expenses: ExpenseEntry[];
  availableMonths: string[];
}

export interface MonthlyReportData {
  month: string;
  totalSpending: number;
  expenseCount: number;
  memberRanking: MemberContribution[];
  allTimeRanking: MemberContribution[];
  allTimeTotal: number;
}

function toCents(numericVal: string | number): number {
  const parsed = typeof numericVal === 'number' ? numericVal : Number(numericVal);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export async function getUserByUid(uid: string): Promise<UserRecord | null> {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export async function getUserWithPasswordByEmail(email: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserWithPasswordByEmail:', error);
    throw new Error('Failed to look up user account.', { cause: error });
  }
}

export async function createLocalUser(params: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<UserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (isSpecialUserEmail(normalizedEmail)) {
    throw new HttpError(409, 'This account uses Google Sign-In. Please continue with Google.');
  }
  const cleanName = params.name.trim();
  const uid = `local:${crypto.randomUUID()}`;

  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      throw new HttpError(409, 'An account with this email already exists. Please log in.');
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        name: cleanName,
        email: normalizedEmail,
        passwordHash: params.passwordHash,
      })
      .returning({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      });

    return inserted[0];
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in createLocalUser:', error);
    throw new Error('Failed to create account. Please try again.', { cause: error });
  }
}

export async function getOrCreateGoogleUser(params: {
  uid: string;
  email: string;
  name?: string;
}): Promise<UserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const fallbackName =
    params.name?.trim() || normalizedEmail.split('@')[0] || 'Member';

  try {
    const existingByUid = await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (existingByUid[0]) {
      return existingByUid[0];
    }

    const existingByEmail = await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail[0]) {
      return existingByEmail[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        name: fallbackName,
        passwordHash: null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      });

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateGoogleUser:', error);
    throw new Error('Failed to sync user profile.', { cause: error });
  }
}

export async function updateUserName(userId: number, name: string): Promise<UserRecord> {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 80) {
    throw new HttpError(400, 'Please enter a valid name (1 to 80 characters).');
  }
  try {
    const updated = await db
      .update(users)
      .set({ name: cleanName })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      });
    if (!updated[0]) {
      throw new HttpError(404, 'User not found.');
    }
    return updated[0];
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in updateUserName:', error);
    throw new Error('Failed to update profile name.', { cause: error });
  }
}

export async function isGroupMember(groupId: number, userId: number): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    console.error('Database query failed in isGroupMember:', error);
    throw new Error('Failed to verify group membership.', { cause: error });
  }
}

export async function createGroup(userId: number, rawName: string): Promise<GroupSummary> {
  const name = rawName.trim();
  if (!name || name.length > 80) {
    throw new HttpError(400, 'Group name must be between 1 and 80 characters.');
  }

  try {
    return await db.transaction(async (tx) => {
      let inviteCode = generateInviteCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const collision = await tx
          .select({ id: groups.id })
          .from(groups)
          .where(eq(groups.inviteCode, inviteCode))
          .limit(1);
        if (collision.length === 0) break;
        inviteCode = generateInviteCode();
      }

      const [created] = await tx
        .insert(groups)
        .values({
          name,
          createdBy: userId,
          inviteCode,
        })
        .returning();

      await tx.insert(groupMembers).values({
        groupId: created.id,
        userId,
      });

      return {
        id: created.id,
        name: created.name,
        inviteCode: created.inviteCode,
        createdBy: created.createdBy,
        createdAt: created.createdAt,
        memberCount: 1,
        expenseCount: 0,
        totalSpending: 0,
      };
    });
  } catch (error) {
    console.error('Database query failed in createGroup:', error);
    throw new Error('Failed to create group.', { cause: error });
  }
}

export async function getUserGroups(userId: number): Promise<GroupSummary[]> {
  try {
    const memberships = await db
      .select({
        groupId: groups.id,
        name: groups.name,
        inviteCode: groups.inviteCode,
        createdBy: groups.createdBy,
        createdAt: groups.createdAt,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groupMembers.groupId, groups.id))
      .where(eq(groupMembers.userId, userId))
      .orderBy(desc(groups.createdAt));

    if (memberships.length === 0) return [];

    const summaries: GroupSummary[] = [];
    for (const g of memberships) {
      const members = await db
        .select({ id: groupMembers.id })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, g.groupId));

      const groupExpenses = await db
        .select({ amount: expenses.amount })
        .from(expenses)
        .where(eq(expenses.groupId, g.groupId));

      const totalCents = groupExpenses.reduce((acc, row) => acc + toCents(row.amount), 0);

      summaries.push({
        id: g.groupId,
        name: g.name,
        inviteCode: g.inviteCode,
        createdBy: g.createdBy,
        createdAt: g.createdAt,
        memberCount: members.length,
        expenseCount: groupExpenses.length,
        totalSpending: fromCents(totalCents),
      });
    }

    return summaries;
  } catch (error) {
    console.error('Database query failed in getUserGroups:', error);
    throw new Error('Failed to load your groups.', { cause: error });
  }
}

export function normalizeInviteCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const param = url.searchParams.get('invite') || url.searchParams.get('code');
      if (param) return param.trim().toUpperCase();
    }
  } catch {
    // Not a URL, fall through to raw code parsing
  }
  const match = trimmed.match(/invite=([A-Za-z0-9]+)/i);
  if (match && match[1]) {
    return match[1].toUpperCase();
  }
  return trimmed.toUpperCase();
}

export async function joinGroupByInviteCode(
  userId: number,
  rawInput: string
): Promise<{ group: { id: number; name: string; inviteCode: string }; alreadyMember: boolean }> {
  const inviteCode = normalizeInviteCode(rawInput);
  if (!inviteCode || inviteCode.length < 4) {
    throw new HttpError(400, 'Please enter a valid invitation code or link.');
  }

  try {
    const found = await db
      .select({
        id: groups.id,
        name: groups.name,
        inviteCode: groups.inviteCode,
      })
      .from(groups)
      .where(eq(groups.inviteCode, inviteCode))
      .limit(1);

    if (!found[0]) {
      throw new HttpError(404, 'Invalid invitation code. No group found.');
    }

    const group = found[0];

    const existing = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)))
      .limit(1);

    if (existing.length > 0) {
      return { group, alreadyMember: true };
    }

    await db
      .insert(groupMembers)
      .values({
        groupId: group.id,
        userId,
      })
      .onConflictDoNothing({
        target: [groupMembers.groupId, groupMembers.userId],
      });

    return { group, alreadyMember: false };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in joinGroupByInviteCode:', error);
    throw new Error('Failed to join group.', { cause: error });
  }
}

export async function leaveGroup(groupId: number, userId: number): Promise<void> {
  const member = await isGroupMember(groupId, userId);
  if (!member) {
    throw new HttpError(403, 'You are not a member of this group.');
  }

  try {
    await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  } catch (error) {
    console.error('Database query failed in leaveGroup:', error);
    throw new Error('Failed to leave group.', { cause: error });
  }
}

function buildMemberRanking(
  membersList: Array<{ userId: number; name: string; email: string }>,
  expenseRows: Array<{ paidBy: number; paidByName: string; paidByEmail: string; amount: string }>
): { ranking: MemberContribution[]; totalSpending: number } {
  const currentMemberIds = new Set(membersList.map((m) => m.userId));
  const totalsMap = new Map<
    number,
    { userId: number; name: string; email: string; cents: number; count: number; isCurrentMember: boolean }
  >();

  for (const m of membersList) {
    totalsMap.set(m.userId, {
      userId: m.userId,
      name: m.name,
      email: m.email,
      cents: 0,
      count: 0,
      isCurrentMember: true,
    });
  }

  let totalCents = 0;
  for (const exp of expenseRows) {
    const cents = toCents(exp.amount);
    totalCents += cents;
    const existing = totalsMap.get(exp.paidBy);
    if (existing) {
      existing.cents += cents;
      existing.count += 1;
    } else {
      totalsMap.set(exp.paidBy, {
        userId: exp.paidBy,
        name: exp.paidByName,
        email: exp.paidByEmail,
        cents,
        count: 1,
        isCurrentMember: currentMemberIds.has(exp.paidBy),
      });
    }
  }

  const sorted = Array.from(totalsMap.values()).sort((a, b) => {
    if (b.cents !== a.cents) return b.cents - a.cents;
    return a.name.localeCompare(b.name);
  });

  const ranking: MemberContribution[] = sorted.map((entry, idx) => ({
    userId: entry.userId,
    name: entry.name,
    email: entry.email,
    totalPaid: fromCents(entry.cents),
    expenseCount: entry.count,
    rank: idx + 1,
    sharePercent: totalCents > 0 ? Math.round((entry.cents / totalCents) * 1000) / 10 : 0,
    isCurrentMember: entry.isCurrentMember,
  }));

  return { ranking, totalSpending: fromCents(totalCents) };
}

export async function getGroupDashboard(
  groupId: number,
  userId: number
): Promise<GroupDashboardData> {
  const member = await isGroupMember(groupId, userId);
  if (!member) {
    throw new HttpError(403, 'You do not have access to this group.');
  }

  try {
    const groupRows = await db
      .select()
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);

    const group = groupRows[0];
    if (!group) {
      throw new HttpError(404, 'Group not found.');
    }

    const membersRows = await db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        joinedAt: groupMembers.joinedAt,
      })
      .from(groupMembers)
      .innerJoin(users, eq(groupMembers.userId, users.id))
      .where(eq(groupMembers.groupId, groupId))
      .orderBy(groupMembers.joinedAt);

    const expenseRows = await db
      .select({
        id: expenses.id,
        groupId: expenses.groupId,
        paidBy: expenses.paidBy,
        paidByName: users.name,
        paidByEmail: users.email,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        createdAt: expenses.createdAt,
        updatedAt: expenses.updatedAt,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.paidBy, users.id))
      .where(eq(expenses.groupId, groupId))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt), desc(expenses.id));

    const { ranking, totalSpending } = buildMemberRanking(membersRows, expenseRows);

    const monthSet = new Set<string>();
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(currentMonth);
    for (const row of expenseRows) {
      if (row.expenseDate && row.expenseDate.length >= 7) {
        monthSet.add(row.expenseDate.slice(0, 7));
      }
    }
    const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

    return {
      group: {
        id: group.id,
        name: group.name,
        inviteCode: group.inviteCode,
        createdBy: group.createdBy,
        createdAt: group.createdAt.toISOString(),
      },
      totalSpending,
      expenseCount: expenseRows.length,
      memberCount: membersRows.length,
      members: membersRows.map((m) => ({
        userId: m.userId,
        name: m.name,
        email: m.email,
        joinedAt: m.joinedAt.toISOString(),
      })),
      memberRanking: ranking,
      expenses: expenseRows.map((e) => ({
        id: e.id,
        groupId: e.groupId,
        paidBy: e.paidBy,
        paidByName: e.paidByName,
        amount: Number(e.amount),
        description: e.description,
        expenseDate: e.expenseDate,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
      })),
      availableMonths,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in getGroupDashboard:', error);
    throw new Error('Failed to load group details.', { cause: error });
  }
}

export async function createExpense(params: {
  groupId: number;
  actorUserId: number;
  actorEmail: string;
  paidByUserId?: number;
  amount: number;
  description: string;
  expenseDate: string;
  idempotencyKey?: string;
}): Promise<{ expense: ExpenseEntry; deduplicated: boolean }> {
  const actorIsMember = await isGroupMember(params.groupId, params.actorUserId);
  if (!actorIsMember) {
    throw new HttpError(403, 'Only group members can record expenses.');
  }

  let effectivePaidBy = params.actorUserId;
  if (
    typeof params.paidByUserId === 'number' &&
    Number.isInteger(params.paidByUserId) &&
    params.paidByUserId !== params.actorUserId
  ) {
    if (!isSpecialUserEmail(params.actorEmail)) {
      throw new HttpError(403, 'You can only record expenses paid by yourself.');
    }
    const targetIsMember = await isGroupMember(params.groupId, params.paidByUserId);
    if (!targetIsMember) {
      throw new HttpError(400, 'Selected member does not belong to this group.');
    }
    effectivePaidBy = params.paidByUserId;
  }

  const cleanDesc = params.description.trim();
  if (!cleanDesc || cleanDesc.length > 140) {
    throw new HttpError(400, 'Description must be between 1 and 140 characters.');
  }

  if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > 100000000) {
    throw new HttpError(400, 'Amount must be greater than Rs. 0.');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate)) {
    throw new HttpError(400, 'Invalid expense date format.');
  }

  const formattedAmount = (Math.round(params.amount * 100) / 100).toFixed(2);
  const cleanIdempotencyKey = params.idempotencyKey?.trim() || null;

  try {
    if (cleanIdempotencyKey) {
      const existing = await db
        .select({
          id: expenses.id,
          groupId: expenses.groupId,
          paidBy: expenses.paidBy,
          paidByName: users.name,
          amount: expenses.amount,
          description: expenses.description,
          expenseDate: expenses.expenseDate,
          createdAt: expenses.createdAt,
          updatedAt: expenses.updatedAt,
        })
        .from(expenses)
        .innerJoin(users, eq(expenses.paidBy, users.id))
        .where(
          and(
            eq(expenses.groupId, params.groupId),
            eq(expenses.paidBy, effectivePaidBy),
            eq(expenses.idempotencyKey, cleanIdempotencyKey)
          )
        )
        .limit(1);

      if (existing[0]) {
        const e = existing[0];
        return {
          deduplicated: true,
          expense: {
            id: e.id,
            groupId: e.groupId,
            paidBy: e.paidBy,
            paidByName: e.paidByName,
            amount: Number(e.amount),
            description: e.description,
            expenseDate: e.expenseDate,
            createdAt: e.createdAt.toISOString(),
            updatedAt: e.updatedAt.toISOString(),
          },
        };
      }
    }

    const inserted = await db
      .insert(expenses)
      .values({
        groupId: params.groupId,
        paidBy: effectivePaidBy,
        amount: formattedAmount,
        description: cleanDesc,
        expenseDate: params.expenseDate,
        idempotencyKey: cleanIdempotencyKey,
      })
      .returning();

    const row = inserted[0];
    const payerRows = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, effectivePaidBy))
      .limit(1);

    return {
      deduplicated: false,
      expense: {
        id: row.id,
        groupId: row.groupId,
        paidBy: row.paidBy,
        paidByName: payerRows[0]?.name || 'Member',
        amount: Number(row.amount),
        description: row.description,
        expenseDate: row.expenseDate,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error('Database query failed in createExpense:', error);
    throw new Error('Failed to save expense.', { cause: error });
  }
}

export async function updateExpense(params: {
  groupId: number;
  expenseId: number;
  userId: number;
  actorEmail: string;
  amount: number;
  description: string;
  expenseDate: string;
}): Promise<ExpenseEntry> {
  const member = await isGroupMember(params.groupId, params.userId);
  if (!member) {
    throw new HttpError(403, 'You are not a member of this group.');
  }

  const cleanDesc = params.description.trim();
  if (!cleanDesc || cleanDesc.length > 140) {
    throw new HttpError(400, 'Description must be between 1 and 140 characters.');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > 100000000) {
    throw new HttpError(400, 'Amount must be greater than Rs. 0.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate)) {
    throw new HttpError(400, 'Invalid expense date format.');
  }

  try {
    const existingRows = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, params.expenseId), eq(expenses.groupId, params.groupId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new HttpError(404, 'Expense not found.');
    }
    if (existing.paidBy !== params.userId && !isSpecialUserEmail(params.actorEmail)) {
      throw new HttpError(403, 'You can only edit your own expense entries.');
    }

    const formattedAmount = (Math.round(params.amount * 100) / 100).toFixed(2);
    const updated = await db
      .update(expenses)
      .set({
        amount: formattedAmount,
        description: cleanDesc,
        expenseDate: params.expenseDate,
        updatedAt: new Date(),
      })
      .where(and(eq(expenses.id, params.expenseId), eq(expenses.groupId, params.groupId)))
      .returning();

    const row = updated[0];
    const payerRows = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, row.paidBy))
      .limit(1);

    return {
      id: row.id,
      groupId: row.groupId,
      paidBy: row.paidBy,
      paidByName: payerRows[0]?.name || 'Member',
      amount: Number(row.amount),
      description: row.description,
      expenseDate: row.expenseDate,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in updateExpense:', error);
    throw new Error('Failed to update expense.', { cause: error });
  }
}

export async function deleteExpense(params: {
  groupId: number;
  expenseId: number;
  userId: number;
  actorEmail: string;
}): Promise<void> {
  const member = await isGroupMember(params.groupId, params.userId);
  if (!member) {
    throw new HttpError(403, 'You are not a member of this group.');
  }

  try {
    const existingRows = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, params.expenseId), eq(expenses.groupId, params.groupId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new HttpError(404, 'Expense not found.');
    }
    if (existing.paidBy !== params.userId && !isSpecialUserEmail(params.actorEmail)) {
      throw new HttpError(403, 'You can only delete your own expense entries.');
    }

    await db
      .delete(expenses)
      .where(and(eq(expenses.id, params.expenseId), eq(expenses.groupId, params.groupId)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Database query failed in deleteExpense:', error);
    throw new Error('Failed to delete expense.', { cause: error });
  }
}

export async function getMonthlyReport(
  groupId: number,
  userId: number,
  monthYYYYMM: string
): Promise<MonthlyReportData> {
  const member = await isGroupMember(groupId, userId);
  if (!member) {
    throw new HttpError(403, 'You do not have access to this group.');
  }

  if (!/^\d{4}-\d{2}$/.test(monthYYYYMM)) {
    throw new HttpError(400, 'Month must be in YYYY-MM format.');
  }

  const [yearStr, monthStr] = monthYYYYMM.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(year, month, 0).getDate();
  const startDate = `${monthYYYYMM}-01`;
  const endDate = `${monthYYYYMM}-${String(lastDay).padStart(2, '0')}`;

  try {
    const membersRows = await db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
      })
      .from(groupMembers)
      .innerJoin(users, eq(groupMembers.userId, users.id))
      .where(eq(groupMembers.groupId, groupId));

    const monthExpenses = await db
      .select({
        paidBy: expenses.paidBy,
        paidByName: users.name,
        paidByEmail: users.email,
        amount: expenses.amount,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.paidBy, users.id))
      .where(
        and(
          eq(expenses.groupId, groupId),
          gte(expenses.expenseDate, startDate),
          lte(expenses.expenseDate, endDate)
        )
      );

    const allTimeExpenses = await db
      .select({
        paidBy: expenses.paidBy,
        paidByName: users.name,
        paidByEmail: users.email,
        amount: expenses.amount,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.paidBy, users.id))
      .where(eq(expenses.groupId, groupId));

    const monthly = buildMemberRanking(membersRows, monthExpenses);
    const allTime = buildMemberRanking(membersRows, allTimeExpenses);

    return {
      month: monthYYYYMM,
      totalSpending: monthly.totalSpending,
      expenseCount: monthExpenses.length,
      memberRanking: monthly.ranking,
      allTimeRanking: allTime.ranking,
      allTimeTotal: allTime.totalSpending,
    };
  } catch (error) {
    console.error('Database query failed in getMonthlyReport:', error);
    throw new Error('Failed to generate monthly report.', { cause: error });
  }
}

export interface AdminUserSummary {
  id: number;
  name: string;
  email: string;
  authProvider: 'Google' | 'Email';
  isSpecial: boolean;
  groupsJoined: number;
  expensesPaidCount: number;
  totalSpent: number;
  createdAt: string;
}

export interface AdminGroupSummary {
  id: number;
  name: string;
  memberCount: number;
  expenseCount: number;
  totalSpending: number;
  createdAt: string;
}

export interface AdminOverviewData {
  summary: {
    totalUsers: number;
    googleUsers: number;
    emailUsers: number;
    totalGroups: number;
    totalExpenses: number;
    totalVolume: number;
    recentSignups7d: number;
  };
  users: AdminUserSummary[];
  groups: AdminGroupSummary[];
}

const ADMIN_PASSCODE_KEY = 'admin_passcode';

export async function getAdminPasscodeRecord(): Promise<{ passcodeHash: string } | null> {
  try {
    const rows = await db
      .select({ passcodeHash: adminConfig.passcodeHash })
      .from(adminConfig)
      .where(eq(adminConfig.key, ADMIN_PASSCODE_KEY))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getAdminPasscodeRecord:', error);
    throw new Error('Failed to check admin configuration.', { cause: error });
  }
}

export async function claimAdminPasscode(params: {
  userId: number;
  passcodeHash: string;
}): Promise<boolean> {
  try {
    const inserted = await db
      .insert(adminConfig)
      .values({
        key: ADMIN_PASSCODE_KEY,
        passcodeHash: params.passcodeHash,
        claimedBy: params.userId,
      })
      .onConflictDoNothing({ target: adminConfig.key })
      .returning({ id: adminConfig.id });

    return inserted.length > 0;
  } catch (error) {
    console.error('Database query failed in claimAdminPasscode:', error);
    throw new Error('Failed to save admin password.', { cause: error });
  }
}

export async function getAdminOverview(): Promise<AdminOverviewData> {
  try {
    const [allUsers, allGroups, allMemberships, allExpenses] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          name: users.name,
          email: users.email,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt), desc(users.id)),
      db
        .select({
          id: groups.id,
          name: groups.name,
          createdAt: groups.createdAt,
        })
        .from(groups)
        .orderBy(desc(groups.createdAt), desc(groups.id)),
      db
        .select({
          groupId: groupMembers.groupId,
          userId: groupMembers.userId,
        })
        .from(groupMembers),
      db
        .select({
          groupId: expenses.groupId,
          paidBy: expenses.paidBy,
          amount: expenses.amount,
        })
        .from(expenses),
    ]);

    const userGroupCounts = new Map<number, number>();
    const groupMemberCounts = new Map<number, number>();
    for (const m of allMemberships) {
      userGroupCounts.set(m.userId, (userGroupCounts.get(m.userId) ?? 0) + 1);
      groupMemberCounts.set(m.groupId, (groupMemberCounts.get(m.groupId) ?? 0) + 1);
    }

    const userExpenseStats = new Map<number, { count: number; cents: number }>();
    const groupExpenseStats = new Map<number, { count: number; cents: number }>();
    let totalVolumeCents = 0;

    for (const exp of allExpenses) {
      const cents = toCents(exp.amount);
      totalVolumeCents += cents;

      const uStat = userExpenseStats.get(exp.paidBy) ?? { count: 0, cents: 0 };
      uStat.count += 1;
      uStat.cents += cents;
      userExpenseStats.set(exp.paidBy, uStat);

      const gStat = groupExpenseStats.get(exp.groupId) ?? { count: 0, cents: 0 };
      gStat.count += 1;
      gStat.cents += cents;
      groupExpenseStats.set(exp.groupId, gStat);
    }

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let googleUsers = 0;
    let emailUsers = 0;
    let recentSignups7d = 0;

    const userSummaries: AdminUserSummary[] = allUsers.map((u) => {
      const isEmail = u.uid.startsWith('local:');
      if (isEmail) emailUsers += 1;
      else googleUsers += 1;

      if (u.createdAt.getTime() >= sevenDaysAgo) {
        recentSignups7d += 1;
      }

      const expStat = userExpenseStats.get(u.id) ?? { count: 0, cents: 0 };
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        authProvider: isEmail ? 'Email' : 'Google',
        isSpecial: isSpecialUserEmail(u.email),
        groupsJoined: userGroupCounts.get(u.id) ?? 0,
        expensesPaidCount: expStat.count,
        totalSpent: fromCents(expStat.cents),
        createdAt: u.createdAt.toISOString(),
      };
    });

    const groupSummaries: AdminGroupSummary[] = allGroups.map((g) => {
      const expStat = groupExpenseStats.get(g.id) ?? { count: 0, cents: 0 };
      return {
        id: g.id,
        name: g.name,
        memberCount: groupMemberCounts.get(g.id) ?? 0,
        expenseCount: expStat.count,
        totalSpending: fromCents(expStat.cents),
        createdAt: g.createdAt.toISOString(),
      };
    });

    return {
      summary: {
        totalUsers: allUsers.length,
        googleUsers,
        emailUsers,
        totalGroups: allGroups.length,
        totalExpenses: allExpenses.length,
        totalVolume: fromCents(totalVolumeCents),
        recentSignups7d,
      },
      users: userSummaries,
      groups: groupSummaries,
    };
  } catch (error) {
    console.error('Database query failed in getAdminOverview:', error);
    throw new Error('Failed to load admin overview.', { cause: error });
  }
}
