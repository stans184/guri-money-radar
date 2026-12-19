"""웹 로컬 개발용 가상 공개 데이터 생성 (여러 시점의 스냅샷 + 정정 이력 포함).

  python -m guri_pipeline.dev_data --out ../web/public/data
"""

from __future__ import annotations

import argparse
import shutil
import tempfile
from pathlib import Path

from . import build

RUNS = [
    "2099-01-12T07:30:00+09:00",
    "2099-01-13T07:30:00+09:00",
    "2099-01-14T07:30:00+09:00",
    "2099-01-15T07:30:00+09:00",
    "2099-01-15T23:40:00+09:00",
    "2099-01-16T07:30:00+09:00",
]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--state", default=None, help="keep fixture state here (default: temp dir)")
    p.add_argument("--until", default=None, help="stop after this run time")
    args = p.parse_args(argv)
    state = Path(args.state) if args.state else Path(tempfile.mkdtemp(prefix="gmr_fixture_state_")) / "state"
    if state.exists():
        shutil.rmtree(state)
    for t in RUNS:
        rc = build.main(["--mode", "fixture", "--state-in", str(state), "--out", args.out, "--now", t, "--retention-days", "45"])
        if rc != 0:
            return rc
        if args.until and t >= args.until:
            break
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
