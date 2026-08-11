import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatR, formatUsd } from "@/lib/format";
import { SECTORS, sectorLabel } from "@/lib/sectors";
import { deriveManualTradeFields } from "@/services/stats";
import { useSymbolPrices } from "@/hooks/usePrices";
import { tradeQuoteKey } from "@/lib/quotes";
import { useAccounts } from "@/hooks/useAccounts";
import { useEnsureStrategy, useStrategies } from "@/hooks/useStrategies";
import { useDeleteTrade, useSaveTrade, useTrades } from "@/hooks/useTrades";
import type { AssetClass, Trade, TradeDirection, TradeInsert, TradeLeg } from "@/types/db";

const ASSET_CLASSES: AssetClass[] = ["stock", "etf", "option", "futures", "forex", "crypto"];

interface LegInput {
  entry_date: string;
  entry_price: string;
  quantity: string;
}

interface FormState {
  account_id: string;
  symbol: string;
  asset_class: AssetClass;
  multiplier: string;
  option_expiry: string;
  option_strike: string;
  option_right: "C" | "P" | "";
  direction: TradeDirection;
  strategy: string;
  sector: string;
  entry_date: string;
  entry_price: string;
  quantity: string;
  /** Additional entry tranches (加注) beyond the first. */
  legs: LegInput[];
  /** Exit tranches (分注離場); when present the simple exit fields are unused. */
  exitLegs: LegInput[];
  initial_stop: string;
  initial_target: string;
  trailing_stop: string;
  exit_date: string;
  exit_price: string;
  /** Main exit tranche size — only used while scale-out legs exist. */
  exit_quantity: string;
  commission: string;
  notes: string;
}

const EMPTY: FormState = {
  account_id: "",
  symbol: "",
  asset_class: "stock",
  multiplier: "1",
  option_expiry: "",
  option_strike: "",
  option_right: "",
  direction: "long",
  strategy: "",
  sector: "",
  entry_date: new Date().toISOString().slice(0, 10),
  entry_price: "",
  quantity: "",
  legs: [],
  exitLegs: [],
  initial_stop: "",
  initial_target: "",
  trailing_stop: "",
  exit_date: "",
  exit_price: "",
  exit_quantity: "",
  commission: "", // empty = 0 on save
  notes: "",
};

function fromTrade(trade: Trade): FormState {
  return {
    account_id: trade.account_id ?? "",
    symbol: trade.symbol,
    asset_class: trade.asset_class ?? "stock",
    multiplier: String(trade.multiplier ?? 1),
    option_expiry: trade.option_expiry ? trade.option_expiry.slice(0, 10) : "",
    option_strike: trade.option_strike === null ? "" : String(trade.option_strike),
    option_right: trade.option_right ?? "",
    direction: trade.direction,
    strategy: trade.strategy ?? "",
    sector: trade.sector ?? "",
    entry_date: (trade.entry_legs?.[0]?.date ?? trade.entry_date).slice(0, 10),
    entry_price: String(trade.entry_legs?.[0]?.price ?? trade.entry_price),
    quantity: String(trade.entry_legs?.[0]?.qty ?? trade.quantity),
    legs: (trade.entry_legs ?? []).slice(1).map((leg) => ({
      entry_date: leg.date.slice(0, 10),
      entry_price: String(leg.price),
      quantity: String(leg.qty),
    })),
    exitLegs: (trade.exit_legs ?? []).slice(1).map((leg) => ({
      entry_date: leg.date.slice(0, 10),
      entry_price: String(leg.price),
      quantity: String(leg.qty),
    })),
    initial_stop: trade.initial_stop === null ? "" : String(trade.initial_stop),
    initial_target: trade.initial_target === null ? "" : String(trade.initial_target),
    trailing_stop: trade.trailing_stop === null ? "" : String(trade.trailing_stop),
    exit_date: (trade.exit_legs?.[0]?.date ?? trade.exit_date ?? "").slice(0, 10),
    exit_price:
      trade.exit_legs?.[0] !== undefined
        ? String(trade.exit_legs[0].price)
        : trade.exit_price === null
          ? ""
          : String(trade.exit_price),
    exit_quantity: trade.exit_legs?.[0] !== undefined ? String(trade.exit_legs[0].qty) : "",
    commission: String(trade.commission),
    notes: trade.notes ?? "",
  };
}

/** First tranche + adds → [legs], total qty, weighted-avg price, earliest date.
 *  Returns null when any present field is invalid/incomplete. */
