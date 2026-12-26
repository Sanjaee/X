import { User } from "@/types";

export function checkIsPremiumUser(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.is_owner || user.role === "owner" || user.email === "afrizaahmad18@gmail.com") {
    return true;
  }
  const role = (user.role || "").toLowerCase();
  if (["vip", "mvp", "god", "mod", "admin", "owner"].includes(role)) {
    return true;
  }
  if (user.is_verified) {
    return true;
  }
  return false;
}

export function countPostChars(text: string): number {
  return Array.from(text).length;
}

export function splitPostByLimit(
  text: string,
  limit: number
): { withinLimit: string; overflow: string; count: number } {
  const chars = Array.from(text);
  if (chars.length <= limit) {
    return { withinLimit: text, overflow: "", count: chars.length };
  }
  return {
    withinLimit: chars.slice(0, Math.max(0, limit)).join(""),
    overflow: chars.slice(Math.max(0, limit)).join(""),
    count: chars.length,
  };
}

export const FREE_POST_CHAR_LIMIT = 280;
export const MAX_POST_CHAR_LIMIT = 1000;

export function getPostCharLimit(user: User | null | undefined): number {
  if (!user) return FREE_POST_CHAR_LIMIT;

  const entLimit = user.entitlements?.max_post_length;
  const validEntLimit =
    typeof entLimit === "number" && entLimit > 0
      ? Math.min(entLimit, MAX_POST_CHAR_LIMIT)
      : 0;

  if (checkIsPremiumUser(user)) {
    return MAX_POST_CHAR_LIMIT;
  }
  if (validEntLimit > 0) {
    return validEntLimit;
  }
  return FREE_POST_CHAR_LIMIT;
}

export function canUpgradePostLimit(user: User | null | undefined): boolean {
  return getPostCharLimit(user) < MAX_POST_CHAR_LIMIT;
}
