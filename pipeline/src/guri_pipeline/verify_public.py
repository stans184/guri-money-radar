"""배포 직전 공개 트리 전체 검사 (AC-01): 제한 지표의 원값·파생값·시계열 파일이 없어야 한다.

사용: PYTHONPATH=pipeline/src python3 -m guri_pipeline.verify_public web/dist
표준 라이브러리만 사용한다 (빌드 잡에서 별도 설치 없이 실행).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .allowlist import verify_public_tree

REPO = Path(__file__).resolve().parents[3]


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if not args:
        print("usage: python -m guri_pipeline.verify_public <public_dir> [catalog.json]", file=sys.stderr)
        return 64
    root = Path(args[0])
    catalog_path = Path(args[1]) if len(args) > 1 else REPO / "data" / "reference" / "indicators_catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    if not root.exists():
        print(f"[verify] missing {root}", file=sys.stderr)
        return 1
    files = list(root.rglob("*.json"))
    violations = verify_public_tree(root, catalog)
    for v in violations:
        print(f"[verify][violation] {v}", file=sys.stderr)
    print(f"[verify] scanned {len(files)} json files under {root}: {'FAIL' if violations else 'OK'}")
    return 1 if violations else 0


if __name__ == "__main__":
    raise SystemExit(main())
