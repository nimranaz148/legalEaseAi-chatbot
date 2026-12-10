"use client";

import React, { useState, useEffect } from "react";
import {
  User,
  Mail,
  Shield,
  FileBadge,
  Building2,
  Edit3,
  CheckCircle2,
  AlertCircle,
  X,
  Phone,
  Loader2,
  ShieldCheck,
  UserCheck,
  Crown,
  KeyRound,
  Lock,
} from "lucide-react";
import { UserProfile, updateUserProfile } from "@/lib/supabase";
import {
  getCurrentSessionRole,
  getMyPermissions,
  UserPermissionsResponse,
  UserRoleSummary,
} from "@/lib/api";

interface UserManagementViewProps {
  profile: UserProfile | null;
  onProfileUpdated: (updated: UserProfile) => void;
  onToast: (toast: {
    type: "success" | "error" | "delete";
    title: string;
    message: string;
  }) => void;
}

export function UserManagementView({
  profile,
  onProfileUpdated,
  onToast,
}: UserManagementViewProps) {
  // Current user edit modal state
  const [isEditingSelf, setIsEditingSelf] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [barLicenseNo, setBarLicenseNo] = useState(profile?.bar_license_no || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [organization, setOrganization] = useState(profile?.organization || "");
  const [isSavingSelf, setIsSavingSelf] = useState(false);
  const [saveSelfSuccess, setSaveSelfSuccess] = useState(false);
  const [saveSelfError, setSaveSelfError] = useState<string | null>(null);

  // Current session & RBAC state
  const [currentSessionUser, setCurrentSessionUser] = useState<UserRoleSummary | null>(null);
  const [myPerms, setMyPerms] = useState<UserPermissionsResponse | null>(null);

  const fetchSessionAndPerms = async () => {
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
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void fetchSessionAndPerms();
    const refreshOnFocus = () => void fetchSessionAndPerms();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);

  const handleOpenEditSelf = () => {
    setFullName(profile?.full_name || "");
    setBarLicenseNo(profile?.bar_license_no || "");
    setPhone(profile?.phone || "");
    setOrganization(profile?.organization || "");
    setIsEditingSelf(true);
    setSaveSelfSuccess(false);
    setSaveSelfError(null);
  };

  const handleSaveSelf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIsSavingSelf(true);
    setSaveSelfError(null);

    try {
      const { user, error } = await updateUserProfile(profile.id, {
        full_name: fullName.trim(),
        bar_license_no: barLicenseNo.trim(),
        phone: phone.trim(),
        organization: organization.trim(),
      });

      if (error) throw new Error(error);
      if (user) onProfileUpdated(user);

      setSaveSelfSuccess(true);
      setTimeout(() => {
        setIsEditingSelf(false);
        setSaveSelfSuccess(false);
      }, 1000);
      onToast({
        type: "success",
        title: "Profile Updated",
        message: "Your practitioner details have been saved to Supabase DB.",
      });
    } catch (err: any) {
      setSaveSelfError(err?.message || "Failed to update profile.");
    } finally {
      setIsSavingSelf(false);
    }
  };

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
  const canViewUserDirectory = Boolean(
    myPerms && (myPerms.is_super_admin || myPerms.permissions?.role_management?.can_view)
  );
  const canAssignRoles =
    isSuperAdmin || Boolean(myPerms?.permissions?.role_management?.can_edit);
  const canEditSelf = Boolean(
    myPerms?.is_super_admin || myPerms?.permissions?.user_detail?.can_edit
  );

  return (
    <div className="space-y-8">
      {/* ================= SECTION 1: ACTIVE SESSION BANNER ================= */}
      <div className="bg-gradient-to-br from-[#0e0c24] via-[#110e33] to-[#181442] border border-white/15 rounded-3xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
        {/* Glow decorative effect */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-60 h-60 bg-[#D4FF58]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* User Info */}
          <div className="flex items-start sm:items-center gap-4">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-[#D4FF58] p-0.5 shadow-[0_0_25px_rgba(212,255,88,0.25)] shrink-0">
              <div className="h-full w-full bg-[#0a081c] rounded-2xl flex items-center justify-center">
                <User className="h-8 w-8 text-[#D4FF58]" />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-black text-white tracking-tight">
                  {profile?.full_name || currentSessionUser?.full_name || "Advocate"}
                </h2>
                {getRoleBadge(effectiveRole)}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-1 font-mono">
                <span className="flex items-center gap-1 text-slate-400">
                  <Mail className="h-3.5 w-3.5 text-purple-400" />
                  <span>{profile?.email || currentSessionUser?.email || "advocate.live@legalease.pk"}</span>
                </span>
                <span className="text-slate-600">•</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <FileBadge className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{profile?.bar_license_no || "BC-2024-KHI"}</span>
                </span>
                <span className="text-slate-600">•</span>
                <span className="flex items-center gap-1 text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Active Session</span>
                </span>
              </div>

              <div className="mt-2 text-xs text-slate-400 flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  Role Capabilities:{" "}
                  {effectiveRole === "super_admin"
                    ? "Full control across all 4 resources (view, insert, edit, delete)."
                    : effectiveRole === "admin"
                    ? "Operational privileges (manage knowledge base and view/edit user details)."
                    : "Standard consumer (view access to knowledge base and profile)."}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Action Button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenEditSelf}
              disabled={!canEditSelf}
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center gap-2 ${
                canEditSelf
                  ? "bg-white/5 hover:bg-white/10 border-white/10 hover:border-[#D4FF58]/40 text-[#D4FF58] hover:scale-[1.02]"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300 cursor-not-allowed"
              }`}
              title={canEditSelf ? "Edit your profile" : "Profile editing is locked for this role"}
            >
              {canEditSelf ? <Edit3 className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              <span>{canEditSelf ? "Update Credentials" : "Profile Edit Locked"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= SECTION 2: PRACTITIONER CREDENTIALS & PROFILE ================= */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Card 1: Statutory Bar License */}
        <div className="p-6 rounded-3xl bg-[#0e0c24]/90 border border-white/10 shadow-xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-cyan-950/60 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold">
              <FileBadge className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                STATUTORY BAR LICENSE
              </div>
              <div className="font-extrabold text-sm text-white font-mono mt-0.5">
                {profile?.bar_license_no || "Not Registered"}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Registered practicing license number verified with the Bar Council for statutory representation.
          </p>
        </div>

        {/* Card 2: Chamber & Firm */}
        <div className="p-6 rounded-3xl bg-[#0e0c24]/90 border border-white/10 shadow-xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-indigo-950/60 text-indigo-400 border border-indigo-800 flex items-center justify-center font-bold">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                CHAMBER / LAW FIRM
              </div>
              <div className="font-extrabold text-sm text-white mt-0.5 truncate">
                {profile?.organization || "Independent Practice"}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Affiliated chamber, law firm, or legal consultancy office for case correspondence.
          </p>
        </div>

        {/* Card 3: Direct Line */}
        <div className="p-6 rounded-3xl bg-[#0e0c24]/90 border border-white/10 shadow-xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-emerald-950/60 text-emerald-400 border border-emerald-800 flex items-center justify-center font-bold">
              <Phone className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                REGISTERED CONTACT
              </div>
              <div className="font-extrabold text-sm text-white font-mono mt-0.5">
                {profile?.phone || "No phone added"}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Primary verified phone number for urgent statutory filings and 2FA notifications.
          </p>
        </div>

        {/* Card 4: Access Scope */}
        <div className="p-6 rounded-3xl bg-[#0e0c24]/90 border border-white/10 shadow-xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-purple-950/60 text-purple-400 border border-purple-800 flex items-center justify-center font-bold">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 font-mono">
                AUTHORIZATION LEVEL
              </div>
              <div className="font-extrabold text-sm text-white mt-0.5 flex items-center gap-2">
                {getRoleBadge(effectiveRole)}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Role assigned by system administrators governing access to Knowledge Bases, Revisions, and System Modules.
          </p>
        </div>
      </div>

      {/* ================= EDIT MODAL FOR PRACTITIONER ================= */}
      {isEditingSelf && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#100d2b] border border-white/15 rounded-3xl p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div className="flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-[#D4FF58]" />
                <h3 className="font-bold text-sm text-white">Update Practitioner Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingSelf(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {saveSelfSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/40 border border-emerald-800 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>Details updated successfully in Supabase DB!</span>
              </div>
            )}

            {saveSelfError && (
              <div className="mb-4 p-3 rounded-xl bg-red-950/40 border border-red-800 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-400" />
                <span>{saveSelfError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSelf} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Full Name / Legal Title
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-[#D4FF58]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Bar Council License No
                </label>
                <input
                  type="text"
                  value={barLicenseNo}
                  onChange={(e) => setBarLicenseNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-[#D4FF58]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Bar Association / Law Firm
                </label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-[#D4FF58]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-[#D4FF58]"
                />
              </div>

              <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSelf(false)}
                  className="px-4 py-2 rounded-xl border border-white/10 text-slate-400 hover:text-white text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSelf}
                  className="px-4 py-2 rounded-xl bg-[#D4FF58] text-black font-bold text-xs hover:bg-[#bceb42] transition-colors flex items-center gap-1.5 shadow-md shadow-[#D4FF58]/20"
                >
                  {isSavingSelf ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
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
