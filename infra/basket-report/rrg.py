"""Basket Summary RRG — equal-weight basket rotation vs $VTI.

Rebuilt from Rex's reference image (no original script): JdK-style RS-Ratio /
RS-Momentum approximation with a 5-trading-day trail per basket, quadrant
shading, category colouring and quadrant counts. Data comes from basket_bars
via adapter (same cache the report uses).

RS math (smoothed z-score approximation of the JdK indicators — raw daily
ratios are far too jagged to plot):
    rs        = 100 · basket_index / VTI, smoothed with a 5-day EMA
    rs_ratio  = 100 + zscore(rs_smooth, 63)
    rs_mom    = 100 + zscore(5-day change of rs_ratio, 63)
"""

import os
import re

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

import adapter

# Category colours read off the reference chart; edit freely.
CATEGORY_COLORS = {
    "Growth": "#E8A33D",
    "Commodities": "#5BB8E8",
    "Defensive": "#E86A5B",
    "Interest Sensitive": "#B07CE8",
    "Healthcare": "#FFFFFF",
}

BASKET_CATEGORY = {
    "Growth": [
        "1. 3D PRNT", "2. AI", "3. ARKK", "4. AUTO DRIVE", "5. BATTERIES",
        "9. COMMUNICATION EQUIPMENT", "10. CRM", "11. CRYPTO MINING",
        "12. CRYPTO NON MINING", "13. CYBER SECURITY", "14. DATA CENTERS",
        "15. DATA STORAGE", "16. DRONES", "17. EDGE CLOUD", "18. ELECTRIFICATION",
        "19. EV", "20. FINTECH", "21. FUEL CELL", "22. GAMBLING",
        "23. GAMBLING ONLINE", "24. INTERNET B2C", "26. LIDAR", "27. MAG7",
        "28. MEME", "29. NVIDIA VC", "30. OPTICAL", "31. PAYMENT PROCESSING",
        "32. QQQE", "33. QUANTUM COMPUTING", "35. ROBOTICS", "36. SEMICONDUCTORS",
        "37. SEMIS AI", "38. SEMIS NON AI", "39. SEMIS POWER", "40. SOFTWARE",
        "41. SPACE", "42. STARGATE",
    ],
    "Commodities": [
        "6. CANNABIS", "7. CHINA", "8. CHINA EV", "25. KOREA", "43. ALUMINUM",
        "44. ARGENTINA", "45. BRAZIL", "46. COAL", "47. COAL COKING",
        "48. ENERGY SHIPPING", "50. LITHIUM", "51. LNG", "52. MINERS",
        "53. OIL AND GAS DOWNSTREAM", "54. OIL AND GAS DRILLING",
        "55. OIL AND GAS EQUIPMENT AND SERVICES", "56. OIL AND GAS MIDSTREAM",
        "57  OIL AND GAS UPSTREAM", "58. RARE EARTH", "59. SOLAR", "60  STEEL",
        "61. URANIUM AND NUCLEAR", "64. EUROPE", "68. MARINE SHIPPING",
    ],
    "Defensive": [
        "34. RESTAURANTS", "49. FERTILIZERS", "62. AGRIBUSINESS", "63. CHEMICALS",
        "65. GOVERNMENT CONTRACTORS", "66. INDUSTRIAL DISTRIBUTION",
        "67. INT FREIGHT AND LOGISTICS", "69. RAILROAD", "70. SPECIALTY RETAIL",
        "74. DEPARTMENT STORES",
    ],
    "Interest Sensitive": [
        "71. AIRLINES US", "72. CAR DEALERS", "73. CRUISE",
        "75. ENGINEERING & CONSTRUCTION", "76. HOMEBUILDING",
        "77. INSURANCE BROKERS", "78. REGIONAL BANK", "79. REIT-SPECIALTY",
    ],
    "Healthcare": [
        "80. AI DRUG DEVELOPMENT", "81. GENOMICS", "82. GLP1", "83. PSYCHEDELICS",
        "84. TELEHEALTH", "85. VACCINE", "86. HEALTH INSURANCE",
    ],
}
CATEGORY_OF = {name: cat for cat, names in BASKET_CATEGORY.items() for name in names}

RS_WINDOW = 63
MOM_WINDOW = 5
TRAIL_DAYS = 5


def _short_name(basket_name: str) -> str:
    return re.sub(r"^\d+\.?\s*", "", basket_name).strip()


def _equal_weight_index(close: pd.DataFrame) -> pd.Series:
    daily = close.pct_change().mean(axis=1).fillna(0)
    return (1 + daily).cumprod() * 100


