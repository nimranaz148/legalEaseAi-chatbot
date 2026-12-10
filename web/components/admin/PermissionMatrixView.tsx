"use client";

import React, { useState, useEffect } from "react";
import {
  Shield,
  Loader2,
  RefreshCw,
  Save,
  Eye,
  EyeOff,
  PlusCircle,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  Users,
  Database,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { Role, RolePermission } from "@/types/api";
import {
  getRoles,
  getRolePermissions,
  updateRolePermissions,
  getMyPermissions,
  UserPermissionsResponse,
} from "@/lib/api";

interface ResourceConfig {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badgeBg: string;
  desc: string;
}

const RESOURCE_META: Record<string, ResourceConfig> = {
  user_detail: {
    label: "user detail",
    icon: Users,
    color: "text-purple-400",
    badgeBg: "bg-purple-500/10 border-purple-500/30",
    desc: "User identities, profile records, and account credentials",
  },
  knowledge_base: {
    label: "knowledge base",
    icon: Database,
    color: "text-cyan-400",
    badgeBg: "bg-cyan-500/10 border-cyan-500/30",
    desc: "Qdrant isolated vector collections and statute repositories",
  },
  role_management: {
    label: "Role Management",
    icon: Shield,
    color: "text-[#D4FF58]",
    badgeBg: "bg-[#D4FF58]/10 border-[#D4FF58]/30",
    desc: "System roles, active/inactive lifecycle, and access levels",
  },
  permission_matrix: {
    label: "permission Matrix",
    icon: KeyRound,
    color: "text-amber-400",
    badgeBg: "bg-amber-500/10 border-amber-500/30",
    desc: "2D authorization grids, operational access, and policy limits",
  },
};

interface PermissionActionCellProps {
  action: "view" | "insert" | "edit" | "delete";
  allowed: boolean;
  onToggle: () => void;
  resourceLabel: string;
  disabled?: boolean;
}

function PermissionActionCell({
  action,
  allowed,
  onToggle,
  resourceLabel,
  disabled = false,
}: PermissionActionCellProps) {
  const getActionConfig = () => {
    switch (action) {
      case "view":
        return {
          name: "View",
          activeIcon: Eye,
          lockedIcon: EyeOff,
          activeBg:
            "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.2)] hover:bg-emerald-500/25 hover:border-emerald-500/60",
          activeDot: "bg-emerald-400 shadow-[0_0_8px_#10b981]",
        };
      case "insert":
        return {
          name: "Insert",
          activeIcon: PlusCircle,
          lockedIcon: Lock,
          activeBg:
            "bg-cyan-500/15 border-cyan-500/40 text-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.2)] hover:bg-cyan-500/25 hover:border-cyan-500/60",
          activeDot: "bg-cyan-400 shadow-[0_0_8px_#06b6d4]",
        };
      case "edit":
        return {
          name: "Edit",
          activeIcon: Pencil,
          lockedIcon: Lock,
          activeBg:
            "bg-amber-500/15 border-amber-500/40 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.2)] hover:bg-amber-500/25 hover:border-amber-500/60",
          activeDot: "bg-amber-400 shadow-[0_0_8px_#f59e0b]",
        };
      case "delete":
        return {
          name: "Delete",
          activeIcon: Trash2,
          lockedIcon: Lock,
          activeBg:
            "bg-rose-500/15 border-rose-500/40 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.2)] hover:bg-rose-500/25 hover:border-rose-500/60",
          activeDot: "bg-rose-400 shadow-[0_0_8px_#f43f5e]",
        };
    }
  };

  const config = getActionConfig();
  const ActiveIcon = config.activeIcon;
  const LockedIcon = config.lockedIcon;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={disabled ? undefined : onToggle}
      className={`group mx-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-mono font-medium transition-all duration-200 ${
        disabled
          ? "opacity-60 cursor-not-allowed"
          : "active:scale-95 cursor-pointer"
      } ${
        allowed
          ? config.activeBg
          : "bg-white/[0.03] border-white/10 text-slate-500 hover:text-slate-300 hover:border-white/20 hover:bg-white/[0.06]"
      }`}
      title={
        disabled
          ? `Read-only: Modifying ${config.name} on ${resourceLabel} requires super_admin role`
          : `${config.name} on ${resourceLabel}: ${
              allowed ? "Allowed (click to lock)" : "Locked (click to allow)"
            }`
      }
    >
      {allowed ? (
        <>
          <ActiveIcon className="h-3.5 w-3.5 transition-transform group-hover:scale-110" />
          <span className="text-[11px] font-semibold tracking-wide">Allow</span>
          <span className={`h-1.5 w-1.5 rounded-full ${config.activeDot}`} />
        </>
      ) : (
        <>
          <LockedIcon className="h-3.5 w-3.5 opacity-50 transition-transform group-hover:scale-110" />
          <span className="text-[11px] opacity-70">Locked</span>
          <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
        </>
      )}
    </button>
  );
}

