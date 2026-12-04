import { GroupDashboardData, GroupSummary, PendingExpense, UserProfile } from '../types';

const DB_NAME = 'hisab_offline_db';
const DB_VERSION = 1;
const KV_STORE = 'kv';
const PENDING_STORE = 'pending_expenses';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not available'));
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KV_STORE)) {
        db.createObjectStore(KV_STORE);
      }
      if (!db.objectStoreNames.contains(PENDING_STORE)) {
        db.createObjectStore(PENDING_STORE, { keyPath: 'idempotencyKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(KV_STORE, 'readonly');
      const store = tx.objectStore(KV_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(KV_STORE, 'readwrite');
      const store = tx.objectStore(KV_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota issues
  }
}

export async function saveCachedUser(user: UserProfile): Promise<void> {
  await kvSet('current_user', user);
}

export async function getCachedUser(): Promise<UserProfile | null> {
  return await kvGet<UserProfile>('current_user');
}

export async function saveCachedGroups(userId: number, groups: GroupSummary[]): Promise<void> {
  await kvSet(`groups_${userId}`, groups);
}

export async function getCachedGroups(userId: number): Promise<GroupSummary[] | null> {
  return await kvGet<GroupSummary[]>(`groups_${userId}`);
}

export async function saveCachedDashboard(
  userId: number,
  groupId: number,
  dashboard: GroupDashboardData
): Promise<void> {
  await kvSet(`dashboard_${userId}_${groupId}`, dashboard);
}

export async function getCachedDashboard(
  userId: number,
  groupId: number
): Promise<GroupDashboardData | null> {
  return await kvGet<GroupDashboardData>(`dashboard_${userId}_${groupId}`);
}

export async function enqueuePendingExpense(item: PendingExpense): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PENDING_STORE, 'readwrite');
    tx.objectStore(PENDING_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingExpenses(ownerUserId: number): Promise<PendingExpense[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(PENDING_STORE, 'readonly');
      const req = tx.objectStore(PENDING_STORE).getAll();
      req.onsuccess = () => {
        const all = (req.result as PendingExpense[]) || [];
        resolve(
          all
            .filter((item) => item.ownerUserId === ownerUserId)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removePendingExpense(idempotencyKey: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PENDING_STORE, 'readwrite');
      tx.objectStore(PENDING_STORE).delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function updatePendingExpenseStatus(
  idempotencyKey: string,
  status: 'pending' | 'failed',
  errorMessage?: string
): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PENDING_STORE, 'readwrite');
      const store = tx.objectStore(PENDING_STORE);
      const getReq = store.get(idempotencyKey);
      getReq.onsuccess = () => {
        const existing = getReq.result as PendingExpense | undefined;
        if (existing) {
          store.put({ ...existing, status, errorMessage });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function clearAllOfflineData(): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([KV_STORE, PENDING_STORE], 'readwrite');
      tx.objectStore(KV_STORE).clear();
      tx.objectStore(PENDING_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}
