/**
 * Supabase & Auth Adapter for LegalEase AI.
 * Supabase Auth is replaced with Custom JWT Auth (backed by Supabase PostgreSQL).
 * All auth methods delegate directly to web/lib/auth.ts.
 */

import {
  UserProfile,
  TwoFactorChallenge,
  signInUser,
  signUpUser,
  signOutUser,
  verifyTwoFactor,
  getLocalProfile,
  fetchCurrentProfile,
  updateUserProfile,
  getAccessToken,
  getRefreshToken,
} from "./auth";

export type { UserProfile, TwoFactorChallenge };
export {
  signInUser,
  signUpUser,
  signOutUser,
  verifyTwoFactor,
  getLocalProfile,
  fetchCurrentProfile,
  updateUserProfile,
  getAccessToken,
  getRefreshToken,
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith("http") &&
    !supabaseUrl.includes("your-supabase")
  );
};

export const clearLocalProfile = (): void => {
  signOutUser();
};
