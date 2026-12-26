import { User } from "@/types";
import { getApiBase, getStoredToken, getStoredUser, setStoredToken, setStoredUser } from "@/lib/api";

export const SAVED_ACCOUNTS_KEY = "x_saved_accounts";
export const ADDING_ACCOUNT_FLAG = "x_adding_account";
export const MAX_SAVED_ACCOUNTS = 5;

export interface SavedAccount {
  token: string;
  user: User;
  addedAt: number;
}

export function getSavedAccounts(): SavedAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedAccount =>
        Boolean(item && typeof item.token === "string" && item.token && item.user?.id)
    );
  } catch {
    return [];
  }
}

export function saveAccountSession(
  token: string | null | undefined,
  user: User | null | undefined
): SavedAccount[] {
  if (typeof window === "undefined") return [];
  const current = getSavedAccounts();
  if (!token || !user?.id) return current;

  const existingIdx = current.findIndex((a) => a.user.id === user.id);
  const entry: SavedAccount = {
    token,
    user,
    addedAt: existingIdx >= 0 ? current[existingIdx].addedAt : Date.now(),
  };

  let next: SavedAccount[];
  if (existingIdx >= 0) {
    next = [...current];
    next[existingIdx] = entry;
  } else {
    next = [...current, entry].slice(-MAX_SAVED_ACCOUNTS);
  }

  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function removeSavedAccount(userId: string): SavedAccount[] {
  if (typeof window === "undefined") return [];
  const next = getSavedAccounts().filter((a) => a.user.id !== userId);
  try {
    if (next.length > 0) {
      localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(SAVED_ACCOUNTS_KEY);
    }
  } catch {}
  return next;
}

export function clearAllSavedAccounts(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(SAVED_ACCOUNTS_KEY);
    sessionStorage.removeItem(ADDING_ACCOUNT_FLAG);
  } catch {}
}

export function switchToSavedAccount(account: SavedAccount): void {
  if (typeof window === "undefined") return;
  const activeToken = getStoredToken();
  const activeUser = getStoredUser() as User | null;
  if (activeToken && activeUser?.id && activeUser.id !== account.user.id) {
    saveAccountSession(activeToken, activeUser);
  }
  setStoredUser(account.user);
  setStoredToken(account.token);
}

export async function revokeAllSavedAccounts(): Promise<void> {
  if (typeof window === "undefined") return;
  const accounts = getSavedAccounts();
  const activeToken = getStoredToken();
  const tokens = Array.from(
    new Set([...accounts.map((a) => a.token), ...(activeToken ? [activeToken] : [])])
  );
  const base = getApiBase();

  await Promise.allSettled(
    tokens.map((tok) =>
      fetch(`${base}/auth/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${tok}`,
        },
        credentials: "include",
      })
    )
  );

  clearAllSavedAccounts();
}
