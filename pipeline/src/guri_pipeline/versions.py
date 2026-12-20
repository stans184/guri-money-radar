"""Point-in-Time 버전 저장소 (Append-only, SPECSHEET §6.1).

- 정정치는 덮어쓰지 않고 새 버전으로 추가한다.
- first_seen_at 은 파이프라인 최초 정상 수집 시각이며, 재수집·백필 때 과거로 조작하지 않는다.
- 관측일별로 available_at <= decision_at 을 만족하는 마지막 버전을 선택한다.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Iterable, Literal

from pydantic import BaseModel, field_validator

from .timeutil import iso, parse_dt

Precision = Literal["timestamp", "date_only", "unknown"]


class Version(BaseModel):
    indicator_id: str
    period_start: str
    observation_date: str
    value: float
    released_at: str | None = None
    released_at_precision: Precision = "unknown"
    first_seen_at: str
    scheduled_at: str | None = None
    available_at: str
    vintage_id: str
    source_ref: str
    backfill: bool = False
    derived_published_at: str | None = None
    inputs_available_at: str | None = None

    @field_validator("first_seen_at", "available_at", "scheduled_at", "released_at", "derived_published_at", "inputs_available_at")
    @classmethod
    def _tz_required(cls, v: str | None) -> str | None:
        if v is not None:
            parse_dt(v)
        return v

    @field_validator("value")
    @classmethod
    def _finite(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("value must be finite")
        return v

    @property
    def available_dt(self) -> datetime:
        return parse_dt(self.available_at)


@dataclass(frozen=True)
class Observation:
    """특정 decision_at 기준으로 선택된 관측치."""

    observation_date: date
    value: float
    version: Version

    @property
    def date_str(self) -> str:
        return self.observation_date.isoformat()


@dataclass
class IncomingObservation:
    observation_date: str
    value: float
    period_start: str | None = None
    released_at: str | None = None
    released_at_precision: Precision = "unknown"
    vintage_id: str | None = None
    available_at: str | None = None  # 백필(공식 빈티지·보수적 지연) 시에만 지정
    backfill: bool = False


@dataclass
class AppendResult:
    added: int = 0
    revisions: int = 0
    unchanged: int = 0
    revised_dates: list[str] = field(default_factory=list)
    new_dates: list[str] = field(default_factory=list)


class VersionStore:
    """지표별 JSONL Append-only 저장소."""

    def __init__(self, root: Path):
        self.root = Path(root)
        self._cache: dict[str, list[Version]] = {}

    # -- persistence -------------------------------------------------------
    def path_for(self, indicator_id: str) -> Path:
        return self.root / "versions" / f"{indicator_id}.jsonl"

    def load(self, indicator_id: str) -> list[Version]:
        if indicator_id in self._cache:
            return self._cache[indicator_id]
        p = self.path_for(indicator_id)
        versions: list[Version] = []
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    versions.append(Version.model_validate_json(line))
        self._cache[indicator_id] = versions
        return versions

    def indicator_ids(self) -> list[str]:
        d = self.root / "versions"
        ids = set(self._cache)
        if d.exists():
            ids |= {p.stem for p in d.glob("*.jsonl")}
        return sorted(ids)

    def save_all(self, target_root: Path | None = None) -> None:
        root = Path(target_root) if target_root else self.root
        (root / "versions").mkdir(parents=True, exist_ok=True)
        for indicator_id in self.indicator_ids():
            versions = self.load(indicator_id)
            p = root / "versions" / f"{indicator_id}.jsonl"
            with p.open("w", encoding="utf-8") as f:
                for v in versions:
                    f.write(v.model_dump_json(exclude_none=True) + "\n")

    def is_empty(self, indicator_id: str) -> bool:
        return not self.load(indicator_id)

    def reset_backfill(self, indicator_id: str) -> int:
        """잘못된 최초 백필을 다시 받기 위해 지운다. 실시간으로 관측한 버전(backfill=False)이
        하나라도 있으면 거부한다 — 실제로 본 기록은 절대 지우지 않는다."""
        versions = self.load(indicator_id)
        live = [v for v in versions if not v.backfill]
        if live:
            raise ValueError(f"{indicator_id}: {len(live)} live versions present; refusing to reset")
        n = len(versions)
        self._cache[indicator_id] = []
        return n

    # -- append ------------------------------------------------------------
    def latest_by_date(self, indicator_id: str) -> dict[str, Version]:
        latest: dict[str, Version] = {}
        for v in self.load(indicator_id):
            prev = latest.get(v.observation_date)
            if prev is None or v.available_dt >= prev.available_dt:
                latest[v.observation_date] = v
        return latest

    def append(
        self,
        indicator_id: str,
        incoming: Iterable[IncomingObservation],
        *,
        run_at: datetime,
        validated_at: datetime,
        source_ref: str,
        scheduled_at: datetime | None = None,
        tolerance: float = 1e-9,
    ) -> AppendResult:
        """새 관측치·정정치를 버전으로 추가한다. 기존 버전은 수정하지 않는다."""
        versions = self.load(indicator_id)
        latest = self.latest_by_date(indicator_id)
        result = AppendResult()
        for obs in sorted(incoming, key=lambda o: (o.observation_date, o.available_at or "")):
            prev = latest.get(obs.observation_date)
            if prev is not None and abs(prev.value - obs.value) <= tolerance:
                result.unchanged += 1
                continue
            available_at = obs.available_at or iso(validated_at)
            if prev is not None and parse_dt(available_at) <= prev.available_dt:
                # 이미 더 늦은(또는 같은 시각의) 버전이 있으면 과거 빈티지는 추가하지 않는다.
                # 정정치는 항상 이전 버전보다 늦게 이용 가능해야 한다.
                result.unchanged += 1
                continue
            v = Version(
                indicator_id=indicator_id,
                period_start=obs.period_start or obs.observation_date,
                observation_date=obs.observation_date,
                value=obs.value,
                released_at=obs.released_at,
                released_at_precision=obs.released_at_precision,
                first_seen_at=iso(run_at),
                scheduled_at=iso(scheduled_at) if scheduled_at else None,
                available_at=available_at,
                vintage_id=obs.vintage_id or f"run:{iso(run_at)}",
                source_ref=source_ref,
                backfill=obs.backfill,
            )
            versions.append(v)
            latest[obs.observation_date] = v
            if prev is None:
                result.added += 1
                result.new_dates.append(obs.observation_date)
            else:
                result.revisions += 1
                result.revised_dates.append(obs.observation_date)
        return result

    def append_version(self, version: Version) -> None:
        self.load(version.indicator_id).append(version)

    # -- point-in-time selection -------------------------------------------
    def as_of(self, indicator_id: str, decision_at: datetime) -> list[Observation]:
        return select_as_of(self.load(indicator_id), decision_at)

    def history_as_of(self, indicator_id: str, decision_at: datetime) -> dict[str, list[Version]]:
        """관측일별로 decision_at 시점에 알려져 있던 모든 버전 (수정 이력 표시용)."""
        out: dict[str, list[Version]] = {}
        for v in self.load(indicator_id):
            if v.available_dt <= decision_at:
                out.setdefault(v.observation_date, []).append(v)
        for lst in out.values():
            lst.sort(key=lambda x: x.available_dt)
        return out


def select_as_of(versions: Iterable[Version], decision_at: datetime) -> list[Observation]:
    """관측일별로 available_at <= decision_at 인 마지막 버전을 선택한다."""
    chosen: dict[str, Version] = {}
    for v in versions:
        if v.available_dt > decision_at:
            continue
        prev = chosen.get(v.observation_date)
        if prev is None or v.available_dt >= prev.available_dt:
            chosen[v.observation_date] = v
    return [
        Observation(date.fromisoformat(d), chosen[d].value, chosen[d])
        for d in sorted(chosen)
    ]


def dump_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def dump_json_pretty(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
