"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Scale,
  Database,
  Layers,
  Plus,
  Trash2,
  FileText,
  Search,
  ExternalLink,
  LogOut,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  BookOpen,
  ArrowRight,
  Loader2,
  Eye,
  SlidersHorizontal,
  ChevronRight,
  Cpu,
  CheckCircle2,
  UploadCloud,
  Briefcase,
  ScrollText,
  Activity,
  Library,
  Shield,
  CheckSquare,
  Lock,
  History,
  Users,
} from "lucide-react";
import { UserProfile, getLocalProfile, fetchCurrentProfile, signOutUser } from "@/lib/supabase";
import { KnowledgeBase } from "@/types/api";
import {
  getKnowledgeBases,
  deleteKnowledgeBase,
  getMyPermissions,
  UserPermissionsResponse,
} from "@/lib/api";
import { UserManagementView } from "@/components/admin/UserManagementView";
import { UserDirectoryView } from "@/components/admin/UserDirectoryView";
import { UploadModal } from "@/components/admin/UploadModal";
import { CreateKnowledgeBaseModal } from "@/components/admin/CreateKnowledgeBaseModal";
import { ChunkInspectorModal } from "@/components/admin/ChunkInspectorModal";
import { DeleteConfirmationModal } from "@/components/admin/DeleteConfirmationModal";
import { ToastNotification, ToastData } from "@/components/admin/ToastNotification";
import { RoleManagementView } from "@/components/admin/RoleManagementView";
import { PermissionMatrixView } from "@/components/admin/PermissionMatrixView";
import { PermissionsListView } from "@/components/admin/PermissionsListView";
import { LogManagementView } from "@/components/admin/LogManagementView";
import { RevisionView } from "@/components/admin/RevisionView";

type AdminTab =
  | "user-details"
  | "user-directory"
  | "knowledge-base"
  | "role-management"
  | "permission-matrix"
  | "permissions-list"
  | "log-management"
  | "revision"
  | "qdrant";

