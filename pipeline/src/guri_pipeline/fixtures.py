"""가상 날짜·가상 수치 픽스처 생성기 (공개 테스트·웹 로컬 개발용).

- 실제 지표 수치를 사용하지 않는다. 날짜는 2092~2099년, 값은 고정 시드 랜덤워크.
- '그 시각에 알 수 있었던 값'을 흉내 낸다: 추정 발표 시각이 지난 관측치만 반환하고,
  주간 고용·금융환경 지표는 다음 주 발표 때 직전 주 값이 정정된다.
"""

from __future__ import annotations

import hashlib
import random
from datetime import date, datetime, timedelta
from functools import lru_cache

from .status import estimated_release_for_observation
from .timeutil import is_business_day
from .versions import IncomingObservation

START = date(2092, 1, 1)
END = date(2099, 12, 31)

SPECS: dict[str, dict] = {
    "dgs10": dict(base=4.5, vol=0.045, decimals=2, freq="bd"),
    "dfii10": dict(base=2.2, vol=0.035, decimals=2, freq="bd"),
    "dgs2": dict(base=4.0, vol=0.05, decimals=2, freq="bd"),
    "rrpontsyd": dict(base=60.0, vol=6.0, decimals=3, freq="bd", floor=0.0),
    "dtwexbgs": dict(base=122.0, vol=0.45, decimals=2, freq="bd"),
    "dexkous": dict(base=1400.0, vol=6.0, decimals=2, freq="bd"),
    "dcoilwtico": dict(base=70.0, vol=1.1, decimals=2, freq="bd"),
    "ic4wsa": dict(base=220000.0, vol=2500.0, decimals=0, freq=5, revise=900.0),
    "icsa": dict(base=222000.0, vol=7000.0, decimals=0, freq=5, revise=2000.0),
    "ccsa": dict(base=1900000.0, vol=14000.0, decimals=0, freq=5, revise=5000.0),
    "nfci": dict(base=-0.5, vol=0.018, decimals=3, freq=4, revise=0.004),
    "walcl": dict(base=6600000.0, vol=7000.0, decimals=0, freq=2),
    "wdtgal": dict(base=800000.0, vol=28000.0, decimals=0, freq=2),
    "wtregen": dict(base=790000.0, vol=22000.0, decimals=0, freq=2),
    # CFTC 포지션: 화요일 기준 (weekday 1)
    "cftc_btc_lev_net": dict(base=-3000.0, vol=600.0, decimals=0, freq=1),
    "cftc_btc_am_net": dict(base=2500.0, vol=400.0, decimals=0, freq=1),
    "cftc_btc_oi": dict(base=21000.0, vol=900.0, decimals=0, freq=1, floor=0.0),
}
# 사례 A 연습을 위한 가상 장면: 2099-01-12 → 2099-01-14 명목 +15bp = 실질 +9bp + 차이 +6bp
SCENARIO = {
    ("dgs10", date(2099, 1, 13)): 0.07,
    ("dgs10", date(2099, 1, 14)): 0.08,
    ("dfii10", date(2099, 1, 13)): 0.04,
    ("dfii10", date(2099, 1, 14)): 0.05,
}


def _seed(name: str) -> int:
    return int(hashlib.sha256(name.encode()).hexdigest()[:12], 16)


def _dates(freq) -> list[date]:
    out = []
    d = START
    while d <= END:
        if freq == "bd":
            if is_business_day(d):
                out.append(d)
        elif d.weekday() == freq:
            out.append(d)
        d += timedelta(days=1)
    return out


@lru_cache(maxsize=None)
def base_series(series: str) -> tuple[tuple[date, float], ...]:
    spec = SPECS[series]
    rng = random.Random(_seed(series))
    x = spec["base"]
    out = []
    for d in _dates(spec["freq"]):
        noise = rng.gauss(0, spec["vol"]) - 0.01 * (x - spec["base"])
        x = x + SCENARIO[(series, d)] if (series, d) in SCENARIO else x + noise
        if "floor" in spec:
            x = max(spec["floor"], x)
        out.append((d, round(x, spec["decimals"])))
    return tuple(out)


def _revision(series: str, d: date) -> float:
    spec = SPECS[series]
    rng = random.Random(_seed(f"{series}:{d.isoformat()}:rev"))
    return round(rng.choice([-1, 1]) * spec["revise"] * rng.uniform(0.3, 1.0), spec["decimals"])


def known_values(series: str, release: dict, as_of: datetime) -> list[tuple[str, float]]:
    """as_of 시각에 발표되어 있던 값 (주간 지표는 다음 주 발표 시 직전 주 값이 정정됨)."""
    spec = SPECS[series]
    pts = base_series(series)
    out: list[tuple[str, float]] = []
    released_flags = []
    for d, v in pts:
        rel = estimated_release_for_observation(release, d)
        if rel is None or rel > as_of:
            break
        released_flags.append((d, v))
    for i, (d, v) in enumerate(released_flags):
        val = v
        if spec.get("revise") and i < len(released_flags) - 1:
            val = round(v + _revision(series, d), spec["decimals"])
        out.append((d.isoformat(), val))
    return out


def fetch_fixture(indicator: dict, as_of: datetime, start: date) -> list[IncomingObservation]:
    iid = indicator["id"]
    release = indicator.get("release", {})
    if iid == "t10yie":
        a = dict(known_values("dgs10", release, as_of))
        b = dict(known_values("dfii10", release, as_of))
        rows = [(d, round(a[d] - b[d], 2)) for d in sorted(a) if d in b]
    elif iid in SPECS:
        rows = known_values(iid, release, as_of)
    else:
        raise KeyError(f"no fixture for {iid}")
    return [IncomingObservation(observation_date=d, value=v) for d, v in rows if d >= start.isoformat()]
