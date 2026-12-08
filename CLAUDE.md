# CLAUDE.md

Portfolio site (Next.js 16 App Router + Supabase + Drizzle). See README.md for the architecture overview.

## Conventions

- All data access goes through Drizzle (`src/lib/db/`). Never query Supabase tables with supabase-js. Supabase clients (`src/lib/auth/supabase/`) are for auth only.
- Mutations live in server actions under `src/server/actions/`, one file per entity. Every action must start with `await auth.requireAdmin()`, validate input with the Zod schema from `src/lib/validation/schemas.ts`, and `revalidatePath` both the public and admin routes it affects.
- Auth is accessed only through the `auth` object from `@/lib/auth` (provider-agnostic interface). Don't import the Supabase provider directly outside `src/lib/auth/`.
- Schema changes: edit `src/lib/db/schema.ts`, then `npm run db:generate` + `npm run db:migrate`. Don't hand-edit files in `drizzle/`.
- Every table must call `.enableRLS()` in `schema.ts`. Supabase grants `anon` full INSERT/UPDATE/DELETE on public tables and the publishable key ships in the client bundle, so a table without RLS is writable by anyone through PostgREST. No policies are needed: the app reaches the database only through Drizzle as the table owner, which bypasses RLS.
- Server-side env vars are read via `src/lib/config.ts`, client-safe ones via `src/lib/config.public.ts`. Don't read `process.env` elsewhere.

## Supabase keepalive (do not break)

Supabase pauses free-tier projects that look idle. Two daily jobs keep this one awake, and both stay:

- Vercel cron (`vercel.json`, 00:00 UTC) → `/api/cron/ping`, authorized with `CRON_SECRET` (Vercel env var only, Production scope). It upserts the single row of the `keepalive` table (`pinged_at = now()`) through Drizzle.
- GitHub Action (`.github/workflows/supabase-keepalive.yml`, 06:00 UTC), doing a PostgREST read (`/rest/v1/projects?select=id&limit=1`) with the `SUPABASE_URL` / `SUPABASE_ANON_KEY` repo secrets.

Never downgrade the cron to a read-only ping or to `/auth/v1/health`: neither counts as activity.

To verify the cron works, read `keepalive.pinged_at`: it should be from the last 00:00 UTC run. The route logs nothing. A stale timestamp usually means `CRON_SECRET` is missing in Production or was changed without a redeploy (the route then returns 401). The history behind this, and how to unpause a paused project, are in the `supabase-free-tier-pause` note in `~/Dev/dev-workspace/gotchas/`.

## ESLint pinned to 9.x

ESLint 10 is ignored via `@dependabot ignore this major version` (PR #50, September 2026). ESLint 10 removed `context.getFilename()`, which `eslint-plugin-react` still calls, so `npm run lint` dies with `TypeError: contextOrFilename.getFilename is not a function`. `eslint-plugin-react@7.37.5` declares no ESLint 10 peer support and `eslint-config-next` depends on `^7.37.0`, so this is upstream, not ours.

Once `eslint-plugin-react` ships ESLint 10 support, clear the ignore with `@dependabot unignore eslint` on any Dependabot PR (or from the Dependabot dashboard). Otherwise 10.x is never proposed again.

## esbuild override for drizzle-kit

`package.json` overrides the esbuild under `@esbuild-kit/core-utils` to `^0.25.0`. drizzle-kit 0.31 still declares the deprecated `@esbuild-kit/esm-loader`, which pins esbuild 0.18 (GHSA-67mh-4wv8-2f99), but never loads it. Remove the override when moving to drizzle-kit 1.0, which drops that dependency.
