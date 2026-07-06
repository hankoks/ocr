# LensOCR - Antigravity Pipeline

LensOCR is an advanced, AI-driven OCR and Translation tool optimized for webtoons and manga. 

## Phase 2: Authentication & Admin Portal

Phase 2 introduces a fully secure, SQLite-backed authentication system and a dedicated Admin Portal, while meticulously preserving the original core workflows.

### Required Setup

To run LensOCR with the new Phase 2 features:
1. Ensure Node.js and dependencies are installed (`npm install`).
2. Populate the `.env` file with the required variables (see below).
3. Start the dev server: `npm run dev`. The SQLite database (`backend/data/lensocr.db`) will be automatically initialized and migrated.

### Environment Variables

The `.env` file at the root should contain the following:

```env
# AI Pipeline Keys (Original)
XAI_API_KEY=your_xai_key
TORII_API_KEY=your_torii_key
OPENROUTER_API_KEY=your_openrouter_key

# Admin & Authentication (New in Phase 2)
VITE_ENABLE_ADMIN_PANEL=true
```

### Seed Admin

On the very first startup, the database automatically seeds a master administrator account.
- **Email:** `admin@lensocr.com`
- **Password:** `admin123`
*(You should change these credentials or disable them in production).*

### Authentication

Authentication is handled via secure, `HttpOnly`, `SameSite=Strict` cookies to prevent XSS and CSRF attacks. 
- Employees can register via the `/login` portal.
- By default, new registrations are set to `pending` and must be manually approved by an Administrator.
- Non-authenticated users are explicitly blocked from all `/api/projects`, `/api/ocr`, and `/api/translation` endpoints.

### Admin Portal

The Admin Portal is a dedicated management workspace available at `http://localhost:5173/admin` (only accessible to users with the `admin` role).

**Features:**
- **Dashboard:** Real-time metrics and usage statistics.
- **User Management:** Approve, reject, disable, reactivate, or change roles of users. Supports soft-deletion and "Force Logout".
- **Projects Explorer:** Read-only global view of all JSON projects on disk.
- **Audit & Activity Logs:** Immutable ledger of employee actions (OCR runs, translation runs) and administrative actions (role changes, settings changes). Exportable to CSV.
- **System Settings:** Dynamically toggle Maintenance Mode or new user Signups.

#### Feature Flags & Lazy Loading

The entire Admin Portal is gated behind the `VITE_ENABLE_ADMIN_PANEL=true` feature flag.
If this flag is `false`, the Admin Portal routes return 404, and the API endpoints lock down.
On the frontend, Wouter and `React.lazy()` are used to dynamically chunk the Admin UI (`AdminApp.jsx`), ensuring that regular employees never download admin-specific JavaScript bundles.

---

## Final Project Tree (Admin Modules)

```text
src/admin/
├── adminApi.js
├── AdminApp.jsx
├── components/
│   ├── AdminHeader.jsx
│   └── AdminSidebar.jsx
└── pages/
    ├── ActivityPage.jsx
    ├── AuditLogsPage.jsx
    ├── DashboardPage.jsx
    ├── ProjectsPage.jsx
    ├── SettingsPage.jsx
    ├── UserProfilePage.jsx
    └── UsersPage.jsx

backend/
├── routes/
│   ├── adminRoutes.js
│   └── authRoutes.js
├── services/
│   └── adminSettings.js
└── database.js (Updated with Auth Schema)
```

## Database Migration Summary

Phase 2 safely evolved the `lensocr.db` SQLite database using `ALTER TABLE` statements:
- **`users`**: Added `deletedAt` and `deletedBy` for soft-deletion constraints.
- **`sessions`**: Added `deletedAt` to invalidate active sessions instantly.
- **`system_settings`**: New atomic key-value table mapped to an in-memory application cache.
- **`audit_logs`**: Populated by the new Express `trackActivity` middleware without modifying existing legacy AI endpoints.

## Phase 3 Readiness Report

Phase 2 successfully laid the architectural foundation without disrupting any existing pipelines. 

**Ready for Phase 3:**
1. **Analytics Visualization:** The backend natively aggregates usage statistics. The frontend dashboard is primed for dropping in charting libraries (e.g., `Recharts`) into the `DashboardPage` widgets.
2. **Advanced Access Controls:** The unified role-based middleware (`requireAdmin`) can easily be expanded to support custom RBAC profiles in Phase 3.
3. **Database Optimization:** Currently, projects are counted via `fs.readdirSync`. In Phase 3, this can be safely migrated to SQLite indexing if project volume exceeds 10,000+.