def generate(baskets: dict, buffer_start: str, out_path: str) -> str:
    frame = adapter.download(sorted({t for lst in baskets.values() for t in lst} | {"VTI"}), start=buffer_start)
    close_all = frame["Close"].ffill().bfill()
    vti = close_all["VTI"]

    points = []
    for name, members in baskets.items():
        cols = [t for t in members if t in close_all.columns]
        if len(cols) < 2:
            continue
        index = _equal_weight_index(close_all[cols])
        rs = (100 * index / vti).ewm(span=5, adjust=False).mean()
        mean = rs.rolling(RS_WINDOW).mean()
        std = rs.rolling(RS_WINDOW).std()
        rs_ratio = 100 + (rs - mean) / std
        mom_raw = rs_ratio.diff(MOM_WINDOW)
        mom_mean = mom_raw.rolling(RS_WINDOW).mean()
        mom_std = mom_raw.rolling(RS_WINDOW).std()
        rs_mom = 100 + (mom_raw - mom_mean) / mom_std
        tail_x = rs_ratio.dropna().iloc[-TRAIL_DAYS:]
        tail_y = rs_mom.dropna().iloc[-TRAIL_DAYS:]
        if len(tail_x) < 2 or len(tail_y) < 2:
            continue
        n = min(len(tail_x), len(tail_y))
        points.append({
            "name": _short_name(name),
            "cat": CATEGORY_OF.get(name, "Growth"),
            "xs": tail_x.iloc[-n:].tolist(),
            "ys": tail_y.iloc[-n:].tolist(),
        })

    latest_date = close_all.index[-1].strftime("%Y-%m-%d")

    fig, ax = plt.subplots(figsize=(20, 15), facecolor="#0B0E13")
    ax.set_facecolor("#0B0E13")

    xs_all = [p["xs"][-1] for p in points]
    ys_all = [p["ys"][-1] for p in points]
    pad = 1.5
    x_lo, x_hi = min(xs_all + [98]) - pad, max(xs_all + [102]) + pad
    y_lo, y_hi = min(ys_all + [98]) - pad, max(ys_all + [102]) + pad

    # Quadrant shading + labels
    ax.axhspan(100, y_hi, xmin=0, xmax=(100 - x_lo) / (x_hi - x_lo), color="#12253A", zorder=0)
    ax.axhspan(100, y_hi, xmin=(100 - x_lo) / (x_hi - x_lo), xmax=1, color="#0F2B1D", zorder=0)
    ax.axhspan(y_lo, 100, xmin=0, xmax=(100 - x_lo) / (x_hi - x_lo), color="#2B1416", zorder=0)
    ax.axhspan(y_lo, 100, xmin=(100 - x_lo) / (x_hi - x_lo), xmax=1, color="#2B2412", zorder=0)
    ax.axhline(100, color="#AAAAAA", ls="--", lw=1)
    ax.axvline(100, color="#AAAAAA", ls="--", lw=1)
    ax.text(0.02, 0.97, "Improving", transform=ax.transAxes, color="#4D9FE8", fontsize=22, weight="bold", va="top")
    ax.text(0.98, 0.97, "Leading", transform=ax.transAxes, color="#3DBB6E", fontsize=22, weight="bold", va="top", ha="right")
    ax.text(0.02, 0.03, "Lagging", transform=ax.transAxes, color="#E8564D", fontsize=22, weight="bold", va="bottom")
    ax.text(0.98, 0.03, "Weakening", transform=ax.transAxes, color="#D8B33D", fontsize=22, weight="bold", va="bottom", ha="right")

    counts = {"Improving": 0, "Leading": 0, "Lagging": 0, "Weakening": 0}
    for p in points:
        x, y = p["xs"][-1], p["ys"][-1]
        if x >= 100 and y >= 100:
            counts["Leading"] += 1
        elif x < 100 and y >= 100:
            counts["Improving"] += 1
        elif x < 100:
            counts["Lagging"] += 1
        else:
            counts["Weakening"] += 1
        color = CATEGORY_COLORS[p["cat"]]
        ax.plot(p["xs"], p["ys"], color=color, lw=1.1, alpha=0.65, zorder=2)
        ax.plot(p["xs"][0], p["ys"][0], "o", color=color, ms=5, mfc="none", zorder=3)
        ax.plot(x, y, "*", color=color, ms=11, zorder=4)
        ax.annotate(p["name"], (x, y), xytext=(5, 4), textcoords="offset points",
                    color=color, fontsize=8.5, weight="bold", zorder=5)

    for cat, color in CATEGORY_COLORS.items():
        ax.plot([], [], color=color, lw=2, label=cat)
    ax.plot([], [], "o", color="#CCCCCC", mfc="none", label="Start")
    ax.plot([], [], "*", color="#CCCCCC", label="Current")
    legend = ax.legend(loc="upper right", facecolor="#151A22", edgecolor="#333333", fontsize=11)
    for text in legend.get_texts():
        text.set_color("#DDDDDD")

    ax.set_xlim(x_lo, x_hi)
    ax.set_ylim(y_lo, y_hi)
    ax.tick_params(colors="#999999")
    for spine in ax.spines.values():
        spine.set_color("#333333")
    ax.set_xlabel("RS-Ratio  (vs VTI)", color="#CCCCCC", fontsize=13)
    ax.set_ylabel("RS-Momentum", color="#CCCCCC", fontsize=13)
    fig.suptitle(
        f"Basket Summary RRG  |  Equal-Weight Baskets vs $VTI\nTrail = last {TRAIL_DAYS} trading days   •   {latest_date}",
        color="#FFFFFF", fontsize=17, weight="bold",
    )
    ax.set_title(
        f"Current Quadrant Count →  Improving: {counts['Improving']}  |  Lagging: {counts['Lagging']}  |  "
        f"Leading: {counts['Leading']}  |  Weakening: {counts['Weakening']}",
        color="#AAAAAA", fontsize=11, pad=12,
    )
    fig.savefig(out_path, dpi=160, bbox_inches="tight", facecolor="#0B0E13")
    plt.close(fig)
    return latest_date
