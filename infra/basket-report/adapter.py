"""yfinance-compatible frames backed by our Polygon-sourced basket_bars table.

adapter.download(tickers, start=...) returns a DataFrame shaped like
yf.download's default: MultiIndex columns (Field, Ticker) with fields
Open/High/Low/Close and a DatetimeIndex — which is all the report uses.
The whole table is loaded once per process and per-basket calls subset it.
"""

import os

import pandas as pd
import psycopg2

_cache = None


def _load(start):
    global _cache
    if _cache is None:
        conn = psycopg2.connect(os.environ["SUPABASE_DB_URL"])
        try:
            df = pd.read_sql(
                """
                select ticker, trade_date,
                       o::float8 as o, h::float8 as h, l::float8 as l, c::float8 as c
                from basket_bars
                where trade_date >= %s and ticker <> '_HOLIDAY_'
                order by trade_date
                """,
                conn,
                params=[start],
            )
        finally:
            conn.close()
        frames = {}
        for field, col in [("Open", "o"), ("High", "h"), ("Low", "l"), ("Close", "c")]:
            frames[field] = df.pivot(index="trade_date", columns="ticker", values=col)
        _cache = pd.concat(frames, axis=1).sort_index(axis=1)
        _cache.index = pd.to_datetime(_cache.index)
    return _cache


def download(tickers, start=None, **_kwargs):
    base = _load(start)
    have = [t for t in dict.fromkeys(tickers) if t in base["Close"].columns]
    if not have:
        return pd.DataFrame()
    return base.loc[:, (slice(None), have)]
