import { apiRequest } from "@/lib/api";
import type {
  AdminOverview,
  AuditLog,
  MembershipPlan,
  Permission,
  Post,
  Role,
  User,
} from "@/types";

export interface AdminManualPayment {
  id: string;
  user_id: string;
  user?: User;
  plan_id: string;
  plan_name?: string;
  billing_cycle: string;
  amount_cents: number;
  coin: string;
  wallet_address?: string;
  contact_type: string;
  contact_value: string;
  proof_image_url?: string;
  tx_hash?: string;
  status: "pending" | "approved" | "rejected";
  review_note?: string;
  created_at: string;
  updated_at?: string;
}

export interface AdminUsersResponse {
  users: User[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminPostsResponse {
  posts: Post[];
  total: number;
}

export const adminKeys = {
  all: ["admin"] as const,
  me: () => ["admin", "me"] as const,
  overview: () => ["admin", "overview"] as const,
  users: (page: number, search: string, pageSize: number) =>
    ["admin", "users", page, search, pageSize] as const,
  posts: (search: string, status: string) => ["admin", "posts", search, status] as const,
  roles: () => ["admin", "roles"] as const,
  permissions: () => ["admin", "permissions"] as const,
  rolePermissions: (roleId: string) => ["admin", "role-permissions", roleId] as const,
  memberships: () => ["admin", "memberships"] as const,
  manualPayments: (status: string) => ["admin", "manual-payments", status] as const,
  securityEvents: () => ["admin", "security-events"] as const,
  auditLogs: () => ["admin", "audit-logs"] as const,
};

export function isOwnerAccount(user: User | null | undefined): boolean {
  if (!user) return false;
  return Boolean(
    user.is_owner ||
      user.role === "owner" ||
      user.email?.toLowerCase() === "afrizaahmad18@gmail.com"
  );
}

export const fetchAdminOverview = () => apiRequest<AdminOverview>("/admin/overview");

export const fetchAdminUsers = (page: number, search: string, pageSize: number) => {
  const offset = (page - 1) * pageSize;
  const q = search ? `&search=${encodeURIComponent(search)}` : "";
  return apiRequest<AdminUsersResponse>(`/admin/users?limit=${pageSize}&offset=${offset}${q}`);
};

export const fetchAdminPosts = (search: string, status: string) => {
  const params = new URLSearchParams();
  if (search) params.set("query", search);
  if (status && status !== "all") params.set("moderation_status", status);
  params.set("limit", "100");
  return apiRequest<AdminPostsResponse>(`/admin/posts?${params.toString()}`);
};

export const fetchAdminRoles = async () => {
  const res = await apiRequest<{ roles: Role[] }>("/admin/roles");
  return res.roles || [];
};

export const fetchAdminPermissions = async () => {
  const res = await apiRequest<{ permissions: Permission[] }>("/admin/permissions");
  return res.permissions || [];
};

export const fetchAdminMemberships = async () => {
  const res = await apiRequest<{ plans: MembershipPlan[] }>("/admin/memberships");
  return res.plans || [];
};

export const fetchAdminManualPayments = async (status: string) => {
  const res = await apiRequest<{ manual_payments: AdminManualPayment[] }>(
    `/admin/manual-payments?status=${encodeURIComponent(status)}&limit=50`
  );
  return res.manual_payments || [];
};

export const fetchAdminSecurityEvents = async () => {
  const res = await apiRequest<{ security_events: AuditLog[] }>(
    "/admin/security/events?limit=100"
  );
  return res.security_events || [];
};

export const fetchAdminAuditLogs = async () => {
  const res = await apiRequest<{ audit_logs: AuditLog[] }>("/admin/audit-logs?limit=100");
  return res.audit_logs || [];
};

export function formatBytes(bytes?: number | null): string {
  const safe = Math.max(0, Number(bytes || 0));
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / 1024 / 1024).toFixed(1)} MB`;
  return `${(safe / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatUptime(seconds?: number | null): string {
  const s = Math.max(0, Math.floor(Number(seconds || 0)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
