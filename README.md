# Hisab Bondhu (হিসাব বন্ধু)

Full-stack bilingual (**English & বাংলা**) Personal Accounting, Small-Business Accounting, Business Management, Social Networking, and Owner Super Admin Governance Platform.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@custom-variant dark`), `i18next` (`react-i18next`), `vite-plugin-pwa`, `jspdf` + `jspdf-autotable`, `xlsx` (SheetJS).
- **Backend**: Node.js + Express (`server.ts`) with modular API routers (`core`, `accounting`, `social`, `admin`), sliding-window rate limiting, and `multer` media uploads.
- **Database**: PostgreSQL (Google Cloud SQL Developer Edition) managed with Drizzle ORM (`src/db/schema.ts`, `src/db/drizzle.config.ts`).
- **Authentication & RBAC**: Firebase Authentication (Google Sign-In via ID token verified server-side with `firebase-admin`) + PostgreSQL Role-Based Access Control, Global Feature Toggles, Individual User Feature Overrides, and Immutable Audit Logs.

## Free Tier vs. Paid Service Breakdown

| Component | Free / Open-Source Solution | When Paid Tiers Apply |
| :--- | :--- | :--- |
| **Database** | Cloud SQL Developer Edition (scale-to-zero free tier) / PostgreSQL | High continuous storage or dedicated HA instances |
| **Authentication** | Firebase Auth (Google Sign-In free tier) | >50k monthly active users on advanced identity features |
| **Web Hosting & PWA** | AI Studio / Cloud Run / Vercel Hobby | Custom high-bandwidth enterprise workloads |
| **Media & Video** | Server `/uploads` local disk (up to 25MB/file) | Dedicated object storage + transcoding (Cloudflare R2, Mux, or Cloud Storage) as video traffic scales |
| **Mobile Apps** | Capacitor (open-source) wrapping the Vite `dist/` bundle | Apple Developer Program ($99/yr) & Google Play Console ($25 one-time) store publishing fees |

## Feature & Permission System

Access to every protected feature requires **both**:
1. **Global Feature Toggle** (`global_feature_settings.enabled === true`)
2. **Individual User Feature Toggle** (`user_feature_settings.enabled !== false`) and **Role/User Permission**.

When any feature is turned OFF:
- The UI hides/disables that module and blocks direct URL navigation (`/?view=...`).
- Backend middleware (`requireFeature`) rejects API requests with HTTP `403`.
- Existing user data is **never deleted** and immediately returns when re-enabled.
- Administrators cannot view private user accounting transactions, balances, or passwords.

## Beginner Setup Guide (Windows)

1. **Install Node.js 22 LTS** from nodejs.org and verify in PowerShell:
   ```powershell
   node -v
   npm -v
   ```
2. **Install dependencies**:
   ```powershell
   npm install
   ```
3. **Configure environment variables**:
   - Ensure `firebase-applet-config.json` is present in the project root.
   - Set `OWNER_EMAIL` (e.g. your Google email) and Cloud SQL runtime variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
4. **Push PostgreSQL schema**:
   ```powershell
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
5. **Start the full-stack server** (port `3000`):
   ```powershell
   npm run dev
   ```
6. **Build for production**:
   ```powershell
   npm run build
   npm start
   ```

## Android & iOS Packaging (Capacitor)

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Hisab Bondhu" "com.hisabbondhu.app" --web-dir=dist
npm run build
npx cap add android
npx cap add ios
npx cap sync
```
