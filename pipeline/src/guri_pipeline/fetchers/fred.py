"""FRED / ALFRED 수집기.

- FRED_API_KEY 가 있으면 FRED API(JSON)를 사용하고, 빈 저장소의 최초 백필은 ALFRED
  실시간 기간(output_type=1)으로 공식 빈티지를 복원한다.
- 키가 없으면 공개 fredgraph CSV 엔드포인트로 최신 빈티지만 수집한다 (빈티지 복원 비활성,
  백필은 보수적 발표 지연 추정을 적용한 연구용 복원 구간으로 표시).
"""

from __future__ import annotations

import csv
import io
import math
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta

import httpx

from ..timeutil import at_local, iso
from ..versions import IncomingObservation

FRED_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv"
FRED_API = "https://api.stlouisfed.org/fred/series/observations"
USER_AGENT = "guri-money-radar-pipeline/2.0 (+https://github.com/stans184/guri-money-radar)"


class FetchError(Exception):
    pass


@dataclass
class FetchResult:
    series_id: str
    observations: list[IncomingObservation]
    mode: str  # fred_api | alfred_vintages | fredgraph_csv | fixture
    source_ref: str


def _get(client: httpx.Client, url: str, params: dict, attempts: int = 3) -> httpx.Response:
    last: Exception | None = None
    for i in range(attempts):
        try:
            r = client.get(url, params=params, timeout=30.0)
            if r.status_code == 200:
                return r
            last = FetchError(f"HTTP {r.status_code} for {url}")
            if r.status_code in (400, 401, 403, 404):
                break
        except httpx.HTTPError as e:  # pragma: no cover - network
            last = e
        time.sleep(2 * (i + 1))
    raise FetchError(str(last))


def parse_fredgraph_csv(text: str, series_id: str) -> list[tuple[str, float]]:
    reader = csv.reader(io.StringIO(text))
    header = next(reader, None)
    if not header or len(header) < 2:
        raise FetchError("empty or malformed CSV header")
    if header[0].strip().lower() not in ("date", "observation_date") or header[1].strip() != series_id:
        raise FetchError(f"unexpected CSV header: {header}")
    rows: list[tuple[str, float]] = []
    for row in reader:
        if len(row) < 2:
            continue
        d, v = row[0].strip(), row[1].strip()
        if v in ("", "."):
            continue  # 휴일·결측
        date.fromisoformat(d)
        x = float(v)
        if not math.isfinite(x):
            raise FetchError(f"non-finite value at {d}")
        rows.append((d, x))
    return rows


def validate_rows(rows: list[tuple[str, float]], series_id: str) -> None:
    if not rows:
        raise FetchError(f"{series_id}: no observations")
    dates = [r[0] for r in rows]
    if len(set(dates)) != len(dates):
        raise FetchError(f"{series_id}: duplicate observation dates")
    if dates != sorted(dates):
        raise FetchError(f"{series_id}: observation dates not sorted")


def fetch_fredgraph_csv(client: httpx.Client, series_id: str, start: date) -> FetchResult:
    r = _get(client, FRED_CSV, {"id": series_id, "cosd": start.isoformat()})
    rows = parse_fredgraph_csv(r.text, series_id)
    validate_rows(rows, series_id)
    obs = [IncomingObservation(observation_date=d, value=v) for d, v in rows]
    return FetchResult(series_id, obs, "fredgraph_csv", f"fredgraph.csv?id={series_id}")


def fetch_fred_api(client: httpx.Client, series_id: str, start: date, api_key: str) -> FetchResult:
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "observation_start": start.isoformat(),
    }
    data = _get(client, FRED_API, params).json()
    rows = []
    vintage = None
    for o in data.get("observations", []):
        if o.get("value") in (".", "", None):
            continue
        rows.append((o["date"], float(o["value"])))
        vintage = o.get("realtime_start")
    validate_rows(rows, series_id)
    obs = [IncomingObservation(observation_date=d, value=v, vintage_id=f"fred:{vintage}" if vintage else None) for d, v in rows]
    return FetchResult(series_id, obs, "fred_api", f"fred/series/observations?series_id={series_id}")


def fetch_alfred_vintages(
    client: httpx.Client, series_id: str, start: date, api_key: str, release: dict
) -> FetchResult:
    """ALFRED 실시간 기간별 관측치로 공식 빈티지를 복원한다.

    realtime_start 는 날짜 정밀도이므로, 보수적으로 해당 날짜 발표 시간대의 하루 끝(23:59:59)을
    available_at 으로 사용한다 (연구용 복원 구간, backfill=True).
    """
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "observation_start": start.isoformat(),
        # 관측 시작일 이후의 빈티지만 요청 (ALFRED 빈티지 수 제한 회피)
        "realtime_start": start.isoformat(),
        "realtime_end": "9999-12-31",
        "output_type": 1,
    }
    data = _get(client, FRED_API, params).json()
    tz = release.get("tz", "America/Chicago")
    obs: list[IncomingObservation] = []
    for o in data.get("observations", []):
        if o.get("value") in (".", "", None):
            continue
        rt = date.fromisoformat(o["realtime_start"])
        available = at_local(rt, "23:59", tz) + timedelta(seconds=59)
        obs.append(
            IncomingObservation(
                observation_date=o["date"],
                value=float(o["value"]),
                released_at=iso(at_local(rt, "00:00", tz)),
                released_at_precision="date_only",
                vintage_id=f"alfred:{o['realtime_start']}",
                available_at=iso(available),
                backfill=True,
            )
        )
    if not obs:
        raise FetchError(f"{series_id}: no ALFRED observations")
    obs.sort(key=lambda x: (x.observation_date, x.available_at or ""))
    return FetchResult(series_id, obs, "alfred_vintages", f"alfred/series/observations?series_id={series_id}&output_type=1")


def make_client() -> httpx.Client:
    return httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True)
