# Admin Log Management & Revision System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the multi-category Log Management system (login/logout logs, user detail changing logs, knowledge base activity logs, role management activity logs) and the Revision rollback system with interactive Diff View as shown in the Eraser.io wireframes.

**Architecture:** 
1. Backend SQLite + Supabase persistent audit trail logging in `core/user_db.py`, `core/logs_db.py`, and `core/revisions_db.py`.
2. Clean FastAPI REST endpoints for all 4 log types, CSV export, revision history, diff generation, and rollback execution.
3. Next.js 14 App Router UI matching the wireframes with stacked/tabbed log viewers and a dedicated Revision view with visual Diff comparison modal.

**Tech Stack:** Python 3.10+, FastAPI, SQLite/Supabase PostgREST, Next.js 14, Tailwind CSS, Lucide Icons, pytest.

---

### Task 1: Multi-Category Log Persistence & Backend APIs

**Files:**
- Create: `core/logs_db.py`
- Modify: `core/user_db.py`
- Create: `api/logs.py`
- Modify: `api/main.py`
- Modify: `api/auth.py`
- Create: `tests/test_logs_management.py`

**Interfaces:**
- `log_user_detail_change(user_id: str, email: str, field_name: str, old_val: str, new_val: str, changed_by: str) -> dict`
- `log_kb_activity(kb_name: str, action: str, details: str, performed_by: str) -> dict`
- `log_role_activity(role_name: str, action: str, details: str, performed_by: str) -> dict`
- `get_user_detail_logs(limit: int) -> list[dict]`
- `get_kb_logs(limit: int) -> list[dict]`
- `get_role_activity_logs(limit: int) -> list[dict]`
- `export_csv(category: str) -> str`

- [x] **Step 1: Write failing tests in `tests/test_logs_management.py`**
- [x] **Step 2: Implement `core/logs_db.py` with tables `user_detail_logs`, `knowledge_base_logs`, and `role_management_logs`**
- [x] **Step 3: Implement `api/logs.py` with endpoints and CSV exports**
- [x] **Step 4: Hook log calls into `api/auth.py`, `api/roles.py`, `api/knowledge_bases.py`, and register router in `api/main.py`**
- [x] **Step 5: Run tests to verify all pass**

---

### Task 2: Revision Tracking & Diff Engine Backend

**Files:**
- Create: `core/revisions_db.py`
- Create: `api/revisions.py`
- Modify: `api/main.py`
- Create: `tests/test_revisions.py`

**Interfaces:**
- `create_revision(rev_id: str, title: str, author: str, target_type: str, target_id: str, before_state: dict, after_state: dict) -> dict`
- `get_all_revisions() -> list[dict]`
- `get_revision_diff(rev_id: str) -> dict`
- `reverse_revision(rev_id: str, reversed_by: str) -> dict`

- [x] **Step 1: Write failing tests in `tests/test_revisions.py`**
- [x] **Step 2: Implement `core/revisions_db.py` with schema and seed revisions (RV-02, RV-01)**
- [x] **Step 3: Implement `api/revisions.py` with `/revisions`, `/revisions/{id}/diff`, and `/revisions/{id}/reverse`**
- [x] **Step 4: Register revisions router in `api/main.py`**
- [x] **Step 5: Run tests to verify all pass**

---

### Task 3: Frontend API Client Layer

**Files:**
- Modify: `web/lib/api.ts`

**Interfaces:**
- `getUserDetailLogs()`, `downloadUserDetailLogsCsv()`
- `getKbLogs()`, `downloadKbLogsCsv()`
- `getRoleManagementLogs()`, `downloadRoleManagementLogsCsv()`
- `logoutUser()`
- `getRevisions()`, `getRevisionDiff(revId)`, `reverseRevision(revId)`

- [x] **Step 1: Add types for `UserDetailLogItem`, `KbLogItem`, `RoleLogItem`, `RevisionItem`, `RevisionDiff`**
- [x] **Step 2: Implement and export API client functions with auth headers**

---

### Task 4: Frontend Log Management View

**Files:**
- Modify: `web/components/admin/LogManagementView.tsx`

- [x] **Step 1: Update `LogManagementView.tsx` with 4 log categories (login logs, user detail logs, knowledge base logs, role management logs)**
- [x] **Step 2: Add individual Export CSV buttons, search filters, and table layouts matching the wireframes**

---

### Task 5: Frontend Revision View & Diff View Modal

**Files:**
- Create: `web/components/admin/DiffViewModal.tsx`
- Create: `web/components/admin/RevisionView.tsx`
- Modify: `web/app/admin/page.tsx`

- [x] **Step 1: Create `DiffViewModal.tsx` displaying unified/split visual diffs with before/after state comparison**
- [x] **Step 2: Create `RevisionView.tsx` showing RV-02, RV-01 cards with `[reverse]` button and diff view link**
- [x] **Step 3: Add `Revision` tab to sidebar and route in `web/app/admin/page.tsx`**

---

### Task 6: Full Verification & Automated Tests

**Files:**
- Run: `pytest`
- Run: `npm run build` in `web/`

- [x] **Step 1: Run full pytest suite ensuring zero regressions**
- [x] **Step 2: Run `npm run build` in `web/` ensuring 0 TypeScript and build errors**
