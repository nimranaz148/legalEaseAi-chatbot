"use client";

import React, { useState, useEffect } from "react";
import {
  Shield,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  X,
  AlertCircle,
  Clock,
  Sparkles,
  Lock,
} from "lucide-react";
import { Role } from "@/types/api";
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  getMyPermissions,
  UserPermissionsResponse,
} from "@/lib/api";

interface RoleManagementViewProps {
  onRoleChanged?: () => void;
  onToast: (toast: { type: "success" | "error" | "delete"; title: string; message: string }) => void;
}

export function RoleManagementView({ onRoleChanged, onToast }: RoleManagementViewProps) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [myPerms, setMyPerms] = useState<UserPermissionsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Edit role state
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [editStatus, setEditStatus] = useState<boolean>(true);
  const [isUpdating, setIsUpdating] = useState(false);

  // Create role modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleActive, setNewRoleActive] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Delete state
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

  const fetchRoles = async () => {
    setIsLoading(true);
    setMyPerms(null);
    try {
      const [data, perms] = await Promise.all([
        getRoles(false),
        getMyPermissions().catch(() => null),
      ]);
      setRoles(data);
      setMyPerms(perms);
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Failed to load roles",
        message: err?.detail || err?.message || "Could not retrieve roles list.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchRoles();
    const refreshOnFocus = () => void fetchRoles();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);

  const handleStartEdit = (role: Role) => {
    setEditingRole(role);
    setEditStatus(role.is_active);
  };

  const handleCancelEdit = () => {
    setEditingRole(null);
  };

  const handleUpdateRole = async () => {
    if (!editingRole) return;
    setIsUpdating(true);
    try {
      const updated = await updateRole(editingRole.id, { is_active: editStatus });
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditingRole(null);
      onToast({
        type: "success",
        title: "Role Updated",
        message: `Role "${updated.name}" status changed to ${updated.is_active ? "active" : "inactive"}.`,
      });
      if (onRoleChanged) onRoleChanged();
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Update Failed",
        message: err?.detail || err?.message || "Could not update role.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newRoleName.trim().toLowerCase().replace(" ", "_");
    if (!clean) {
      setCreateError("Please enter a role name.");
      return;
    }
    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await createRole(clean, newRoleActive);
      setRoles((prev) => [...prev, created]);
      setIsCreateOpen(false);
      setNewRoleName("");
      setNewRoleActive(true);
      onToast({
        type: "success",
        title: "Role Created",
        message: `New role "${created.name}" created with 4 default permission resources.`,
      });
      if (onRoleChanged) onRoleChanged();
    } catch (err: any) {
      setCreateError(err?.detail || err?.message || "Failed to create role.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteRole = async (role: Role) => {
    if (role.name === "super_admin") {
      alert("The 'super_admin' role is system critical and cannot be deleted.");
      return;
    }
    if (!confirm(`Are you sure you want to delete role "${role.name}"? This will delete its permission matrix.`)) {
      return;
    }
    setDeletingRoleId(role.id);
    try {
      await deleteRole(role.id);
      setRoles((prev) => prev.filter((r) => r.id !== role.id));
      if (editingRole?.id === role.id) {
        setEditingRole(null);
      }
      onToast({
        type: "delete",
        title: "Role Deleted",
        message: `Role "${role.name}" and its permission matrix were removed.`,
      });
      if (onRoleChanged) onRoleChanged();
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Delete Failed",
        message: err?.detail || err?.message || "Failed to delete role.",
      });
    } finally {
      setDeletingRoleId(null);
    }
  };

  const formatDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      const day = String(d.getDate()).padStart(2, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const year = d.getFullYear();
      return `${day}-${month}-${year}`;
    } catch {
      return isoStr;
    }
  };

  // Fail closed until the current user's permissions have loaded successfully.
  const canInsertRole = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.role_management?.can_insert)
  );
  const canEditRole = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.role_management?.can_edit)
  );
  const canDeleteRole = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.role_management?.can_delete)
  );

  return (
    <div className="space-y-6">
      {/* Header bar matching Eraser diagram */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <span>View Role</span>
            {!canEditRole && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold uppercase">
                Read-Only
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Role management table connected to Supabase PostgreSQL. Configure role activity and platform authorization.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchRoles}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-white/10 bg-[#0e0c24] hover:bg-white/5 text-slate-300 transition-colors shadow-sm"
            title="Refresh roles"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin text-[#D4FF58]" : ""}`} />
          </button>

          {canInsertRole ? (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 hover:from-purple-500 hover:to-indigo-600 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-indigo-900/40 transition-all hover:scale-[1.02]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Create Role</span>
            </button>
          ) : (
            <div
              className="px-3.5 py-2 rounded-xl text-xs font-mono font-medium bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-center gap-1.5 cursor-not-allowed"
              title="Creating roles requires super_admin role"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Read-Only</span>
            </div>
          )}
        </div>
      </div>

      {/* View-Only Security Notice for non-super_admin */}
      {!canEditRole && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <span className="font-bold">Read-Only Role Directory:</span>{" "}
              You are viewing roles as <span className="font-mono underline font-bold">{myPerms?.role || "unverified"}</span>. Creating, editing status, or deleting roles is strictly restricted to{" "}
              <span className="text-[#D4FF58] font-mono font-bold">super_admin</span>.
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-[10px] font-mono uppercase font-bold text-amber-200 shrink-0 self-start sm:self-auto">
            Read-Only
          </span>
        </div>
      )}


      {/* Main Roles Table */}
      <div className="bg-[#0e0c24]/90 border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <Loader2 className="h-7 w-7 animate-spin text-[#D4FF58]" />
            <span>Loading roles from database...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.03] border-b border-white/10 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-4 px-6">Role</th>
                  <th className="py-4 px-6">Active / Inactive</th>
                  <th className="py-4 px-6">Created_at</th>
                  <th className="py-4 px-6">Updated_at</th>
                  <th className="py-4 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-200">
                {roles.map((role) => (
                  <tr
                    key={role.id}
                    className={`hover:bg-white/[0.02] transition-colors ${
                      editingRole?.id === role.id ? "bg-indigo-950/20" : ""
                    }`}
                  >
                    {/* Role Name */}
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded-lg bg-indigo-950/60 border border-indigo-800/50 flex items-center justify-center text-indigo-300 font-bold">
                          <Shield className="h-3.5 w-3.5" />
                        </div>
                        <div>
                          <span className="font-extrabold text-white font-mono">{role.name}</span>
                          {role.name === "super_admin" && (
                            <span className="ml-2 text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold font-mono">
                              SYSTEM ROOT
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Active / Inactive Status */}
                    <td className="py-4 px-6">
                      {role.is_active ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono font-semibold">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] font-mono font-semibold">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                          <span>inactive</span>
                        </span>
                      )}
                    </td>

                    {/* Created_at */}
                    <td className="py-4 px-6 font-mono text-slate-400">
                      {formatDate(role.created_at)}
                    </td>

                    {/* Updated_at */}
                    <td className="py-4 px-6 font-mono text-slate-400">
                      {formatDate(role.updated_at)}
                    </td>

                    {/* Actions: Pencil Edit & Trash Delete */}
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!canEditRole}
                          onClick={() => handleStartEdit(role)}
                          className={`p-2 rounded-xl transition-all ${
                            !canEditRole
                              ? "opacity-30 cursor-not-allowed text-slate-600"
                              : editingRole?.id === role.id
                              ? "bg-indigo-600 text-white shadow-md shadow-indigo-900/50"
                              : "hover:bg-white/10 text-slate-400 hover:text-white"
                          }`}
                          title={
                            !canEditRole
                              ? "Editing role status requires super_admin role"
                              : "Edit role status"
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={!canDeleteRole || role.name === "super_admin" || deletingRoleId === role.id}
                          onClick={() => handleDeleteRole(role)}
                          className={`p-2 rounded-xl transition-all ${
                            !canDeleteRole || role.name === "super_admin"
                              ? "opacity-20 cursor-not-allowed text-slate-600"
                              : "hover:bg-red-950/60 text-slate-400 hover:text-red-400"
                          }`}
                          title={
                            !canDeleteRole
                              ? "Deleting roles requires super_admin role"
                              : role.name === "super_admin"
                              ? "super_admin cannot be deleted"
                              : "Delete role"
                          }
                        >
                          {deletingRoleId === role.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-red-400" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Role Card (Shown when pencil icon is clicked, matching Eraser diagram bottom card!) */}
      {editingRole && (
        <div className="bg-[#0e0c24] border border-indigo-500/40 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-indigo-950/60 border border-indigo-800 text-[#D4FF58] flex items-center justify-center">
                <Pencil className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-white">View Role (Edit Mode)</h3>
                <p className="text-[11px] text-slate-400">
                  Update active / inactive status for role:{" "}
                  <strong className="text-white font-mono">{editingRole.name}</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCancelEdit}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/10 items-center">
            {/* Role Name */}
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">Role</div>
              <div className="font-extrabold text-sm text-white font-mono mt-1">
                {editingRole.name}
              </div>
            </div>

            {/* Active / Inactive Status Selector */}
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono mb-1.5">
                Active / Inactive
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditStatus(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all ${
                    editStatus
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 shadow-md shadow-emerald-950/40"
                      : "bg-white/5 text-slate-400 border border-white/10 hover:text-white"
                  }`}
                >
                  active
                </button>
                <button
                  type="button"
                  onClick={() => setEditStatus(false)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all ${
                    !editStatus
                      ? "bg-rose-500/20 text-rose-300 border border-rose-500/50 shadow-md shadow-rose-950/40"
                      : "bg-white/5 text-slate-400 border border-white/10 hover:text-white"
                  }`}
                >
                  inactive
                </button>
              </div>
            </div>

            {/* Created_at */}
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">Created_at</div>
              <div className="font-mono text-xs text-slate-300 mt-1">
                {formatDate(editingRole.created_at)}
              </div>
            </div>

            {/* Updated_at */}
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">Updated_at</div>
              <div className="font-mono text-xs text-slate-300 mt-1">
                {formatDate(editingRole.updated_at)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>

            {/* [update] Button matching Eraser diagram */}
            <button
              type="button"
              disabled={isUpdating || !canEditRole}
              onClick={handleUpdateRole}
              className={`px-6 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg transition-all ${
                !canEditRole
                  ? "bg-white/5 text-slate-500 cursor-not-allowed border border-white/10"
                  : "bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-indigo-950/50 hover:scale-[1.02]"
              }`}
            >
              {isUpdating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                  <span>Updating...</span>
                </>
              ) : (
                <span>update</span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Modal: [+] Create Role Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-[#0e0c24] border border-white/10 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl relative text-white space-y-5">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="absolute right-5 top-5 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-indigo-950/70 border border-indigo-700/60 text-[#D4FF58] flex items-center justify-center shrink-0">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-white tracking-tight">Create New Role</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Register a custom role and provision permission matrix.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateRole} className="space-y-4 pt-1">
              <div>
                <label className="block text-xs font-mono font-bold text-slate-300 mb-1.5">
                  Role Name *
                </label>
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. paralegal, associate, auditor"
                  className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-[#D4FF58] font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-mono font-bold text-slate-300 mb-1.5">
                  Initial Status
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRoleActive(true)}
                    className={`flex-1 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                      newRoleActive
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50"
                        : "bg-white/5 text-slate-400 border border-white/10"
                    }`}
                  >
                    active
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewRoleActive(false)}
                    className={`flex-1 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                      !newRoleActive
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/50"
                        : "bg-white/5 text-slate-400 border border-white/10"
                    }`}
                  >
                    inactive
                  </button>
                </div>
              </div>

              {createError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-indigo-950/50"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <span>Create Role</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
