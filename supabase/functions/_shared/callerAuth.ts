// Who is calling an edge function.
//
// `verify_jwt` (on by default) only proves the bearer token was signed by this
// project — and the anon key is exactly such a token, shipped inside the
// public browser bundle. So it establishes nothing about *who* is calling:
// every function that does privileged work must check for itself.
//
// Two legitimate callers: pg_cron, which passes the service-role key from
// Vault, and a signed-in browser, which passes the user's JWT.

import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

function bearer(req: Request): string {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

/** Constant-time compare, so a caller cannot probe the key byte by byte. */
function secretsMatch(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The `role` claim of a JWT bearer, or null if the token is not a JWT.
 *  Reading it without checking the signature is only safe because the platform
 *  gateway already verified it — see isServiceRole. */
function jwtRole(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload?.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

/** True when the caller presented a service-role credential (i.e. the cron).
 *
 *  Two formats are in play on this project and they are NOT interchangeable:
 *  the Vault secret the cron sends is a legacy `service_role` JWT, while the
 *  function environment's SUPABASE_SERVICE_ROLE_KEY is the newer opaque
 *  `sb_secret_…` value. Comparing only against the env var silently rejected
 *  the cron. So: match the opaque key by value, and accept a legacy JWT by its
 *  role claim.
 *
 *  Trusting that claim is sound only because verify_jwt is on (pinned in
 *  supabase/config.toml): the gateway checks the signature against this
 *  project's secret before we see the request, and only we can mint a token
 *  claiming service_role. If verify_jwt is ever turned off for these
 *  functions, this check turns into a hole — keep them in step. */
export function isServiceRole(req: Request): boolean {
  const token = bearer(req);
  if (!token) return false;
  if (secretsMatch(token, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "")) return true;
  return jwtRole(token) === "service_role";
}

/** The signed-in user behind this request, or null. The anon key resolves to
 *  null here — it carries no user — which is the whole point. */
export async function callerUser(req: Request): Promise<User | null> {
  const token = bearer(req);
  if (!token) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data } = await client.auth.getUser();
  return data?.user ?? null;
}

/** Reads the analyst flag with the service client — profiles' own RLS would
 *  otherwise hide the row from anything but the user's own session. */
export async function isAnalyst(service: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await service.from("profiles").select("is_analyst").eq("id", userId).maybeSingle();
  return data?.is_analyst === true;
}
