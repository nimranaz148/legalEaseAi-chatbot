# Progress Tracker

Update this file after every completed task. Anyone reading it should immediately know what is done, what is in progress, and what is next.

---

## Current Status

**Phase:** Phase 13 — RAG Quality & Deployment Readiness (Completed)
**Last completed:** Task 58 — Deployment readiness (Docker/compose, pinned deps); Tasks 55–57 grounding, index repair, multilingual evals in CI.
**In progress:** None.
**Next:** Optional polish (httpOnly-cookie sessions, Playwright e2e, split admin/page.tsx, section-2 clause-level chunking), then hosting for the portfolio.
**Blockers:** None in code.

---

## Phase 0 — Foundation: Project skeleton, `laws.yaml`, Pydantic schemas, config validation, requirements.

- [x] 00 Architecture Decision Record + sign-off
- [x] 01 Repo scaffold
- [x] 02 CI/CD + verification
- [x] 03 Database foundation
- [x] 04 Authentication & authorization (Single-user public prototype mode confirmed)
- [x] 05 API conventions + contract
- [x] 06 UI foundation
- [x] 07 Agent service skeleton
- [x] 08 Vertical slice (Phase 0 Exit Gate verified via `python ingest.py list`)

## Phase 1 — Ingestion, Extraction, Cleaning, Section Chunking, Qdrant Indexing, QA pipeline, FastAPI API, Streamlit UI for Contract Act 1872.

- [x] 09 Legal Inquiry Chat Interface
- [x] 10 Statutory Citation Detail Drawer
- [x] 11 Pipeline Debug Inspector Panel
- [x] 12 Ingestion CLI Console Monitor
- [x] 13 Corpus & Retrieval Analytics Dashboard dashboard
- [x] 14 Integration: Google Gemini API
- [x] 15 Integration: Local Qdrant Engine

## Phase 2 — Multi-law abstraction proof: Index Pakistan Penal Code (PPC 1860) with zero changes in `core/`, `api/`, `ui/`.

- [x] 16 Multi-law proof — Ingest PPC 1860 via laws.yaml and verify zero hardcoded laws

## Phase 3 — Evaluation suite (`evals/`), benchmark metrics (Hit@5 >= 85%), demo video recordings, README documentation polish.

- [x] 17 Benchmark evaluation suite — run evals and polish demo recordings

## Phase 4 — Next.js Frontend Replacement: Modern App Router frontend in `web/`, preserving `ui/` in `ui_legacy/`.

- [x] 18 Next.js UI Replacement — Scaffold, Proxy rewrites, Disclaimer Banner, Dynamic Sidebar, RTL Urdu font, Expandable Citation Cards, Error states, Debug Inspector, Corpus/Analytics tab, ui -> ui_legacy.

## Phase 5 — Lexis+ AI Redesign & Document Intelligence: 4 Action Cards (Ask, Draft, Summarise, Upload), PDF Summarizer, Legal Drafter.

- [x] 19 Lexis+ AI UI Overhaul — Left Navigation Dock, Hero Task Cards, Floating Search Pill with Statute Selector, PDF Upload & Legal Document Summarizer (`POST /summarize`), Legal Drafter (`POST /draft`).

## Phase 6 — Mios.AI UI Transformation & Playwright MCP Integration (Orely Dribbble Design)

- [x] 20 Playwright MCP server configured in `mcp_config.json`.
- [x] 21 Mios.AI 3-Column Chat Workspace with `#D4FF58` Neon Lime bubbles, Panda tickets, audio scrubber bar (`MiosWorkspace.tsx`).
- [x] 22 Mios.AI Editorial Metrics Section with 3D stacked glass cards (`24/7`, `12ms`, `10x`) (`MiosMetrics.tsx`).
- [x] 23 Mios.AI Bento Grid Section with Workflow Automation flowchart & Analytics resolution window (`MiosBentoGrid.tsx`).

## Phase 7 — User Document Vector RAG & 429 Quota Resilience