interface PermissionMatrixViewProps {
  onToast: (toast: {
    type: "success" | "error" | "delete";
    title: string;
    message: string;
  }) => void;
}

export function PermissionMatrixView({ onToast }: PermissionMatrixViewProps) {
  const [activeRoles, setActiveRoles] = useState<Role[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [matrix, setMatrix] = useState<RolePermission[]>([]);
  const [myPerms, setMyPerms] = useState<UserPermissionsResponse | null>(null);
  const [isLoadingRoles, setIsLoadingRoles] = useState(true);
  const [isLoadingMatrix, setIsLoadingMatrix] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Load active roles & current user permissions
  const fetchActiveRoles = async () => {
    setIsLoadingRoles(true);
    setMyPerms(null);
    try {
      const [data, perms] = await Promise.all([
        getRoles(true), // active_only = true
        getMyPermissions().catch(() => null),
      ]);
      setActiveRoles(data);
      setMyPerms(perms);
      if (data.length > 0) {
        setSelectedRole((prev) => {
          if (prev && data.some((r) => r.id === prev.id)) {
            return prev;
          }
          return data.find((role) => role.name === perms?.role) || null;
        });
      } else {
        setSelectedRole(null);
      }
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Failed to load roles",
        message: err?.detail || err?.message || "Could not fetch active roles.",
      });
    } finally {
      setIsLoadingRoles(false);
    }
  };


  useEffect(() => {
    void fetchActiveRoles();
    const refreshOnFocus = () => void fetchActiveRoles();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);

  // Fetch matrix whenever selectedRole changes
  useEffect(() => {
    if (!selectedRole) {
      setMatrix([]);
      return;
    }

    const fetchMatrix = async () => {
      setIsLoadingMatrix(true);
      try {
        const perms = await getRolePermissions(selectedRole.id);
        setMatrix(perms);
        setHasUnsavedChanges(false);
      } catch (err: any) {
        onToast({
          type: "error",
          title: "Failed to load permissions",
          message: err?.detail || err?.message || "Could not fetch permission matrix.",
        });
      } finally {
        setIsLoadingMatrix(false);
      }
    };

    fetchMatrix();
  }, [selectedRole]);

  const togglePermission = (
    resource: string,
    action: "can_view" | "can_insert" | "can_edit" | "can_delete"
  ) => {
    setMatrix((prev) =>
      prev.map((row) => {
        if (row.resource === resource) {
          return {
            ...row,
            [action]: !row[action],
          };
        }
        return row;
      })
    );
    setHasUnsavedChanges(true);
  };

  const handleGrantAll = () => {
    setMatrix((prev) =>
      prev.map((row) => ({
        ...row,
        can_view: true,
        can_insert: true,
        can_edit: true,
        can_delete: true,
      }))
    );
    setHasUnsavedChanges(true);
  };

  const handleRevokeAll = () => {
    setMatrix((prev) =>
      prev.map((row) => ({
        ...row,
        can_view: false,
        can_insert: false,
        can_edit: false,
        can_delete: false,
      }))
    );
    setHasUnsavedChanges(true);
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    setIsSaving(true);
    try {
      const updated = await updateRolePermissions(selectedRole.id, matrix);
      setMatrix(updated);
      setHasUnsavedChanges(false);
      onToast({
        type: "success",
        title: "Permissions Saved",
        message: `Security matrix updated for role "${selectedRole.name}".`,
      });
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Failed to save permissions",
        message: err?.detail || err?.message || "Could not update permission matrix.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Fail closed until the current user's permissions have loaded successfully.
  const canEditMatrix = Boolean(
    myPerms &&
      (myPerms.is_super_admin || myPerms.permissions?.permission_matrix?.can_edit)
  );

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <span>Permissions</span>
            {!canEditMatrix && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold uppercase">
                View-Only
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Checks describe the selected role, not your signed-in account. Inactive roles are excluded from tab selection.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchActiveRoles}
            disabled={isLoadingRoles}
            className="p-2.5 rounded-xl border border-white/10 bg-[#0e0c24] hover:bg-white/5 text-slate-300 transition-colors shadow-sm"
            title="Refresh matrix"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoadingRoles ? "animate-spin text-[#D4FF58]" : ""}`}
            />
          </button>

          {canEditMatrix ? (
            <button
              type="button"
              disabled={isSaving || !hasUnsavedChanges || !selectedRole}
              onClick={handleSavePermissions}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg transition-all ${
                hasUnsavedChanges
                  ? "bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-emerald-950/50 hover:scale-[1.02]"
                  : "bg-white/5 text-slate-500 border border-white/10 cursor-not-allowed"
              }`}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>Save Matrix</span>
                </>
              )}
            </button>
          ) : (
            <div
              className="px-3.5 py-2 rounded-xl text-xs font-mono font-medium bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-center gap-1.5 cursor-not-allowed"
              title="Editing permission matrix requires super_admin role"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Read-Only</span>
            </div>
          )}
        </div>
      </div>

      {/* View-Only Security Notice for admin / non-super-admin */}
      {!canEditMatrix && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <span className="font-bold">View-Only Security Matrix:</span>{" "}
              You are currently viewing this matrix as role{" "}
              <span className="font-mono underline font-bold">{myPerms?.role || "unverified"}</span>. Modifying permissions is strictly reserved for{" "}
              <span className="text-[#D4FF58] font-mono font-bold">super_admin</span>.
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-[10px] font-mono uppercase font-bold text-amber-200 shrink-0 self-start sm:self-auto">
            View-Only
          </span>
        </div>
      )}


      {/* Top Role Selector Tabs (Only active roles shown!) */}
      <div className="p-4 rounded-3xl bg-[#0e0c24]/90 border border-white/10 shadow-xl space-y-3">
        <div className="flex items-center justify-between pb-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
            <span>roles:</span>
            {hasUnsavedChanges && (
              <span className="text-[10px] text-amber-400 font-normal">
                (Unsaved edits on current role)
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-500 font-mono">
            Active roles: {activeRoles.length}
          </span>
        </div>

        {isLoadingRoles ? (
          <div className="py-3 flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#D4FF58]" />
            <span>Loading active roles...</span>
          </div>
        ) : activeRoles.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-2xl">
            No active roles found. Activate a role in Role Management to assign permissions.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {activeRoles.map((role) => {
              const isSelected = selectedRole?.id === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedRole(role)}
                  className={`px-4 py-2 rounded-2xl text-xs font-mono font-bold transition-all relative ${
                    isSelected
                      ? "bg-[#18153d] text-white border border-[#D4FF58]/60 shadow-[0_0_20px_rgba(212,255,88,0.2)]"
                      : "bg-white/5 text-slate-400 hover:text-slate-200 border border-white/10 hover:bg-white/10"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>{role.name}</span>
                    {role.name === "super_admin" && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D4FF58]" />
                    )}
                  </span>
                  {isSelected && (
                    <span className="absolute -bottom-1 left-3 right-3 h-0.5 bg-[#D4FF58] rounded-full shadow-[0_0_8px_#D4FF58]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main 2D Matrix Table */}
      <div className="bg-[#0e0c24]/90 border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
        {isLoadingMatrix ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <Loader2 className="h-7 w-7 animate-spin text-[#D4FF58]" />
            <span>Loading permissions for {selectedRole?.name}...</span>
          </div>
        ) : !selectedRole ? (
          <div className="py-20 text-center text-slate-400 text-xs">
            Select an active role above to inspect and edit permissions.
          </div>
        ) : (
          <div>
            {/* Table Header Bar */}
            <div className="px-6 py-4 border-b border-white/10 bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-slate-400">Configuring Matrix for:</span>
                <span className="px-2.5 py-1 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-300 font-mono font-bold text-xs flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{selectedRole.name}</span>
                </span>
              </div>

              {/* Quick Batch Controls (only if super_admin / canEditMatrix) */}
              {canEditMatrix && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGrantAll}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-all flex items-center gap-1"
                  >
                    <Unlock className="h-3 w-3" />
                    <span>Grant All</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRevokeAll}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-mono border border-white/10 bg-white/5 text-slate-400 hover:text-slate-200 transition-all flex items-center gap-1"
                  >
                    <Lock className="h-3 w-3" />
                    <span>Lock All</span>
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead className="bg-white/[0.03] border-b border-white/10 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                  <tr>
                    <th className="py-4 px-6 text-left w-1/3">Resource</th>
                    <th className="py-4 px-6">
                      <div className="inline-flex items-center gap-1.5 text-emerald-400">
                        <Eye className="h-3.5 w-3.5" />
                        <span>View</span>
                      </div>
                    </th>
                    <th className="py-4 px-6">
                      <div className="inline-flex items-center gap-1.5 text-cyan-400">
                        <PlusCircle className="h-3.5 w-3.5" />
                        <span>Insert</span>
                      </div>
                    </th>
                    <th className="py-4 px-6">
                      <div className="inline-flex items-center gap-1.5 text-amber-400">
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </div>
                    </th>
                    <th className="py-4 px-6">
                      <div className="inline-flex items-center gap-1.5 text-rose-400">
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {matrix.map((row) => {
                    const meta = RESOURCE_META[row.resource] || {
                      label: row.resource,
                      icon: Shield,
                      color: "text-slate-400",
                      badgeBg: "bg-white/5 border-white/10",
                      desc: "System resource",
                    };
                    const ResourceIcon = meta.icon;

                    return (
                      <tr
                        key={row.resource}
                        className="hover:bg-white/[0.02] transition-colors"
                      >
                        {/* Resource Name with Icon & Description */}
                        <td className="py-4 px-6 text-left">
                          <div className="flex items-start gap-3">
                            <div
                              className={`p-2 rounded-xl border ${meta.badgeBg} ${meta.color} shrink-0 mt-0.5`}
                            >
                              <ResourceIcon className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-mono font-bold text-white text-xs">
                                {meta.label}
                              </div>
                              <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                                {meta.desc}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* View Action Cell */}
                        <td className="py-4 px-6">
                          <PermissionActionCell
                            action="view"
                            allowed={row.can_view}
                            onToggle={() =>
                              togglePermission(row.resource, "can_view")
                            }
                            resourceLabel={meta.label}
                            disabled={!canEditMatrix}
                          />
                        </td>

                        {/* Insert Action Cell */}
                        <td className="py-4 px-6">
                          <PermissionActionCell
                            action="insert"
                            allowed={row.can_insert}
                            onToggle={() =>
                              togglePermission(row.resource, "can_insert")
                            }
                            resourceLabel={meta.label}
                            disabled={!canEditMatrix}
                          />
                        </td>

                        {/* Edit Action Cell */}
                        <td className="py-4 px-6">
                          <PermissionActionCell
                            action="edit"
                            allowed={row.can_edit}
                            onToggle={() =>
                              togglePermission(row.resource, "can_edit")
                            }
                            resourceLabel={meta.label}
                            disabled={!canEditMatrix}
                          />
                        </td>

                        {/* Delete Action Cell */}
                        <td className="py-4 px-6">
                          <PermissionActionCell
                            action="delete"
                            allowed={row.can_delete}
                            onToggle={() =>
                              togglePermission(row.resource, "can_delete")
                            }
                            resourceLabel={meta.label}
                            disabled={!canEditMatrix}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
