// IB Flex Web Service statement parsing + round-trip trade building.
// Pure TypeScript (no Deno/Node APIs) so it runs in the edge function AND
// under vitest.

export interface FlexExecution {
  execId: string;
  tradeId: string | null;
  orderId: string | null;
  symbol: string;
  assetClass: string;
  currency: string;
  side: "BUY" | "SELL";
  quantity: number; // absolute
  price: number;
  commission: number; // absolute
  multiplier: number;
  /** IB openCloseIndicator: "O", "C", or "C;O" (flip). Null when the query omits it. */
  openClose: string | null;
  executedAt: string; // ISO UTC
}

export interface ParsedStatement {
  status: "success" | "pending" | "error";
  errorCode: string | null;
  errorMessage: string | null;
  referenceCode: string | null;
  url: string | null;
  executions: FlexExecution[];
  skippedNonStock: number;
  skippedZeroQty: number;
}

// Fractional shares make position quantities floats; never compare to 0 exactly.
const QTY_EPSILON = 1e-9;
const snapZero = (n: number) => (Math.abs(n) < QTY_EPSILON ? 0 : n);

function attrsOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w:]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

function textOf(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].trim() : null;
}

/**
 * US Eastern DST check, hour-granular on the two transition days:
 * DST starts 2:00 local on the second Sunday of March and ends 2:00 local on
 * the first Sunday of November (the ambiguous 1:00–2:00 hour is treated as
 * EDT, the standard convention).
 */
function isUsEasternDst(year: number, month: number, day: number, hour = 12): boolean {
  if (month > 3 && month < 11) return true;
  if (month < 3 || month > 11) return false;
  const nthSunday = (m: number, nth: number): number => {
    const firstDow = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
    const firstSunday = firstDow === 0 ? 1 : 8 - firstDow;
    return firstSunday + (nth - 1) * 7;
  };
  if (month === 3) {
    const transition = nthSunday(3, 2);
    if (day !== transition) return day > transition;
    return hour >= 2;
  }
  const transition = nthSunday(11, 1);
  if (day !== transition) return day < transition;
  return hour < 2;
}

/** "20250806" + "093015" (US/Eastern) → ISO UTC string. */
export function etToUtcIso(dateStr: string, timeStr: string): string {
  const d = dateStr.replace(/-/g, "");
  const t = (timeStr || "000000").replace(/:/g, "").padEnd(6, "0");
  const year = Number(d.slice(0, 4));
  const month = Number(d.slice(4, 6));
  const day = Number(d.slice(6, 8));
  const hh = Number(t.slice(0, 2));
  const mm = Number(t.slice(2, 4));
  const ss = Number(t.slice(4, 6));
  const offsetHours = isUsEasternDst(year, month, day, hh) ? 4 : 5;
  const utcMs = Date.UTC(year, month - 1, day, hh + offsetHours, mm, ss);
  return new Date(utcMs).toISOString();
}

/**
 * Parse a SendRequest response OR a GetStatement payload.
 * - FlexStatementResponse with ReferenceCode → status success + referenceCode.
 * - FlexStatementResponse with ErrorCode 1019/1021 ("in progress") → pending.
 * - FlexQueryResponse → executions extracted from <Trade …/> elements.
 */