- [x] 24 Custom Document Indexing & Deletion (`POST /documents/index`, `DELETE /documents/{doc_id}`).
- [x] 25 429 Quota & Rate Limit Protection: Dynamic Gemini retry-after backoff, batch size optimization (40), deterministic fallback embeddings, and 25-page / 60-chunk guardrails for ad-hoc browser uploads.
- [x] 24 Legal Document PDF & Text Summarizer and Drafter studio integrated.
- [x] 25 Zero hardcoded laws verified; full test suite passing (21/21).
- [x] 26 Route Separation: Dedicated high-impact Landing Page (`/`) with glowing CTA button leading to dedicated Legal Chat Workspace (`/chat`) and Document Studio (`/tools`).
- [x] 27 Voice Input (Speech-to-Text): Web Speech API integration in `MiosWorkspace.tsx` supporting real-time voice queries in English and Urdu/Roman Urdu with live transcription and pulsing microphone indicators.
- [x] 28 Clean Empty State & Clickable Prompt Chips: Removed hardcoded dummy Salam conversation; added 6 interactive prompt suggestion cards and a quick chips bar above the input for 1-click legal inquiries.
- [x] 29 Direct RAG Execution & CORS Fix: Integrated atomic `handleExecuteInquiry` inside `MiosWorkspace.tsx` ensuring answers immediately append to active matter; added `CORSMiddleware` to `api/main.py`.
- [x] 30 Multimodal Image Document OCR: Added Gemini Vision OCR support in `POST /summarize` and `SummarizeView.tsx` allowing users to upload scanned documents and images (PNG, JPG, JPEG, WEBP, scanned PDFs) for automatic transcription and legal breakdown.
- [x] 31 Custom Document RAG & Vector Deletion: Full Upload ➔ Chunk ➔ Gemini 768-dim Embedding ➔ Qdrant Vector DB ➔ RAG Chat with Verbatim Citations ➔ Permanent Deletion on demand (`POST /documents/index`, `GET /documents`, `DELETE /documents/{doc_id}`). Added "My Documents (DB)" modal in `MiosWorkspace.tsx` and "Index into RAG DB" action in `SummarizeView.tsx`.
- [x] 32 Platform Rebranding to "LegalEase": Updated global branding across floating navbar, browser title metadata, landing page, footer, chat assistant badges, and FastAPI title.

## Phase 8 — Role-Based Access Control (RBAC) & Eraser Wireframe Alignment

- [x] 33 Dynamic Chat User Profile: Bound workspace chat identity (`client`, `clientEmail`) dynamically to logged-in user profile (`getLocalProfile()`), replacing hardcoded "Adv. Farhan".
- [x] 34 RBAC Schema & Persistence: Created `roles` and `role_permissions` in Supabase PostgreSQL and SQLite fallback (`data/users.db`) via `core/rbac_db.py`.
- [x] 35 Default Roles & Permissions Matrix: Seeded super_admin (all 16 enabled), admin (knowledge-base CRUD, role/matrix view-only), and user (user_detail CRUD, knowledge-base view-only, no role/matrix access). New signups default to user.
- [x] 36 Role Management View (`View Role`): Created `RoleManagementView.tsx` with dynamic table (`role`, `active/inactive`, `created_at`, `updated_at`, `actions`), `[+]` role creator modal, inline edit mode with `[update]` button, and `super_admin` deletion safeguard.
- [x] 37 Permission Matrix View (`Permissions`): Created `PermissionMatrixView.tsx` with top active roles selector tabs (strictly excluding inactive roles), 2D grid matrix (4 resources x 4 action checkboxes), and batch save.
- [x] 38 Admin Navigation Structure: Reordered admin sidebar to: 1. User Details, 2. Knowledge Base, 3. Role Management, 4. Permission Matrix.
- [x] 39 Automated Test Coverage: Added `tests/test_rbac.py` verifying role CRUD, active_only matrix filter, super_admin protection, matrix updates, and signup default role (5/5 passing).
- [x] 40 RBAC Feature Alignment: Standard users have user_detail CRUD for their own account and knowledge-base view-only access; admin is read-only for role management and permission matrix; super_admin retains full access. Legacy document operations require matching backend permissions. All 47 tests passing; Next.js web build verified.

## Phase 9 — Advanced Admin Controls & Security (Eraser Wireframe Extensions)

