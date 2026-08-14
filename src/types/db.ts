// Hand-written row types for v1. Once the cloud project exists, replace with
// generated types (supabase gen types) and keep this file as the re-export point.

export type Broker = "manual" | "ibkr";
export type TradeDirection = "long" | "short";
export type TradeStatus = "open" | "closed";
export type TradeSource = "manual" | "ib_flex";
export type AssetClass = "stock" | "etf" | "option" | "futures" | "forex" | "crypto";

export interface Profile {
  id: string;
  display_name: string | null;
  language: string;
  base_currency: string;
  capital: number | null;
  risk_pct: number;
  /** Gates the 分析 page — market breadth and the basket reports. Server-side
   *  the column is not client-writable, so this can only be granted in the DB. */
  is_analyst: boolean;
  created_at: string;
  updated_at: string;
}

export interface MarketBreadthRow {
  trade_date: string;
  universe: number;
  up4: number;
  down4: number;
  ratio5: number | null;
  ratio10: number | null;
  up25q: number | null;
  down25q: number | null;
  up25m: number | null;
  down25m: number | null;
  up50m: number | null;
  down50m: number | null;
  up13_34: number | null;
  down13_34: number | null;
  up20_5: number | null;
  down20_5: number | null;
  t2108: number | null;
  spx: number | null;
}

export interface NavSnapshot {
  user_id: string;
  snapshot_date: string;
  nav: number;
  cash: number;
  equity_market: number;
  unrealized: number;
  realized_cum: number;
  created_at: string;
}

export interface Strategy {
  id: string;
  user_id: string;
  name: string;
  color: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TradingAccount {
  id: string;
  user_id: string;
  name: string;
  broker: Broker;
  base_currency: string;
  starting_capital: number | null;
  created_at: string;
}

export interface IbConnection {
  id: string;
  user_id: string;
  account_id: string;
  flex_query_id: string;
  status: "active" | "syncing" | "error" | "expired";
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface Execution {
  id: string;
  user_id: string;
  account_id: string;
  source: string;
  broker_exec_id: string;
  order_id: string | null;
  symbol: string;
  asset_class: string;
  currency: string;
  fx_rate: number;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  commission: number;
  fees: number;
  executed_at: string;
  created_at: string;
}

export interface TradeLeg {
  date: string;
  price: number;
  qty: number;
}

export interface Trade {
  id: string;
  user_id: string;
  account_id: string | null;
  source: TradeSource;
  import_key: string | null;
  symbol: string;
  asset_class: AssetClass;
  multiplier: number;
  option_expiry: string | null;
  option_strike: number | null;
  option_right: "C" | "P" | null;
  entry_legs: TradeLeg[] | null;
  exit_legs: TradeLeg[] | null;
  direction: TradeDirection;
  status: TradeStatus;
  strategy: string | null;
  sector: string | null;
  currency: string;
  fx_rate: number;
  entry_date: string;
  entry_price: number;
  quantity: number;
  initial_stop: number | null;
  initial_target: number | null;
  trailing_stop: number | null;
  exit_date: string | null;
  exit_price: number | null;
  commission: number;
  risk_amount: number | null;
  pnl: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TradeInsert {
  account_id?: string | null;
  source?: TradeSource;
  import_key?: string | null;
  symbol: string;
  asset_class?: AssetClass;
  multiplier?: number;
  option_expiry?: string | null;
  option_strike?: number | null;
  option_right?: "C" | "P" | null;
  entry_legs?: TradeLeg[] | null;
  exit_legs?: TradeLeg[] | null;
  direction: TradeDirection;
  status: TradeStatus;
  strategy?: string | null;
  sector?: string | null;
  currency?: string;
  fx_rate?: number;
  entry_date: string;
  entry_price: number;
  quantity: number;
  initial_stop?: number | null;
  initial_target?: number | null;
  trailing_stop?: number | null;
  exit_date?: string | null;
  exit_price?: number | null;
  commission?: number;
  risk_amount?: number | null;
  pnl?: number | null;
  notes?: string | null;
}
