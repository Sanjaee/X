"use client";

import React, { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronLeft, ChevronRight, Crown, Key, Lock, RefreshCw, Search, Unlock, X } from "lucide-react";
import { Role, User } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ConfirmModal } from "@/components/common/ConfirmModal";

export default function AdminUsersPage() {
  const { refreshTrigger, showStatus } = useAdminContext();
  const [userSearch, setUserSearch] = useState("");
  const [userSearchInput, setUserSearchInput] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [userPage, setUserPage] = useState(1);
  const userPageSize = 50;
  const usersParentRef = useRef<HTMLDivElement>(null);

  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [userRoleModal, setUserRoleModal] = useState(false);
  const [userSelectedRoleIds, setUserSelectedRoleIds] = useState<string[]>([]);
  const [roleChangeReason, setRoleChangeReason] = useState("");
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmText?: string;
    variant?: "destructive" | "primary";
    onConfirm: () => Promise<void> | void;
  }>({ isOpen: false, title: "", description: "", onConfirm: () => {} });

  const {
    data: usersQueryData,
    isLoading: isLoadingUsers,
    isFetching: isFetchingUsers,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["admin_users", userPage, userSearch, userPageSize, refreshTrigger],
    queryFn: async () => {
      const offset = (userPage - 1) * userPageSize;
      const q = userSearch ? `&search=${encodeURIComponent(userSearch)}` : "";
      return apiRequest<{ users: User[]; total: number; limit: number; offset: number }>(
        `/admin/users?limit=${userPageSize}&offset=${offset}${q}`
      );
    },
    staleTime: 30000,
  });

  const totalUserCount = usersQueryData?.total || 0;
  const totalUserPages = Math.max(1, Math.ceil(totalUserCount / userPageSize));

  const filteredUsers = useMemo(() => {
    const list = usersQueryData?.users || [];
    return list.filter((u) => {
      if (userStatusFilter === "active") return !u.deleted_at;
      if (userStatusFilter === "suspended") return !!u.deleted_at;
      return true;
    });
  }, [usersQueryData?.users, userStatusFilter]);

  const rowVirtualizer = useVirtualizer({
    count: filteredUsers.length,
    getScrollElement: () => usersParentRef.current,
    estimateSize: () => 64,
    overscan: 8,
  });

  const handleOpenUserRoles = async (user: User) => {
    setSelectedUser(user);
    setRoleChangeReason("");
    try {
      if (roles.length === 0) {
        const allR = await apiRequest<{ roles: Role[] }>("/admin/roles");
        setRoles(allR.roles || []);
      }
      const res = await apiRequest<{ roles: Role[] }>(`/users/${user.username}/roles`);
      setUserSelectedRoleIds((res.roles || []).map((r) => r.id));
    } catch {
      setUserSelectedRoleIds([]);
    }
    setUserRoleModal(true);
  };

  const handleSaveUserRoles = async () => {
    if (!selectedUser) return;
    try {
      await apiRequest(`/admin/users/${selectedUser.id}/roles`, {
        method: "PATCH",
        body: JSON.stringify({
          role_ids: userSelectedRoleIds,
          reason: roleChangeReason || "Administrative role modification",
        }),
      });
      showStatus("success", `Updated roles for @${selectedUser.username}`);
      setUserRoleModal(false);
      refetchUsers();
    } catch (err: any) {
      showStatus("error", err.message || "Failed to update user roles");
    }
  };

  const handleToggleUserStatus = (user: User) => {
    const isSuspended = !!user.deleted_at;
    const newStatus = isSuspended ? "active" : "suspended";
    setConfirmDialog({
      isOpen: true,
      title: isSuspended ? `Reactivate @${user.username}?` : `Suspend @${user.username}?`,
      description: isSuspended
        ? "This account will be reactivated and permitted to log in and interact on X."
        : "This account will be suspended and blocked from logging in or interacting on X.",
      confirmText: isSuspended ? "Reactivate" : "Suspend",
      variant: isSuspended ? "primary" : "destructive",
      onConfirm: async () => {
        try {
          await apiRequest(`/admin/users/${user.id}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: newStatus }),
          });
          showStatus("success", `Account @${user.username} is now ${newStatus}`);
          refetchUsers();
        } catch (err: any) {
          showStatus("error", err.message || "Failed to update user status");
        } finally {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted" />
          <input
            type="text"
            placeholder="Search by username, email, or user ID..."
            value={userSearchInput}
            onChange={(e) => setUserSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setUserPage(1);
                setUserSearch(userSearchInput.trim());
              }
            }}
            className="w-full pl-9 pr-4 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={userStatusFilter}
            onChange={(e) => setUserStatusFilter(e.target.value as any)}
            className="px-3 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended Only</option>
          </select>

          <button
            onClick={() => {
              setUserPage(1);
              setUserSearch(userSearchInput.trim());
            }}
            className="px-4 py-2 bg-brand text-white font-bold rounded-xl text-sm hover:bg-brand/90 transition-colors flex items-center gap-1.5"
          >
            {isFetchingUsers && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>Search</span>
          </button>
        </div>
      </div>

      <div className="border border-border rounded-2xl overflow-hidden bg-card flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm table-fixed min-w-[700px]">
            <thead className="bg-subtle/60 border-b border-border text-xs uppercase tracking-wider text-muted font-bold">
              <tr>
                <th className="py-3 px-4 w-[280px]">User</th>
                <th className="py-3 px-4 w-[220px]">Email</th>
                <th className="py-3 px-4 w-[120px]">Role</th>
                <th className="py-3 px-4 w-[110px]">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
          </table>
        </div>

        <div ref={usersParentRef} className="max-h-[550px] overflow-y-auto overflow-x-hidden relative divide-y divide-border">
          {isLoadingUsers ? (
            <div className="py-12 flex flex-col items-center justify-center text-muted gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-brand" />
              <span className="text-xs">Loading directory...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-12 text-center text-muted text-sm">No users found matching query</div>
          ) : (
            <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const u = filteredUsers[virtualRow.index];
                if (!u) return null;
                const isSuspended = !!u.deleted_at;
                const isTargetOwner = u.is_owner || u.role === "owner" || u.email === "afrizaahmad18@gmail.com";

                return (
                  <div
                    key={u.id}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="flex items-center px-4 hover:bg-subtle/40 transition-colors border-b border-border text-sm min-w-[700px]"
                  >
                    <div className="w-[280px] shrink-0 flex items-center gap-3">
                      <img
                        src={u.avatar_url || "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"}
                        alt={u.username}
                        className="w-8 h-8 rounded-full object-cover border border-border shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-foreground flex items-center gap-1.5 truncate">
                          <span className="truncate">{u.display_name || u.username}</span>
                          {isTargetOwner && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-xs text-muted truncate block">@{u.username}</span>
                      </div>
                    </div>

                    <div className="w-[220px] shrink-0 font-mono text-xs text-muted truncate px-2">{u.email || "—"}</div>

                    <div className="w-[120px] shrink-0 px-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand/10 text-brand capitalize">
                        {u.role || "member"}
                      </span>
                    </div>

                    <div className="w-[110px] shrink-0 px-2">
                      <span
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-xs font-semibold",
                          isSuspended ? "bg-rose-500/10 text-rose-400" : "bg-emerald-500/10 text-emerald-400"
                        )}
                      >
                        {isSuspended ? "Suspended" : "Active"}
                      </span>
                    </div>

                    <div className="flex-1 flex items-center justify-end gap-2 pr-2">
                      <button
                        onClick={() => handleOpenUserRoles(u)}
                        className="p-1.5 hover:bg-subtle rounded-lg text-muted hover:text-foreground text-xs font-semibold flex items-center gap-1 border border-border"
                      >
                        <Key className="w-3.5 h-3.5" />
                        <span>Roles</span>
                      </button>

                      {!isTargetOwner && (
                        <button
                          onClick={() => handleToggleUserStatus(u)}
                          className={cn(
                            "p-1.5 hover:bg-subtle rounded-lg text-xs font-semibold flex items-center gap-1 border border-border",
                            isSuspended ? "text-emerald-400" : "text-rose-400"
                          )}
                        >
                          {isSuspended ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>{isSuspended ? "Restore" : "Suspend"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-subtle/40 border-t border-border flex items-center justify-between text-xs text-muted">
          <div className="flex items-center gap-2">
            <span>Showing {filteredUsers.length} users (Page {userPage} of {totalUserPages})</span>
            {totalUserCount > 0 && <span className="font-semibold text-foreground">· Total {totalUserCount} registered</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setUserPage((p) => Math.max(1, p - 1))}
              disabled={userPage <= 1 || isLoadingUsers}
              className="p-1.5 rounded-lg border border-border hover:bg-subtle disabled:opacity-40 flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev</span>
            </button>
            <span className="px-2 font-bold text-foreground">{userPage}</span>
            <button
              onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
              disabled={userPage >= totalUserPages || isLoadingUsers}
              className="p-1.5 rounded-lg border border-border hover:bg-subtle disabled:opacity-40 flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {userRoleModal && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-background border border-border rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Key className="w-4 h-4 text-brand" />
                <span>Assign Roles to @{selectedUser.username}</span>
              </h3>
              <button onClick={() => setUserRoleModal(false)} className="p-1 hover:opacity-70">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {roles.filter((r) => r.key !== "owner").map((r) => {
                  const isChecked = userSelectedRoleIds.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className="flex items-center gap-3 p-3 rounded-xl border border-border hover:bg-subtle/50 cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) setUserSelectedRoleIds([...userSelectedRoleIds, r.id]);
                          else setUserSelectedRoleIds(userSelectedRoleIds.filter((id) => id !== r.id));
                        }}
                        className="rounded border-border text-brand focus:ring-brand"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-xs block text-foreground">{r.name}</span>
                        <span className="text-[11px] text-muted font-mono">{r.key}</span>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div>
                <label className="font-bold text-xs block mb-1">Audit Log Reason</label>
                <input
                  type="text"
                  value={roleChangeReason}
                  onChange={(e) => setRoleChangeReason(e.target.value)}
                  placeholder="Document the administrative reason..."
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl text-xs text-foreground focus:outline-none focus:border-brand"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setUserRoleModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-subtle"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveUserRoles}
                  className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand/90"
                >
                  Save Roles
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        description={confirmDialog.description}
        confirmText={confirmDialog.confirmText}
        variant={confirmDialog.variant}
      />
    </div>
  );
}