export function parseFlexResponse(xml: string): ParsedStatement {
  const result: ParsedStatement = {
    status: "success",
    errorCode: null,
    errorMessage: null,
    referenceCode: null,
    url: null,
    executions: [],
    skippedNonStock: 0,
    skippedZeroQty: 0,
  };

  if (xml.includes("<FlexStatementResponse")) {
    result.referenceCode = textOf(xml, "ReferenceCode");
    result.url = textOf(xml, "Url");
    const status = textOf(xml, "Status");
    const errorCode = textOf(xml, "ErrorCode");
    const errorMessage = textOf(xml, "ErrorMessage");
    if (status === "Success" && result.referenceCode) return result;
    result.errorCode = errorCode;
    result.errorMessage = errorMessage;
    // 1019: statement generation in progress; 1021: not yet ready.
    result.status = errorCode === "1019" || errorCode === "1021" ? "pending" : "error";
    return result;
  }

  if (!xml.includes("<FlexQueryResponse")) {
    result.status = "error";
    result.errorMessage = "Unrecognized response from IB Flex Web Service";
    return result;
  }

  const tradeTags = xml.match(/<Trade\s[^>]*\/>/g) ?? [];
  for (const tag of tradeTags) {
    const a = attrsOf(tag);
    const level = a.levelOfDetail;
    if (level && level !== "EXECUTION") continue;
    const execId = a.ibExecID || a.tradeID;
    if (!execId) continue;
    if ((a.assetCategory ?? "STK") !== "STK") {
      result.skippedNonStock += 1;
      continue;
    }
    const rawQty = Number(a.quantity ?? "0");
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      // IB emits zero-quantity oddities around busts/corrections; they would
      // violate the executions quantity > 0 check and wedge the whole batch.
      result.skippedZeroQty += 1;
      continue;
    }
    const side = (a.buySell ?? (rawQty >= 0 ? "BUY" : "SELL")).toUpperCase() === "SELL" ? "SELL" : "BUY";
    const dateTime = a.dateTime ?? "";
    let datePart = a.tradeDate ?? "";
    let timePart = "";
    if (dateTime) {
      const parts = dateTime.split(/[;, ]/).filter(Boolean);
      datePart = parts[0] ?? datePart;
      timePart = parts[1] ?? "";
    }
    if (!datePart) continue;
    result.executions.push({
      execId,
      tradeId: a.tradeID || null,
      orderId: a.orderID || null,
      symbol: a.symbol ?? "",
      assetClass: a.assetCategory ?? "STK",
      currency: a.currency ?? "USD",
      side,
      quantity: Math.abs(rawQty),
      price: Number(a.tradePrice ?? "0"),
      commission: Math.abs(Number(a.ibCommission ?? "0")),
      multiplier: Number(a.multiplier ?? "1") || 1,
      openClose: a.openCloseIndicator || null,
      executedAt: etToUtcIso(datePart, timePart),
    });
  }
  result.executions.sort(compareExecutions);
  return result;
}

/**
 * Chronological sort with a same-second tie-break by numeric tradeID (IB
 * assigns those in fill order; ibExecIDs are NOT chronologically ordered).
 */
function compareExecutions(a: FlexExecution, b: FlexExecution): number {
  const byTime = a.executedAt.localeCompare(b.executedAt);
  if (byTime !== 0) return byTime;
  const ta = Number(a.tradeId);
  const tb = Number(b.tradeId);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  return a.execId.localeCompare(b.execId);
}

export interface BuiltTrade {
  importKey: string;
  symbol: string;
  currency: string;
  multiplier: number;
  direction: "long" | "short";
  status: "open" | "closed";
  entryDate: string; // YYYY-MM-DD (ET calendar date of first fill)
  entryPrice: number;
  quantity: number; // total entered quantity for the round trip
  exitDate: string | null;
  exitPrice: number | null;
  commission: number;
  pnl: number | null;
}

export interface BuildOptions {
  /**
   * Called when a fill marked as a CLOSE would have to open a round — i.e. the
   * position it reduces was opened before the visible execution history.
   * The fill is skipped instead of fabricating an opposite-direction round.
   */
  onOrphanExit?: (symbol: string, quantity: number) => void;
}

