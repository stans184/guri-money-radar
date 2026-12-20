"""자료 상태 3축 분리, 발표 일정 추정, 경보 안전 규칙, 동반 악화 점검 (SPECSHEET §3.4, §6.2).

- data_validity:   valid | fetch_failed | insufficient_history | restricted_link_only
- schedule_state:  on_schedule | pending_release | overdue
- client_sync_state 는 브라우저에서만 계산한다 (web/src/lib/status.ts).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Literal

from .timeutil import at_local, next_business_day, parse_dt, roll_forward_business_day

DataValidity = Literal["valid", "fetch_failed", "insufficient_history", "restricted_link_only"]
ScheduleState = Literal["on_schedule", "pending_release", "overdue"]


def next_expected_release(release: dict, last_observation: date | None) -> datetime | None:
    """카탈로그 release 정의와 마지막 관측일로 다음 발표 예정 시각을 추정한다."""
    if last_observation is None:
        return None
    kind = release.get("kind")
    tz = release.get("tz", "America/Chicago")
    hhmm = release.get("local_time", "15:30")
    if kind == "daily_next_bd":
        next_obs = next_business_day(last_observation)
        return at_local(next_business_day(next_obs), hhmm, tz)
    if kind == "daily_same_day":
        next_obs = next_business_day(last_observation)
        return at_local(next_obs, hhmm, tz)
    if kind == "weekly_offset":
        next_obs = last_observation + timedelta(days=7)
        rel = roll_forward_business_day(next_obs + timedelta(days=int(release.get("offset_days", 0))))
        return at_local(rel, hhmm, tz)
    if kind == "weekly_batch_monday":
        days_to_monday = (7 - last_observation.weekday()) % 7 or 7
        rel = roll_forward_business_day(last_observation + timedelta(days=days_to_monday + 7))
        return at_local(rel, hhmm, tz)
    return None


def schedule_state(
    now: datetime,
    next_expected_at: datetime | None,
    *,
    pending_window_hours: float = 24,
    grace_hours: float = 36,
) -> ScheduleState:
    """일정 초과(유예 포함) → overdue, 발표 임박 → pending_release(유효 관측치와 공존), 그 외 on_schedule."""
    if next_expected_at is None:
        return "on_schedule"
    if now > next_expected_at + timedelta(hours=grace_hours):
        return "overdue"
    if now >= next_expected_at - timedelta(hours=pending_window_hours):
        return "pending_release"
    return "on_schedule"


# ---------------------------------------------------------------------------
# 경보 안전 규칙 (AC-07)
# ---------------------------------------------------------------------------

@dataclass
class InputState:
    indicator_id: str
    data_validity: DataValidity
    schedule_state: ScheduleState


@dataclass
class AlertDecision:
    status: Literal["active", "cleared", "held"]
    shown_status: Literal["active", "cleared", "unknown"]
    reasons: list[str] = field(default_factory=list)
    previous_valid: dict | None = None

    def to_json(self) -> dict:
        return {
            "status": self.status,
            "shown_status": self.shown_status,
            "reasons": self.reasons,
            "previous_valid": self.previous_valid,
        }


def apply_alert_safety(
    proposed: Literal["active", "cleared"],
    inputs: list[InputState],
    previous_valid: dict | None,
) -> AlertDecision:
    """필수 입력의 data_validity != valid 또는 schedule_state == overdue 이면 정상 해제하지 않고
    이전 유효 판정과 판단 보류 사유를 표시한다."""
    reasons: list[str] = []
    for i in inputs:
        if i.data_validity != "valid":
            reasons.append(f"{i.indicator_id}:{i.data_validity}")
        if i.schedule_state == "overdue":
            reasons.append(f"{i.indicator_id}:overdue")
    if reasons:
        shown = previous_valid.get("status", "unknown") if previous_valid else "unknown"
        return AlertDecision("held", shown, reasons, previous_valid)
    return AlertDecision(proposed, proposed, [], previous_valid)


# ---------------------------------------------------------------------------
# 변동성·심리 급변 시 동반 악화 점검 (v1.1 오류 수정: VIX 상승과 공포·탐욕 하락은 별도 조건)
# ---------------------------------------------------------------------------

def volatility_conditions(vix: dict | None, fear_greed: dict | None) -> dict:
    """두 조건을 독립적으로 판정한다. 둘 다 '상승'했다고 공포로 분류하지 않는다.

    vix: {"level": float, "change_z": float|None} — 상승 = 공포 방향
    fear_greed: {"level": float, "change_5d": float|None} — 하락 = 공포 방향
    """
    def vix_cond() -> dict:
        if vix is None:
            return {"state": "unavailable", "direction_rule": "VIX 상승 = 공포 방향"}
        hit = (vix.get("change_z") is not None and vix["change_z"] >= 2) or vix.get("level", 0) >= 30
        return {"state": "observed" if hit else "not_observed", "direction_rule": "VIX 상승 = 공포 방향", "inputs": vix}

    def fg_cond() -> dict:
        if fear_greed is None:
            return {"state": "unavailable", "direction_rule": "공포·탐욕 지수 하락 = 공포 방향"}
        ch = fear_greed.get("change_5d")
        hit = (ch is not None and ch <= -15) or fear_greed.get("level", 100) <= 25
        return {"state": "observed" if hit else "not_observed", "direction_rule": "공포·탐욕 지수 하락 = 공포 방향", "inputs": fear_greed}

    return {"vix_spike": vix_cond(), "fear_greed_fear_move": fg_cond()}


def co_deterioration(domains: dict[str, dict | None]) -> dict:
    """신용·실적·고용 동반 악화를 각각 독립 표시한다. 인과적 결론('심리적 과매도' 등)은 출력하지 않는다.

    domains[name] = {"indicator_id", "deteriorating": bool|None, "data_validity", "schedule_state", "publication_policy"}
    """
    out: dict[str, dict] = {}
    for name, d in domains.items():
        if d is None:
            out[name] = {"state": "unconfirmed", "label": "아직 확인되지 않음", "reason": "no_indicator"}
            continue
        if d.get("data_validity") == "restricted_link_only" or (
            d.get("publication_policy") == "link_only" and d.get("data_validity") != "valid"
        ):
            out[name] = {"state": "unconfirmed", "label": "아직 확인되지 않음", "reason": "link_only_public_build", "indicator_id": d["indicator_id"]}
            continue
        if d.get("data_validity") != "valid":
            out[name] = {"state": "unconfirmed", "label": "아직 확인되지 않음", "reason": d.get("data_validity"), "indicator_id": d["indicator_id"]}
            continue
        if d.get("schedule_state") == "overdue" or (d.get("schedule_state") == "pending_release" and d.get("deteriorating") is not True):
            out[name] = {"state": "unconfirmed", "label": "아직 확인되지 않음", "reason": f"next_release_{d.get('schedule_state')}", "indicator_id": d["indicator_id"]}
            continue
        if d.get("deteriorating") is None:
            out[name] = {"state": "unconfirmed", "label": "아직 확인되지 않음", "reason": "insufficient_comparison", "indicator_id": d["indicator_id"]}
            continue
        out[name] = {
            "state": "deteriorating" if d["deteriorating"] else "not_deteriorating",
            "label": "악화 관측" if d["deteriorating"] else "악화 미관측",
            "indicator_id": d["indicator_id"],
        }
    return {"domains": out, "causal_conclusion": None, "notice": "동반 악화 여부만 각각 표시하며 인과적 결론은 자동 출력하지 않는다."}


def parse_opt(dt: str | None) -> datetime | None:
    return parse_dt(dt) if dt else None


def estimated_release_for_observation(release: dict, observation: date) -> datetime | None:
    """특정 관측일 값의 (추정) 최초 발표 시각. 백필 구간의 보수적 available_at 추정에 쓴다."""
    kind = release.get("kind")
    tz = release.get("tz", "America/Chicago")
    hhmm = release.get("local_time", "15:30")
    if kind == "daily_next_bd":
        return at_local(next_business_day(observation), hhmm, tz)
    if kind == "daily_same_day":
        return at_local(roll_forward_business_day(observation), hhmm, tz)
    if kind == "weekly_offset":
        return at_local(roll_forward_business_day(observation + timedelta(days=int(release.get("offset_days", 0)))), hhmm, tz)
    if kind == "weekly_batch_monday":
        days_to_monday = (7 - observation.weekday()) % 7 or 7
        return at_local(roll_forward_business_day(observation + timedelta(days=days_to_monday)), hhmm, tz)
    return None
