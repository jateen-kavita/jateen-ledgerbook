# Jateen's Ledgerbook — Functional & Technical Documentation

| Field | Details |
| :--- | :--- |
| **Repository** | `jateen-kavita/jateen-ledgerbook` (Private, `main` branch) |
| **Version** | `1.0.0` |
| **Platforms** | iPhone-first (iOS / Android via Expo) & Web SPA |
| **Primary Stack** | TypeScript (99.4%), Expo SDK 58, Netlify Functions, Neon Postgres |
| **Currency & Timezone** | INR (integer paise), `Asia/Kolkata` |
| **Document Date** | December 10, 2026 |

---

## Part 1: Functional Documentation

### 1.1 Product Overview & Purpose
**Jateen's Ledgerbook** (`jateen-ledgerbook`) is a private, single-user, iPhone-first Indian Rupee (INR) financial ledger built with Expo SDK 58, Expo Router, and TypeScript. It pairs a native mobile and web interface with a serverless API on Netlify Functions and cloud PostgreSQL persistence on Neon Postgres. The application focuses on exact integer-paise accounting, rapid transaction entry, credit card utilization tracking, and device-level privacy protection.

### 1.2 Target User & Operating Modes
- **Single-User Private Mode:** Provisioned for one private account (`LEDGERBOOK_USERNAME` and `LEDGERBOOK_PASSWORD`) with cloud persistence, rotating session tokens, and local device lock protection.
- **Local Sample / Preview Mode:** Supports an *Open sample ledger* workflow during local LAN and Expo Go previews backed by an embedded local PostgreSQL instance (`PGlite`), enabling full UI testing without touching production data.

### 1.3 Core Functional Capabilities
- **INR & Paise Precision:** Stores all monetary values as integer paise (up to `maxPaise = 99999999999`) and formats amounts using `en-IN` conventions (`Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`) with Indian digit grouping (`groupAmountInput`).
- **Multi-Account Management:** Supports creating, editing, and archiving accounts with custom names, suffixes, opening balances, opening dates, and a configurable default account (`default_id`).
- **Five Entry Kinds:** Records `debit`, `credit`, `transfer`, `refund`, and `settlement` transactions with amount, date, source/destination accounts, category, payment method, merchant, note (up to 500 characters), unique reference code, and optional `refund_id` linkage.
- **Tactile Entry & Receipts:** Uses a `SlideToSave` gesture inside `EntryEditor` for deliberate saves and provides a dedicated `Receipt` view with bundled rupee artwork.
- **Credit Card Utilization:** Tracks credit limit, consumed baseline, billing day, and live net card activity on payment methods of kind `card`.
- **Custom Categories & Methods:** Allows creating, editing, archiving, and custom-ordering categories (with color tags and kind constraints) and payment methods.
- **Reporting & CSV Export:** Computes real-time income, gross spending, refunds, net spending, net balance, and per-category net spend; supports 50-row cursor pagination and streaming CSV exports.
- **Privacy, Lock & Recovery:** Offers theme selection, balance masking (`mask`), auto-relock timing (`relock`), Face ID on native builds (`biometry`), screen-capture protection (`privacy`), background privacy cover (`LedgerCovered`), one-time recovery codes, and *Forgot PIN?* recovery.

### 1.4 Navigation & User Flows
The root navigation shell (`src/App.tsx`) presents four primary tabs alongside modal overlays:

| Surface | Module | Primary User Workflow |
| :--- | :--- | :--- |
| **Home Tab** | `Dashboard` | High-level INR summary, net spending, and account overview. |
| **Accounts Tab** | `Accounts` | Account list, opening and live balances, account creation/editing. |
| **Transactions Tab** | `Transactions` | Paginated ledger feed (50 per page), filters, and entry inspection. |
| **Settings Tab** | `Settings` | Default account, category/method ordering, card limits, lock preferences, password change, and recovery codes. |
| **Overlays** | `EntryEditor`, `Receipt`, `Auth`, Export | Slide-to-save entry creation/editing, receipt view, sign-in/PIN/recovery screens, and CSV export. |

