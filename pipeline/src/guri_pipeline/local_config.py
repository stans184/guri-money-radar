"""개인 PC에서만 사용하는 설정과 출력 경로."""

import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]


def load_local_env(root: Path) -> None:
    """이미 설정된 환경변수를 우선하고 누락된 키만 저장소 루트의 .env에서 읽는다."""
    env = root / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def is_local_output(path: Path) -> bool:
    return "local_state" in path.resolve().parent.parts
