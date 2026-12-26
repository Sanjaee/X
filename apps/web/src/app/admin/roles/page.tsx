"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, Shield, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminPermissions,
  fetchAdminRoles,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import type { Permission, Role } from "@/types";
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
import {
  AlertDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { AdminCardsSkeleton } from "@/components/ui/skeleton";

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
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Roles & RBAC</h1>
          <p className="text-xs text-muted mt-0.5">
            Platform authorization hierarchy and granular permission assignments.
          </p>
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => {
            setFormData({ key: "", name: "", description: "" });
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>Create Role</span>
        </Button>
      </div>

      {loadingRoles ? (
        <AdminCardsSkeleton count={6} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {roles
            .filter((r) => r.key !== "owner")
            .map((r) => {
              const isProtected = r.is_system || r.key === "owner";
              return (
                <Card key={r.id} className="flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <Badge variant="accent" className="font-mono">
                        {r.key}
                      </Badge>
                      <Badge variant={isProtected ? "warning" : "success"}>
                        {isProtected ? "System" : "Custom"}
                      </Badge>
                    </div>
                    <CardTitle>{r.name}</CardTitle>
                    <CardDescription className="line-clamp-2">
                      {r.description || "No description provided."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pb-4">
                    <div className="flex items-center justify-between rounded-lg bg-background/60 border border-border/80 px-3 py-2 text-xs">
                      <span className="text-muted">Assigned Users</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {r.user_count || 0}
                      </span>
                    </div>
                  </CardContent>
                  <CardFooter className="border-t border-border/80 pt-3 pb-3 justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => void openPermissions(r)}
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#F7931A]" />
                      <span>Permissions</span>
                    </Button>
                    {!isProtected && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="text-red-400 hover:text-red-300"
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

      {/* Permissions Matrix Dialog */}
      <Dialog
        open={Boolean(editRole)}
        onClose={() => !savePermsMutation.isPending && setEditRole(null)}
        maxWidthClass="max-w-2xl"
        closeDisabled={savePermsMutation.isPending}
      >
        <DialogHeader
          title={`Permissions · ${editRole?.name || ""}`}
          description="Toggle capabilities granted to accounts with this role."
          icon={<Shield className="h-4 w-4 text-[#F7931A]" />}
          onClose={() => setEditRole(null)}
        />
        <DialogContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {permissions.map((p) => {
              const checked = selectedPermIds.includes(p.id);
              return (
                <label
                  key={p.id}
                  className="flex items-start gap-2.5 rounded-lg border border-border bg-background/60 p-3 cursor-pointer hover:bg-subtle transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedPermIds((prev) => [...prev, p.id]);
                      } else {
                        setSelectedPermIds((prev) => prev.filter((id) => id !== p.id));
                      }
                    }}
                    className="mt-0.5 rounded border-border accent-[#F7931A]"
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-foreground break-all">
                      {p.key}
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">{p.description}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </DialogContent>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEditRole(null)}
            disabled={savePermsMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={savePermsMutation.isPending}
            onClick={() => {
              if (!editRole) return;
              savePermsMutation.mutate({
                roleId: editRole.id,
                permission_ids: selectedPermIds,
              });
            }}
          >
            {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Create Role Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => !createMutation.isPending && setCreateOpen(false)}
        maxWidthClass="max-w-md"
        closeDisabled={createMutation.isPending}
      >
        <DialogHeader
          title="Create Custom Role"
          description="Define a new RBAC identifier and display name."
          icon={<Plus className="h-4 w-4 text-[#F7931A]" />}
          onClose={() => setCreateOpen(false)}
        />
        <DialogContent className="space-y-4">
          <div>
            <Label htmlFor="role-key">Role Key</Label>
            <Input
              id="role-key"
              placeholder="e.g. content_lead"
              className="font-mono"
              value={formData.key}
              onChange={(e) => setFormData({ ...formData, key: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="role-name">Display Name</Label>
            <Input
              id="role-name"
              placeholder="e.g. Content Lead"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="role-desc">Description</Label>
            <Textarea
              id="role-desc"
              rows={2}
              placeholder="Role responsibilities..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCreateOpen(false)}
            disabled={createMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={createMutation.isPending || !formData.key.trim() || !formData.name.trim()}
            onClick={() => createMutation.mutate(formData)}
          >
            {createMutation.isPending ? "Creating..." : "Create Role"}
          </Button>
        </DialogFooter>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        isPending={deleteMutation.isPending}
        title={`Delete role ${deleteTarget?.name}?`}
        description="Members assigned this custom role will lose its permissions."
        confirmText="Delete Role"
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
