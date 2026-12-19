"""로컬 연구 실행기: 가격 CSV + 신호 CSV → 방향성·급락 경보·원화 분해 보고서 (local_state 전용).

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
from datetime import date
from pathlib import Path

from ..timeutil import parse_dt
from . import baselines, events, outcomes


def load_prices(p: Path) -> outcomes.PriceSeries:
    rows = list(csv.DictReader(p.open(encoding="utf-8")))
    rows.sort(key=lambda r: r["date"])
    return outcomes.PriceSeries([date.fromisoformat(r["date"]) for r in rows], [float(r["close"]) for r in rows])


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prices", required=True)
    ap.add_argument("--signals", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--threshold", type=float, default=-0.10)
    a = ap.parse_args(argv)
    out = Path(a.out)
    if "local_state" not in out.resolve().as_posix():
        raise SystemExit("research output must stay under local_state/ (never in the public repo)")
    prices = load_prices(Path(a.prices))
    times = [parse_dt(r["available_at"]) for r in csv.DictReader(Path(a.signals).open(encoding="utf-8"))]
    starts = {i for t in times if (i := outcomes.next_tradable_index(prices, t)) is not None}
    flags = [i in starts for i in range(len(prices.closes))]
    sma = baselines.below_sma(prices.closes)
    report = {
        "direction": outcomes.direction_report(prices, times),
        "risk": {
            "min_close_le_-10pct_share": _share([outcomes.min_close_return(prices, i) for i in sorted(starts)], a.threshold),
            "mdd_median": _median([outcomes.max_drawdown(prices, i) for i in sorted(starts)]),
        },
        "events": {
            "signal": events.evaluate(prices, flags, a.threshold),
            "sma200_only": events.evaluate(prices, [bool(x) for x in sma], a.threshold),
        },
        "notice": "연구 결과는 매매 신호가 아니다. 사건 수가 적으면 사건별 결과를 공개하고 일반화를 유보한다.",
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"wrote {out}")
    return 0


def _share(vals, thr):
    xs = [v for v in vals if v is not None]
    return (sum(1 for v in xs if v <= thr) / len(xs)) if xs else None


def _median(vals):
    xs = sorted(v for v in vals if v is not None)
    return xs[len(xs) // 2] if xs else None


if __name__ == "__main__":
    raise SystemExit(main())