The session controller (`src/session.ts`) transitions users through explicit lifecycle stages: `initial` → `sign-in` / `setup` / `lock` / `active`.

### 1.5 Core Functional Business Rules
Shared domain rules in `shared/ledger.ts` and server invariants in `server/handler.ts` guarantee accounting consistency across client and backend:
- **Account Balance & Pre-Opening Review:** `accountBalance` starts from `account.opening` and adds credits, refunds, and incoming transfers while subtracting debits, outgoing transfers, and settlements. Entries dated before `account.opened` are excluded from the balance and flagged for review.
- **Credit Card Settlement Splitting:** In `transactionRows`, a `settlement` tied to a credit card payment method expands into two display rows—a `bank` debit side and a `card` credit side (marked with `repaymentSide`)—while edits and deletions remain atomic on the underlying single record.
- **Live Card Utilization:** `cardActivity` calculates `debit - refund - settlement` across non-deleted entries, and `cardConsumed` evaluates `Math.max(0, consumed + activity - activityAtSave)` against the card's `limit` and `billingDay`.
- **Summary Aggregation:** `summarize` computes `income`, `gross`, `refunds`, net `spending` (`gross - refunds`), `net`, and per-category net spend.
- **Refund Integrity & Soft Deletion:** Deleting an entry sets `deleted = now()` rather than removing the row. The API blocks deleting any entry referenced by a non-deleted refund.

---

## Part 2: Technical Documentation

### 2.1 System Architecture Overview
The codebase follows a monorepo-style TypeScript architecture where `shared/ledger.ts` provides identical accounting calculations to both the Expo client and the serverless backend. In production, Netlify serves the static web bundle from `dist/` and routes all `/v1/*` API calls to a single esbuild-bundled Netlify Function connected to Neon Postgres. For local previews and automated tests, the server swaps Neon for an embedded `PGlite` instance.

```mermaid
flowchart LR
  Client["Expo Client (iOS / Web)\nExpo SDK 58 + Router\nSecureStore, PIN, Face ID"] --> API["Serverless API (/v1/*)\nNetlify Functions (esbuild)\nserver/handler.ts (Node 24)"]
  API --> DB["PostgreSQL Storage\nProd/Stage: Neon Postgres\nLocal/Test: PGlite"]
  Client -.-> Shared["Shared Domain Layer (shared/ledger.ts)\nPaise math, en-IN format, balances, card utilization"]
  API -.-> Shared
```

### 2.2 Technology Stack & Key Dependencies

| Layer | Technologies & Versions (`package.json`) |
| :--- | :--- |
| **Runtime & Language** | Node 24, TypeScript `~6.0.3`, `tsx ^4.20.0`, ESM (`"type": "module"`) |
| **Mobile & Web UI** | Expo `~58.1.1`, Expo Router `~58.0.34`, React `19.3.0`, React Native `0.88.1`, `react-native-web ~0.21.4` |
| **Visual & Native UI** | `lucide-react-native ^0.577.0`, `expo-glass-effect`, `expo-blur`, `expo-linear-gradient`, `react-native-svg`, `react-native-view-shot`, `@react-native-community/datetimepicker` |
| **Bundled Fonts** | `@expo-google-fonts/geist`, `@expo-google-fonts/geist-mono`, `@expo-google-fonts/space-grotesk` |
| **Security & Device** | `expo-secure-store`, `expo-local-authentication`, `expo-crypto`, `expo-screen-capture`, `expo-haptics`, `expo-file-system`, `expo-sharing` |
| **Database Drivers** | `@neondatabase/serverless ^1.0.2` (cloud Postgres), `@electric-sql/pglite ^0.3.14` (local preview/tests) |
| **Hosting & CI/CD** | Netlify (Web SPA + Functions via `esbuild`), EAS Build (iOS preview), GitHub Actions (`xcode-27`) |

### 2.3 Repository & Directory Structure