- [x] 41 Permissions List View: Wireframe-matched table with the 4 core resources (`user detail`, `Knowledge base`, `Role Management`, `permission Matrix`), `Enable` / `Disable` toggle columns with green square active indicators (`PermissionsListView.tsx`), and persistent REST API endpoints (`GET /roles/permissions-list`, `PUT /roles/permissions-list`).
- [x] 42 Mandatory 2FA on Login (Option 1): RFC 6238 TOTP security engine with zero external dependencies (`core/security.py`), SQLite & Supabase 2FA credential persistence (`core/user_db.py`), dual-state authentication UI (2FA Setup with QR code/secret key/quick autofill & 2FA Verify with 6-digit PIN input), and `POST /auth/2fa/verify` endpoint.
- [x] 43 Login Logs & CSV Export: Automated login auditing logging User ID, timestamp, email, status (SUCCESS/FAILED_PASSWORD/2FA_REQUIRED/SUCCESS_2FA), IP address, and client user-agent (`core/user_db.py`). Wireframe-matched admin viewer (`LogManagementView.tsx`) with search/status filters, real-time live data, and single-click CSV export (`GET /auth/logs/export-csv`).
- [x] 44 Full Verification: 50/50 tests passing in pytest suite; Next.js production build passing with 0 errors.

## Phase 10 — Multi-Category Activity Logs & System Revisions (Eraser Wireframe Specs)

- [x] 45 Multi-Category Log Persistence & REST Endpoints: Created `core/logs_db.py` and `api/logs.py` supporting all 4 audit log categories:
  1. `login logs` (tracking login / logout events, timestamps, IP, device)
  2. `user detail logs` (tracking user profile field changes, old ➔ new values, actor)
  3. `Knowledge base logs` (tracking vault creation, document indexing, deletion)
  4. `Role Management logs` (tracking role CRUD, matrix adjustments, resource toggles)
  Each with dedicated CSV export endpoints (`/logs/{category}/export-csv`).
- [x] 46 Revision Tracking & Diff View Engine: Created `core/revisions_db.py` and `api/revisions.py` with seed revisions `RV-02 (24-11-2026)` and `RV-01 (23-11-2026)` matching Eraser wireframe; line-by-line unified diff computation (`GET /revisions/{id}/diff`); and atomic rollback engine (`POST /revisions/{id}/reverse`).
- [x] 47 Modernized Admin Frontend:
  1. Rebuilt `LogManagementView.tsx` with all 4 log categories, individual `Export csv` buttons, and sub-tab / stacked view modes matching the wireframe.
  2. Created `RevisionView.tsx` and `DiffViewModal.tsx` rendering `RV-02`, `RV-01`, `[reverse]` button, and interactive `— diff view` comparison.
  3. Updated `web/app/admin/page.tsx` sidebar navigation to include `Revision` directly below `Log management`.
- [x] 48 Full Verification: 59/59 pytest tests passing; zero hardcoded laws; Next.js 14 production build completed with 0 errors.
- [x] 49 Test Isolation Fix & Full Suite Confirmation: `tests/test_rbac.py` autouse fixture no longer re-installs the `get_current_user_flexible` super_admin override on teardown (it was leaking into `test_test_user_wireframe.py`); full pytest suite confirmed **62/62 passing**.

## Phase 11 — Production Readiness & Security Hardening (Senior Audit 2026-12-10)

- [x] 50 Build fix: removed orphaned code in `UserManagementView.tsx` (10 TS errors) and 2 ESLint errors in `MiosWorkspace.tsx`; `npm run build` passes (earlier "build verified" claims were incorrect).
- [x] 51 Security hardening: no OTP leak on login, `DEMO_MODE` gates demo account + test_user 2FA bypass, no hardcoded JWT secret, CORS allow-list, per-IP rate limit on public LLM endpoints; 4 regression tests.
- [x] 52 Verification harness: fixed lane detection, api lane (ruff + pytest), new web lane (tsc, lint, build), CI workflows aligned, missing Python deps added, ESLint configured, runtime DB gitignored.

## Phase 12 — Critical Security Fixes (Senior Audit 2026-12-27)

- [x] 53 Critical fixes: (1) 2FA temp token no longer carries an enrolled user's TOTP secret, verify ignores token secrets once enrolled, TOTP window ±1; (2) audit logs + revisions require an admin role, reverse requires super_admin/role_management edit; (3) password + 2FA brute-force lockout (5 failures / 15 min, HTTP 429); (4) uploaded documents scoped to their owner in /ask, /laws, /chunks, /documents (admins manage all); (5) no silent hash-embedding fallback on Gemini 429. 20 regression tests in `tests/test_critical_security.py`.
- [x] 54 High-priority fixes: (6) revisions recorded for real permission-matrix / resource-toggle changes and reverse re-applies the before-state (sample RV-01/RV-02 only in DEMO_MODE); (7/8) client IP from X-Forwarded-For only via TRUSTED_PROXIES (rate limit + audit logs); (9) DATABASE_BACKEND (auto/sqlite/supabase) — Supabase errors → 503, no SQLite fallback; (10) MAX_UPLOAD_MB (413); (11) client-safe errors, details logged server-side; (12) refresh tokens stored as SHA-256, revoked on logout; (13) `new_user` alias only in DEMO_MODE. 15 regression tests in `tests/test_high_priority_fixes.py`.

