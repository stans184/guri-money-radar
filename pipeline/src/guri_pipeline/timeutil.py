"""시각·영업일 유틸리티.

모든 시각은 시간대 포함 ISO 8601로 저장하고, 화면 표시는 KST로 한다 (SPECSHEET §6.1).
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")
UTC = timezone.utc


def parse_dt(value: str) -> datetime:
    """시간대가 포함된 ISO 8601 문자열만 허용한다."""
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError(f"timezone-naive datetime is not allowed: {value!r}")
    return dt


def parse_date(value: str) -> date:
    return date.fromisoformat(value)


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("timezone-naive datetime is not allowed")
    return dt.isoformat(timespec="seconds")


def iso_kst(dt: datetime) -> str:
    return iso(dt.astimezone(KST))


def iso_utc(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def now_utc() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def snapshot_id_for(decision_at: datetime) -> str:
    """snap_20990115T073000KST 형식."""
    return "snap_" + decision_at.astimezone(KST).strftime("%Y%m%dT%H%M%SKST")


def at_local(d: date, hhmm: str, tz: str) -> datetime:
    hh, mm = (int(x) for x in hhmm.split(":"))
    return datetime.combine(d, time(hh, mm), tzinfo=ZoneInfo(tz))


# ---------------------------------------------------------------------------
# 미국 채권시장 휴일 (H.15·H.4.1 발표 일정 추정용 근사)
# ---------------------------------------------------------------------------

def _nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    d = date(year, month, 1)
    offset = (weekday - d.weekday()) % 7
    return d + timedelta(days=offset + 7 * (n - 1))


def _last_weekday(year: int, month: int, weekday: int) -> date:
    d = date(year, month + 1, 1) - timedelta(days=1) if month < 12 else date(year, 12, 31)
    return d - timedelta(days=(d.weekday() - weekday) % 7)


def _observed(d: date) -> date:
    if d.weekday() == 5:
        return d - timedelta(days=1)
    if d.weekday() == 6:
        return d + timedelta(days=1)
    return d


@lru_cache(maxsize=64)
def us_holidays(year: int) -> frozenset[date]:
    days = {
        _observed(date(year, 1, 1)),
        _nth_weekday(year, 1, 0, 3),  # MLK
        _nth_weekday(year, 2, 0, 3),  # Presidents
        _last_weekday(year, 5, 0),  # Memorial
        _observed(date(year, 6, 19)),  # Juneteenth
        _observed(date(year, 7, 4)),
        _nth_weekday(year, 9, 0, 1),  # Labor
        _nth_weekday(year, 10, 0, 2),  # Columbus
        _observed(date(year, 11, 11)),  # Veterans
        _nth_weekday(year, 11, 3, 4),  # Thanksgiving
        _observed(date(year, 12, 25)),
    }
    return frozenset(days)


def is_business_day(d: date) -> bool:
    return d.weekday() < 5 and d not in us_holidays(d.year)


def next_business_day(d: date) -> date:
    n = d + timedelta(days=1)
    while not is_business_day(n):
        n += timedelta(days=1)
    return n


def roll_forward_business_day(d: date) -> date:
    while not is_business_day(d):
        d += timedelta(days=1)
    return d