```text
jateen-ledgerbook/
├── .github/workflows/ledgerbook-iphone.yml   # Manual iOS prebuild workflow (xcode-27, Node 24)
├── app/                                      # Expo Router entry points (_layout.tsx, index.tsx)
├── assets/                                   # app-icon.png, receipt-banner.png, rupee.png
├── migrations/                               # 001_initial.sql, 002_card_tracking.sql, 003_card_activity.sql
├── netlify/functions/ledger.mts              # Serverless adapter routing /v1/* to server/handler.ts
├── public/                                   # index.html, manifest.webmanifest, 192px & 512px icons
├── server/                                   # handler.ts, security.ts, db.ts, local-db.ts, records.ts,
│                                             # provision.ts, preview.ts, iphone-preview.ts
├── shared/ledger.ts                          # Shared INR/paise accounting & card utilization logic
├── src/                                      # App.tsx, Auth.tsx, Dashboard.tsx, EntryEditor.tsx,
│                                             # LedgerScreens.tsx, Receipt.tsx, Settings.tsx,
│                                             # SlideToSave.tsx, client.ts, session.ts, ui.tsx
├── tests/ledger.test.ts                      # Node test runner suite
└── app.json, eas.json, netlify.toml, package.json, tsconfig.json, .env.example, README.md
```

### 2.4 Database Schema & Migrations
1. **`001_initial.sql`:** Creates all 9 core tables, primary/foreign keys, `CHECK` constraints, and `sessions_owner_idx`.
2. **`002_card_tracking.sql`:** Adds a `card jsonb` column on `methods` for credit limit, consumed baseline, billing day, and saved activity snapshot.
3. **`003_card_activity.sql`:** Backfills `card.activityAtSave` for methods where `kind = 'card'` using historical net activity (`SUM(debit) - SUM(refund + settlement)` on non-deleted entries).

| Table | Primary Key | Key Columns & Role |
| :--- | :--- | :--- |
| `users` | `id (uuid)` | `username (UNIQUE)`, `password_hash`, `active`, `default_id`, `reporting_timezone` (default `Asia/Kolkata`). |
| `sessions` | `id (uuid)` | `owner (FK)`, `refresh_hash (UNIQUE)`, `access_hash (UNIQUE)`, `refresh_until`, `access_until`; indexed via `sessions_owner_idx`. |
| `attempts` | `scope (text)` | `count (int)`, `resets (timestamptz)` — DB-backed rate-limiting state. |
| `recovery_codes` | `(owner, hash)` | `owner (FK)`, `hash`, `issued`, `used` — one-time recovery codes. |
| `accounts` | `(owner, id)` | `name`, `suffix`, `opening (bigint paise)`, `opened (date)`, `archived`, `version (int)`. |
| `categories` | `(owner, id)` | `name`, `kind` (CHECK), `color`, `archived`, `ordering (int)`. |
| `methods` | `(owner, id)` | `name`, `kind` (CHECK), `archived`, `ordering (int)`, `card (jsonb)`. |
| `entries` | `(owner, id)` | `reference (UNIQUE)`, `version`, `kind` (5 types), `amount (bigint)`, `date`, `created`, `updated`, `deleted`, `account_id`, `destination_id`, `category_id`, `method_id`, `refund_id` (self-FK), `merchant`, `note`. |
| `requests` | `(owner, id)` | `payload_hash` and request metadata for idempotent entry creation. |

### 2.5 API Reference (`/v1/*`)
`netlify/functions/ledger.mts` forwards all `/v1/*` requests to `handler(neonDatabase(process.env.DATABASE_URL))` and passes `context.ip` in the `x-local-ip` header. Authenticated routes require `Authorization: Bearer <accessToken>`.

> **Transactional Concurrency & Idempotency:** Every mutation route locks the user's row inside a transaction (`SELECT id FROM users WHERE id = $1 FOR UPDATE`). Entry creation validates `requestId` + `payload_hash` in `requests` for idempotency, while updates and soft-deletes enforce optimistic concurrency via `version`.