function aggregateLegs(form: FormState): { legs: TradeLeg[]; qty: number; avg: number; date: string } | null {
  const rows = [
    { entry_date: form.entry_date, entry_price: form.entry_price, quantity: form.quantity },
    ...form.legs,
  ];
  const legs: TradeLeg[] = [];
  for (const row of rows) {
    const price = Number(row.entry_price);
    const qty = Number(row.quantity);
    if (!row.entry_date || !row.entry_price || !row.quantity) return null;
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) return null;
    legs.push({ date: row.entry_date, price, qty });
  }
  const qty = legs.reduce((acc, l) => acc + l.qty, 0);
  const avg = Math.round((legs.reduce((acc, l) => acc + l.price * l.qty, 0) / qty) * 10000) / 10000;
  const date = legs.reduce((min, l) => (l.date < min ? l.date : min), legs[0].date);
  return { legs, qty, avg, date };
}

/** Exit tranches → totals. allowZero lets options record worthless expiry. */
function aggregateExitLegs(
  rows: LegInput[],
  allowZero: boolean,
): { legs: TradeLeg[]; qty: number; avg: number; lastDate: string } | null {
  if (rows.length === 0) return null;
  const legs: TradeLeg[] = [];
  for (const row of rows) {
    const price = Number(row.entry_price);
    const qty = Number(row.quantity);
    if (!row.entry_date || row.entry_price === "" || !row.quantity) return null;
    if (!Number.isFinite(price) || price < 0 || (price === 0 && !allowZero)) return null;
    if (!Number.isFinite(qty) || qty <= 0) return null;
    legs.push({ date: row.entry_date, price, qty });
  }
  const qty = legs.reduce((acc, l) => acc + l.qty, 0);
  const avg = qty > 0 ? Math.round((legs.reduce((acc, l) => acc + l.price * l.qty, 0) / qty) * 10000) / 10000 : 0;
  const lastDate = legs.reduce((max, l) => (l.date > max ? l.date : max), legs[0].date);
  return { legs, qty, avg, lastDate };
}

function parseNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

