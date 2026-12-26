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
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  MoreVertical,
  Search,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminRoles,
  fetchAdminUsers,
  isOwnerAccount,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import type { Role, User } from "@/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPTY_USERS: User[] = [];
const EMPTY_ROLES: Role[] = [];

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

  const { data, isLoading, isFetching } = useQuery({
    queryKey: adminKeys.users(page, searchQuery, pageSize),
    queryFn: () => fetchAdminUsers(page, searchQuery, pageSize),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const { data: roles = EMPTY_ROLES } = useQuery({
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
    const list = data?.users ?? EMPTY_USERS;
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
          return (
            <div className="flex items-center gap-3 min-w-[200px]">
              <Avatar className="h-8 w-8">
                <AvatarImage src={u.avatar_url || undefined} alt={u.username} />
                <AvatarFallback className="text-xs">{initial}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-medium">
                  <span className="truncate">{u.display_name || u.username}</span>
                  {isOwnerAccount(u) && <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                </div>
                <div className="truncate text-xs text-muted-foreground">@{u.username}</div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "email",
        header: "Email",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.email || "—"}
          </span>
        ),
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => (
          <Badge variant="outline" className="font-normal capitalize text-muted-foreground">
            {row.original.role || "member"}
          </Badge>
        ),
      },
      {
        id: "status",
        accessorFn: (u) => (u.deleted_at ? "suspended" : "active"),
        header: "Status",
        cell: ({ row }) => (
          <AdminStatusBadge status={row.original.deleted_at ? "suspended" : "active"} />
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const u = row.original;
          const isSuspended = !!u.deleted_at;
          const owner = isOwnerAccount(u);
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                    <MoreVertical className="h-4 w-4" />
                    <span className="sr-only">Open menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem onClick={() => void openRoleDialog(u)}>
                    Assign Roles
                  </DropdownMenuItem>
                  {!owner && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className={isSuspended ? "text-emerald-500" : "text-red-500"}
                        onClick={() =>
                          setStatusTarget({
                            user: u,
                            nextStatus: isSuspended ? "active" : "suspended",
                          })
                        }
                      >
                        {isSuspended ? "Reactivate Account" : "Suspend Account"}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="suspended">Suspended</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search users..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applySearch();
              }}
              className="pl-8"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={applySearch}>
            Search
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No users found.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Showing {filteredUsers.length} of {totalUsers} user(s) · Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || isFetching}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || isFetching}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Dialog open={Boolean(roleTarget)} onOpenChange={(o) => !o && setRoleTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Roles · @{roleTarget?.username}</DialogTitle>
            <DialogDescription>Select RBAC roles for this account.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {roles
                .filter((r) => r.key !== "owner")
                .map((r) => {
                  const checked = selectedRoleIds.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className="flex items-center gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/50 transition-colors"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => {
                          if (v) setSelectedRoleIds((prev) => [...prev, r.id]);
                          else setSelectedRoleIds((prev) => prev.filter((id) => id !== r.id));
                        }}
                      />
                      <div className="grid gap-0.5 leading-none">
                        <span className="text-sm font-medium">{r.name}</span>
                        <span className="text-xs font-mono text-muted-foreground">{r.key}</span>
                      </div>
                    </label>
                  );
                })}
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-reason">Audit Reason</Label>
              <Input
                id="role-reason"
                placeholder="Document the reason for this change..."
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRoleTarget(null)}
              disabled={saveRolesMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={saveRolesMutation.isPending}
              onClick={() =>
                roleTarget &&
                saveRolesMutation.mutate({
                  userId: roleTarget.id,
                  role_ids: selectedRoleIds,
                  reason: roleReason,
                })
              }
            >
              {saveRolesMutation.isPending ? "Saving..." : "Save Roles"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(statusTarget)} onOpenChange={(o) => !o && setStatusTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {statusTarget?.nextStatus === "suspended"
                ? `Suspend @${statusTarget?.user.username}?`
                : `Reactivate @${statusTarget?.user.username}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget?.nextStatus === "suspended"
                ? "This account will be suspended and blocked from signing in."
                : "This account will regain access to the platform."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleStatusMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={toggleStatusMutation.isPending}
              onClick={() =>
                statusTarget &&
                toggleStatusMutation.mutate({
                  userId: statusTarget.user.id,
                  status: statusTarget.nextStatus,
                })
              }
            >
              {toggleStatusMutation.isPending
                ? "Processing..."
                : statusTarget?.nextStatus === "suspended"
                ? "Suspend"
                : "Reactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
