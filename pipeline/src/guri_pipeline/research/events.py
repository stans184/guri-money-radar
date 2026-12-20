"""사건 단위 평가 (SPECSHEET §8.3~8.4).

- 연속 경보는 1건으로 병합한다.
- 하락 사건: 직전 고점 대비 threshold(기본 −10%) 이하로 처음 내려간 날 '도달', 고점을 회복하면 종료.
  사건 시작 = 그 하락의 직전 고점일.
- 경보→사건 연결: 사건 시작(고점) 이전 lookback 거래일 안에서 시작한 경보만 '선행 경보'.
  이미 하락이 시작된 뒤(고점 이후) 발생한 경보는 선행 경보로 세지 않는다.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from .outcomes import PriceSeries, at_or_below


@dataclass(frozen=True)
class Episode:
    start: int  # 첫 경보 인덱스
    end: int  # 마지막 경보 인덱스


@dataclass(frozen=True)
class Drawdown:
    peak: int
    reached: int  # threshold 최초 도달
    trough: int
    recovered: int | None


def merge_alerts(flags: Sequence[bool], gap: int = 0) -> list[Episode]:
    """True 가 이어지는(또는 gap 거래일 이내로 끊긴) 구간을 하나의 경보 사건으로 병합."""
    eps: list[Episode] = []
    cur_s = cur_e = None
    for i, f in enumerate(flags):
        if not f:
            continue
        if cur_s is None:
            cur_s = cur_e = i
        elif i - cur_e <= gap + 1:
            cur_e = i
        else:
            eps.append(Episode(cur_s, cur_e))
            cur_s = cur_e = i
    if cur_s is not None:
        eps.append(Episode(cur_s, cur_e))
    return eps


def drawdown_events(prices: PriceSeries, threshold: float = -0.10) -> list[Drawdown]:
    out: list[Drawdown] = []
    c = prices.closes
    peak_i = 0
    i = 1
    while i < len(c):
        if c[i] >= c[peak_i]:
            peak_i = i
            i += 1
            continue
        if at_or_below(c[i] / c[peak_i] - 1, threshold):
            reached = i
            trough = i
            j = i
            while j < len(c) and c[j] < c[peak_i]:
                if c[j] < c[trough]:
                    trough = j
                j += 1
            recovered = j if j < len(c) else None
            out.append(Drawdown(peak_i, reached, trough, recovered))
            if recovered is None:
                break
            peak_i = recovered
            i = recovered + 1
            continue
        i += 1
    return out


def evaluate(prices: PriceSeries, flags: Sequence[bool], threshold: float = -0.10, lookback: int = 63, merge_gap: int = 0) -> dict:
    eps = merge_alerts(flags, merge_gap)
    dds = drawdown_events(prices, threshold)
    captured = []
    used: set[int] = set()
    for i, d in enumerate(dds):
        # 직전 하락 중 시작한 경보를 다음 사건의 선행 경보로 재사용하지 않는다.
        recovered = dds[i - 1].recovered if i else None
        earliest = max(d.peak - lookback, recovered or 0)
        lead = [k for k, e in enumerate(eps) if earliest <= e.start <= d.peak]
        if lead:
            k = lead[0]
            used.add(k)
            captured.append({"peak": d.peak, "first_alert": eps[k].start, "days_to_threshold": d.reached - eps[k].start})
    late = [k for k, e in enumerate(eps) if k not in used and any(d.peak < e.start < (d.recovered if d.recovered is not None else len(prices.closes)) for d in dds)]
    false_alarms = [k for k in range(len(eps)) if k not in used and k not in late]
    years = max(len(prices.closes) / 252, 1e-9)
    on_days = sum(1 for f in flags if f)
    return {
        "drawdowns": len(dds),
        "episodes": len(eps),
        "captured": len(captured),
        "capture_rate": (len(captured) / len(dds)) if dds else None,
        "false_alarms": len(false_alarms),
        "false_alarms_per_year": len(false_alarms) / years,
        "late_alerts_not_counted": len(late),
        "lead_days": [c["days_to_threshold"] for c in captured],
        "alert_on_ratio": on_days / len(flags) if flags else None,
        "per_event": captured,
    }
