"use client";

import React, { useState, useEffect } from "react";
import {
  Shield,
  Check,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Sliders,
  Layers,
  Sparkles,
  Info,
} from "lucide-react";
import {
  getPermissionsList,
  updatePermissionItem,
  SystemPermissionItem,
  UserPermissionsResponse,
} from "@/lib/api";

interface PermissionsListViewProps {
  myPerms: UserPermissionsResponse | null;
  onShowToast: (data: { type: "success" | "error" | "info"; title: string; message: string }) => void;
}

const RESOURCE_LABELS: Record<string, { title: string; desc: string }> = {
  user_detail: {
    title: "user detail",
    desc: "Controls profile viewing, updates, and user directory access.",
  },
  knowledge_base: {
    title: "Knowledge base",
    desc: "Controls custom document vaults, vector embeddings, and chunk indexing.",
  },
  role_management: {
    title: "Role Management",
    desc: "Controls system role creation, editing status, and user assignment.",
  },
  permission_matrix: {
    title: "permission Matrix",
    desc: "Controls 2D granular CRUD matrix configuration for active roles.",
  },
};

export function PermissionsListView({ myPerms, onShowToast }: PermissionsListViewProps) {
  const [items, setItems] = useState<SystemPermissionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingResource, setUpdatingResource] = useState<string | null>(null);

  const canEdit = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.permission_matrix?.can_edit)
  );

  useEffect(() => {
    loadPermissions();
  }, []);

  const loadPermissions = async () => {
    setIsLoading(true);
    try {
      const data = await getPermissionsList();
      setItems(data);
    } catch (err: any) {
      onShowToast({
        type: "error",
        title: "Load Failed",
        message: err?.message || "Failed to fetch system permissions list.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = async (resource: string, targetEnabled: boolean) => {
    if (!canEdit) {
      onShowToast({
        type: "error",
        title: "Access Denied",
        message: "You do not have permission to modify system permissions.",
      });
      return;
    }

    setUpdatingResource(resource);
    // Optimistic UI update
    setItems((prev) =>
      prev.map((item) =>
        item.resource === resource ? { ...item, is_enabled: targetEnabled } : item
      )
    );

    try {
      await updatePermissionItem(resource, targetEnabled);
      const label = RESOURCE_LABELS[resource]?.title || resource;
      onShowToast({
        type: "success",
        title: "Permission Updated",
        message: `"${label}" is now set to ${targetEnabled ? "Enabled" : "Disabled"}.`,
      });
    } catch (err: any) {
      // Revert on failure
      loadPermissions();
      onShowToast({
        type: "error",
        title: "Update Failed",
        message: err?.message || "Failed to update permission.",
      });
    } finally {
      setUpdatingResource(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-purple-900/20 via-[#0c0a22] to-emerald-950/20 border border-white/10 shadow-xl backdrop-blur-xl">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-[#D4FF58]/20 via-purple-500/20 to-[#D4FF58]/10 border border-[#D4FF58]/30 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(212,255,88,0.2)]">
            <Sliders className="h-6 w-6 text-[#D4FF58]" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>Permissions List</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4FF58]/10 text-[#D4FF58] border border-[#D4FF58]/30 font-mono font-semibold">
                SYSTEM MODULES
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Enable or disable core system resources globally. Matches your Eraser.io architectural wireframe.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadPermissions}
          disabled={isLoading}
          className="self-start sm:self-center flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-all text-xs font-semibold"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-[#D4FF58]" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Permissions Card matching Eraser Wireframe */}
      <div className="p-6 rounded-2xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl">
        {/* Title inside card matching wireframe heading */}
        <div className="mb-6 pb-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#D4FF58]" />
            <span>Permissions</span>
          </h3>
          <span className="text-xs font-mono text-slate-400">
            {items.filter((i) => i.is_enabled).length} of {items.length} Enabled
          </span>
        </div>

        {/* Table / List Container */}
        {isLoading && items.length === 0 ? (
          <div className="py-16 text-center text-slate-400">
            <RefreshCw className="h-8 w-8 text-[#D4FF58] animate-spin mx-auto mb-3" />
            <p className="text-sm">Loading system permissions list...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase font-mono tracking-wider text-slate-400">
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-6 text-center w-36">Enable</th>
                  <th className="py-3 px-6 text-center w-36">Disable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.map((item) => {
                  const meta = RESOURCE_LABELS[item.resource] || {
                    title: item.resource.replace("_", " "),
                    desc: "System resource",
                  };
                  const isUpdating = updatingResource === item.resource;

                  return (
                    <tr
                      key={item.resource}
                      className="hover:bg-white/[0.02] transition-colors group"
                    >
                      {/* Resource Name & Subtitle */}
                      <td className="py-4 px-4">
                        <div className="font-semibold text-white tracking-tight flex items-center gap-2">
                          <span className="capitalize">{meta.title}</span>
                          {item.is_enabled ? (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              Active
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20">
                              Disabled
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{meta.desc}</p>
                      </td>

                      {/* Enable Column with Green Checkbox Box */}
                      <td className="py-4 px-6 text-center">
                        <button
                          type="button"
                          disabled={!canEdit || isUpdating}
                          onClick={() => handleToggle(item.resource, true)}
                          title={`Enable ${meta.title}`}
                          className={`mx-auto h-7 w-7 rounded-lg flex items-center justify-center transition-all ${
                            item.is_enabled
                              ? "bg-[#D4FF58] text-black shadow-[0_0_12px_rgba(212,255,88,0.4)] scale-105"
                              : "bg-white/5 text-slate-600 border border-white/10 hover:border-white/30 hover:text-slate-400"
                          } ${!canEdit ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                          {item.is_enabled ? (
                            <Check className="h-4 w-4 stroke-[3]" />
                          ) : (
                            <span className="h-2 w-2 rounded-full bg-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* Disable Column with Green Checkbox Box */}
                      <td className="py-4 px-6 text-center">
                        <button
                          type="button"
                          disabled={!canEdit || isUpdating}
                          onClick={() => handleToggle(item.resource, false)}
                          title={`Disable ${meta.title}`}
                          className={`mx-auto h-7 w-7 rounded-lg flex items-center justify-center transition-all ${
                            !item.is_enabled
                              ? "bg-[#D4FF58] text-black shadow-[0_0_12px_rgba(212,255,88,0.4)] scale-105"
                              : "bg-white/5 text-slate-600 border border-white/10 hover:border-white/30 hover:text-slate-400"
                          } ${!canEdit ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                          {!item.is_enabled ? (
                            <Check className="h-4 w-4 stroke-[3]" />
                          ) : (
                            <span className="h-2 w-2 rounded-full bg-slate-600" />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Informative Footer */}
        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <Info className="h-4 w-4 text-[#D4FF58]" />
            <span>Changes take effect immediately across all system API endpoints.</span>
          </div>
          {!canEdit && (
            <span className="text-amber-400 font-mono">Read-Only Mode (super_admin required)</span>
          )}
        </div>
      </div>
    </div>
  );
}