export default function AdminPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [searchFilter, setSearchFilter] = useState("");
  const [activeTab, setActiveTab] = useState<AdminTab>("user-details");
  const [myPerms, setMyPerms] = useState<UserPermissionsResponse | null>(null);

  // Modals & Toast state
  const [isCreateKbOpen, setIsCreateKbOpen] = useState(false);
  const [uploadTargetKb, setUploadTargetKb] = useState<{ id: string; name: string } | null>(null);
  const [inspectingKb, setInspectingKb] = useState<{
    kbId?: string;
    docId?: string;
    displayName: string;
    collectionName?: string;
  } | null>(null);
  const [kbToDelete, setKbToDelete] = useState<KnowledgeBase | null>(null);
  const [isDeletingKb, setIsDeletingKb] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);

  // Load user profile & data
  useEffect(() => {
    const currentProfile = getLocalProfile();
    if (!currentProfile) {
      router.push("/login");
      return;
    }
    setProfile(currentProfile);

    // Fetch live profile & role from database to sync with active RBAC
    fetchCurrentProfile()
      .then((fresh) => {
        if (fresh) {
          setProfile(fresh);
        }
      })
      .catch(() => {});

    // Fetch active session RBAC permissions. Recheck when the tab regains focus
    // so role promotions and demotions take effect without a stale UI session.
    const refreshPermissions = () => {
      getMyPermissions()
        .then((perms) => setMyPerms(perms))
        .catch(() => setMyPerms(null));
    };
    refreshPermissions();
    window.addEventListener("focus", refreshPermissions);

    refreshData();
    return () => window.removeEventListener("focus", refreshPermissions);
  }, [router]);

  const refreshData = async () => {
    setIsLoadingDocs(true);
    try {
      const kbs = await getKnowledgeBases();
      setKnowledgeBases(kbs);
    } catch {
      // Ignore
    } finally {
      setIsLoadingDocs(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!kbToDelete || !canDeleteKb) return;
    setIsDeletingKb(true);
    const targetName = kbToDelete.display_name;
    const targetCol = kbToDelete.collection_name;
    try {
      await deleteKnowledgeBase(kbToDelete.id);
      await refreshData();
      setKbToDelete(null);
      setToast({
        type: "delete",
        title: "Knowledge Base Deleted",
        message: `Collection "${targetName}" (${targetCol}) has been permanently purged from Qdrant and Database.`,
      });
    } catch (err: any) {
      setToast({
        type: "error",
        title: "Deletion Failed",
        message: err?.detail || err?.message || "Failed to delete knowledge base.",
      });
    } finally {
      setIsDeletingKb(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    router.push("/login");
  };

  const totalKbChunks = knowledgeBases.reduce((acc, k) => acc + (k.chunk_count || 0), 0);
  const totalChunks = totalKbChunks;

  // RBAC computed view permissions
  // Fail closed while session permissions are loading or unavailable.
  const canViewUserDetails = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.user_detail?.can_view)
  );
  const canViewUserDirectory = Boolean(
    myPerms && (
      myPerms.is_super_admin ||
      myPerms.role === "admin" ||
      myPerms.permissions?.role_management?.can_view
    )
  );
  const canViewRoleManagement = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.role_management?.can_view)
  );
  const canViewKnowledgeBase = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.knowledge_base?.can_view)
  );
  const canViewPermissionMatrix = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.permission_matrix?.can_view)
  );
  const canViewPermissionsList = Boolean(
    myPerms && (
      myPerms.is_super_admin ||
      myPerms.role === "admin" ||
      myPerms.permissions?.role_management?.can_view ||
      myPerms.permissions?.permission_matrix?.can_view
    )
  );
  const canViewLogManagement = Boolean(
    myPerms && (
      myPerms.is_super_admin ||
      myPerms.role === "admin" ||
      (myPerms.permissions?.role_management?.can_view && myPerms.permissions?.user_detail?.can_view)
    )
  );
  const canViewRevisions = Boolean(
    myPerms && (
      myPerms.is_super_admin ||
      myPerms.role === "admin" ||
      myPerms.permissions?.role_management?.can_view
    )
  );
  const canInsertKb = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.knowledge_base?.can_insert)
  );
  const canDeleteKb = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.knowledge_base?.can_delete)
  );
  const canManageQdrant = Boolean(
    myPerms && (
      myPerms.is_super_admin || (
        myPerms.permissions?.knowledge_base?.can_insert &&
        myPerms.permissions?.knowledge_base?.can_edit &&
        myPerms.permissions?.knowledge_base?.can_delete
      )
    )
  );

  // Filtered lists
  const filteredKbs = knowledgeBases.filter((k) =>
    k.display_name.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#070614] text-white flex flex-col font-sans selection:bg-[#D4FF58] selection:text-black">
      {/* ================= TOP NAVIGATION BAR ================= */}
      <header className="border-b border-white/10 bg-[#0c0a22]/90 backdrop-blur-xl px-4 sm:px-8 py-3 sticky top-0 z-40 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Logo & Brand */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-[#D4FF58] flex items-center justify-center shadow-[0_0_15px_rgba(212,255,88,0.35)] group-hover:scale-105 transition-transform">
              <Scale className="h-4 w-4 text-black stroke-[2.5]" />
            </div>
            <div>
              <div className="font-extrabold text-base tracking-tight text-white leading-none">
                Legal<span className="text-[#D4FF58]">Ease</span>
              </div>
              <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono">
                PAKISTAN STATUTORY INTELLIGENCE
              </span>
            </div>
          </Link>

          {/* Navigation & Controls */}
          <div className="flex items-center gap-3 sm:gap-4 text-xs">
            {/* Unique Pill Navigation Bar */}
            <nav className="hidden lg:flex items-center gap-1 p-1 rounded-2xl bg-white/[0.03] border border-white/10">
              <Link
                href="/chat"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-all font-medium"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D4FF58]" />
                <span>AI Legal Counsel</span>
              </Link>

              <Link
                href="/tools"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-all font-medium"
              >
                <BookOpen className="h-3.5 w-3.5 text-purple-400" />
                <span>Statute Corpus</span>
              </Link>

              <Link
                href="/chat?mode=draft"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-all font-medium"
              >
                <ScrollText className="h-3.5 w-3.5 text-indigo-400" />
                <span>Drafting Hub</span>
              </Link>
            </nav>

            {/* Quick Action: New Vault Button */}
            {canInsertKb ? (
              <button
                type="button"
                onClick={() => setIsCreateKbOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D4FF58]/10 hover:bg-[#D4FF58] text-[#D4FF58] hover:text-black border border-[#D4FF58]/30 transition-all font-bold text-xs shadow-sm hover:shadow-[0_0_15px_rgba(212,255,88,0.25)]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>New Vault</span>
              </button>
            ) : (
              <span
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/30 font-bold text-xs"
                title="Creating a knowledge base requires insert permission"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>New Vault Locked</span>
              </span>
            )}

            {/* Online Indicator Pill */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-mono">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Chamber Live</span>
            </div>

            {/* User Profile & Exit */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-white/10">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shadow-inner">
                  {profile?.full_name ? profile.full_name[0].toUpperCase() : "A"}
                </div>
                <div className="hidden md:flex flex-col text-left">
                  <span className="text-[11px] font-bold text-white leading-tight truncate max-w-[120px]">
                    {profile?.full_name || "Advocate"}
                  </span>
                  <span className="text-[9px] text-[#D4FF58] font-mono leading-tight">
                    {profile?.role || "Practitioner"}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-red-950/60 hover:text-red-300 text-slate-300 border border-white/10 transition-colors flex items-center gap-1.5 text-xs"
                title="Sign Out"
              >
                <LogOut className="h-3 w-3" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ================= MAIN TWO-COLUMN WORKSPACE ================= */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row">
        {/* ================= LEFT SIDEBAR (ADMIN NAVIGATION) ================= */}
        <aside className="w-full md:w-64 border-r border-white/10 bg-[#0c0a22]/80 backdrop-blur-xl p-5 flex flex-col shrink-0 gap-6">
          {/* Admin Console Header */}
          <div className="flex items-center gap-2.5 pb-4 border-b border-white/10">
            <div className="h-8 w-8 rounded-lg bg-[#18153d] border border-white/10 text-[#D4FF58] flex items-center justify-center shadow-md">
              <Briefcase className="h-4 w-4" />
            </div>
            <div>
              <div className="font-extrabold text-xs text-white leading-tight">
                Chamber Command
              </div>
              <span className="text-[9px] font-mono text-slate-400 uppercase">
                ADVOCATE WORKSPACE
              </span>
            </div>
          </div>

          {/* Section: Core Navigation */}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 px-3 pb-1">
              CASE & PRACTICE REGISTRY
            </div>

            {/* Tab: User Details */}
            {canViewUserDetails && (
              <button
                type="button"
                onClick={() => setActiveTab("user-details")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "user-details"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <ShieldCheck
                    className={`h-4 w-4 ${
                      activeTab === "user-details" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">user detail</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "user-details" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Account profile & credentials
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "user-details" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: User Directory (Dedicated Page) */}
            {canViewUserDirectory && (
              <button
                type="button"
                onClick={() => setActiveTab("user-directory")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "user-directory"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Users
                    className={`h-4 w-4 ${
                      activeTab === "user-directory" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">user directory</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "user-directory" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Assign &lt;test_user&gt; role
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "user-directory" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Knowledge Base */}
            {canViewKnowledgeBase && (
              <button
                type="button"
                onClick={() => setActiveTab("knowledge-base")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "knowledge-base"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Database
                    className={`h-4 w-4 ${
                      activeTab === "knowledge-base" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">Knowledge base</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "knowledge-base" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Isolated Qdrant Collections
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    activeTab === "knowledge-base"
                      ? "bg-[#D4FF58] text-black"
                      : "bg-white/10 text-slate-400"
                  }`}
                >
                  {knowledgeBases.length}
                </span>
              </button>
            )}

            {/* Tab: Role Management (RBAC) */}
            {canViewRoleManagement && (
              <button
                type="button"
                onClick={() => setActiveTab("role-management")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "role-management"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Shield
                    className={`h-4 w-4 ${
                      activeTab === "role-management" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">Role Management</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "role-management" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      RBAC roles & assignments
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "role-management" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Permission Matrix */}
            {canViewPermissionMatrix && (
              <button
                type="button"
                onClick={() => setActiveTab("permission-matrix")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "permission-matrix"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <CheckSquare
                    className={`h-4 w-4 ${
                      activeTab === "permission-matrix" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">permission Matrix</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "permission-matrix" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      2D authorization matrix
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "permission-matrix" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Permissions List */}
            {canViewPermissionsList && (
              <button
                type="button"
                onClick={() => setActiveTab("permissions-list")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "permissions-list"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <SlidersHorizontal
                    className={`h-4 w-4 ${
                      activeTab === "permissions-list" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div
                      className={`font-bold text-xs leading-none ${
                        activeTab === "permissions-list" ? "text-[#D4FF58]" : ""
                      }`}
                    >
                      Permissions List
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "permissions-list" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Enable / disable resources
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "permissions-list" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Log Management */}
            {canViewLogManagement && (
              <button
                type="button"
                onClick={() => setActiveTab("log-management")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "log-management"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <FileText
                    className={`h-4 w-4 ${
                      activeTab === "log-management" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div
                      className={`font-bold text-xs leading-none ${
                        activeTab === "log-management" ? "text-[#D4FF58]" : ""
                      }`}
                    >
                      Log management
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "log-management" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      4 Activity logs & export
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "log-management" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Revision (Wireframe Image 3) */}
            {canViewRevisions && (
              <button
                type="button"
                onClick={() => setActiveTab("revision")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "revision"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <History
                    className={`h-4 w-4 ${
                      activeTab === "revision" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div
                      className={`font-bold text-xs leading-none ${
                        activeTab === "revision" ? "text-[#D4FF58]" : ""
                      }`}
                    >
                      Revision
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "revision" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Snapshots & diff view
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-3.5 w-3.5 ${
                    activeTab === "revision" ? "text-[#D4FF58]" : "text-slate-500"
                  }`}
                />
              </button>
            )}

            {/* Tab: Vector Engine & Telemetry */}
            {canManageQdrant && (
              <button
                type="button"
                onClick={() => setActiveTab("qdrant")}
                className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all ${
                  activeTab === "qdrant"
                    ? "bg-[#18153d] border border-indigo-500/40 text-white shadow-lg shadow-indigo-950/40"
                    : "hover:bg-white/5 text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Cpu
                    className={`h-4 w-4 ${
                      activeTab === "qdrant" ? "text-[#D4FF58]" : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="font-bold text-xs leading-none">Vector Engine</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeTab === "qdrant" ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      Port 6333 Docker telemetry
                    </div>
                  </div>
                </div>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              </button>
            )}
          </div>

          {/* Section: Legal Research Suite */}
          <div className="space-y-1 pt-2 border-t border-white/10">
            <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 px-3 pb-1">
              LEGAL RESEARCH SUITE
            </div>

            <Link
              href="/chat"
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/5 text-slate-300 hover:text-white text-xs transition-colors group"
            >
              <div className="flex items-center gap-2.5">
                <Scale className="h-3.5 w-3.5 text-[#D4FF58] group-hover:scale-110 transition-transform" />
                <div>
                  <div className="font-semibold text-xs leading-none">Statutory AI Counsel</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Section search & case law</div>
                </div>
              </div>
              <ExternalLink className="h-3 w-3 text-slate-500" />
            </Link>

            <Link
              href="/tools"
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/5 text-slate-300 hover:text-white text-xs transition-colors group"
            >
              <div className="flex items-center gap-2.5">
                <Library className="h-3.5 w-3.5 text-purple-400 group-hover:scale-110 transition-transform" />
                <div>
                  <div className="font-semibold text-xs leading-none">Statute & Acts Corpus</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Pakistan penal & civil codes</div>
                </div>
              </div>
              <ExternalLink className="h-3 w-3 text-slate-500" />
            </Link>

            <Link
              href="/chat?mode=draft"
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/5 text-slate-300 hover:text-white text-xs transition-colors group"
            >
              <div className="flex items-center gap-2.5">
                <ScrollText className="h-3.5 w-3.5 text-indigo-400 group-hover:scale-110 transition-transform" />
                <div>
                  <div className="font-semibold text-xs leading-none">Petitions & Drafting</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Bail & pleading memos</div>
                </div>
              </div>
              <ExternalLink className="h-3 w-3 text-slate-500" />
            </Link>
          </div>

          {/* Footer Security Badge */}
          <div className="mt-auto p-3.5 rounded-2xl bg-[#0e0c24] border border-white/10 text-[11px] text-slate-400 space-y-1.5 shadow-inner">
            <div className="font-bold text-white flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                <span>Zero-Trust Vault</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-mono font-bold border border-emerald-500/30">
                ACTIVE
              </span>
            </div>
            <div className="text-[10px] text-slate-400 leading-tight">
              Multi-Tenant Data Isolation • Port 6333 Docker Engine
            </div>
          </div>
        </aside>

        {/* ================= RIGHT MAIN CONTENT AREA ================= */}
        <main className="flex-1 p-6 sm:p-8 flex flex-col gap-6 overflow-y-auto">
          {/* Breadcrumb & Live Session Bar */}
          <div className="flex items-center justify-between text-xs text-slate-400 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Dashboard</span>
              <span>&gt;</span>
              <span className="font-semibold text-white">
                {activeTab === "user-details" && "User Details & Supabase Profile"}
                {activeTab === "user-directory" && "User Directory & Role Assignment"}
                {activeTab === "knowledge-base" && "Knowledge Base Management"}
                {activeTab === "role-management" && "Role Management (View Role)"}
                {activeTab === "permission-matrix" && "Permission Matrix (Authorization)"}
                {activeTab === "permissions-list" && "Permissions List (Resource Toggles)"}
                {activeTab === "log-management" && "Activity Logs & Audit Trail"}
                {activeTab === "revision" && "System Revisions & Diff View"}
                {activeTab === "qdrant" && "Qdrant Vector Database Engine"}
              </span>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Session</span>
            </div>
          </div>

          {/* ================= TAB 1: KNOWLEDGE BASE MANAGEMENT ================= */}
          {activeTab === "knowledge-base" && canViewKnowledgeBase && (
            <div className="space-y-6">
              {/* Header with Title and Create Action Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-black text-white tracking-tight">
                    Knowledge Base Management
                  </h1>
                  <p className="text-xs text-slate-400 mt-1">
                    Create, inspect, and manage isolated Qdrant vector collections for your legal documents.
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={refreshData}
                    disabled={isLoadingDocs}
                    className="p-2.5 rounded-xl border border-white/10 bg-[#0e0c24] hover:bg-white/5 text-slate-300 transition-colors shadow-sm"
                    title="Refresh collections"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isLoadingDocs ? "animate-spin text-[#D4FF58]" : ""}`}
                    />
                  </button>

                  {canInsertKb ? (
                    <button
                      type="button"
                      onClick={() => setIsCreateKbOpen(true)}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 hover:from-purple-500 hover:to-indigo-600 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-indigo-900/40 transition-all hover:scale-[1.02]"
                    >
                      <Plus className="h-4 w-4 stroke-[2.5]" />
                      <span>Create Knowledge Base</span>
                    </button>
                  ) : (
                    <div
                      className="px-3.5 py-2 rounded-xl text-xs font-mono font-medium bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-center gap-1.5 cursor-not-allowed"
                      title="Creating collections requires super_admin or admin role"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Read-Only</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative max-w-md">
                <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter knowledge bases by collection or statute..."
                  className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-white/10 bg-[#0e0c24] placeholder-slate-500 text-white focus:outline-none focus:border-[#D4FF58]/50 focus:ring-1 focus:ring-[#D4FF58]/50"
                />
              </div>

              {/* Knowledge Base Cards Grid */}
              {isLoadingDocs ? (
                <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
                  <Loader2 className="h-7 w-7 animate-spin text-[#D4FF58]" />
                  <span>Loading isolated collections from Qdrant...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {/* 1. User's Dedicated Isolated Knowledge Base Collections */}
                  {filteredKbs.map((kb) => (
                    <div
                      key={kb.id}
                      className="bg-[#0e0c24]/90 border border-white/10 rounded-3xl p-6 shadow-xl hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-5 group"
                    >
                      {/* Top Header & Icon */}
                      <div>
                        <div className="flex items-center justify-between pb-3">
                          <div className="h-11 w-11 rounded-2xl bg-indigo-950/60 text-indigo-400 border border-indigo-800/60 flex items-center justify-center shadow-inner">
                            <Database className="h-5 w-5" />
                          </div>
                          {canDeleteKb ? (
                            <button
                              type="button"
                              disabled={isDeletingKb}
                              onClick={() => setKbToDelete(kb)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/40 transition-colors"
                              title="Permanently delete collection from Qdrant & Database"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <span
                              className="p-1.5 rounded-lg text-amber-300/70 border border-amber-500/20"
                              title="Deleting collections requires knowledge_base delete permission"
                            >
                              <Lock className="h-4 w-4" />
                            </span>
                          )}
                        </div>

                        <h3
                          className="font-extrabold text-sm text-white mt-2 truncate"
                          title={kb.display_name}
                        >
                          {kb.display_name}
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Active legal knowledge base repository.
                        </p>

                        <div className="text-[10px] text-slate-500 font-mono mt-2 truncate">
                          Qdrant: <span className="text-slate-400">{kb.collection_name}</span>
                        </div>

                        <div className="text-[10px] text-slate-500 font-mono mt-1">
                          Created:{" "}
                          <span className="text-slate-300 font-bold">
                            {new Date(kb.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      {/* Stats Box */}
                      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-around text-center">
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                            DOCUMENTS
                          </div>
                          <div className="font-extrabold text-sm text-white">
                            {kb.doc_count}
                          </div>
                        </div>
                        <div className="h-6 w-px bg-white/10" />
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                            CHUNKS
                          </div>
                          <div className="font-extrabold text-sm text-[#D4FF58] font-mono">
                            {kb.chunk_count}
                          </div>
                        </div>
                      </div>

                      {/* Actions: Upload PDF & Open Chunks */}
                      <div className="space-y-2">
                        {canInsertKb ? (
                          <button
                            type="button"
                            onClick={() => setUploadTargetKb({ id: kb.id, name: kb.display_name })}
                            className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 hover:text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all"
                          >
                            <UploadCloud className="h-3.5 w-3.5 text-[#D4FF58]" />
                            <span>Upload PDF to Collection</span>
                          </button>
                        ) : (
                          <div className="w-full py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 font-semibold text-xs flex items-center justify-center gap-2">
                            <Lock className="h-3.5 w-3.5" />
                            <span>Upload Locked</span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setInspectingKb({
                              kbId: kb.id,
                              displayName: kb.display_name,
                              collectionName: kb.collection_name,
                            })
                          }
                          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-950/50 transition-all hover:scale-[1.01]"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          <span>Open & Manage Chunks</span>
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Empty state if no knowledge bases */}
                  {filteredKbs.length === 0 && (
                      <div className="col-span-full py-16 text-center border-2 border-dashed border-white/10 rounded-3xl p-8 space-y-4">
                        <div className="h-12 w-12 rounded-2xl bg-white/5 border border-white/10 mx-auto flex items-center justify-center text-slate-400">
                          <Layers className="h-6 w-6" />
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-white">No Knowledge Bases Found</h4>
                          <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                            Create your first isolated collection (e.g. section 304, Criminal Appeals) to index documents in Qdrant.
                          </p>
                        </div>
                        {canInsertKb ? (
                          <button
                            type="button"
                            onClick={() => setIsCreateKbOpen(true)}
                            className="px-4 py-2 rounded-xl bg-[#D4FF58] text-black font-bold text-xs inline-flex items-center gap-1.5 hover:bg-[#bceb42] transition-colors"
                          >
                            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                            <span>Create First Knowledge Base</span>
                          </button>
                        ) : (
                          <span className="px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 font-bold text-xs inline-flex items-center gap-1.5">
                            <Lock className="h-3.5 w-3.5" />
                            <span>Creation Locked</span>
                          </span>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB: USER DETAILS & ROLE ASSIGNMENT ================= */}
          {activeTab === "user-details" && canViewUserDetails && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  User Details
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  View and manage your advocate profile, credentials, and chamber status.
                </p>
              </div>

              <UserManagementView
                profile={profile}
                onProfileUpdated={(updated) => setProfile(updated)}
                onToast={setToast}
              />
            </div>
          )}

          {/* ================= TAB: USER DIRECTORY (ASSIGN ROLE TO USERS) ================= */}
          {activeTab === "user-directory" && canViewUserDirectory && (
            <UserDirectoryView onToast={setToast} />
          )}

          {/* ================= TAB 3: QDRANT VECTOR ENGINE ================= */}
          {activeTab === "qdrant" && canManageQdrant && (
            <div className="space-y-6 max-w-4xl">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Qdrant Vector Database Engine
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  Direct Docker container management and live collection visualizer.
                </p>
              </div>

              {/* Status Banner */}
              <div className="p-6 rounded-3xl bg-[#0e0c24] border border-white/10 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-2xl bg-emerald-950/60 text-emerald-400 border border-emerald-800 flex items-center justify-center font-bold">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-sm text-white">
                        Docker Qdrant Engine (Port 6333)
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-emerald-400 mt-0.5 font-medium">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span>Container Active & Healthy</span>
                      </div>
                    </div>
                  </div>

                  <a
                    href="http://localhost:6333/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-indigo-950/40 transition-all hover:scale-105"
                  >
                    <span>Launch Qdrant Web UI</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                {/* Metrics */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                    <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                      ACTIVE COLLECTIONS
                    </div>
                    <div className="font-extrabold text-base text-white font-mono mt-1">
                      {knowledgeBases.length + 1} collections
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                    <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                      TOTAL VECTOR POINTS
                    </div>
                    <div className="font-extrabold text-base text-[#D4FF58] font-mono mt-1">
                      {totalChunks} points
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                    <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                      VECTOR DIMENSIONS
                    </div>
                    <div className="font-extrabold text-base text-purple-400 font-mono mt-1">
                      768-dim (Cosine)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: ROLE MANAGEMENT ================= */}
          {activeTab === "role-management" &&
            (canViewRoleManagement ? (
              <RoleManagementView onToast={setToast} />
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center gap-4 p-8 bg-[#0e0c24] border border-white/10 rounded-3xl shadow-xl">
                <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg">
                  <Lock className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Access Denied</h3>
                  <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                    Your current account role (
                    <span className="font-mono text-[#D4FF58] font-bold">
                      {myPerms?.role || "unverified"}
                    </span>
                    ) does not have authorization to view or configure system roles.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("user-details")}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-all mt-2"
                >
                  Return to User Details
                </button>
              </div>
            ))}

          {/* ================= TAB: PERMISSION MATRIX ================= */}
          {activeTab === "permission-matrix" &&
            (canViewPermissionMatrix ? (
              <PermissionMatrixView onToast={setToast} />
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center gap-4 p-8 bg-[#0e0c24] border border-white/10 rounded-3xl shadow-xl">
                <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg">
                  <Lock className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Access Denied</h3>
                  <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                    Your current account role (
                    <span className="font-mono text-[#D4FF58] font-bold">
                      {myPerms?.role || "unverified"}
                    </span>
                    ) is restricted from viewing the 2D authorization security matrix.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("user-details")}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-all mt-2"
                >
                  Return to User Details
                </button>
              </div>
            ))}

          {/* ================= TAB: PERMISSIONS LIST ================= */}
          {activeTab === "permissions-list" &&
            (canViewPermissionsList ? (
              <PermissionsListView
                myPerms={myPerms}
                onShowToast={(t) => setToast(t as any)}
              />
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center gap-4 p-8 bg-[#0e0c24] border border-white/10 rounded-3xl shadow-xl">
                <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg">
                  <Lock className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Access Denied</h3>
                  <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                    Your current account role (
                    <span className="font-mono text-[#D4FF58] font-bold">
                      {myPerms?.role || "unverified"}
                    </span>
                    ) does not have authorization to view or configure the system permissions list.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("user-details")}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-all mt-2"
                >
                  Return to User Details
                </button>
              </div>
            ))}

          {/* ================= TAB: LOG MANAGEMENT ================= */}
          {activeTab === "log-management" &&
            (canViewLogManagement ? (
              <LogManagementView onShowToast={(t) => setToast(t as any)} />
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center gap-4 p-8 bg-[#0e0c24] border border-white/10 rounded-3xl shadow-xl">
                <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg">
                  <Lock className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Access Denied</h3>
                  <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                    Your current account role (
                    <span className="font-mono text-[#D4FF58] font-bold">
                      {myPerms?.role || "unverified"}
                    </span>
                    ) does not have authorization to view login security logs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("user-details")}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-all mt-2"
                >
                  Return to User Details
                </button>
              </div>
            ))}

          {/* ================= TAB: REVISION (WIRE FRAME IMAGE 3) ================= */}
          {activeTab === "revision" &&
            (canViewRevisions ? (
              <RevisionView onShowToast={(t) => setToast(t as any)} />
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center gap-4 p-8 bg-[#0e0c24] border border-white/10 rounded-3xl shadow-xl">
                <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg">
                  <Lock className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Access Denied</h3>
                  <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                    Your current account role (
                    <span className="font-mono text-[#D4FF58] font-bold">
                      {myPerms?.role || "unverified"}
                    </span>
                    ) does not have authorization to view or reverse system revisions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("user-details")}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-all mt-2"
                >
                  Return to User Details
                </button>
              </div>
            ))}
        </main>
      </div>

      {/* ================= MODALS ================= */}
      {/* 1. Create Knowledge Base Modal */}
      {isCreateKbOpen && canInsertKb && canViewKnowledgeBase && (
        <CreateKnowledgeBaseModal
          onClose={() => setIsCreateKbOpen(false)}
          onSuccess={(newKb) => {
            refreshData();
            setToast({
              type: "success",
              title: "Knowledge Base Created",
              message: `New isolated collection "${newKb.display_name}" is active in Qdrant.`,
            });
          }}
          onInspect={(kbId, displayName, collectionName) => {
            setIsCreateKbOpen(false);
            setInspectingKb({ kbId, displayName, collectionName });
          }}
        />
      )}

      {/* 2. Upload to specific Knowledge Base */}
      {uploadTargetKb && canInsertKb && canViewKnowledgeBase && (
        <UploadModal
          targetKb={uploadTargetKb}
          onClose={() => setUploadTargetKb(null)}
          onUploadSuccess={() => {
            const kbName = uploadTargetKb.name;
            setUploadTargetKb(null);
            refreshData();
            setToast({
              type: "success",
              title: "Document Ingested",
              message: `PDF semantically chunked and indexed into "${kbName}".`,
            });
          }}
          onInspectNewDoc={(docId, filename) => {
            setUploadTargetKb(null);
            setInspectingKb({ docId, displayName: filename, collectionName: "legal_docs" });
          }}
        />
      )}

      {/* 3. Chunk Inspector Modal */}
      {inspectingKb && (
        <ChunkInspectorModal
          kbId={inspectingKb.kbId}
          docId={inspectingKb.docId}
          filename={inspectingKb.displayName}
          collectionName={inspectingKb.collectionName}
          onClose={() => setInspectingKb(null)}
        />
      )}

      {/* 4. Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(kbToDelete)}
        kb={kbToDelete}
        isDeleting={isDeletingKb}
        onClose={() => !isDeletingKb && setKbToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* 5. Floating Toast Notification */}
      <ToastNotification toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
