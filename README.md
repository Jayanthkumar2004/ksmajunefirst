# KS-MA-JUNE-FIRST – Full-Scale Learning & Assessment Management Platform

Production-oriented learning, examination, coding assessment, and mentorship platform built with **Next.js (App Router, strict TypeScript)**, **Tailwind CSS**, **shadcn/ui-style Radix primitives**, **Recharts**, **Monaco Editor**, **Supabase (PostgreSQL, Auth, Storage, Realtime)**, and a reusable **Judge0-compatible** code execution adapter.

---

## 1. Architecture Overview

- **Public Website (`src/app/(public)`)** – Cream/white & forest-green design system with dynamic programs loaded from Supabase.
- **Role-Based Portals (Deep purple sidebar & light lavender canvas)**
  - `Super Admin` & `Admin` → `/admin/**`
  - `Instructor` → `/instructor/**` + authorized management routes
  - `Mentor` → `/mentor/**` + assigned student monitoring
  - `Student` → `/student/**`
- **Database & Security (`supabase/migrations/0001..0008`)** – Normalized PostgreSQL schema with UUID keys, foreign keys, indexes, RLS enabled on every browser-accessible table, private Storage buckets, and `SECURITY DEFINER` RPCs for authoritative exam timers, scoring, immutable points ledger, and tie-breaker leaderboards.
- **Coding Judge (`src/lib/services/code-execution/`)** – Isolated Judge0 adapter supporting Python 3, Java, C, C++, and JavaScript. Never runs student code on the Next.js server and never exposes hidden test cases to browsers.

---

## 2. Prerequisites

- **Node.js 20+ LTS** (and npm/pnpm)
- A **Supabase** project (Cloud or local Supabase CLI)
- Optional: A **Judge0** endpoint (RapidAPI Judge0 CE or self-hosted Judge0) for live code execution

---

## 3. Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
   ```bash
   cp .env.example .env.local
   ```
   > **Security rule:** Never prefix `SUPABASE_SERVICE_ROLE_KEY`, `JUDGE0_API_KEY`, or `JUDGE0_AUTH_TOKEN` with `NEXT_PUBLIC_`.

3. **Apply Supabase database migrations (in exact numeric order)**
   Using Supabase CLI:
   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```
   Or execute each file in `supabase/migrations/` (`0001` through `0008`) inside the Supabase SQL Editor.

4. **Seed development catalog data**
   Run `supabase/seed.sql` in the Supabase SQL Editor (creates the 3 programs, courses, modules, lessons, batch, question bank samples, demo exam, coding problem with public + hidden test cases, assignment, and daily practice set).

5. **Bootstrap your Super Admin securely**
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=... \
   SUPABASE_SERVICE_ROLE_KEY=... \
   BOOTSTRAP_ADMIN_EMAIL=owner@yourdomain.com \
   BOOTSTRAP_ADMIN_PASSWORD='UseAStrongUniquePassword1!' \
   node scripts/bootstrap-admin.mjs
   ```

6. **(Optional, dev only) Seed 41 demo accounts**
   Creates 1 Super Admin, 2 Admins, 5 Instructors, 3 Mentors, and 30 enrolled demo students with sample points & streaks:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=... \
   SUPABASE_SERVICE_ROLE_KEY=... \
   DEMO_SEED_PASSWORD='DevOnlyPassword123!' \
   node scripts/seed-demo-users.mjs
   ```

7. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## 4. Coding Execution Provider Setup (Judge0)

By default `CODE_EXECUTION_PROVIDER=disabled`, so the UI cleanly displays a configuration banner instead of faking results.

### Option A – RapidAPI Judge0 CE
```env
CODE_EXECUTION_PROVIDER=rapidapi-judge0
JUDGE0_BASE_URL=https://judge0-ce.p.rapidapi.com
JUDGE0_API_KEY=your_rapidapi_key
JUDGE0_API_HOST=judge0-ce.p.rapidapi.com
```

### Option B – Self-Hosted Judge0
```env
CODE_EXECUTION_PROVIDER=judge0
JUDGE0_BASE_URL=https://your-judge0-host.internal
JUDGE0_AUTH_TOKEN=optional_token
```

Verify configuration at `GET /api/health`.

---

## 5. Quality Checks & Testing

```bash
npm run typecheck     # Strict TypeScript check
npm run lint          # ESLint
npm run test:unit     # Vitest unit tests (CSV safety, RBAC, Zod, rate limiter)
npx playwright install --with-deps chromium
npm run test:e2e      # Playwright E2E tests against running app
npm run build         # Production Next.js build
```

---

## 6. Vercel Deployment

1. Push repository to GitHub/GitLab.
2. Import into Vercel (Next.js preset detected automatically).
3. Add all variables from `.env.example` in **Project Settings → Environment Variables**.
4. In Supabase **Authentication → URL Configuration**, add your production domain to **Site URL** and add `https://your-domain.vercel.app/auth/callback` and `https://your-domain.vercel.app/reset-password` to **Redirect URLs**.
5. Deploy.

---

## 7. Security Highlights

- Roles stored exclusively in `user_roles` (not client-editable metadata). Self-registration always grants least-privilege `student`.
- `award_points()` RPC revoked from `anon`/`authenticated`; points live in an immutable `point_transactions` ledger with unique `idempotency_key`.
- `questions.correct_answer_*`, `question_options.is_correct`, and hidden `coding_test_cases` are blocked from student RLS policies.
- Exam windows, durations, randomization, attempt limits, and objective grading execute inside PostgreSQL RPCs.
- CSV export neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`).
- Per-user sliding-window rate limiting on `/api/code-execution`.

---

## 8. Environment Status & Known Pending Items

- **Tooling note:** In the environment where this codebase was authored, `node`, `npm`, `pnpm`, `git`, and the `supabase` CLI were not installed. Consequently, `npm install`, `tsc --noEmit`, `eslint`, `next build`, Vitest, and Playwright **have not yet been executed**—please run them once Node.js 20+ is installed and fix any environment-specific items if surfaced.
- **Pending interactive/optional integrations:**
  - Google OAuth client configuration in Supabase Auth (toggle via `NEXT_PUBLIC_ENABLE_GOOGLE_OAUTH=true`).
  - Email delivery provider (Resend) for scheduled exam/assignment reminder emails via Supabase Edge Functions.
  - Drag-and-drop visual reordering UI (`@dnd-kit` is installed; modules currently use up/down DB-persisted reorder buttons).
  - Full subjective manual-grading drawer & CSV bulk question import wizard (schema & tables are fully migrated and ready).
  - Distributed Redis/Upstash backing for `src/lib/services/rate-limit.ts` in multi-region serverless deployments.
