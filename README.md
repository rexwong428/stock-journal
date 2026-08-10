# Stock Journal

US-stock trading journal (working title). Invite-only multi-user app: manual
trade entry + IBKR auto-sync via the Flex Web Service. React 18 + Vite +
Tailwind + shadcn-ui + Supabase. UI in en / zh-Hant / zh-Hans (Simplified is
derived automatically — see `src/i18n/`).

## Commands

```bash
npm run dev        # Dev server on port 8081
npm run build      # Production build
npm run lint       # ESLint
npm run test       # Vitest (stats + IB Flex parser)
supabase start     # Local stack (ports 553xx — coexists with EliteRewards' 543xx)
supabase functions serve ib-flex-sync   # Edge function locally
```

## Setup

1. `npm install`
2. `cp .env.example .env` — fill `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
   (from `supabase start` output, or the cloud project settings).
3. `cp supabase/functions/.env.example supabase/functions/.env` — set
   `FLEX_TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`). The same secret must
   be set on the cloud project (`supabase secrets set`).
4. Local DB: `supabase start` applies migrations + `seed.sql` (invite code
   `FRIENDS-2026`). Cloud: apply `supabase/migrations/` then insert invite
   codes by hand.

## Signup gate

Signups require an invite code (`invite_codes` table). The
`on_auth_user_created` trigger rejects the signup unless the metadata carries a
valid code with remaining uses; codes are managed by hand in SQL.

## IBKR auto-sync (Flex Web Service)

User creates an **Activity Flex Query** (Trades → Executions, date range: last
365 days) + a **Flex token** (1-year expiry) in IBKR Client Portal, and pastes
Query ID + token in Settings. The `ib-flex-sync` edge function:

1. Encrypts the token (AES-GCM, `FLEX_TOKEN_ENCRYPTION_KEY`) into
   `ib_connections` — plaintext never touches the DB.
2. On sync: SendRequest → poll GetStatement → parse `<Trade>` executions
   (`supabase/functions/_shared/ibflex.ts`) → upsert `executions` → FIFO-net
   into round-trip `trades` rows (upsert on `account_id + import_key`, so
   journal fields — strategy, stops, notes — survive re-syncs).

Executions accumulate across syncs; trades are rebuilt from the full stored
execution history each time. US stocks (`assetCategory="STK"`) only for now.

## Not yet built (roadmap)

Daily NAV tracking / equity curve vs capital, sector distribution, market
condition widget, free EOD price API for marking open positions, scheduled
(cron) sync, 富途/moomoo CSV import, deploy pipeline (S3 + CloudFront, default
`*.cloudfront.net` domain until a real domain is chosen).
