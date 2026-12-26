"use client";

import React, { useMemo, useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Unlock,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminRoles,
  fetchAdminUsers,
  isOwnerAccount,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import type { Role, User } from "@/types";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AdminTableSkeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function SortIcon({ sorted }: { sorted: false | "asc" | "desc" }) {
  if (sorted === "asc") return <ArrowUp className="h-3.5 w-3.5 text-[#F7931A]" />;
  if (sorted === "desc") return <ArrowDown className="h-3.5 w-3.5 text-[#F7931A]" />;
  return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
}

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { showStatus } = useAdminContext();
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [sorting, setSorting] = useState<SortingState>([]);

  const [roleTarget, setRoleTarget] = useState<User | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [roleReason, setRoleReason] = useState("");
  const [statusTarget, setStatusTarget] = useState<{
    user: User;
    nextStatus: "active" | "suspended";
  } | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: adminKeys.users(page, searchQuery, pageSize),
    queryFn: () => fetchAdminUsers(page, searchQuery, pageSize),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const { data: roles = [] } = useQuery({
    queryKey: adminKeys.roles(),
    queryFn: fetchAdminRoles,
    staleTime: 60_000,
  });

  const saveRolesMutation = useMutation({
    mutationFn: (payload: { userId: string; role_ids: string[]; reason: string }) =>
      apiRequest(`/admin/users/${payload.userId}/roles`, {
        method: "PATCH",
        body: JSON.stringify({
          role_ids: payload.role_ids,
          reason: payload.reason || "Administrative role modification",
        }),
      }),
    onSuccess: (_, vars) => {
      showStatus("success", `Updated roles for @${roleTarget?.username || vars.userId}`);
      setRoleTarget(null);
      setRoleReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to update user roles");
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (payload: { userId: string; status: "active" | "suspended" }) =>
      apiRequest(`/admin/users/${payload.userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status }),
      }),
    onSuccess: (_, vars) => {
      showStatus(
        "success",
        `Account @${statusTarget?.user.username || vars.userId} is now ${vars.status}`
      );
      setStatusTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to update user status");
    },
  });

  const filteredUsers = useMemo(() => {
    const list = data?.users || [];
    if (statusFilter === "active") return list.filter((u) => !u.deleted_at);
    if (statusFilter === "suspended") return list.filter((u) => !!u.deleted_at);
    return list;
  }, [data?.users, statusFilter]);

  const openRoleDialog = async (user: User) => {
    setRoleTarget(user);
    setRoleReason("");
    setSelectedRoleIds([]);
    try {
      const res = await apiRequest<{ roles: Role[] }>(`/users/${user.username}/roles`);
      setSelectedRoleIds((res.roles || []).map((r) => r.id));
    } catch {
      setSelectedRoleIds([]);
    }
  };

  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        accessorKey: "username",
        header: "User",
        cell: ({ row }) => {
          const u = row.original;
          const initial = (u.display_name || u.username || "U").trim().charAt(0).toUpperCase();
          const owner = isOwnerAccount(u);
          return (
            <div className="flex items-center gap-2.5 min-w-[200px]">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-subtle text-xs font-semibold text-foreground overflow-hidden">
                {u.avatar_url ? (
                  <img
                    src={u.avatar_url}
                    alt={u.username}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  initial
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium text-foreground">
                    {u.display_name || u.username}
                  </span>
                  {owner && <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                </div>
                <div className="truncate text-[11px] text-muted">@{u.username}</div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "email",
        header: "Email",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted">{row.original.email || "—"}</span>
        ),
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => (
          <Badge variant="accent" className="capitalize">
            {row.original.role || "member"}
          </Badge>
        ),
      },
      {
        id: "status",
        accessorFn: (u) => (u.deleted_at ? "suspended" : "active"),
        header: "Status",
        cell: ({ row }) => (
          <StatusBadge status={row.original.deleted_at ? "suspended" : "active"} />
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => <div className="text-right">Actions</div>,
        cell: ({ row }) => {
          const u = row.original;
          const isSuspended = !!u.deleted_at;
          const owner = isOwnerAccount(u);
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void openRoleDialog(u)}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Roles</span>
              </Button>
              {!owner && (
                <Button
                  type="button"
                  variant={isSuspended ? "secondary" : "outline"}
                  size="sm"
                  className={isSuspended ? "text-emerald-400" : "text-red-400 hover:text-red-300"}
                  onClick={() =>
                    setStatusTarget({
                      user: u,
                      nextStatus: isSuspended ? "active" : "suspended",
                    })
                  }
                >
                  {isSuspended ? (
                    <Unlock className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  <span>{isSuspended ? "Restore" : "Suspend"}</span>
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    []
  );

  const table = useReactTable({
    data: filteredUsers,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const totalUsers = data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));

  const applySearch = () => {
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">All Users</h1>
          <p className="text-xs text-muted mt-0.5">
            Manage platform accounts, assign RBAC roles, and moderate account status.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <Card>
        <CardHeader className="border-b border-border/80 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>User Directory</CardTitle>
              <CardDescription>{totalUsers} total registered accounts</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-muted pointer-events-none" />
                <Input
                  placeholder="Search username, email, ID..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applySearch();
                  }}
                  className="pl-8"
                />
              </div>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </Select>
              <Button type="button" variant="primary" size="default" onClick={applySearch}>
                Search
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <AdminTableSkeleton rows={6} cols={5} />
          ) : table.getRowModel().rows.length === 0 ? (
            <div className="py-14 text-center text-sm text-muted">
              No users found matching your query.
            </div>
          ) : (
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="hover:bg-transparent">
                    {hg.headers.map((header) => {
                      const canSort = header.column.getCanSort();
                      return (
                        <TableHead key={header.id}>
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <SortIcon sorted={header.column.getIsSorted()} />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-5 py-3 border-t border-border bg-subtle/30 text-xs text-muted">
            <span>
              Page {page} of {totalPages} · Showing {filteredUsers.length} of {totalUsers}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Role Assignment Dialog */}
      <Dialog
        open={Boolean(roleTarget)}
        onClose={() => !saveRolesMutation.isPending && setRoleTarget(null)}
        maxWidthClass="max-w-md"
        closeDisabled={saveRolesMutation.isPending}
      >
        <DialogHeader
          title={`Assign Roles · @${roleTarget?.username || ""}`}
          description="Select RBAC roles for this account."
          icon={<KeyRound className="h-4 w-4 text-[#F7931A]" />}
          onClose={() => setRoleTarget(null)}
        />
        <DialogContent className="space-y-4">
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {roles
              .filter((r) => r.key !== "owner")
              .map((r) => {
                const checked = selectedRoleIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className="flex items-center gap-3 rounded-lg border border-border bg-background/60 px-3 py-2.5 cursor-pointer hover:bg-subtle transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedRoleIds((prev) => [...prev, r.id]);
                        } else {
                          setSelectedRoleIds((prev) => prev.filter((id) => id !== r.id));
                        }
                      }}
                      className="rounded border-border accent-[#F7931A]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground">{r.name}</div>
                      <div className="text-[11px] font-mono text-muted">{r.key}</div>
                    </div>
                  </label>
                );
              })}
          </div>
          <div>
            <Label htmlFor="role-change-reason">Audit Reason</Label>
            <Input
              id="role-change-reason"
              placeholder="Document the reason for this change..."
              value={roleReason}
              onChange={(e) => setRoleReason(e.target.value)}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRoleTarget(null)}
            disabled={saveRolesMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={saveRolesMutation.isPending}
            onClick={() => {
              if (!roleTarget) return;
              saveRolesMutation.mutate({
                userId: roleTarget.id,
                role_ids: selectedRoleIds,
                reason: roleReason,
              });
            }}
          >
            {saveRolesMutation.isPending ? "Saving..." : "Save Roles"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Suspend / Restore AlertDialog */}
      <AlertDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        isPending={toggleStatusMutation.isPending}
        variant={statusTarget?.nextStatus === "suspended" ? "destructive" : "primary"}
        title={
          statusTarget?.nextStatus === "suspended"
            ? `Suspend @${statusTarget?.user.username}?`
            : `Reactivate @${statusTarget?.user.username}?`
        }
        description={
          statusTarget?.nextStatus === "suspended"
            ? "This account will be suspended and blocked from signing in."
            : "This account will regain access to the platform."
        }
        confirmText={statusTarget?.nextStatus === "suspended" ? "Suspend" : "Reactivate"}
        onConfirm={() => {
          if (!statusTarget) return;
          toggleStatusMutation.mutate({
            userId: statusTarget.user.id,
            status: statusTarget.nextStatus,
          });
        }}
      />
    </div>
  );
}
