export interface UserProfile {
  id: number;
  uid: string;
  name: string;
  email: string;
  createdAt: string;
  isSpecial?: boolean;
}

export interface GroupSummary {
  id: number;
  name: string;
  inviteCode: string;
  createdBy: number;
  createdAt: string;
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
  pendingSync?: boolean;
  pendingStatus?: 'pending' | 'failed';
  pendingError?: string;
}

export interface PendingExpense {
  idempotencyKey: string;
  ownerUserId: number;
  groupId: number;
  groupName: string;
  paidByUserId: number;
  paidByName: string;
  amount: number;
  description: string;
  expenseDate: string;
  createdAt: string;
  status: 'pending' | 'failed';
  errorMessage?: string;
}

export interface GroupMember {
  userId: number;
  name: string;
  email: string;
  joinedAt: string;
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
  members: GroupMember[];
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

export type AppSection =
  | 'dashboard'
  | 'groups'
  | 'details'
  | 'add'
  | 'history'
  | 'reports'
  | 'admin';
