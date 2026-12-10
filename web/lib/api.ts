import {
  AskRequest,
  AskResponse,
  Chunk,
  Health,
  Law,
  ApiError,
  DraftRequest,
  DraftResponse,
  SummarizeResponse,
  UserDocument,
  IndexDocumentResponse,
  KnowledgeBase,
  Role,
  RolePermission,
} from "@/types/api";
import { getAccessToken } from "@/lib/auth";

const BASE_PREFIX =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "http://127.0.0.1:8000"
    : "/api/backend");

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorDetail = res.statusText;
    try {
      const data = await res.json();
      errorDetail = data.detail || JSON.stringify(data);
    } catch {
      // Body is not JSON
    }

    const error: ApiError = {
      status: res.status,
      message: `Request failed with status ${res.status}`,
      detail: errorDetail,
      isRateLimit: res.status === 429 || res.status === 503,
      isNetworkError: false,
    };
    throw error;
  }
  return res.json() as Promise<T>;
}

function handleNetworkError(err: unknown): never {
  if (typeof err === "object" && err !== null && "status" in err) {
    throw err as ApiError;
  }
  const error: ApiError = {
    status: 0,
    message: err instanceof Error ? err.message : "Network error",
    detail: "Backend not running. Start it with: uvicorn api.main:app --reload",
    isNetworkError: true,
  };
  throw error;
}

/**
 * Fetch health status and total indexed chunks.
 */