| Endpoint | Access | Behavior |
| :--- | :--- | :--- |
| `GET /v1/health` | Public | Health check returning `{ ok: true, demo }`. |
| `POST /v1/auth/login` | Public | Rate-limited username/password sign-in returning access and refresh tokens. |
| `POST /v1/auth/refresh` | Public | Rotates refresh token and issues a new access token. |
| `POST /v1/auth/recover` | Public | Signs in using a one-time recovery code. |
| `POST /v1/auth/logout` | Bearer | Revokes the current active session. |
| `POST /v1/auth/password` | Bearer | Changes password and revokes all other sessions. |
| `POST /v1/auth/recovery-codes` | Bearer | Generates and stores a fresh batch of one-time recovery codes. |
| `GET /v1/ledger` | Bearer | Returns full user ledger (accounts, categories, methods, entries, preferences). |
| `GET /v1/reports` | Bearer | Returns filtered summary metrics and account balances. |
| `GET /v1/entries` | Bearer | Returns paginated (`offset` + 50) filtered transaction rows, summary, and `next` cursor. |
| `GET /v1/export` | Bearer | Streams the ledger as CSV (`Content-Type: text/csv`). |
| `POST /v1/entries` | Bearer (Tx) | Idempotent entry creation via `writeEntry` and `requests` table. |
| `PATCH /v1/entries/:id` | Bearer (Tx) | Updates entry fields with optimistic concurrency (`version`). |
| `DELETE /v1/entries/:id` | Bearer (Tx) | Soft-deletes entry (`deleted = now()`); rejects if referenced by an active refund. |
| `PATCH /v1/entry-notes/:id` | Bearer (Tx) | Updates entry `note` (max 500 chars) with optimistic concurrency (`version`). |
| `POST` / `PATCH /v1/accounts` | Bearer (Tx) | Creates or updates an account via `writeAccount` (`PATCH /v1/accounts/:id`). |
| `POST /v1/preferences/default` | Bearer (Tx) | Updates the user's `default_id` account. |
| `POST /v1/preferences/order` | Bearer (Tx) | Reorders `categories` or `methods`. |
| `POST /v1/preferences/card` | Bearer (Tx) | Updates card tracking (`limit`, `consumed`, `billingDay`, `version`, `activityAtSave`). |
| `POST /v1/preferences/categories` & `/methods` | Bearer (Tx) | Creates, updates, or archives categories and payment methods. |

### 2.6 Security & Authentication Architecture
- **Password Hashing (`server/security.ts`):** Uses `scrypt` with a 16-byte random hex salt and 64-byte derived key, verified via constant-time `crypto.timingSafeEqual`.
- **Token Storage & TTL:** Opaque access tokens expire in 10 minutes; rotating refresh tokens expire in 30 days. Only SHA-256 digests (`digest`) are stored in `sessions`.
- **Rate Limiting:** DB-backed `throttle` uses the `attempts` table with a 15-minute reset window.
- **Single-User Provisioning (`server/provision.ts`):** Acquires `pg_advisory_xact_lock(80202602)` to provision one private user, validating `LEDGERBOOK_USERNAME` (2–40 chars or email, cannot start with `preview-`) and `LEDGERBOOK_PASSWORD` (12–128 chars).
- **Device-Side Security (`src/session.ts`):** Persists refresh tokens, PIN verifiers, and lock preferences in `expo-secure-store`. Local PIN uses salted SHA-256 (`expo-crypto`) with lockout tracking (`tries`, `until`). Face ID checks `FACIAL_RECOGNITION` on iOS and requires a native/EAS build (disabled in Expo Go via `faceIDRequiresNativeBuild`). Screen capture is blocked with `expo-screen-capture` alongside a background privacy cover (`LedgerCovered`).

### 2.7 Configuration & Environment Variables