export function TradeFormDialog({
  open,
  onOpenChange,
  trade,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trade: Trade | null; // null = create
}) {
  const { t, langPick } = useLanguage();
  const { data: accounts = [] } = useAccounts();
  const { data: allTrades = [] } = useTrades();
  const { data: strategies = [] } = useStrategies();
  const ensureStrategy = useEnsureStrategy();
  const saveTrade = useSaveTrade();
  const deleteTrade = useDeleteTrade();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newStrategyMode, setNewStrategyMode] = useState(false);

  // Dropdown options: the managed strategy list (Strategy tab) plus any
  // legacy names still on trades, so editing old data never loses them.
  const strategyOptions = useMemo(() => {
    const set = new Set<string>(strategies.map((s) => s.name));
    for (const tr of allTrades) if (tr.strategy) set.add(tr.strategy);
    if (trade?.strategy) set.add(trade.strategy);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [strategies, allTrades, trade]);

  const { data: livePrices } = useSymbolPrices();
  const stopCross = useMemo(() => {
    if (!trade || trade.status !== "open" || trade.initial_stop === null) return null;
    const key = tradeQuoteKey(trade);
    const price = key ? livePrices?.get(key) : undefined;
    if (price === undefined || price <= 0) return null;
    const crossed = trade.direction === "long" ? price <= trade.initial_stop : price >= trade.initial_stop;
    return crossed ? { price, stop: trade.initial_stop } : null;
  }, [trade, livePrices]);

  const closeAtStop = () => {
    if (!trade || trade.initial_stop === null) return;
    const today = new Date().toISOString().slice(0, 10);
    const stopStr = String(trade.initial_stop);
    setForm((f) => {
      if (f.exitLegs.length > 0) {
        const agg = aggregateLegs(f);
        const total = agg ? agg.qty : Number(f.quantity) || 0;
        const exited =
          (Number(f.exit_quantity) || 0) +
          f.exitLegs.reduce((a, l) => a + (Number(l.quantity) || 0), 0);
        const remaining = Math.max(0, total - exited);
        return {
          ...f,
          exitLegs: [...f.exitLegs, { entry_date: today, entry_price: stopStr, quantity: String(remaining) }],
        };
      }
      return { ...f, exit_date: today, exit_price: stopStr };
    });
  };

  useEffect(() => {
    if (open) {
      // With exactly one account, new trades attach to it by default —
      // unassigned trades vanish from account-filtered views otherwise.
      const defaults =
        !trade && accounts.length === 1 ? { ...EMPTY, account_id: accounts[0].id } : EMPTY;
      setForm(trade ? fromTrade(trade) : defaults);
      setErrors({});
      setNewStrategyMode(false);
    }
  }, [open, trade, accounts]);

  const set = (key: Exclude<keyof FormState, "legs" | "exitLegs">) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const preview = useMemo(() => {
    const agg = form.legs.length > 0 ? aggregateLegs(form) : null;
    const entry = agg ? agg.avg : parseNumber(form.entry_price);
    const qty = agg ? agg.qty : parseNumber(form.quantity);
    const stop = parseNumber(form.initial_stop);
    const exit = parseNumber(form.exit_price);
    const commission = parseNumber(form.commission) ?? 0;
    const mult = parseNumber(form.multiplier);
    if (entry === null || Number.isNaN(entry) || qty === null || Number.isNaN(qty)) return null;
    const derived = deriveManualTradeFields({
      direction: form.direction,
      entry_price: entry,
      quantity: qty,
      initial_stop: stop !== null && !Number.isNaN(stop) ? stop : null,
      exit_date: form.exit_date || null,
      exit_price: exit !== null && !Number.isNaN(exit) ? exit : null,
      commission: Number.isNaN(commission) ? 0 : commission,
      multiplier: mult !== null && !Number.isNaN(mult) && mult > 0 ? mult : 1,
      asset_class: form.asset_class,
    });
    const r = derived.pnl !== null && derived.risk_amount ? derived.pnl / derived.risk_amount : null;
    return { ...derived, r };
  }, [form]);

  // Synced trades: prices/quantities/dates belong to the IB sync — only
  // journal fields are editable, so re-syncs and edits can't fight.
  const isSynced = trade?.source === "ib_flex";

  const validate = (): TradeInsert | Partial<TradeInsert> | null => {
    const next: Partial<Record<keyof FormState, string>> = {};
    const required = t("form.required");
    const invalid = t("form.invalidNumber");

    // Prices must be positive when provided (0 would book a fake total loss);
    // commission may be 0.
    const priceOptional: Array<Exclude<keyof FormState, "legs" | "exitLegs">> = ["initial_stop", "initial_target", "trailing_stop"];
    for (const key of priceOptional) {
      const v = parseNumber(form[key]);
      if (v !== null && (Number.isNaN(v) || v <= 0)) next[key] = invalid;
    }

    if (isSynced && trade) {
      setErrors(next);
      if (Object.keys(next).length > 0) return null;
      const stop = parseNumber(form.initial_stop);
      const risk_amount =
        stop !== null
          ? Math.round(Math.abs(trade.entry_price - stop) * trade.quantity * (trade.multiplier ?? 1) * 100) / 100
          : null;
      return {
        strategy: form.strategy.trim() || null,
        sector: form.sector.trim() || null,
        initial_stop: stop,
        initial_target: parseNumber(form.initial_target),
        trailing_stop: parseNumber(form.trailing_stop),
        risk_amount,
        notes: form.notes.trim() || null,
      };
    }

    if (!form.symbol.trim()) next.symbol = required;
    if (!form.entry_date) next.entry_date = required;

    const entry = parseNumber(form.entry_price);
    if (entry === null) next.entry_price = required;
    else if (Number.isNaN(entry) || entry <= 0) next.entry_price = invalid;

    const qty = parseNumber(form.quantity);
    if (qty === null) next.quantity = required;
    else if (Number.isNaN(qty) || qty <= 0) next.quantity = invalid;

    // Options routinely expire worthless — exit at exactly 0 is legitimate
    // there. Other classes keep the > 0 guard against fat-finger zeros.
    const allowZeroExit = form.asset_class === "option";
    const exitPrice = parseNumber(form.exit_price);
    if (
      exitPrice !== null &&
      (Number.isNaN(exitPrice) || exitPrice < 0 || (exitPrice === 0 && !allowZeroExit))
    ) {
      next.exit_price = invalid;
    }
    const commissionValue = parseNumber(form.commission);
    if (commissionValue !== null && (Number.isNaN(commissionValue) || commissionValue < 0)) next.commission = invalid;
    const multiplierValue = parseNumber(form.multiplier);
    if (multiplierValue === null || Number.isNaN(multiplierValue) || multiplierValue <= 0) next.multiplier = invalid;

    // Option contract identity: all three together (enables mark-to-market)
    // or none (journal-only entry).
    const strikeValue = parseNumber(form.option_strike);
    const contractParts = [
      form.asset_class === "option" && form.option_expiry !== "",
      form.asset_class === "option" && strikeValue !== null,
      form.asset_class === "option" && form.option_right !== "",
    ];
    const hasContract = contractParts.every(Boolean);
    if (form.asset_class === "option" && contractParts.some(Boolean) && !hasContract) {
      next.option_strike = t("form.optionContractIncomplete");
    }
    if (strikeValue !== null && (Number.isNaN(strikeValue) || strikeValue <= 0)) next.option_strike = invalid;

    const hasExitDate = form.exitLegs.length === 0 && form.exit_date !== "";
    const hasExitPrice =
      form.exitLegs.length === 0 &&
      exitPrice !== null && !Number.isNaN(exitPrice) && (exitPrice > 0 || allowZeroExit);
    if (form.exitLegs.length === 0) {
      if (hasExitDate !== hasExitPrice) {
        next[hasExitDate ? "exit_price" : "exit_date"] = t("form.exitPairHint");
      }
      if (hasExitDate && form.entry_date && form.exit_date < form.entry_date) {
        next.exit_date = t("form.exitAfterEntry");
      }
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return null;

    // Pyramid adds: aggregate every tranche into the row's avg/total.
    const agg = form.legs.length > 0 ? aggregateLegs(form) : null;
    if (form.legs.length > 0 && agg === null) {
      setErrors({ ...next, quantity: t("form.invalidNumber") });
      return null;
    }
    const effEntry = agg ? agg.avg : (entry as number);
    const effQty = agg ? agg.qty : (qty as number);
    const effDate = agg ? agg.date : form.entry_date;

    // Scale-out mode: the main exit fields are tranche #1, legs are #2+.
    const exitRows =
      form.exitLegs.length > 0
        ? [
            { entry_date: form.exit_date, entry_price: form.exit_price, quantity: form.exit_quantity },
            ...form.exitLegs,
          ]
        : [];
    const exitAgg = exitRows.length > 0 ? aggregateExitLegs(exitRows, allowZeroExit) : null;
    if (form.exitLegs.length > 0 && exitAgg === null) {
      setErrors({ ...next, exit_price: t("form.invalidNumber") });
      return null;
    }
    if (exitAgg && exitAgg.qty > effQty + 1e-9) {
      setErrors({ ...next, exit_price: t("form.exitQtyExceeds") });
      return null;
    }

    const commission = commissionValue ?? 0;
    const stop = parseNumber(form.initial_stop);
    const derived = deriveManualTradeFields({
      direction: form.direction,
      entry_price: effEntry,
      quantity: effQty,
      initial_stop: stop,
      exit_date: hasExitDate ? form.exit_date : null,
      exit_price: hasExitPrice ? exitPrice : null,
      commission,
      multiplier: multiplierValue as number,
      asset_class: form.asset_class,
    });

    const mult = multiplierValue as number;
    const dirSign = form.direction === "long" ? 1 : -1;
    let statusOut = derived.status;
    let exitDateOut: string | null = hasExitDate ? form.exit_date : null;
    let exitPriceOut: number | null = hasExitPrice ? exitPrice : null;
    let pnlOut = derived.pnl;
    if (exitAgg) {
      const fullyExited = Math.abs(exitAgg.qty - effQty) < 1e-9;
      const gross = Math.round((exitAgg.avg - effEntry) * dirSign * exitAgg.qty * mult * 100) / 100;
      if (fullyExited) {
        statusOut = "closed";
        exitDateOut = exitAgg.lastDate;
        exitPriceOut = exitAgg.avg;
        pnlOut = Math.round((gross - commission) * 100) / 100;
      } else {
        // Partial: stay open; realized (gross) portion rides in pnl and the
        // commission is charged at the final close.
        statusOut = "open";
        exitDateOut = null;
        exitPriceOut = null;
        pnlOut = gross;
      }
    }

    return {
      account_id: form.account_id || null,
      symbol: form.symbol.trim().toUpperCase(),
      asset_class: form.asset_class,
      multiplier: multiplierValue as number,
      option_expiry: form.asset_class === "option" && hasContract ? form.option_expiry : null,
      option_strike: form.asset_class === "option" && hasContract ? strikeValue : null,
      option_right: form.asset_class === "option" && hasContract ? (form.option_right as "C" | "P") : null,
      direction: form.direction,
      status: statusOut,
      strategy: form.strategy.trim() || null,
      sector: form.sector.trim() || null,
      entry_date: effDate,
      entry_price: effEntry,
      quantity: effQty,
      entry_legs: agg ? agg.legs : null,
      initial_stop: stop,
      initial_target: parseNumber(form.initial_target),
      trailing_stop: parseNumber(form.trailing_stop),
      exit_date: exitDateOut,
      exit_price: exitPriceOut,
      exit_legs: exitAgg ? exitAgg.legs : null,
      commission,
      risk_amount: derived.risk_amount,
      pnl: pnlOut,
      notes: form.notes.trim() || null,
    };
  };

  const onSubmit = async () => {
    const values = validate();
    if (!values) return;
    try {
      await saveTrade.mutateAsync({ id: trade?.id, values });
      // A strategy minted inline joins the managed list on the Strategy tab.
      const strategyName = form.strategy.trim();
      if (strategyName && !strategies.some((s) => s.name === strategyName)) {
        ensureStrategy.mutate(strategyName);
      }
      toast.success(t("trades.saved"));
      onOpenChange(false);
    } catch {
      toast.error(t("common.error"));
    }
  };

  const onDelete = async () => {
    if (!trade) return;
    try {
      await deleteTrade.mutateAsync(trade.id);
      toast.success(t("trades.deleted"));
      onOpenChange(false);
    } catch {
      toast.error(t("common.error"));
    }
  };

  const field = (
    key: Exclude<keyof FormState, "legs" | "exitLegs">,
    label: string,
    props?: { type?: string; placeholder?: string; step?: string; disabled?: boolean },
  ) => (
    <div className="space-y-1">
      <Label htmlFor={key} className="text-xs">
        {label}
      </Label>
      <Input
        id={key}
        type={props?.type ?? "text"}
        step={props?.step}
        placeholder={props?.placeholder}
        value={form[key]}
        onChange={(e) => set(key)(e.target.value)}
        className="h-9"
        disabled={props?.disabled}
      />
      {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{trade ? t("trades.edit") : t("trades.add")}</DialogTitle>
          </DialogHeader>

          {isSynced && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              {t("common.syncedReadOnly")}
            </p>
          )}

          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("trade.basicSection")}
            </span>
            <div className="flex-1">
              <Separator />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {field("symbol", t("trade.symbol"), { disabled: isSynced })}
            <div className="space-y-1">
              <Label className="text-xs">{t("trade.direction")}</Label>
              <Select value={form.direction} onValueChange={(v) => set("direction")(v)} disabled={isSynced}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="long">{t("trade.longBadge")}</SelectItem>
                  <SelectItem value="short">{t("trade.shortBadge")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("trade.account")}</Label>
              <Select
                value={form.account_id || "none"}
                onValueChange={(v) => set("account_id")(v === "none" ? "" : v)}
                disabled={isSynced}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">{t("trade.assetClass")}</Label>
              <Select
                value={form.asset_class}
                onValueChange={(v) => {
                  const assetClass = v as AssetClass;
                  setForm((f) => ({
                    ...f,
                    asset_class: assetClass,
                    // Options default to the standard 100-share contract;
                    // futures point values vary, so leave those to the user.
                    multiplier:
                      assetClass === "option"
                        ? f.multiplier === "1" || f.multiplier === ""
                          ? "100"
                          : f.multiplier
                        : assetClass === "futures"
                          ? f.multiplier
                          : "1",
                  }));
                }}
                disabled={isSynced}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSET_CLASSES.map((ac) => (
                    <SelectItem key={ac} value={ac}>
                      {t(`assetClass.${ac}` as const)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {form.asset_class === "option" || form.asset_class === "futures" ? (
              field("multiplier", t("trade.multiplier"), { type: "number", step: "1", disabled: isSynced })
            ) : (
              <div />
            )}
            <div />

            {form.asset_class === "option" && (
              <>
                {field("option_expiry", t("trade.optionExpiry"), { type: "date" })}
                {field("option_strike", t("trade.optionStrike"), { type: "number", step: "0.5" })}
                <div className="space-y-1">
                  <Label className="text-xs">{t("trade.optionRight")}</Label>
                  <Select
                    value={form.option_right || "none"}
                    onValueChange={(v) => set("option_right")(v === "none" ? "" : v)}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      <SelectItem value="C">Call</SelectItem>
                      <SelectItem value="P">Put</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("trade.entrySection")}
            </span>
            <div className="flex-1">
              <Separator />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {field("entry_date", t("trade.entryDate"), { type: "date", disabled: isSynced })}
            {field("entry_price", t("trade.entryPrice"), { type: "number", step: "0.01", disabled: isSynced })}
            {field("quantity", t("trade.quantity"), { type: "number", step: "1", disabled: isSynced })}

            {field("initial_stop", t("trade.initialStop"), { type: "number", step: "0.01" })}
            {field("initial_target", t("trade.initialTarget"), { type: "number", step: "0.01" })}
            {field("trailing_stop", t("trade.trailingStop"), { type: "number", step: "0.01" })}
          </div>

          {form.legs.map((leg, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">{t("trade.entryDate")} #{i + 2}</Label>
                <Input
                  type="date"
                  className="h-9"
                  value={leg.entry_date}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      legs: f.legs.map((l, k) => (k === i ? { ...l, entry_date: e.target.value } : l)),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t("trade.entryPrice")} #{i + 2}</Label>
                <Input
                  type="number"
                  step="0.01"
                  className="h-9"
                  value={leg.entry_price}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      legs: f.legs.map((l, k) => (k === i ? { ...l, entry_price: e.target.value } : l)),
                    }))
                  }
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">{t("trade.quantity")} #{i + 2}</Label>
                  <Input
                    type="number"
                    step="1"
                    className="h-9"
                    value={leg.quantity}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        legs: f.legs.map((l, k) => (k === i ? { ...l, quantity: e.target.value } : l)),
                      }))
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 px-2 text-muted-foreground"
                  onClick={() => setForm((f) => ({ ...f, legs: f.legs.filter((_, k) => k !== i) }))}
                >
                  ✕
                </Button>
              </div>
            </div>
          ))}

          {!isSynced && (
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    legs: [
                      ...f.legs,
                      { entry_date: new Date().toISOString().slice(0, 10), entry_price: "", quantity: "" },
                    ],
                  }))
                }
              >
                {t("trade.addLeg")}
              </Button>
              {form.legs.length > 0 && (() => {
                const agg = aggregateLegs(form);
                return agg ? (
                  <span className="text-xs text-muted-foreground">
                    {t("trade.legTotal")}: {agg.qty.toLocaleString("en-US")} · {t("trade.avgEntry")}{" "}
                    <span className="font-stat">{formatUsd(agg.avg)}</span>
                  </span>
                ) : null;
              })()}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("trade.exitSection")}
            </span>
            <div className="flex-1">
              <Separator />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {field("exit_date", form.exitLegs.length > 0 ? `${t("trade.exitDate")} #1` : t("trade.exitDate"), { type: "date", disabled: isSynced })}
            {field("exit_price", form.exitLegs.length > 0 ? `${t("trade.exitPrice")} #1` : t("trade.exitPrice"), { type: "number", step: "0.01", disabled: isSynced })}
            {form.exitLegs.length > 0
              ? field("exit_quantity", `${t("trade.quantity")} #1`, { type: "number", step: "1" })
              : field("commission", t("trade.commission"), { type: "number", step: "0.01", disabled: isSynced })}
          </div>

          {form.exitLegs.map((leg, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">{t("trade.exitDate")} #{i + 2}</Label>
                <Input
                  type="date"
                  className="h-9"
                  value={leg.entry_date}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      exitLegs: f.exitLegs.map((l, k) => (k === i ? { ...l, entry_date: e.target.value } : l)),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t("trade.exitPrice")} #{i + 2}</Label>
                <Input
                  type="number"
                  step="0.01"
                  className="h-9"
                  value={leg.entry_price}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      exitLegs: f.exitLegs.map((l, k) => (k === i ? { ...l, entry_price: e.target.value } : l)),
                    }))
                  }
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">{t("trade.quantity")} #{i + 2}</Label>
                  <Input
                    type="number"
                    step="1"
                    className="h-9"
                    value={leg.quantity}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        exitLegs: f.exitLegs.map((l, k) => (k === i ? { ...l, quantity: e.target.value } : l)),
                      }))
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 px-2 text-muted-foreground"
                  onClick={() => setForm((f) => ({ ...f, exitLegs: f.exitLegs.filter((_, k) => k !== i) }))}
                >
                  ✕
                </Button>
              </div>
            </div>
          ))}

          {form.exitLegs.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {field("commission", t("trade.commission"), { type: "number", step: "0.01", disabled: isSynced })}
            </div>
          )}

          {!isSynced && (
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm((f) => {
                    const agg = aggregateLegs(f);
                    const total = agg ? agg.qty : Number(f.quantity) || 0;
                    const exited =
                      (Number(f.exit_quantity) || 0) +
                      f.exitLegs.reduce((a, l) => a + (Number(l.quantity) || 0), 0);
                    const remaining = Math.max(0, total - exited);
                    return {
                      ...f,
                      exitLegs: [
                        ...f.exitLegs,
                        {
                          entry_date: new Date().toISOString().slice(0, 10),
                          entry_price: "",
                          quantity: remaining > 0 ? String(remaining) : "",
                        },
                      ],
                    };
                  })
                }
              >
                {t("trade.addExitLeg")}
              </Button>
              {form.exitLegs.length > 0 && (() => {
                const entryAgg = aggregateLegs(form);
                const total = entryAgg ? entryAgg.qty : Number(form.quantity) || 0;
                const exitAgg = aggregateExitLegs(
                  [
                    { entry_date: form.exit_date, entry_price: form.exit_price, quantity: form.exit_quantity },
                    ...form.exitLegs,
                  ],
                  form.asset_class === "option",
                );
                return exitAgg ? (
                  <span className="text-xs text-muted-foreground">
                    {t("trade.exited")}: {exitAgg.qty.toLocaleString("en-US")} / {total.toLocaleString("en-US")} ·{" "}
                    {t("trade.avgExit")} <span className="font-stat">{formatUsd(exitAgg.avg)}</span>
                  </span>
                ) : null;
              })()}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("trade.notesSection")}
            </span>
            <div className="flex-1">
              <Separator />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("trade.strategy")}</Label>
              {newStrategyMode ? (
                <Input
                  autoFocus
                  className="h-9"
                  placeholder={t("trade.strategyNewPlaceholder")}
                  value={form.strategy}
                  onChange={(e) => set("strategy")(e.target.value)}
                  onBlur={() => {
                    if (!form.strategy.trim()) setNewStrategyMode(false);
                  }}
                />
              ) : (
                <Select
                  value={form.strategy || "none"}
                  onValueChange={(v) => {
                    if (v === "__new__") {
                      set("strategy")("");
                      setNewStrategyMode(true);
                    } else {
                      set("strategy")(v === "none" ? "" : v);
                    }
                  }}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {strategyOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                    <SelectItem value="__new__">{t("trade.strategyNew")}</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("trade.sector")}</Label>
              <Select
                value={form.sector || "none"}
                onValueChange={(v) => set("sector")(v === "none" ? "" : v)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {SECTORS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {sectorLabel(s.value, langPick)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div />
          </div>

          <div className="space-y-1">
            <Label htmlFor="notes" className="text-xs">
              {t("trade.notes")}
            </Label>
            <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes")(e.target.value)} />
          </div>

          {stopCross && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-loss/40 bg-loss/[0.08] px-3 py-2">
              <span className="text-sm text-loss">
                {form.direction === "long" ? t("stopHit.long") : t("stopHit.short")}：{formatUsd(stopCross.price)} vs{" "}
                {formatUsd(stopCross.stop)}
              </span>
              <Button type="button" size="sm" variant="destructive" onClick={closeAtStop}>
                {t("stopHit.closeAtStop")}
              </Button>
            </div>
          )}

          {preview && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm">
              <span>
                {t("form.riskPreview")}:{" "}
                <span className="font-stat">{preview.risk_amount === null ? "—" : formatUsd(preview.risk_amount)}</span>
              </span>
              <span>
                {t("form.pnlPreview")}:{" "}
                <span className="font-stat">{preview.pnl === null ? "—" : formatUsd(preview.pnl)}</span>
                {preview.r !== null && <span className="ml-1 font-stat text-muted-foreground">({formatR(preview.r)})</span>}
              </span>
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <div>
              {trade && (
                <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                  {t("trades.delete")}
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={onSubmit} disabled={saveTrade.isPending}>
                {t("common.save")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("trades.delete")}
        description={t("trades.deleteConfirm")}
        destructive
        onConfirm={onDelete}
      />
    </>
  );
}
