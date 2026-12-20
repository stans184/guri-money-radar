"""로컬 연구 실행기: 가격 CSV + 신호 CSV → 방향성·급락 경보 보고서 (local_state 전용).

사용:
  uv run --project pipeline --extra local python -m guri_pipeline.research.cli \\
      --prices ../local_state/research/spx.csv --signals ../local_state/research/signals.csv \\
      --out ../local_state/research/report.json

prices.csv: date,close   signals.csv: available_at(ISO, tz 포함)
"""

from __future__ import annotations

import argparse
import csv
import json
import statistics
from datetime import date
from pathlib import Path

from ..local_config import is_local_output
from ..timeutil import parse_dt
from . import baselines, events, outcomes


def load_prices(p: Path) -> outcomes.PriceSeries:
    with p.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: r["date"])
    return outcomes.PriceSeries([date.fromisoformat(r["date"]) for r in rows], [float(r["close"]) for r in rows])


def compare_events(prices: outcomes.PriceSeries, flags: list[bool], threshold: float) -> dict:
    """종가로 산출한 SMA 조건도 다음 거래일부터 평가한다. 인덱스는 공통 구간 기준이다."""
    sma = baselines.below_sma(prices.closes)
    start = next((i + 1 for i, value in enumerate(sma[:-1]) if value is not None), None)
    if start is None:
        return {"common_period": None, "signal": events.evaluate(prices, flags, threshold), "sma200_only": None}
    common = outcomes.PriceSeries(prices.dates[start:], prices.closes[start:])
    return {
        "common_period": {"start": common.dates[0].isoformat(), "end": common.dates[-1].isoformat(), "trading_days": len(common.dates)},
        "signal": events.evaluate(common, flags[start:], threshold),
        "sma200_only": events.evaluate(common, [bool(x) for x in sma[start - 1 : -1]], threshold),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prices", required=True)
    ap.add_argument("--signals", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--threshold", type=float, default=-0.10)
    a = ap.parse_args(argv)
    out = Path(a.out)
    if not is_local_output(out):
        raise SystemExit("research output must stay under local_state/ (never in the public repo)")
    prices = load_prices(Path(a.prices))
    with Path(a.signals).open(encoding="utf-8") as f:
        times = [parse_dt(r["available_at"]) for r in csv.DictReader(f)]
    starts = {i for t in times if (i := outcomes.next_tradable_index(prices, t)) is not None}
    flags = [i in starts for i in range(len(prices.closes))]
    losses = [outcomes.min_close_return(prices, i) for i in sorted(starts)]
    report = {
        "direction": outcomes.direction_report(prices, times),
        "risk": {
            "min_close_le_-10pct_share": _share(losses, -0.10),
            "threshold": a.threshold,
            "min_close_le_threshold_share": _share(losses, a.threshold),
            "mdd_median": _median([outcomes.max_drawdown(prices, i) for i in sorted(starts)]),
        },
        "events": compare_events(prices, flags, a.threshold),
        "notice": "연구 결과는 매매 신호가 아니다. 사건 수가 적으면 사건별 결과를 공개하고 일반화를 유보한다.",
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"wrote {out}")
    return 0


def _share(vals, thr):
    xs = [v for v in vals if v is not None]
    return (sum(1 for v in xs if outcomes.at_or_below(v, thr)) / len(xs)) if xs else None


def _median(vals):
    xs = [v for v in vals if v is not None]
    return statistics.median(xs) if xs else None


if __name__ == "__main__":
    raise SystemExit(main())
