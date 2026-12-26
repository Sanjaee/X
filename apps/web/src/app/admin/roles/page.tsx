"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { adminKeys, fetchAdminPermissions, fetchAdminRoles } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import type { Permission, Role } from "@/types";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

export default function AdminRolesPage() {
  const queryClient = useQueryClient();
  const { showStatus } = useAdminContext();

  const [editRole, setEditRole] = useState<Role | null>(null);
  const [selectedPermIds, setSelectedPermIds] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [formData, setFormData] = useState({ key: "", name: "", description: "" });
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);

  const { data: roles = [], isLoading: loadingRoles } = useQuery({
    queryKey: adminKeys.roles(),
    queryFn: fetchAdminRoles,
    staleTime: 60_000,
  });

  const { data: permissions = [] } = useQuery({
    queryKey: adminKeys.permissions(),
    queryFn: fetchAdminPermissions,
    staleTime: 60_000,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { key: string; name: string; description: string }) =>
      apiRequest("/admin/roles", {
        method: "POST",
        body: JSON.stringify({ ...payload, is_active: true }),
      }),
    onSuccess: (_, vars) => {
      showStatus("success", `Role ${vars.name} created successfully`);
      setCreateOpen(false);
      setFormData({ key: "", name: "", description: "" });
      void queryClient.invalidateQueries({ queryKey: adminKeys.roles() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to create role");
    },
  });

  const savePermsMutation = useMutation({
    mutationFn: (payload: { roleId: string; permission_ids: string[] }) =>
      apiRequest(`/admin/roles/${payload.roleId}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permission_ids: payload.permission_ids }),
      }),
    onSuccess: () => {
      showStatus("success", `Updated permissions for ${editRole?.name || "role"}`);
      setEditRole(null);
      void queryClient.invalidateQueries({ queryKey: adminKeys.roles() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to update permissions");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) =>
      apiRequest(`/admin/roles/${roleId}`, { method: "DELETE" }),
    onSuccess: () => {
      showStatus("success", "Custom role deleted");
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: adminKeys.roles() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to delete role");
    },
  });

  const openPermissions = async (role: Role) => {
    setEditRole(role);
    setSelectedPermIds([]);
    try {
      const res = await apiRequest<{ permissions: Permission[] }>(
        `/admin/roles/${role.id}/permissions`
      );
      setSelectedPermIds((res.permissions || []).map((p) => p.id));
    } catch {
      showStatus("error", "Failed to load role permissions");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Platform authorization hierarchy and granular permission assignments.
        </p>
        <Button
          size="sm"
          onClick={() => {
            setFormData({ key: "", name: "", description: "" });
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Create Role
        </Button>
      </div>

      {loadingRoles ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {roles
            .filter((r) => r.key !== "owner")
            .map((r) => {
              const isProtected = r.is_system || r.key === "owner";
              return (
                <Card
                  key={r.id}
                  className="bg-gradient-to-t from-primary/5 to-card shadow-xs flex flex-col justify-between"
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <Badge variant="outline" className="font-mono font-normal">
                        {r.key}
                      </Badge>
                      <AdminStatusBadge
                        status={isProtected ? "pending" : "active"}
                        label={isProtected ? "System" : "Custom"}
                      />
                    </div>
                    <CardTitle>{r.name}</CardTitle>
                    <CardDescription className="line-clamp-2">
                      {r.description || "No description provided."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pb-3">
                    <div className="flex items-center justify-between rounded-md border bg-background px-3 py-2 text-xs">
                      <span className="text-muted-foreground">Assigned Users</span>
                      <span className="font-mono font-medium tabular-nums">
                        {r.user_count || 0}
                      </span>
                    </div>
                  </CardContent>
                  <CardFooter className="gap-2 pt-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => void openPermissions(r)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Permissions
                    </Button>
                    {!isProtected && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 text-red-500"
                        title="Delete custom role"
                        onClick={() => setDeleteTarget(r)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              );
            })}
        </div>
      )}

      <Dialog open={Boolean(editRole)} onOpenChange={(o) => !o && setEditRole(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Permissions · {editRole?.name}</DialogTitle>
            <DialogDescription>
              Toggle capabilities granted to accounts with this role.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[60vh] overflow-y-auto py-2 pr-1">
            {permissions.map((p) => {
              const checked = selectedPermIds.includes(p.id);
              return (
                <label
                  key={p.id}
                  className="flex items-start gap-2.5 rounded-md border p-3 cursor-pointer hover:bg-muted/50 transition-colors"
                >
                  <Checkbox
                    checked={checked}
                    className="mt-0.5"
                    onCheckedChange={(v) => {
                      if (v) setSelectedPermIds((prev) => [...prev, p.id]);
                      else setSelectedPermIds((prev) => prev.filter((id) => id !== p.id));
                    }}
                  />
                  <div className="grid gap-0.5 leading-none min-w-0">
                    <span className="font-mono text-xs font-medium break-all">{p.key}</span>
                    <span className="text-xs text-muted-foreground">{p.description}</span>
                  </div>
                </label>
              );
            })}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditRole(null)}
              disabled={savePermsMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={savePermsMutation.isPending}
              onClick={() =>
                editRole &&
                savePermsMutation.mutate({
                  roleId: editRole.id,
                  permission_ids: selectedPermIds,
                })
              }
            >
              {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Custom Role</DialogTitle>
            <DialogDescription>Define a new RBAC identifier and display name.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="role-key">Role Key</Label>
              <Input
                id="role-key"
                placeholder="e.g. content_lead"
                className="font-mono"
                value={formData.key}
                onChange={(e) => setFormData({ ...formData, key: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-name">Display Name</Label>
              <Input
                id="role-name"
                placeholder="e.g. Content Lead"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-desc">Description</Label>
              <Textarea
                id="role-desc"
                rows={2}
                placeholder="Role responsibilities..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={createMutation.isPending || !formData.key.trim() || !formData.name.trim()}
              onClick={() => createMutation.mutate(formData)}
            >
              {createMutation.isPending ? "Creating..." : "Create Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete role {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Members assigned this custom role will lose its permissions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Role"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
