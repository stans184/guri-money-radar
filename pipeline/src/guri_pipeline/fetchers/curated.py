"""공개 큐레이션(Tier 3 수동 항목) 로더와 검증.

모든 수동 항목은 공식 원문 URL, last_checked_at, next_expected_at 이 필요하다 (SPECSHEET §5.2).
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, HttpUrl

from ..timeutil import parse_dt
from ..versions import IncomingObservation


def _tz(v: str) -> str:
    parse_dt(v)
    return v


TzStr = Annotated[str, AfterValidator(_tz)]


class MonthlyEntry(BaseModel):
    entry_id: str
    period: str
    period_start: str
    observation_date: str
    value: float
    source_url: HttpUrl
    source_doc: str
    released_at: TzStr | None = None
    released_at_precision: Literal["timestamp", "date_only", "unknown"] = "unknown"
    first_seen_at: TzStr
    working_days: float | None = None
    revision_of: str | None = None


class PartialEntry(BaseModel):
    entry_id: str
    period: str
    window: Literal["1-10", "1-20"]
    value: float
    source_url: HttpUrl
    source_doc: str
    released_at: TzStr | None = None
    released_at_precision: Literal["timestamp", "date_only", "unknown"] = "unknown"
    first_seen_at: TzStr
    working_days: float | None = None
    revision_of: str | None = None


class MonthlyBlock(BaseModel):
    indicator_id: str
    unit: str
    scope: str
    next_expected_at: TzStr
    next_expected_note: str | None = None
    entries: list[MonthlyEntry]


class PartialBlock(BaseModel):
    indicator_id: str
    unit: str
    scope: str
    windows_allowed: list[str]
    next_expected_at: TzStr
    next_expected_note: str | None = None
    entries: list[PartialEntry]


class KrSemisExports(BaseModel):
    schema_version: str
    description: str
    last_checked_at: TzStr
    monthly: MonthlyBlock
    partial: PartialBlock


class WatchItem(BaseModel):
    indicator_id: str
    source_url: HttpUrl
    last_checked_at: TzStr
    next_expected_at: TzStr
    cadence: str
    note: str | None = None


class Watchlist(BaseModel):
    schema_version: str
    description: str
    items: list[WatchItem]


def load_kr_semis(root: Path) -> KrSemisExports:
    return KrSemisExports.model_validate_json((root / "data/curated_public/kr_semis_exports.json").read_text(encoding="utf-8"))


def load_watchlist(root: Path) -> Watchlist:
    return Watchlist.model_validate_json((root / "data/curated_public/manual_watchlist.json").read_text(encoding="utf-8"))


def monthly_incoming(block: MonthlyBlock) -> list[IncomingObservation]:
    """수동 입력 시각(first_seen_at)을 available_at 으로 사용한다 (발표 시각 불명 시 보수적)."""
    out = []
    for e in sorted(block.entries, key=lambda x: (x.observation_date, x.first_seen_at)):
        out.append(
            IncomingObservation(
                observation_date=e.observation_date,
                period_start=e.period_start,
                value=e.value,
                released_at=e.released_at,
                released_at_precision=e.released_at_precision,
                vintage_id=f"curated:{e.entry_id}",
                available_at=e.first_seen_at,
                backfill=False,
            )
        )
    return out


def partial_as_of(block: PartialBlock, decision_at: datetime) -> list[dict]:
    """decision_at 시점에 입력되어 있던 월중 누계 (같은 구간의 정정은 최신 입력 사용)."""
    latest: dict[tuple[str, str], PartialEntry] = {}
    for e in block.entries:
        if parse_dt(e.first_seen_at) > decision_at:
            continue
        k = (e.period, e.window)
        if k not in latest or parse_dt(e.first_seen_at) >= parse_dt(latest[k].first_seen_at):
            latest[k] = e
    return [
        {"period": e.period, "window": e.window, "value": e.value, "working_days": e.working_days,
         "source_url": str(e.source_url), "first_seen_at": e.first_seen_at}
        for e in latest.values()
    ]


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))