| Variable / Config | Scope | Purpose |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_API_URL` | Client | Base URL of deployed Netlify site (omit for local LAN preview). |
| `DATABASE_URL` | Server | Pooled Neon Postgres connection string used by Netlify Functions. |
| `DATABASE_URL_UNPOOLED` | Provisioning | Unpooled Neon connection string for SQL migrations and user provisioning. |
| `LEDGERBOOK_USERNAME` & `LEDGERBOOK_PASSWORD` | Provisioning | Credentials for creating the single private ledger user. |
| `LEDGERBOOK_LAN_HOST` | Local Preview | Optional LAN host override when running `npm run preview:ios`. |
| `app.json` | Expo | App name, slug `jateen-ledgerbook`, scheme `ledgerbook`, bundle/package ID `com.jateen.ledgerbook` (`supportsTablet: false`), Metro single-page web output, and native plugins including `faceIDPermission`. |
| `netlify.toml` | Netlify | Builds with `npm run build:web`, publishes `dist`, bundles `netlify/functions` with `esbuild` on Node 24, sets `EXPO_NO_TELEMETRY=1`, and redirects `/*` → `/index.html` (200). |

### 2.8 Local Development, Provisioning, Testing & Deployment

| NPM Script | Command | Purpose |
| :--- | :--- | :--- |
| `start` | `expo start` | Starts standard Expo dev server. |
| `preview` | `node --import tsx server/preview.ts` | Runs local preview server with PGlite. |
| `preview:ios` | `node --import tsx server/iphone-preview.ts` | Runs LAN preview for Expo Go on iPhone. |
| `provision` | `node --env-file-if-exists=.env --import tsx server/provision.ts` | Applies migrations and provisions user. |
| `build:web` | `expo export --platform web` | Exports static SPA bundle to `dist/`. |
| `typecheck` | `tsc --noEmit` | Runs TypeScript static type validation. |
| `test` | `node --import tsx --test tests/*.test.ts` | Executes automated test suite. |

1. **Local Expo Go Preview:** On Node 24, run `npm ci`, authenticate via `npx expo login`, and start `npm run preview:ios` (supports sample ledger mode and `LEDGERBOOK_LAN_HOST`).
2. **Database Migrations & Provisioning:** Set `DATABASE_URL_UNPOOLED` and run `npm run provision -- --migrate-only` to apply SQL migrations; then set `LEDGERBOOK_USERNAME` and `LEDGERBOOK_PASSWORD` and run `npm run provision`.
3. **Netlify Deployment:** Deploy using `netlify.toml` with pooled `DATABASE_URL` configured in site environment variables, and verify live status at `GET /v1/health`.
4. **iPhone Native Builds:** For Face ID support, run `eas build --platform ios --profile preview` with `EXPO_PUBLIC_API_URL` set, or trigger the manual GitHub Actions workflow `.github/workflows/ledgerbook-iphone.yml` (`workflow_dispatch` on `xcode-27`, Node 24, running `npx expo prebuild --platform ios --no-install` and `pod install`).
5. **Verification & Backups:** Validate releases using `npm run typecheck`, `npm test`, and `npx expo export --platform ios --output-dir dist-ios`. Database backups and recovery use Neon branching or `pg_dump` as outlined in `README.md`.

---

## Appendix: Inspection Scope Notes
This specification is grounded directly in the inspected repository files: `README.md`, `package.json`, `app.json`, `netlify.toml`, `.env.example`, all three SQL migrations (`001`–`003`), `netlify/functions/ledger.mts`, `server/handler.ts`, `server/security.ts`, `server/provision.ts`, `shared/ledger.ts`, `src/App.tsx`, `src/session.ts`, and `.github/workflows/ledgerbook-iphone.yml`. Helper modules (`eas.json`, `tsconfig.json`, `tests/ledger.test.ts`, `server/db.ts`, `server/local-db.ts`, `server/records.ts`, `server/preview.ts`, `server/iphone-preview.ts`), individual UI screen files under `src/`, and the final archive steps of the iOS workflow were not read line-by-line during this inspection.