export async function getHealth(): Promise<Health> {
  try {
    const res = await fetch(`${BASE_PREFIX}/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    return await handleResponse<Health>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Fetch enabled laws catalog with chunk counts and sample questions.
 */
export async function getLaws(): Promise<Law[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/laws`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    return await handleResponse<Law[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Post statutory inquiry to the backend RAG pipeline.
 */
export async function ask(request: AskRequest): Promise<AskResponse> {
  try {
    const res = await fetch(`${BASE_PREFIX}/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(request),
    });
    return await handleResponse<AskResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Fetch statutory chunk payload for citation drawers.
 */
export async function getChunk(lawId: string, section: string): Promise<Chunk> {
  try {
    const res = await fetch(`${BASE_PREFIX}/chunks/${encodeURIComponent(lawId)}/${encodeURIComponent(section)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    return await handleResponse<Chunk>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Post document upload or text for structured AI legal summary.
 */
export async function summarizeDocument(
  file?: File | null,
  rawText?: string,
  instructions?: string
): Promise<SummarizeResponse> {
  try {
    const formData = new FormData();
    if (file) {
      formData.append("file", file);
    }
    if (rawText) {
      formData.append("raw_text", rawText);
    }
    if (instructions) {
      formData.append("instructions", instructions);
    }

    const res = await fetch(`${BASE_PREFIX}/summarize`, {
      method: "POST",
      body: formData,
    });
    return await handleResponse<SummarizeResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Post legal drafting request.
 */
export async function draftDocument(request: DraftRequest): Promise<DraftResponse> {
  try {
    const res = await fetch(`${BASE_PREFIX}/draft`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(request),
    });
    return await handleResponse<DraftResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Fetch all currently indexed user documents from the backend Qdrant registry.
 */
export async function getUserDocuments(): Promise<UserDocument[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/documents`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<UserDocument[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Upload and index a user document into Qdrant Vector DB (Chunked + Embedded).
 */
export async function indexUserDocument(file: File): Promise<IndexDocumentResponse> {
  try {
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(`${BASE_PREFIX}/documents/index`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: formData,
    });
    return await handleResponse<IndexDocumentResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Permanently delete a user document and all its chunks from Qdrant Vector DB.
 */
export async function deleteUserDocument(docId: string): Promise<{ status: string; doc_id: string; message: string }> {
  try {
    const res = await fetch(`${BASE_PREFIX}/documents/${encodeURIComponent(docId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return await handleResponse<{ status: string; doc_id: string; message: string }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export interface DocumentChunksResponse {
  status: string;
  doc_id: string;
  chunk_count: number;
  chunks: Chunk[];
}

/**
 * Fetch all chunks for a specific knowledge base document from Qdrant vector store.
 */
export async function getDocumentChunks(docId: string): Promise<DocumentChunksResponse> {
  try {
    const res = await fetch(`${BASE_PREFIX}/documents/${encodeURIComponent(docId)}/chunks`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<DocumentChunksResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

// ================= Per-User Isolated Knowledge Bases =================

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getAccessToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

/**
 * List all knowledge bases for the current authenticated user.
 */
export async function getKnowledgeBases(): Promise<KnowledgeBase[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/knowledge-bases`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<KnowledgeBase[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Create a new named knowledge base (creates dedicated collection in Qdrant).
 */
export async function createKnowledgeBase(displayName: string): Promise<KnowledgeBase> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";

    const res = await fetch(`${BASE_PREFIX}/knowledge-bases`, {
      method: "POST",
      headers,
      body: JSON.stringify({ display_name: displayName }),
    });
    return await handleResponse<KnowledgeBase>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Upload a document directly into a specific knowledge base collection.
 */
export async function uploadDocumentToKnowledgeBase(
  kbId: string,
  file: File
): Promise<{ success: boolean; filename: string; chunk_count: number; knowledge_base: KnowledgeBase }> {
  try {
    const formData = new FormData();
    formData.append("file", file);

    const headers: Record<string, string> = {};
    const token = getAccessToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(`${BASE_PREFIX}/knowledge-bases/${encodeURIComponent(kbId)}/upload`, {
      method: "POST",
      headers,
      body: formData,
    });
    return await handleResponse<{ success: boolean; filename: string; chunk_count: number; knowledge_base: KnowledgeBase }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Inspect all vector chunks stored in a specific knowledge base collection.
 */
export async function getKnowledgeBaseChunks(
  kbId: string
): Promise<{ knowledge_base_id: string; display_name: string; collection_name: string; total_chunks: number; chunks: Chunk[] }> {
  try {
    const res = await fetch(`${BASE_PREFIX}/knowledge-bases/${encodeURIComponent(kbId)}/chunks`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<{ knowledge_base_id: string; display_name: string; collection_name: string; total_chunks: number; chunks: Chunk[] }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Permanently delete a knowledge base and its Qdrant collection.
 */
export async function deleteKnowledgeBase(kbId: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${BASE_PREFIX}/knowledge-bases/${encodeURIComponent(kbId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return await handleResponse<{ success: boolean; message: string }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

// ================= Role Management & Permission Matrix (RBAC) =================

/**
 * List all roles. If activeOnly is true, excludes inactive roles for Permission Matrix tabs.
 */
export async function getRoles(activeOnly: boolean = false): Promise<Role[]> {
  try {
    const query = activeOnly ? "?active_only=true" : "";
    const res = await fetch(`${BASE_PREFIX}/roles${query}`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<Role[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Create a new named role. Automatically seeds all 4 resources in permission matrix.
 */
export async function createRole(name: string, isActive: boolean = true): Promise<Role> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";

    const res = await fetch(`${BASE_PREFIX}/roles`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name, is_active: isActive }),
    });
    return await handleResponse<Role>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Update role name or active/inactive status.
 */
export async function updateRole(
  roleId: string,
  data: { name?: string; is_active?: boolean }
): Promise<Role> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";

    const res = await fetch(`${BASE_PREFIX}/roles/${encodeURIComponent(roleId)}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(data),
    });
    return await handleResponse<Role>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Permanently delete a role (protects super_admin).
 */
export async function deleteRole(roleId: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/${encodeURIComponent(roleId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return await handleResponse<{ success: boolean; message: string }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Get 4-resource permission matrix for a specific role.
 */
export async function getRolePermissions(roleId: string): Promise<RolePermission[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/${encodeURIComponent(roleId)}/permissions`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<RolePermission[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Update full permission matrix for a role.
 */
export async function updateRolePermissions(
  roleId: string,
  permissions: RolePermission[]
): Promise<RolePermission[]> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";

    const res = await fetch(`${BASE_PREFIX}/roles/${encodeURIComponent(roleId)}/permissions`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ permissions }),
    });
    return await handleResponse<RolePermission[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

// ================= RBAC User Role Assignment =================

export interface UserRoleSummary {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at: string;
  updated_at?: string;
}

/**
 * List the current account or the full directory when the session can view role management.
 */
export async function getSystemUsers(): Promise<UserRoleSummary[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/users/list`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<UserRoleSummary[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Assign an RBAC role to a specific user.
 */
export async function assignUserRole(userId: string, role: string): Promise<UserRoleSummary> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";

    const res = await fetch(
      `${BASE_PREFIX}/roles/users/${encodeURIComponent(userId)}/assign-role`,
      {
        method: "PUT",
        headers,
        body: JSON.stringify({ role }),
      }
    );
    return await handleResponse<UserRoleSummary>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

/**
 * Fetch current authenticated user session role summary.
 */
export async function getCurrentSessionRole(): Promise<UserRoleSummary> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/current-session`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<UserRoleSummary>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export interface UserPermissionsResponse {
  role: string;
  is_super_admin: boolean;
  permissions: Record<
    string,
    {
      can_view: boolean;
      can_insert: boolean;
      can_edit: boolean;
      can_delete: boolean;
    }
  >;
}

/**
 * Fetch current user's computed RBAC capabilities across all resources.
 */
export async function getMyPermissions(): Promise<UserPermissionsResponse> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/my-permissions`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<UserPermissionsResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

// ================= Permissions List (Enable / Disable) =================

export interface SystemPermissionItem {
  resource: string;
  is_enabled: boolean;
}

export async function getPermissionsList(): Promise<SystemPermissionItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/roles/permissions-list`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<SystemPermissionItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function updatePermissionItem(
  resource: string,
  isEnabled: boolean
): Promise<SystemPermissionItem> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";
    const res = await fetch(`${BASE_PREFIX}/roles/permissions-list`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ resource, is_enabled: isEnabled }),
    });
    return await handleResponse<SystemPermissionItem>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

// ================= Login Logs Management =================

export interface LoginLogItem {
  id: string;
  user_id: string;
  email: string;
  status: string;
  ip_address?: string;
  user_agent?: string;
  login_time: string;
}

export async function getLoginLogs(): Promise<LoginLogItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/auth/logs`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<LoginLogItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function downloadLoginLogsCsv(): Promise<void> {
  const token = (typeof window !== "undefined")
    ? (localStorage.getItem("legalease_access_token") || localStorage.getItem("legal_assistant_access_token"))
    : null;
  const res = await fetch(`${BASE_PREFIX}/logs/login/export-csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to export logs CSV");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `login_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// ================= User Detail Logs =================

export interface UserDetailLogItem {
  id: string;
  user_id: string;
  email: string;
  field_name: string;
  old_value?: string;
  new_value?: string;
  changed_by: string;
  created_at: string;
}

export async function getUserDetailLogs(): Promise<UserDetailLogItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/logs/user-detail`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<UserDetailLogItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function downloadUserDetailLogsCsv(): Promise<void> {
  const token = (typeof window !== "undefined")
    ? (localStorage.getItem("legalease_access_token") || localStorage.getItem("legal_assistant_access_token"))
    : null;
  const res = await fetch(`${BASE_PREFIX}/logs/user-detail/export-csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to export user detail logs CSV");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `user_detail_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// ================= Knowledge Base Activity Logs =================

export interface KbLogItem {
  id: string;
  kb_id?: string;
  kb_name: string;
  action: string;
  details?: string;
  performed_by: string;
  created_at: string;
}

export async function getKbLogs(): Promise<KbLogItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/logs/knowledge-base`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<KbLogItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function downloadKbLogsCsv(): Promise<void> {
  const token = (typeof window !== "undefined")
    ? (localStorage.getItem("legalease_access_token") || localStorage.getItem("legal_assistant_access_token"))
    : null;
  const res = await fetch(`${BASE_PREFIX}/logs/knowledge-base/export-csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to export knowledge base logs CSV");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `knowledge_base_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// ================= Role Management Activity Logs =================

export interface RoleLogItem {
  id: string;
  role_id?: string;
  role_name: string;
  action: string;
  details?: string;
  performed_by: string;
  created_at: string;
}

export async function getRoleManagementLogs(): Promise<RoleLogItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/logs/role-management`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<RoleLogItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function downloadRoleManagementLogsCsv(): Promise<void> {
  const token = (typeof window !== "undefined")
    ? (localStorage.getItem("legalease_access_token") || localStorage.getItem("legal_assistant_access_token"))
    : null;
  const res = await fetch(`${BASE_PREFIX}/logs/role-management/export-csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to export role management logs CSV");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `role_management_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// ================= Logout API =================

export async function notifyLogoutApi(): Promise<void> {
  try {
    await fetch(`${BASE_PREFIX}/auth/logout`, {
      method: "POST",
      headers: getAuthHeaders(),
    });
  } catch {
    // Ignore offline errors on logout
  }
}

// ================= Revisions & Diff View =================

export interface RevisionItem {
  id: string;
  title: string;
  description?: string;
  author: string;
  target_type: string;
  target_id?: string;
  is_reversed: boolean;
  reversed_at?: string;
  reversed_by?: string;
  created_at: string;
}

export interface DiffLine {
  type: "header" | "range" | "added" | "removed" | "unchanged";
  text: string;
}

export interface RevisionDiffResponse {
  revision_id: string;
  title: string;
  description?: string;
  author: string;
  target_type: string;
  created_at: string;
  is_reversed: boolean;
  reversed_at?: string;
  reversed_by?: string;
  before_state: Record<string, any>;
  after_state: Record<string, any>;
  diff_lines: DiffLine[];
}

export async function getRevisions(): Promise<RevisionItem[]> {
  try {
    const res = await fetch(`${BASE_PREFIX}/revisions`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<RevisionItem[]>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function getRevisionDiff(revisionId: string): Promise<RevisionDiffResponse> {
  try {
    const res = await fetch(`${BASE_PREFIX}/revisions/${encodeURIComponent(revisionId)}/diff`, {
      method: "GET",
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    return await handleResponse<RevisionDiffResponse>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}

export async function reverseRevision(
  revisionId: string
): Promise<{ success: boolean; message: string; revision?: any }> {
  try {
    const headers = getAuthHeaders() as Record<string, string>;
    headers["Content-Type"] = "application/json";
    const res = await fetch(`${BASE_PREFIX}/revisions/${encodeURIComponent(revisionId)}/reverse`, {
      method: "POST",
      headers,
    });
    return await handleResponse<{ success: boolean; message: string; revision?: any }>(res);
  } catch (err) {
    return handleNetworkError(err);
  }
}





