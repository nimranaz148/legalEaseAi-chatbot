"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  Search,
  RefreshCw,
  Loader2,
  Shield,
  ShieldCheck,
  Crown,
  UserCheck,
  User,
  Lock,
  Mail,
  FileBadge,
} from "lucide-react";
import {
  getSystemUsers,
  assignUserRole,
  getCurrentSessionRole,
  getRoles,
  getMyPermissions,
  UserPermissionsResponse,
  UserRoleSummary,
} from "@/lib/api";
import { Role } from "@/types/api";

interface UserDirectoryViewProps {
  onToast: (toast: {
    type: "success" | "error" | "delete";
    title: string;
    message: string;
  }) => void;
}

export function UserDirectoryView({ onToast }: UserDirectoryViewProps) {
  const [users, setUsers] = useState<UserRoleSummary[]>([]);
  const [activeRoles, setActiveRoles] = useState<Role[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [searchFilter, setSearchFilter] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [currentSessionUser, setCurrentSessionUser] = useState<UserRoleSummary | null>(null);
  const [myPerms, setMyPerms] = useState<UserPermissionsResponse | null>(null);

  const fetchUsersAndRoles = async () => {
    setIsLoadingUsers(true);
    try {
      const [sessionData, permsData] = await Promise.all([
        getCurrentSessionRole().catch(() => null),
        getMyPermissions().catch(() => null),
      ]);
      if (sessionData) {
        setCurrentSessionUser(sessionData);
      } else {
        setCurrentSessionUser(null);
      }
      setMyPerms(permsData);

      const mayViewDirectory = Boolean(
        permsData?.is_super_admin ||
        permsData?.role === "admin" ||
        permsData?.permissions?.role_management?.can_view
      );
      if (mayViewDirectory) {
        setUsers(await getSystemUsers());
      } else {
        setUsers([]);
      }

      const mayAssignRoles = Boolean(
        permsData?.is_super_admin || permsData?.permissions?.role_management?.can_edit
      );
      if (mayAssignRoles) {
        const rolesData = await getRoles(false);
        setActiveRoles(rolesData.filter((role) => role.is_active));
      } else {
        setActiveRoles([]);
      }
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Failed to load user directory",
        message: err?.detail || err?.message || "Could not retrieve users directory.",
      });
    } finally {
      setIsLoadingUsers(false);
    }
  };

  useEffect(() => {
    void fetchUsersAndRoles();
    const refreshOnFocus = () => void fetchUsersAndRoles();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);

  const handleRoleChange = async (userId: string, newRole: string, userEmail: string) => {
    setUpdatingUserId(userId);
    try {
      const updated = await assignUserRole(userId, newRole);
      // Update local state
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: updated.role } : u))
      );

      onToast({
        type: "success",
        title: "Role Assigned Successfully",
        message: `Account "${userEmail}" assigned role "<${newRole}>".`,
      });
    } catch (err: any) {
      onToast({
        type: "error",
        title: "Failed to Assign Role",
        message: err?.detail || err?.message || "Could not update user role.",
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchFilter.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      u.full_name.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "super_admin":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#D4FF58]/10 border border-[#D4FF58]/40 text-[#D4FF58] font-mono text-[11px] font-bold shadow-[0_0_10px_rgba(212,255,88,0.2)]">
            <Crown className="h-3.5 w-3.5" />
            <span>super_admin</span>
          </span>
        );
      case "admin":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-500/15 border border-purple-500/40 text-purple-300 font-mono text-[11px] font-bold">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>admin</span>
          </span>
        );
      case "test_user":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-[11px] font-bold shadow-[0_0_10px_rgba(245,158,11,0.2)]">
            <User className="h-3.5 w-3.5" />
            <span>&lt;test_user&gt;</span>
          </span>
        );
      case "user":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-[11px] font-bold">
            <UserCheck className="h-3.5 w-3.5" />
            <span>user</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-mono text-[11px]">
            <Shield className="h-3.5 w-3.5" />
            <span>{role}</span>
          </span>
        );
    }
  };

  const effectiveRole = myPerms?.role || currentSessionUser?.role || "unverified";
  const isSuperAdmin = Boolean(myPerms?.is_super_admin);
  const canAssignRoles = isSuperAdmin || Boolean(myPerms?.permissions?.role_management?.can_edit);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-[#18153d] border border-white/10 text-[#D4FF58] flex items-center justify-center shadow-md">
              <Users className="h-4 w-4" />
            </div>
            <span>User Directory</span>
            <span className="text-xs font-mono font-normal text-slate-400 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10">
              {users.length} accounts
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Registered account directory. Assign roles such as <span className="text-amber-300 font-mono font-bold">&lt;test_user&gt;</span>, <span className="text-cyan-300 font-mono font-bold">user</span>, <span className="text-purple-300 font-mono font-bold">admin</span>, or <span className="text-[#D4FF58] font-mono font-bold">super_admin</span>.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Search Input */}
          <div className="relative w-64">
            <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter by name, email, or role..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-white/10 bg-[#0e0c24] placeholder-slate-500 text-white focus:outline-none focus:border-[#D4FF58]"
            />
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchUsersAndRoles}
            disabled={isLoadingUsers}
            className="p-2.5 rounded-xl border border-white/10 bg-[#0e0c24] hover:bg-white/5 text-slate-300 transition-colors shadow-sm"
            title="Refresh directory"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoadingUsers ? "animate-spin text-[#D4FF58]" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Role Assignment Restricted Banner */}
      {!canAssignRoles && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <span className="font-bold">Role Assignment Restricted:</span>{" "}
              Signed in as <span className="font-mono underline font-bold">{effectiveRole}</span>. Changing user roles or granting privileges requires{" "}
              <span className="text-[#D4FF58] font-mono font-bold">super_admin</span>.
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-[10px] font-mono uppercase font-bold text-amber-200 shrink-0 self-start sm:self-auto">
            Read-Only
          </span>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-[#0e0c24]/90 border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
        {isLoadingUsers ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <Loader2 className="h-7 w-7 animate-spin text-[#D4FF58]" />
            <span>Loading user accounts from database...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            No registered users matching &quot;{searchFilter}&quot;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.03] border-b border-white/10 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-4 px-6">User Account</th>
                  <th className="py-4 px-6">Email Address</th>
                  <th className="py-4 px-6">Current Role</th>
                  <th className="py-4 px-6">Registered Date</th>
                  <th className="py-4 px-6 text-right">Assign RBAC Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-200">
                {filteredUsers.map((u) => {
                  const isSelf = currentSessionUser?.id === u.id || u.email === currentSessionUser?.email;
                  const isUpdating = updatingUserId === u.id;

                  return (
                    <tr
                      key={u.id}
                      className={`hover:bg-white/[0.02] transition-colors ${
                        isSelf ? "bg-purple-950/20" : ""
                      }`}
                    >
                      {/* Name & Avatar */}
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center font-bold text-white text-xs shrink-0">
                            {u.full_name ? u.full_name[0].toUpperCase() : "U"}
                          </div>
                          <div>
                            <div className="font-bold text-white text-xs flex items-center gap-1.5">
                              <span>{u.full_name || "Practitioner"}</span>
                              {isSelf && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#D4FF58]/20 text-[#D4FF58] font-mono">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono truncate max-w-[140px]">
                              ID: {u.id.slice(0, 8)}...
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-4 px-6 font-mono text-slate-300 text-xs">
                        {u.email}
                      </td>

                      {/* Current Role Badge */}
                      <td className="py-4 px-6">
                        {getRoleBadge(u.role)}
                      </td>

                      {/* Registered Date */}
                      <td className="py-4 px-6 text-slate-400 font-mono text-[11px]">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString() : "Active"}
                      </td>

                      {/* Role Selector Dropdown */}
                      <td className="py-4 px-6 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          {isUpdating ? (
                            <div className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#D4FF58] font-mono">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Saving...</span>
                            </div>
                          ) : (
                            <select
                              disabled={!canAssignRoles}
                              value={u.role}
                              onChange={(e) => handleRoleChange(u.id, e.target.value, u.email)}
                              className={`px-3 py-1.5 rounded-xl bg-[#14122d] border text-white text-xs font-mono font-medium focus:outline-none transition-all ${
                                !canAssignRoles
                                  ? "border-white/5 opacity-40 cursor-not-allowed"
                                  : "border-white/15 focus:border-[#D4FF58] hover:border-white/30 cursor-pointer"
                              }`}
                              title={
                                !canAssignRoles
                                  ? "Assigning roles requires super_admin role"
                                  : `Change role for ${u.email}`
                              }
                            >
                              {activeRoles.map((r) => (
                                <option key={r.id} value={r.name} className="bg-[#0e0c24] text-white">
                                  Assign: {r.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
