"""Lambda entry: run the basket report against basket_bars, upload the PDF to
Supabase Storage as reports/basket/<latest-trade-date>.pdf."""

import ast
import datetime
import os
import re
import subprocess

import requests


def _latest_bars_date():
    import psycopg2

    conn = psycopg2.connect(os.environ["SUPABASE_DB_URL"])
    try:
        with conn.cursor() as cur:
            cur.execute("select max(trade_date) from public.basket_bars where ticker <> '_HOLIDAY_'")
            row = cur.fetchone()
            return row[0].isoformat() if row and row[0] else None
    finally:
        conn.close()


def _report_exists(date):
    resp = requests.head(
        f"{os.environ['SUPABASE_URL']}/storage/v1/object/reports/basket/{date}.pdf",
        headers={"Authorization": f"Bearer {os.environ['SERVICE_ROLE_KEY']}"},
        timeout=30,
    )
    return resp.status_code == 200


def lambda_handler(event, context):
    # Hourly-probe guard: generate only when the newest session's bars have
    # landed AND its PDF is not in storage yet. Everything else is a cheap
    # no-op, so the schedule can fire every hour alongside the breadth probes.
    latest = _latest_bars_date()
    if latest is None:
        return {"skipped": "no bars"}
    if not (event or {}).get("force") and _report_exists(latest):
        return {"skipped": "already generated", "date": latest}

    env = dict(
        os.environ,
        SKIP_PNG="1",
        MPLCONFIGDIR="/tmp/mpl",
        OUTPUT_DIR="/tmp/Basket_Charts",
        OUTPUT_PDF="/tmp/Basket_Report.pdf",
    )
    run = subprocess.run(
        ["python", "/var/task/report.py"],
        capture_output=True,
        text=True,
        env=env,
        cwd="/tmp",
        timeout=820,
    )
    print(run.stdout[-4000:])
    if run.returncode != 0:
        print(run.stderr[-4000:])
        raise RuntimeError(f"report.py exited {run.returncode}")

    date = next(
        (line.split("=", 1)[1].strip() for line in run.stdout.splitlines() if line.startswith("LATEST_DATE=")),
        datetime.date.today().isoformat(),
    )

    with open("/tmp/Basket_Report.pdf", "rb") as f:
        pdf = f.read()
    resp = requests.post(
        f"{os.environ['SUPABASE_URL']}/storage/v1/object/reports/basket/{date}.pdf",
        data=pdf,
        headers={
            "Authorization": f"Bearer {os.environ['SERVICE_ROLE_KEY']}",
            "Content-Type": "application/pdf",
            "x-upsert": "true",
        },
        timeout=120,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"storage upload {resp.status_code}: {resp.text[:300]}")

    # RRG rotation chart (same data, separate PNG shown inline in the app).
    src = open("/var/task/report.py").read()
    match = re.search(r"baskets = (\{.*?\n\})", src, re.S)
    baskets = ast.literal_eval(match.group(1))
    buffer_start = (datetime.date.today() - datetime.timedelta(days=550)).isoformat()
    import rrg  # noqa: E402  (heavy matplotlib import kept off the cold path)

    rrg_date = rrg.generate(baskets, buffer_start, "/tmp/Basket_RRG.png")
    with open("/tmp/Basket_RRG.png", "rb") as f:
        png = f.read()
    resp = requests.post(
        f"{os.environ['SUPABASE_URL']}/storage/v1/object/reports/basket-rrg/{rrg_date}.png",
        data=png,
        headers={
            "Authorization": f"Bearer {os.environ['SERVICE_ROLE_KEY']}",
            "Content-Type": "image/png",
            "x-upsert": "true",
        },
        timeout=120,
    )
    if resp.status_code not in (200, 201):
        raise RuntimeError(f"rrg upload {resp.status_code}: {resp.text[:300]}")
    return {"date": date, "pdf_bytes": len(pdf), "rrg_date": rrg_date, "rrg_bytes": len(png)}
