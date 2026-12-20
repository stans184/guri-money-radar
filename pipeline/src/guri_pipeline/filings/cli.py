"""공시 비교 CLI (local_state 전용).

  uv run --project pipeline python -m guri_pipeline.filings.cli sec MSFT --out ../local_state/filings/msft.json
  uv run --project pipeline python -m guri_pipeline.filings.cli dart SAMSUNG 2026 Q3 --out ../local_state/filings/samsung.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ..local_config import REPO, is_local_output, load_local_env
from . import dart, sec


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sec")
    s.add_argument("ticker", choices=sorted(sec.CIKS))
    s.add_argument("--out", required=True)
    d = sub.add_parser("dart")
    d.add_argument("corp", choices=sorted(dart.CORPS))
    d.add_argument("year", type=int)
    d.add_argument("report", choices=sorted(dart.REPORT))
    d.add_argument("--fs", default="CFS", choices=["CFS", "OFS"])
    d.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    out = Path(a.out)
    if not is_local_output(out):
        raise SystemExit("filings output must stay under local_state/")
    load_local_env(REPO)
    if a.cmd == "sec":
        doc = sec.fetch_company_facts(sec.CIKS[a.ticker])
        cogs = next((sec.facts(doc, t) for t in sec.COGS_TAGS if sec.facts(doc, t)), [])
        result = {
            "ticker": a.ticker,
            "capex": sec.capex_view(doc),
            "dio": sec.dio_series(sec.facts(doc, sec.INVENTORY), sec.quarterly_flows(cogs)),
        }
    else:
        rows = dart.fetch_statements(dart.CORPS[a.corp], a.year, a.report, a.fs)
        result = {"corp": a.corp, "year": a.year, "report": a.report, **dart.extract(rows, a.fs, a.report)}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