## Phase 13 — RAG Quality & Deployment Readiness (2026-12-27)

- [x] 55 Answer-text grounding (`core/validate.ground_answer_text`) + prompt-injection fencing (`core/prompt_safety.py`) for context blocks, question and uploaded documents.
- [x] 56 Index repair: Contract Act sections 2–74 were indexed with hash-fallback vectors and 46 stale mislabelled chunks (wrong section numbers in citations). Rebuilt both statutes; `ingest.py` embedding cache now hash-validated per chunk, stale points removed on re-index, `upsert_chunks` refuses misaligned vectors, indexing refuses to run without a Gemini key.
- [x] 57 Evals: 106 multilingual questions (was 25); offline CI benchmark `tests/test_retrieval_eval.py` (Hit@5 / Hit@1 / MRR floors) on fixtures from `scripts/build_eval_fixtures.py`. Fixed short Roman Urdu queries never being translated (PPC Hit@1 88.9% → 96.3%).
- [x] 58 Deployment readiness: Dockerfile (API), web/Dockerfile (Next standalone), docker-compose.yml (qdrant + api + web + `ingest` setup profile), `ingest.py run-all`, pinned requirements.txt + requirements-dev.txt, CI docker workflow, /health 503, explicit QDRANT_URL never falls back to local disk, CIDR TRUSTED_PROXIES.

## Needs a human

- Set `JWT_SECRET` (long random string) in `.env`, and add `JWT_SECRET=`, `CORS_ORIGINS=`, `DEMO_MODE=`, `PUBLIC_LLM_RATE_LIMIT_PER_MINUTE=` to `.env.example` (agent is denied access to env files).
- Decide whether local demos need `DEMO_MODE=true` (seeded `new_user/new_user1234`, test_user skips 2FA). Existing `data/users.db` already contains `new_user`; delete that row if it should not exist.
- Legacy uploaded documents in `data/user_documents.json` have no `owner_id`: after Task 53 only admins can see/delete them and nobody's /ask searches them. Re-upload them as the intended owner, or add `owner_id` to each record.
- Add the new settings to `.env.example` (agent cannot edit env files): `DATABASE_BACKEND=auto`, `TRUSTED_PROXIES=127.0.0.1,::1`, `MAX_UPLOAD_MB=20`, `LOGIN_MAX_FAILED_ATTEMPTS=5`, `LOGIN_LOCKOUT_MINUTES=15`.
- DATABASE_BACKEND decision: with SUPABASE_URL + SUPABASE_SECRET_KEY set, `auto` now uses Supabase only (errors → 503). If the Supabase tables are not migrated yet, set `DATABASE_BACKEND=sqlite` or run `data/migrations/*.sql` first.
- Everyone must log in again once: refresh tokens are now stored hashed, so existing stored plaintext tokens no longer match.
- `.env` has QDRANT_URL set but Docker was not running, so the app had been silently using local-disk Qdrant (`qdrant_data/`). It now fails loudly instead. Either start Docker Desktop and run `python ingest.py run-all` (embedding cache is valid, so no Gemini calls) to repair the server copy, or remove QDRANT_URL from `.env` to keep using local disk.
- The Docker images were not built locally (Docker daemon not running); `.github/workflows/docker.yml` builds them in CI. Confirm the Qdrant image tag (`QDRANT_IMAGE`, default `qdrant/qdrant:v1.20.0`) exists when you first run compose.
- Login lockout state is in-process memory: with more than one API worker/host it needs a shared store (e.g. Redis).
- Remote Supabase production migration approval when deploying live to cloud environment (local SQLite fallback and local schema fully verified).

---

## History

Finished work, decisions and rulings are appended to `context/progress-log.md` (append-only). Keep this file short: update the status block and tick the checklist, nothing else.
