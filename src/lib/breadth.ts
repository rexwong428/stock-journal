// Frontend twin of supabase/functions/_shared/breadth.ts's classifyRegime —
// keep the rules identical (the shared file lives outside src's TS root).

import type { MarketBreadthRow } from "@/types/db";

export type Regime = "work" | "selective" | "fail";

export function classifyRegime(row: Pick<MarketBreadthRow, "ratio5" | "ratio10">): Regime {
  if (row.ratio5 === null || row.ratio10 === null) return "selective";
  if (row.ratio5 >= 1 && row.ratio10 >= 1) return "work";
  if (row.ratio5 < 1 && row.ratio10 < 1) return "fail";
  return "selective";
}
