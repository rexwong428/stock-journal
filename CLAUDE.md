# CLAUDE.md

Rules for AI agents working in this repo. Read `README.md` for setup, the IB
Flex sync architecture, and the roadmap.

## What this is

**Stock Journal** (working title) — standalone US-stock trading journal,
deliberately **unrelated to EliteRewards** (separate repo, Supabase project,
domain, users). Invite-only. Base currency USD; schema stores per-row currency
+ fx_rate for future markets — never hardcode conversion rates.

## Every user-facing change

1. **Three languages every time**: en + zh-Hant in
   `src/i18n/translations.ts` (or `langPick(traditional, english)` from
   `useLanguage()` for inline copy); zh-Hans derives automatically via
   `toSimplified()`. Never write `language === "zh-Hant" ? A : B` ternaries;
   never hand-write Simplified strings. zh-Hant copy is 書面語, not colloquial
   Cantonese. **Naming gotcha:** the conversion engine must stay
   `zhConvertCore.mjs` — renaming it `zhConvert.mjs` would shadow
   `zhConvert.ts` (Vite resolves `.mjs` over `.ts`) and break every importer.
2. **Light AND dark mode**: semantic tokens only (`bg-background`, `text-foreground`,
   `text-profit`, `text-loss`, `hsl(var(--…))`) — no raw hex. Verify both.
3. **Buttons**: shared variants in `src/components/ui/button.tsx`. Numbers use
   `font-stat`; profit/loss coloring via `text-profit` / `text-loss` (or
   `<PnlValue>`).

## Domain rules

- Trades have dual sources: `manual` (user-entered, derived fields computed in
  `deriveManualTradeFields`) and `ib_flex` (rebuilt from `executions` on every
  sync). **Sync must never clobber journal fields** (strategy, sector, stops,
  notes) — quantitative columns only, upsert on `(account_id, import_key)`.
- The IB Flex token is encrypted before storage; clients never write
  `ib_connections` directly — everything goes through the `ib-flex-sync` edge
  function. Never log or return the plaintext token.
- Stats definitions live in `src/services/stats.ts` (R = pnl / risk_amount;
  expectancy averaged over R-tagged closed trades). Change with tests.

## New tables and RPCs — grants are no longer automatic

Since `20260815220000_data_api_default_privileges.sql`, `public` no longer
auto-grants anything to `anon`/`authenticated`/`service_role`. The house style
here — `create table` + `enable row level security` + `create policy`, used in
all 23 existing migrations — now ships a table **nothing can read**: the
policies are dead letters because the table-level GRANT is checked first.
supabase-js returns `PGRST205` "Could not find the table … in the schema
cache" (404), not a permissions error. This repo has no CI, so the first place
it surfaces is a live user's browser.

Every new table in `public` needs, in the same migration:

```sql
grant select, insert, update, delete on table public.<t> to authenticated;  -- trim to what's needed
grant select, insert, update, delete on table public.<t> to service_role;   -- the market-breadth / ib-flex-sync functions need this
grant usage, select on sequence public.<t>_id_seq to authenticated;         -- BIGSERIAL only; identity/uuid PKs are exempt
```

**RPCs are separate and default privileges cannot fix them.** Postgres re-adds
PUBLIC's `EXECUTE` at creation time, so every new function is world-callable
the moment it exists. Any new `security definer` function must carry:

```sql
revoke all on function public.<fn>(<args>) from public, anon, authenticated;
grant execute on function public.<fn>(<args>) to <only the role that calls it>;
```

`revoke … from anon, authenticated` alone is not enough — PUBLIC still covers
them.

## Commands / checks

`npm run test`, `npm run lint`, `npm run build`, and
`npx tsc -p tsconfig.app.json --noEmit` (build does NOT typecheck) must all
pass before a change is done. Local Supabase runs on ports 553xx so it can
coexist with EliteRewards' 543xx stack.

## Deploy

**UAT** (pre-approved, deploy freely): `bash scripts/deploy-uat.sh` →
https://d2lrjywrzled5u.cloudfront.net (S3 bucket `stock-journal-uat-x7k9m`
+ CloudFront `E21ALPLFQ9NOEP`, ap-northeast-1, private bucket behind OAC,
SPA 403/404→index.html rewrites). `VITE_*` values are baked at build time
from `.env` — the script builds against the cloud Supabase project.

No prod yet. When prod exists, mirror EliteRewards' rule: UAT free, prod
only with Rex's explicit confirmation, and every prod deploy mirrored to
UAT.