interface Round {
  importKey: string;
  symbol: string;
  currency: string;
  direction: "long" | "short";
  entryQty: number;
  entryValue: number;
  exitQty: number;
  exitValue: number;
  commission: number;
  multiplier: number;
  firstEntryAt: string;
  lastFillAt: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** ET calendar date of a fill (ISO UTC in, YYYY-MM-DD out). */
function etDateOf(isoUtc: string): string {
  const utc = new Date(isoUtc);
  for (const offset of [4, 5]) {
    const et = new Date(utc.getTime() - offset * 3600_000);
    const dst = isUsEasternDst(et.getUTCFullYear(), et.getUTCMonth() + 1, et.getUTCDate(), et.getUTCHours());
    if ((dst && offset === 4) || (!dst && offset === 5)) {
      return et.toISOString().slice(0, 10);
    }
  }
  return new Date(utc.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}

function finalize(roundState: Round, closed: boolean): BuiltTrade {
  const entryPrice = roundState.entryQty > 0 ? roundState.entryValue / roundState.entryQty : 0;
  const exitPrice = roundState.exitQty > 0 ? roundState.exitValue / roundState.exitQty : null;
  const dir = roundState.direction === "long" ? 1 : -1;
  const pnl = closed
    ? round2(
        dir * (roundState.exitValue - roundState.entryValue) * roundState.multiplier - roundState.commission,
      )
    : null;
  return {
    importKey: roundState.importKey,
    symbol: roundState.symbol,
    currency: roundState.currency,
    multiplier: roundState.multiplier,
    direction: roundState.direction,
    status: closed ? "closed" : "open",
    entryDate: etDateOf(roundState.firstEntryAt),
    entryPrice: round4(entryPrice),
    quantity: round4(roundState.entryQty),
    exitDate: closed ? etDateOf(roundState.lastFillAt) : null,
    exitPrice: closed && exitPrice !== null ? round4(exitPrice) : null,
    commission: round2(roundState.commission),
    pnl,
  };
}

/**
 * FIFO-net executions into round-trip trades per symbol. A position flip
 * (long 100 → sell 150) closes the current round and opens a new one with the
 * remainder; commissions are allocated pro-rata to the split portions.
 * Open rounds with partial exits report status=open and defer P/L until the
 * position fully closes.
 *
 * Fills flagged openCloseIndicator="C" that would OPEN a round are exits of a
 * position older than the visible history; they are skipped (reported via
 * onOrphanExit) instead of being fabricated into opposite-direction rounds.
 */
export function buildTrades(executions: FlexExecution[], options?: BuildOptions): BuiltTrade[] {
  const bySymbol = new Map<string, FlexExecution[]>();
  for (const exec of executions) {
    const list = bySymbol.get(exec.symbol) ?? [];
    list.push(exec);
    bySymbol.set(exec.symbol, list);
  }

  const trades: BuiltTrade[] = [];

  for (const [, list] of bySymbol) {
    list.sort(compareExecutions);
    let pos = 0;
    let current: Round | null = null;

    for (const exec of list) {
      let remaining = exec.side === "BUY" ? exec.quantity : -exec.quantity;
      const perUnitCommission = exec.quantity > 0 ? exec.commission / exec.quantity : 0;
      let splitIndex = 0;

      while (Math.abs(remaining) > QTY_EPSILON) {
        if (pos === 0 || Math.sign(pos) === Math.sign(remaining)) {
          // Would open (or add to) a position.
          if (pos === 0 && current === null && exec.openClose === "C") {
            // Orphan exit: closes a position opened before the earliest
            // visible execution. Skip rather than fabricate a reverse round.
            options?.onOrphanExit?.(exec.symbol, Math.abs(remaining));
            remaining = 0;
            continue;
          }
          if (current === null) {
            current = {
              importKey: splitIndex === 0 ? exec.execId : `${exec.execId}#${splitIndex}`,
              symbol: exec.symbol,
              currency: exec.currency,
              direction: remaining > 0 ? "long" : "short",
              entryQty: 0,
              entryValue: 0,
              exitQty: 0,
              exitValue: 0,
              commission: 0,
              multiplier: exec.multiplier,
              firstEntryAt: exec.executedAt,
              lastFillAt: exec.executedAt,
            };
          }
          const qty = Math.abs(remaining);
          current.entryQty += qty;
          current.entryValue += qty * exec.price;
          current.commission += qty * perUnitCommission;
          current.lastFillAt = exec.executedAt;
          pos = snapZero(pos + remaining);
          remaining = 0;
        } else {
          // Reducing / closing.
          const closeQty = Math.min(Math.abs(pos), Math.abs(remaining));
          if (current) {
            current.exitQty += closeQty;
            current.exitValue += closeQty * exec.price;
            current.commission += closeQty * perUnitCommission;
            current.lastFillAt = exec.executedAt;
          }
          pos = snapZero(pos + Math.sign(remaining) * closeQty);
          remaining = snapZero(remaining - Math.sign(remaining) * closeQty);
          if (pos === 0 && current) {
            trades.push(finalize(current, true));
            current = null;
            splitIndex += 1;
          }
        }
      }
    }

    if (current) trades.push(finalize(current, false));
  }

  trades.sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.symbol.localeCompare(b.symbol));
  return trades;
}
