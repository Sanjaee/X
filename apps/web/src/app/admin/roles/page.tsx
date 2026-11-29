"use client";

import React, { useEffect, useState } from "react";
import { Key, Plus, Shield, Trash2, X } from "lucide-react";
import { Permission, Role } from "@/types";
import { apiRequest } from "@/lib/api";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ConfirmModal } from "@/components/common/ConfirmModal";

export default function AdminRolesPage() {
  const { refreshTrigger, showStatus } = useAdminContext();
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [editPermissionsModal, setEditPermissionsModal] = useState(false);
  const [selectedPermIds, setSelectedPermIds] = useState<string[]>([]);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleFormData, setRoleFormData] = useState({ key: "", name: "", description: "", is_active: true });
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => Promise<void> | void;
  }>({ isOpen: false, title: "", description: "", onConfirm: () => {} });

  const fetchRolesAndPerms = async () => {
    try {
      const [rRes, pRes] = await Promise.all([
        apiRequest<{ roles: Role[] }>("/admin/roles"),
        apiRequest<{ permissions: Permission[] }>("/admin/permissions"),
      ]);
      setRoles(rRes.roles || []);
      setPermissions(pRes.permissions || []);
    } catch (err) {
      console.error("Failed to fetch roles", err);
    }
  };

  useEffect(() => {
    fetchRolesAndPerms();
  }, [refreshTrigger]);

  const handleOpenPermissions = async (role: Role) => {
    setSelectedRole(role);
    try {
      const res = await apiRequest<{ permissions: Permission[] }>(`/admin/roles/${role.id}/permissions`);
      setSelectedPermIds((res.permissions || []).map((p) => p.id));
      setEditPermissionsModal(true);
    } catch {
      showStatus("error", "Failed to fetch role permissions");
    }
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRole) return;
    try {
      await apiRequest(`/admin/roles/${selectedRole.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permission_ids: selectedPermIds }),
      });
      showStatus("success", `Updated permissions for ${selectedRole.name}`);
      setEditPermissionsModal(false);
      fetchRolesAndPerms();
    } catch (err: any) {
      showStatus("error", err.message || "Failed to update permissions");
    }
  };

  const handleSaveRole = async () => {
    try {
      await apiRequest("/admin/roles", {
        method: "POST",
        body: JSON.stringify(roleFormData),
      });
      showStatus("success", `Role ${roleFormData.name} created successfully`);
      setRoleModalOpen(false);
      fetchRolesAndPerms();
    } catch (err: any) {
      showStatus("error", err.message || "Failed to save role");
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black">Role Registry</h2>
          <p className="text-xs text-muted">Platform Authorization & Administrative Hierarchy</p>
        </div>
        <button
          onClick={() => {
            setRoleFormData({ key: "", name: "", description: "", is_active: true });
            setRoleModalOpen(true);
          }}
          className="px-4 py-2 bg-brand text-white text-xs font-bold rounded-xl hover:bg-brand/90 transition-colors flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Create Custom Role</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {roles.filter((r) => r.key !== "owner").map((r) => {
          const isProtected = r.is_system || r.key === "owner";
          return (
            <div key={r.id} className="p-5 rounded-2xl bg-card border border-border flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-subtle text-brand">{r.key}</span>
                  {isProtected ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 uppercase">
                      System Role
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 uppercase">
                      Custom Role
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-base mt-2">{r.name}</h3>
                <p className="text-xs text-muted mt-1 line-clamp-2">{r.description || "No description"}</p>
                <div className="mt-4 flex items-center justify-between text-xs text-muted font-mono">
                  <span>Assigned Users:</span>
                  <span className="font-bold text-foreground">{r.user_count || 0}</span>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-border flex items-center justify-between gap-2">
                <button
                  onClick={() => handleOpenPermissions(r)}
                  className="flex-1 py-1.5 px-3 rounded-lg border border-border hover:bg-subtle text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Key className="w-3.5 h-3.5 text-brand" />
                  <span>Permissions</span>
                </button>
                {!isProtected && (
                  <button
                    onClick={() => {
                      setConfirmDialog({
                        isOpen: true,
                        title: `Delete role ${r.name}?`,
                        description: "Are you sure you want to delete this custom role? Members with this role will lose its permissions.",
                        onConfirm: async () => {
                          try {
                            await apiRequest(`/admin/roles/${r.id}`, { method: "DELETE" });
                            showStatus("success", "Role deleted");
                            fetchRolesAndPerms();
                          } catch (e: any) {
                            showStatus("error", e.message);
                          } finally {
                            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                          }
                        },
                      });
                    }}
                    className="p-1.5 rounded-lg border border-border hover:bg-subtle text-rose-400"
                    title="Delete custom role"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {editPermissionsModal && selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-2xl bg-background border border-border rounded-2xl shadow-2xl p-6 flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Shield className="w-4 h-4 text-brand" />
                <span>Configure Permissions for {selectedRole.name}</span>
              </h3>
              <button onClick={() => setEditPermissionsModal(false)} className="p-1 hover:opacity-70">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {permissions.map((p) => {
                const isSelected = selectedPermIds.includes(p.id);
                return (
                  <label key={p.id} className="flex items-start gap-2.5 p-2.5 rounded-xl border border-border hover:bg-subtle/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedPermIds([...selectedPermIds, p.id]);
                        else setSelectedPermIds(selectedPermIds.filter((id) => id !== p.id));
                      }}
                      className="mt-0.5 rounded border-border text-brand focus:ring-brand"
                    />
                    <div>
                      <span className="font-mono font-bold text-foreground block">{p.key}</span>
                      <span className="text-muted text-[11px]">{p.description}</span>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-border mt-4">
              <button onClick={() => setEditPermissionsModal(false)} className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-subtle">
                Cancel
              </button>
              <button onClick={handleSaveRolePermissions} className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand/90">
                Save Permissions
              </button>
            </div>
          </div>
        </div>
      )}

      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-background border border-border rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Plus className="w-4 h-4 text-brand" />
                <span>Create Custom Role</span>
              </h3>
              <button onClick={() => setRoleModalOpen(false)} className="p-1 hover:opacity-70">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Role Key (Identifier)</label>
                <input
                  type="text"
                  placeholder="e.g. content_lead"
                  value={roleFormData.key}
                  onChange={(e) => setRoleFormData({ ...roleFormData, key: e.target.value })}
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Display Name</label>
                <input
                  type="text"
                  placeholder="e.g. Content Lead"
                  value={roleFormData.name}
                  onChange={(e) => setRoleFormData({ ...roleFormData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  placeholder="Role responsibilities..."
                  value={roleFormData.description}
                  onChange={(e) => setRoleFormData({ ...roleFormData, description: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl text-sm resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setRoleModalOpen(false)} className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-subtle">
                  Cancel
                </button>
                <button onClick={handleSaveRole} className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand/90">
                  Create Role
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
        confirmText="Delete"
        variant="destructive"
      />
    </div>
  );
}
