"use client";

import React, { useState, useEffect } from "react";
import {
  FileText,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  User,
  Globe,
  Laptop,
  Database,
  Shield,
  Layers,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import {
  getLoginLogs,
  downloadLoginLogsCsv,
  LoginLogItem,
  getUserDetailLogs,
  downloadUserDetailLogsCsv,
  UserDetailLogItem,
  getKbLogs,
  downloadKbLogsCsv,
  KbLogItem,
  getRoleManagementLogs,
  downloadRoleManagementLogsCsv,
  RoleLogItem,
} from "@/lib/api";

interface LogManagementViewProps {
  onShowToast: (data: { type: "success" | "error" | "info"; title: string; message: string }) => void;
}

type LogCategory = "all" | "login" | "user-detail" | "knowledge-base" | "role-management";

export function LogManagementView({ onShowToast }: LogManagementViewProps) {
  const [activeCategory, setActiveCategory] = useState<LogCategory>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [exportingCategory, setExportingCategory] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("");

  // Data states
  const [loginLogs, setLoginLogs] = useState<LoginLogItem[]>([]);
  const [userDetailLogs, setUserDetailLogs] = useState<UserDetailLogItem[]>([]);
  const [kbLogs, setKbLogs] = useState<KbLogItem[]>([]);
  const [roleLogs, setRoleLogs] = useState<RoleLogItem[]>([]);

  useEffect(() => {
    loadAllLogs();
  }, []);

  const loadAllLogs = async () => {
    setIsLoading(true);
    try {
      const [logins, userDetails, kbs, roles] = await Promise.all([
        getLoginLogs().catch(() => []),
        getUserDetailLogs().catch(() => []),
        getKbLogs().catch(() => []),
        getRoleManagementLogs().catch(() => []),
      ]);
      setLoginLogs(logins);
      setUserDetailLogs(userDetails);
      setKbLogs(kbs);
      setRoleLogs(roles);
    } catch (err: any) {
      onShowToast({
        type: "error",
        title: "Load Failed",
        message: err?.message || "Failed to fetch activity logs.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = async (category: "login" | "user-detail" | "knowledge-base" | "role-management") => {
    setExportingCategory(category);
    try {
      if (category === "login") {
        await downloadLoginLogsCsv();
      } else if (category === "user-detail") {
        await downloadUserDetailLogsCsv();
      } else if (category === "knowledge-base") {
        await downloadKbLogsCsv();
      } else if (category === "role-management") {
        await downloadRoleManagementLogsCsv();
      }
      onShowToast({
        type: "success",
        title: "Export Complete",
        message: `${category.replace("-", " ")} logs downloaded as CSV.`,
      });
    } catch (err: any) {
      onShowToast({
        type: "error",
        title: "Export Failed",
        message: err?.message || `Failed to export ${category} logs.`,
      });
    } finally {
      setExportingCategory(null);
    }
  };

  // Status badge for login / logout logs
  const getStatusBadge = (status: string) => {
    const s = status.toLowerCase();
    if (s === "logout") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-500/10 text-slate-300 border border-slate-500/20 text-xs font-mono font-semibold">
          <Clock className="h-3 w-3" />
          <span>Logout</span>
        </span>
      );
    }
    if (s === "success" || s === "2fa_verified") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-mono font-semibold">
          <CheckCircle2 className="h-3 w-3" />
          <span>Success (2FA)</span>
        </span>
      );
    }
    if (s.includes("prompted")) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 text-xs font-mono">
          <Clock className="h-3 w-3" />
          <span>2FA Pending</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-mono font-semibold">
        <AlertCircle className="h-3 w-3" />
        <span>Failed</span>
      </span>
    );
  };

  // Filtered lists
  const q = searchFilter.toLowerCase();

  const filteredLogins = loginLogs.filter(
    (l) =>
      l.email.toLowerCase().includes(q) ||
      l.user_id.toLowerCase().includes(q) ||
      l.status.toLowerCase().includes(q) ||
      (l.ip_address && l.ip_address.includes(q))
  );

  const filteredUserDetails = userDetailLogs.filter(
    (l) =>
      l.email.toLowerCase().includes(q) ||
      l.user_id.toLowerCase().includes(q) ||
      l.field_name.toLowerCase().includes(q) ||
      (l.new_value && l.new_value.toLowerCase().includes(q)) ||
      l.changed_by.toLowerCase().includes(q)
  );

  const filteredKbs = kbLogs.filter(
    (l) =>
      l.kb_name.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      (l.details && l.details.toLowerCase().includes(q)) ||
      l.performed_by.toLowerCase().includes(q)
  );

  const filteredRoles = roleLogs.filter(
    (l) =>
      l.role_name.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      (l.details && l.details.toLowerCase().includes(q)) ||
      l.performed_by.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      {/* Top Banner / Header matching Wireframe */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-indigo-950/30 via-[#0c0a22] to-purple-950/30 border border-white/10 shadow-xl backdrop-blur-xl">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-indigo-500/20 via-purple-500/20 to-[#D4FF58]/10 border border-indigo-500/30 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(99,102,241,0.2)]">
            <FileText className="h-6 w-6 text-[#D4FF58]" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>Log Management</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4FF58]/10 text-[#D4FF58] border border-[#D4FF58]/30 font-mono font-semibold">
                4 ACTIVITY LOGS
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Real-time audit trails across authentication events, profile updates, knowledge base operations, and role security changes.
            </p>
          </div>
        </div>

        {/* Global Controls */}
        <div className="flex items-center gap-2.5 self-start sm:self-center">
          <button
            type="button"
            onClick={loadAllLogs}
            disabled={isLoading}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-all text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-[#D4FF58]" : ""}`} />
            <span>Refresh All</span>
          </button>
        </div>
      </div>

      {/* Filter & View Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Category Pills */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/[0.03] border border-white/10 overflow-x-auto text-xs">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap ${
              activeCategory === "all"
                ? "bg-[#18153d] text-white border border-indigo-500/40 shadow-sm font-bold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All 4 Logs (Stacked)
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory("login")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap ${
              activeCategory === "login"
                ? "bg-[#18153d] text-white border border-indigo-500/40 shadow-sm font-bold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>login logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/10">{loginLogs.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory("user-detail")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap ${
              activeCategory === "user-detail"
                ? "bg-[#18153d] text-white border border-indigo-500/40 shadow-sm font-bold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>user detail logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/10">{userDetailLogs.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory("knowledge-base")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap ${
              activeCategory === "knowledge-base"
                ? "bg-[#18153d] text-white border border-indigo-500/40 shadow-sm font-bold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>Knowledge base logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/10">{kbLogs.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory("role-management")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap ${
              activeCategory === "role-management"
                ? "bg-[#18153d] text-white border border-indigo-500/40 shadow-sm font-bold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>Role Management logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/10">{roleLogs.length}</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search across logs..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58]"
          />
        </div>
      </div>

      {/* ================= 1. LOGIN LOGS (WIRE FRAME BOX 1) ================= */}
      {(activeCategory === "all" || activeCategory === "login") && (
        <div className="p-6 rounded-2xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">login logs</h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  login / logout logs
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Authentication events, timestamps, IP addresses, and session logouts.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleExport("login")}
              disabled={exportingCategory === "login"}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs shadow-sm transition-all self-start sm:self-auto"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{exportingCategory === "login" ? "Exporting..." : "Export csv"}</span>
            </button>
          </div>

          {isLoading && loginLogs.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs">
              <RefreshCw className="h-5 w-5 text-[#D4FF58] animate-spin mx-auto mb-2" />
              <span>Loading login logs...</span>
            </div>
          ) : filteredLogins.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              No matching login logs found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3">User id</th>
                    <th className="py-2.5 px-3 font-sans">User / Email</th>
                    <th className="py-2.5 px-3">User login time</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">IP Address</th>
                    <th className="py-2.5 px-3 font-sans">Device / Client</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredLogins.slice(0, 15).map((log) => {
                    const formattedTime = new Date(log.login_time).toLocaleString("en-PK", {
                      year: "numeric",
                      month: "short",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: true,
                    });
                    return (
                      <tr key={log.id} className="hover:bg-white/[0.02] text-slate-300">
                        <td className="py-2.5 px-3 text-slate-400 truncate max-w-[120px]" title={log.user_id}>
                          {log.user_id.slice(0, 12)}...
                        </td>
                        <td className="py-2.5 px-3 font-sans font-medium text-white">
                          <div className="flex items-center gap-1.5">
                            <User className="h-3 w-3 text-slate-400" />
                            <span>{log.email}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-300">
                          {formattedTime}
                        </td>
                        <td className="py-2.5 px-3">{getStatusBadge(log.status)}</td>
                        <td className="py-2.5 px-3 text-slate-400">{log.ip_address || "127.0.0.1"}</td>
                        <td className="py-2.5 px-3 font-sans text-slate-400 truncate max-w-[160px]" title={log.user_agent}>
                          {log.user_agent || "Web Browser"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= 2. USER DETAIL LOGS (WIRE FRAME BOX 2) ================= */}
      {(activeCategory === "all" || activeCategory === "user-detail") && (
        <div className="p-6 rounded-2xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">user detail logs</h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-bold">
                  user detail changing logs
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Modifications to account profiles, contact details, organization, and assigned roles.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleExport("user-detail")}
              disabled={exportingCategory === "user-detail"}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs shadow-sm transition-all self-start sm:self-auto"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{exportingCategory === "user-detail" ? "Exporting..." : "Export csv"}</span>
            </button>
          </div>

          {isLoading && userDetailLogs.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs">
              <RefreshCw className="h-5 w-5 text-[#D4FF58] animate-spin mx-auto mb-2" />
              <span>Loading user detail logs...</span>
            </div>
          ) : filteredUserDetails.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              No user detail changing logs recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3">User id</th>
                    <th className="py-2.5 px-3 font-sans">Email</th>
                    <th className="py-2.5 px-3">Field Changed</th>
                    <th className="py-2.5 px-3">Change Transition (Old ➔ New)</th>
                    <th className="py-2.5 px-3 font-sans">Changed By</th>
                    <th className="py-2.5 px-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUserDetails.slice(0, 15).map((l) => (
                    <tr key={l.id} className="hover:bg-white/[0.02] text-slate-300">
                      <td className="py-2.5 px-3 text-slate-400 truncate max-w-[120px]" title={l.user_id}>
                        {l.user_id.slice(0, 12)}...
                      </td>
                      <td className="py-2.5 px-3 font-sans text-white">{l.email}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-white/5 text-[#D4FF58] border border-white/10 font-bold">
                          {l.field_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-rose-400 line-through truncate max-w-[100px]" title={l.old_value || "(empty)"}>
                            {l.old_value || "(empty)"}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
                          <span className="text-emerald-400 font-bold truncate max-w-[120px]" title={l.new_value || "(empty)"}>
                            {l.new_value || "(empty)"}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-300">{l.changed_by}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-400">
                        {new Date(l.created_at).toLocaleDateString()} {new Date(l.created_at).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= 3. KNOWLEDGE BASE LOGS (WIRE FRAME BOX 3) ================= */}
      {(activeCategory === "all" || activeCategory === "knowledge-base") && (
        <div className="p-6 rounded-2xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">Knowledge base logs</h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold">
                  Knowledge base activity logs
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Collection creations, document chunking & ingestion, and vector deletions.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleExport("knowledge-base")}
              disabled={exportingCategory === "knowledge-base"}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs shadow-sm transition-all self-start sm:self-auto"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{exportingCategory === "knowledge-base" ? "Exporting..." : "Export csv"}</span>
            </button>
          </div>

          {isLoading && kbLogs.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs">
              <RefreshCw className="h-5 w-5 text-[#D4FF58] animate-spin mx-auto mb-2" />
              <span>Loading Knowledge Base logs...</span>
            </div>
          ) : filteredKbs.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              No Knowledge Base activity logs recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3 font-sans">Knowledge Base</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3 font-sans">Activity Details</th>
                    <th className="py-2.5 px-3 font-sans">Actor</th>
                    <th className="py-2.5 px-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredKbs.slice(0, 15).map((l) => (
                    <tr key={l.id} className="hover:bg-white/[0.02] text-slate-300">
                      <td className="py-2.5 px-3 font-sans font-medium text-white flex items-center gap-1.5">
                        <Database className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                        <span>{l.kb_name}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold">
                          {l.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-300">{l.details || "—"}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-400">{l.performed_by}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-400">
                        {new Date(l.created_at).toLocaleDateString()} {new Date(l.created_at).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= 4. ROLE MANAGEMENT LOGS (WIRE FRAME BOX 4) ================= */}
      {(activeCategory === "all" || activeCategory === "role-management") && (
        <div className="p-6 rounded-2xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">Role Management logs</h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 font-bold">
                  Role Management activity logs
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Role creation, role status updates, permissions matrix adjustments, and resource toggles.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleExport("role-management")}
              disabled={exportingCategory === "role-management"}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs shadow-sm transition-all self-start sm:self-auto"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{exportingCategory === "role-management" ? "Exporting..." : "Export csv"}</span>
            </button>
          </div>

          {isLoading && roleLogs.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs">
              <RefreshCw className="h-5 w-5 text-[#D4FF58] animate-spin mx-auto mb-2" />
              <span>Loading Role Management logs...</span>
            </div>
          ) : filteredRoles.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              No Role Management activity logs recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3 font-sans">Role / Target</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3 font-sans">Activity Details</th>
                    <th className="py-2.5 px-3 font-sans">Actor</th>
                    <th className="py-2.5 px-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredRoles.slice(0, 15).map((l) => (
                    <tr key={l.id} className="hover:bg-white/[0.02] text-slate-300">
                      <td className="py-2.5 px-3 font-sans font-medium text-white flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                        <span>{l.role_name}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 font-bold">
                          {l.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-300">{l.details || "—"}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-400">{l.performed_by}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-400">
                        {new Date(l.created_at).toLocaleDateString()} {new Date(l.created_at).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
