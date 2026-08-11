"""Lambda entry: run the basket report against basket_bars, upload the PDF to
Supabase Storage as reports/basket/<latest-trade-date>.pdf."""

import ast
import datetime
import os
import re
import subprocess

import requests


def lambda_handler(event, context):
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
