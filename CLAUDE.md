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
