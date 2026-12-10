/**
 * Custom JWT Authentication Client for LegalEase AI.
 * Communicates with FastAPI backend (/auth endpoints), securely manages
 * JWT access & refresh tokens in localStorage, and accesses Supabase PostgreSQL user data.
 */

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: "Advocate" | "Corporate Counsel" | "Legal Researcher" | "Student / Citizen" | string;
  bar_license_no?: string;
  phone?: string;
  organization?: string;
  created_at: string;
  updated_at?: string;
}

export interface TwoFactorChallenge {
  two_factor_required: boolean;
  is_setup: boolean;
  temp_token: string;
  secret?: string;
  totp_uri?: string;
  user_id: string;
  email: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

const ACCESS_TOKEN_KEY = "legalease_access_token";
const REFRESH_TOKEN_KEY = "legalease_refresh_token";
const USER_PROFILE_KEY = "legalease_user_profile";

const API_BASE = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";

// ================= Storage Utilities =================

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    localStorage.getItem(ACCESS_TOKEN_KEY) ||
    localStorage.getItem("legal_assistant_access_token") ||
    localStorage.getItem("sb-access-token")
  );
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    localStorage.getItem(REFRESH_TOKEN_KEY) ||
    localStorage.getItem("legal_assistant_refresh_token")
  );
}

export function getLocalProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw =
    localStorage.getItem(USER_PROFILE_KEY) ||
    localStorage.getItem("legal_assistant_user_profile");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function storeAuthSession(tokens: AuthTokens, profile: UserProfile): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
  localStorage.setItem("legal_assistant_access_token", tokens.access_token);
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
  localStorage.setItem("legal_assistant_refresh_token", tokens.refresh_token);
  localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(profile));
  localStorage.setItem("legal_assistant_user_profile", JSON.stringify(profile));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem("legal_assistant_access_token");
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem("legal_assistant_refresh_token");
  localStorage.removeItem(USER_PROFILE_KEY);
  localStorage.removeItem("legal_assistant_user_profile");
}

// ================= Core API Methods =================

/**
 * Signs in a user using custom JWT authentication against PostgreSQL.
 * If mandatory 2FA is triggered, returns challenge with temp_token.
 */
export async function signInUser(
  email: string,
  password: string
): Promise<{ user: UserProfile | null; challenge?: TwoFactorChallenge | null; error: string | null }> {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const data = await res.json();
    if (!res.ok) {
      return { user: null, challenge: null, error: data.detail || "Invalid login credentials." };
    }

    // Check if mandatory 2FA challenge returned
    if (data.two_factor_required) {
      return { user: null, challenge: data as TwoFactorChallenge, error: null };
    }

    storeAuthSession(
      {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: data.token_type || "bearer",
      },
      data.user
    );

    return { user: data.user, challenge: null, error: null };
  } catch (err: any) {
    // Offline demo fallback if backend is unreachable
    const existing = getLocalProfile();
    if (existing && existing.email.toLowerCase() === email.toLowerCase()) {
      return { user: existing, challenge: null, error: null };
    }
    return { user: null, challenge: null, error: err?.message || "Could not connect to authentication server." };
  }
}

/**
 * Validates 6-digit TOTP code against temporary 2FA token and establishes full session.
 */
export async function verifyTwoFactor(
  tempToken: string,
  code: string
): Promise<{ user: UserProfile | null; error: string | null }> {
  try {
    const res = await fetch(`${API_BASE}/auth/2fa/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ temp_token: tempToken, code: code.trim() }),
    });

    const data = await res.json();
    if (!res.ok) {
      return { user: null, error: data.detail || "Invalid 2FA verification code." };
    }

    storeAuthSession(
      {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: data.token_type || "bearer",
      },
      data.user
    );

    return { user: data.user, error: null };
  } catch (err: any) {
    return { user: null, error: err?.message || "Failed to verify 2FA code." };
  }
}

/**
 * Registers a new user with custom JWT authentication stored in Supabase PostgreSQL.
 */
export async function signUpUser(
  email: string,
  password: string,
  metadata: {
    full_name: string;
    role: string;
    bar_license_no?: string;
    phone?: string;
    organization?: string;
  }
): Promise<{ user: UserProfile | null; error: string | null }> {
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.trim(),
        password,
        full_name: metadata.full_name.trim(),
        role: metadata.role || "Advocate",
        bar_license_no: metadata.bar_license_no || "",
        phone: metadata.phone || "",
        organization: metadata.organization || "",
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return { user: null, error: data.detail || "Registration failed." };
    }

    // Note: Do not store session on sign up so user explicitly logs in
    return { user: data.user, error: null };
  } catch (err: any) {
    return { user: null, error: err?.message || "Could not connect to authentication server." };
  }
}

/**
 * Refreshes JWT tokens using the long-lived refresh token.
 */
export async function refreshAccessToken(): Promise<string | null> {
  const currentRefresh = getRefreshToken();
  if (!currentRefresh) {
    clearAuthSession();
    return null;
  }

  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: currentRefresh }),
    });

    if (!res.ok) {
      clearAuthSession();
      return null;
    }

    const data = await res.json();
    if (typeof window !== "undefined") {
      localStorage.setItem(ACCESS_TOKEN_KEY, data.access_token);
      localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh_token);
    }
    return data.access_token;
  } catch {
    return null;
  }
}

/**
 * Fetches the currently authenticated user's profile from /auth/me.
 */
export async function fetchCurrentProfile(): Promise<UserProfile | null> {
  let token = getAccessToken();
  if (!token) return getLocalProfile();

  try {
    let res = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      // Try refresh
      const refreshedToken = await refreshAccessToken();
      if (!refreshedToken) return null;
      res = await fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${refreshedToken}` },
      });
    }

    if (!res.ok) return getLocalProfile();
    const profile = await res.json();
    if (typeof window !== "undefined") {
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(profile));
    }
    return profile;
  } catch {
    return getLocalProfile();
  }
}

/**
 * Updates profile details in PostgreSQL via PUT /auth/profile.
 */
export async function updateUserProfile(
  userId: string,
  updates: Partial<UserProfile>
): Promise<{ user: UserProfile | null; error: string | null }> {
  let token = getAccessToken();
  if (!token) {
    // Local fallback
    const current = getLocalProfile();
    const updated = { ...(current || {}), ...updates, id: userId } as UserProfile;
    if (typeof window !== "undefined") {
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(updated));
    }
    return { user: updated, error: null };
  }

  try {
    let res = await fetch(`${API_BASE}/auth/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });

    if (res.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) {
        res = await fetch(`${API_BASE}/auth/profile`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${refreshedToken}`,
          },
          body: JSON.stringify(updates),
        });
      }
    }

    if (!res.ok) {
      const errData = await res.json();
      return { user: null, error: errData.detail || "Failed to update profile." };
    }

    const updated = await res.json();
    if (typeof window !== "undefined") {
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(updated));
    }
    return { user: updated, error: null };
  } catch (err: any) {
    return { user: null, error: err?.message || "Failed to connect to server." };
  }
}

/**
 * Signs out user and clears tokens.
 */
export async function signOutUser(): Promise<void> {
  const token = getAccessToken();
  if (token) {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Ignore network errors on logout
    }
  }
  clearAuthSession();
}

/**
 * Helper to check if user has active session.
 */
export function isUserAuthenticated(): boolean {
  return Boolean(getAccessToken() || getLocalProfile());
}
