"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Scale,
  Lock,
  Mail,
  User,
  ShieldCheck,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Building2,
  FileBadge,
  Sparkles,
  QrCode,
  KeyRound,
  Copy,
  Check,
  ArrowLeft,
  Smartphone,
  ShieldAlert,
} from "lucide-react";
import {
  signInUser,
  signUpUser,
  verifyTwoFactor,
  getLocalProfile,
  isSupabaseConfigured,
  TwoFactorChallenge,
} from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [authStep, setAuthStep] = useState<"credentials" | "2fa_setup" | "2fa_verify">("credentials");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // 2FA state
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Sign up fields
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("Advocate");
  const [barLicenseNo, setBarLicenseNo] = useState("");
  const [organization, setOrganization] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLiveSupabase, setIsLiveSupabase] = useState(false);

  useEffect(() => {
    setIsLiveSupabase(isSupabaseConfigured());
    const profile = getLocalProfile();
    if (profile && profile.email) {
      // User is already signed in
    }
  }, []);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      if (mode === "signin") {
        if (!email.trim() || !password.trim()) {
          throw new Error("Please enter your email and password.");
        }
        const { user, challenge: challengeData, error } = await signInUser(email.trim(), password);
        if (error) throw new Error(error);

        // Check if 2FA challenge is returned
        if (challengeData?.two_factor_required) {
          setChallenge(challengeData);
          setTwoFactorCode("");
          if (challengeData.is_setup) {
            setAuthStep("2fa_verify");
            setSuccessMsg("Credentials verified. Enter your 6-digit Authenticator code.");
          } else {
            setAuthStep("2fa_setup");
            setSuccessMsg("Credentials verified. Please setup your 2FA Authenticator.");
          }
          return;
        }

        // Direct login if 2FA was already completed
        setSuccessMsg(`Welcome back, ${user?.full_name || "Advocate"}! Redirecting to Dashboard...`);
        setTimeout(() => {
          router.push("/admin");
        }, 1000);
      } else {
        if (!fullName.trim() || !email.trim() || !password.trim()) {
          throw new Error("Please fill in your name, email, and password.");
        }
        if (password.length < 6) {
          throw new Error("Password must be at least 6 characters.");
        }

        const { user, error } = await signUpUser(email.trim(), password, {
          full_name: fullName.trim(),
          role,
          bar_license_no: barLicenseNo.trim(),
          organization: organization.trim(),
        });
        if (error) throw new Error(error);

        setPassword("");
        setSuccessMsg(
          `Account created for ${user?.full_name || "User"}! Please sign in with your password to setup 2FA.`
        );
        setTimeout(() => {
          setMode("signin");
        }, 1200);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Authentication failed. Please check your credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge?.temp_token) {
      setErrorMsg("Session expired. Please sign in again.");
      setAuthStep("credentials");
      return;
    }
    if (twoFactorCode.trim().length !== 6) {
      setErrorMsg("Please enter a valid 6-digit verification code.");
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      const { user, error } = await verifyTwoFactor(challenge.temp_token, twoFactorCode.trim());
      if (error) throw new Error(error);

      setSuccessMsg(`2FA Verified successfully! Welcome, ${user?.full_name || "Advocate"}!`);
      setTimeout(() => {
        router.push("/admin");
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Invalid 2FA verification code.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopySecret = () => {
    if (challenge?.secret) {
      navigator.clipboard.writeText(challenge.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    }
  };

  const handleFillDemo = () => {
    setEmail("advocate.nimra@legalease.pk");
    setPassword("PakistanLaw#2026");
    if (mode === "signup") {
      setFullName("Adv. Nimra Naz");
      setRole("Advocate");
      setBarLicenseNo("BC-2024-KHI");
      setOrganization("Karachi High Court Bar");
    }
  };

  const qrImageUrl = challenge?.totp_uri
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
        challenge.totp_uri
      )}&bgcolor=0e0c24&color=D4FF58&margin=4`
    : null;

  return (
    <div className="min-h-screen bg-[#070614] text-white flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      {/* Background Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-purple-900/25 via-indigo-900/20 to-[#D4FF58]/10 blur-[120px] rounded-full pointer-events-none" />

      {/* Top Floating Logo */}
      <div className="mb-8 flex flex-col items-center text-center z-10">
        <Link href="/" className="inline-flex items-center gap-2.5 mb-3 group">
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-[#D4FF58] flex items-center justify-center shadow-[0_0_25px_rgba(212,255,88,0.35)] group-hover:scale-105 transition-transform">
            <Scale className="h-5 w-5 text-black stroke-[2.5]" />
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-white">
            Legal<span className="text-[#D4FF58]">Ease</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/30 text-[10px] font-bold text-purple-300">
              Admin
            </span>
          </span>
        </Link>
        <p className="text-xs text-slate-400 max-w-sm">
          Authorized Legal Practitioner Portal & Knowledge Base Control Center
        </p>
      </div>

      {/* Main Glassmorphic Card */}
      <div className="w-full max-w-md bg-[#0e0c24]/90 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.6)] z-10 relative">
        {/* Supabase Status Pill */}
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isLiveSupabase ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              }`}
            />
            <span className="text-[11px] font-mono text-slate-400">
              {isLiveSupabase ? "Supabase Cloud Connected" : "Local Mode (Active)"}
            </span>
          </div>

          {authStep === "credentials" && (
            <button
              type="button"
              onClick={handleFillDemo}
              className="text-[10px] text-[#D4FF58] hover:underline flex items-center gap-1 font-semibold"
            >
              <Sparkles className="h-3 w-3" />
              <span>Fill Demo</span>
            </button>
          )}
        </div>

        {/* ================= STEP 1: CREDENTIALS (SIGN IN / SIGN UP) ================= */}
        {authStep === "credentials" && (
          <>
            {/* Tab Switcher: Sign In vs Sign Up */}
            <div className="grid grid-cols-2 p-1 bg-white/5 border border-white/10 rounded-2xl mb-6 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-xl transition-all ${
                  mode === "signin"
                    ? "bg-[#D4FF58] text-black shadow-md font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-xl transition-all ${
                  mode === "signup"
                    ? "bg-[#D4FF58] text-black shadow-md font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Create Account
              </button>
            </div>

            {/* Error / Success Notifications */}
            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-red-950/40 border border-red-800 text-xs text-red-300 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/40 border border-emerald-800 text-xs text-emerald-300 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              {mode === "signup" && (
                <>
                  {/* Full Name */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Full Name / Title
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 absolute left-3.5 top-3 text-slate-500" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Adv. Nimra Naz"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58] transition-colors"
                      />
                    </div>
                  </div>

                  {/* Persona / Role Selector */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Professional Legal Persona
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#14122d] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D4FF58] transition-colors"
                    >
                      <option value="Advocate">Advocate (High Court / Supreme Court)</option>
                      <option value="Corporate Counsel">Corporate In-House Counsel</option>
                      <option value="Legal Researcher">Legal Researcher / Associate</option>
                      <option value="Law Student">Law Student / Academic</option>
                    </select>
                  </div>

                  {/* Bar License No & Organization */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        Bar License # (Opt)
                      </label>
                      <div className="relative">
                        <FileBadge className="h-3.5 w-3.5 absolute left-3 top-3 text-slate-500" />
                        <input
                          type="text"
                          value={barLicenseNo}
                          onChange={(e) => setBarLicenseNo(e.target.value)}
                          placeholder="BC-2024"
                          className="w-full pl-8 pr-2.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        Bar / Firm (Opt)
                      </label>
                      <div className="relative">
                        <Building2 className="h-3.5 w-3.5 absolute left-3 top-3 text-slate-500" />
                        <input
                          type="text"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder="High Court Bar"
                          className="w-full pl-8 pr-2.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58]"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Email */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="advocate@legalease.pk"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58] transition-colors"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-3 text-slate-500 hover:text-slate-300"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(212,255,88,0.25)] transition-all hover:scale-[1.01] disabled:opacity-50 mt-6"
              >
                <span>
                  {isLoading
                    ? "Verifying..."
                    : mode === "signin"
                    ? "Continue with 2FA"
                    : "Create Account & Setup 2FA"}
                </span>
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </button>
            </form>
          </>
        )}

        {/* ================= STEP 2A: 2FA SETUP SCREEN (FIRST TIME) ================= */}
        {authStep === "2fa_setup" && (
          <div className="space-y-4">
            <div className="text-center">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-[#D4FF58]/20 via-purple-500/20 to-[#D4FF58]/10 border border-[#D4FF58]/30 flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(212,255,88,0.2)]">
                <Smartphone className="h-6 w-6 text-[#D4FF58]" />
              </div>
              <h3 className="text-base font-bold text-white tracking-tight">
                2FA Setup Screen
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Mandatory Two-Factor Authentication. Scan QR code or copy the secret key into Google Authenticator or Microsoft Authenticator.
              </p>
            </div>

            {/* Error / Success Notifications */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-800 text-xs text-red-300 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* QR Code Card */}
            {qrImageUrl && (
              <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-col items-center">
                <img
                  src={qrImageUrl}
                  alt="2FA QR Code"
                  className="w-40 h-40 rounded-xl border border-white/10 shadow-lg"
                />
                <span className="text-[10px] text-slate-500 mt-2 font-mono">
                  Scan in Authenticator App
                </span>
              </div>
            )}

            {/* Secret Key with Copy */}
            {challenge?.secret && (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span>Secret Key</span>
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    className="text-[#D4FF58] hover:underline flex items-center gap-1 font-semibold text-[10px]"
                  >
                    {copiedSecret ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedSecret ? "Copied" : "Copy Key"}</span>
                  </button>
                </div>
                <div className="font-mono text-xs text-white font-bold tracking-wider select-all break-all">
                  {challenge.secret}
                </div>
              </div>
            )}


            {/* 6-Digit Code Input Form */}
            <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Enter 6-Digit Verification Code
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="123456"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-center text-lg font-mono tracking-widest text-[#D4FF58] placeholder-slate-600 focus:outline-none focus:border-[#D4FF58] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || twoFactorCode.length !== 6}
                className="w-full py-3 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(212,255,88,0.25)] transition-all hover:scale-[1.01] disabled:opacity-50"
              >
                <span>{isLoading ? "Activating 2FA..." : "Confirm & Activate 2FA"}</span>
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setAuthStep("credentials");
                setErrorMsg(null);
              }}
              className="w-full text-center text-xs text-slate-400 hover:text-white flex items-center justify-center gap-1.5 pt-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </button>
          </div>
        )}

        {/* ================= STEP 2B: 2FA VERIFY SCREEN (RETURNING USERS) ================= */}
        {authStep === "2fa_verify" && (
          <div className="space-y-4">
            <div className="text-center">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-purple-500/20 via-indigo-500/20 to-[#D4FF58]/10 border border-purple-500/30 flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(212,255,88,0.2)]">
                <ShieldCheck className="h-6 w-6 text-[#D4FF58]" />
              </div>
              <h3 className="text-base font-bold text-white tracking-tight">
                2FA Verify Screen
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Enter the 6-digit verification code from your Authenticator app for{" "}
                <span className="text-white font-mono">{challenge?.email}</span>.
              </p>
            </div>

            {/* Error / Success Notifications */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-800 text-xs text-red-300 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}


            {/* 6-Digit Code Input Form */}
            <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  6-Digit Authenticator Code
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    autoFocus
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="123456"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-center text-xl font-mono tracking-widest text-[#D4FF58] placeholder-slate-600 focus:outline-none focus:border-[#D4FF58] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || twoFactorCode.length !== 6}
                className="w-full py-3 rounded-xl bg-[#D4FF58] hover:bg-[#bceb42] text-black font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(212,255,88,0.25)] transition-all hover:scale-[1.01] disabled:opacity-50"
              >
                <span>{isLoading ? "Verifying 2FA..." : "Verify & Enter Admin"}</span>
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setAuthStep("credentials");
                setErrorMsg(null);
              }}
              className="w-full text-center text-xs text-slate-400 hover:text-white flex items-center justify-center gap-1.5 pt-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </button>
          </div>
        )}

        {/* Footer Link */}
        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
          <span>Public citizen?</span>
          <Link
            href="/chat"
            className="text-[#D4FF58] hover:underline flex items-center gap-1 font-semibold"
          >
            <span>Open Public Legal Chat</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
