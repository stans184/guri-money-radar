"""신호 이후 결과 측정: 다음 거래 가능 시점부터의 수익률, 최저 종가 수익률, 구간 MDD (SPECSHEET §8.1~8.2)."""

from __future__ import annotations

import bisect
import math
import statistics
from dataclasses import dataclass
from datetime import date, datetime
from typing import Sequence

from ..timeutil import KST

HORIZONS = (21, 63, 126)


@dataclass(frozen=True)
class PriceSeries:
    dates: list[date]
    closes: list[float]

    def __post_init__(self) -> None:
        if len(self.dates) != len(self.closes):
            raise ValueError("dates/closes length mismatch")
        if any(not math.isfinite(c) or c <= 0 for c in self.closes):
            raise ValueError("closes must be finite and positive")
        if any(b <= a for a, b in zip(self.dates, self.dates[1:])):
            raise ValueError("dates must be strictly increasing")


def at_or_below(value: float, threshold: float) -> bool:
    """100 → 90처럼 정확히 경계에 도달한 수익률에서 나눗셈의 부동소수점 오차를 허용한다."""
    return value <= threshold or math.isclose(value, threshold, rel_tol=0, abs_tol=1e-12)


def next_tradable_index(prices: PriceSeries, available_at: datetime) -> int | None:
    """신호 확정(available_at, KST 기준 날짜) '다음' 거래일의 인덱스. 확정 당일 종가는 이미 지나갔다고 본다."""
    d = available_at.astimezone(KST).date()
    i = bisect.bisect_right(prices.dates, d)
    return i if i < len(prices.dates) else None


def forward_return(prices: PriceSeries, start: int, horizon: int) -> float | None:
    end = start + horizon
    if end >= len(prices.closes):
        return None
    return prices.closes[end] / prices.closes[start] - 1


def min_close_return(prices: PriceSeries, start: int, window: int = 63) -> float | None:
    """기준가(시작일 종가) 대비 window 거래일 이내 최저 종가 수익률 (기준가 포함 → 최대 0)."""
    end = start + window
    if end >= len(prices.closes):
        return None
    base = prices.closes[start]
    return min(prices.closes[start : end + 1]) / base - 1


def max_drawdown(prices: PriceSeries, start: int, window: int = 63) -> float | None:
    """구간 내 고점 대비 저점 최대 낙폭 (예: 100→120→105 이면 −12.5%)."""
    end = start + window
    if end >= len(prices.closes):
        return None
    peak = prices.closes[start]
    mdd = 0.0
    for c in prices.closes[start : end + 1]:
        peak = max(peak, c)
        mdd = min(mdd, c / peak - 1)
    return mdd


def path_metrics(closes: Sequence[float]) -> dict:
    """임의 경로의 두 위험 지표를 분리 산출 (예시 검증용)."""
    base = closes[0]
    peak = base
    mdd = 0.0
    for c in closes:
        peak = max(peak, c)
        mdd = min(mdd, c / peak - 1)
    return {"min_return": min(closes) / base - 1, "mdd": mdd}


@dataclass
class Summary:
    n: int
    median: float | None
    p10: float | None
    positive_share: float | None


def summarize(values: Sequence[float]) -> Summary:
    xs = sorted(v for v in values if v is not None)
    if not xs:
        return Summary(0, None, None, None)
    k = (len(xs) - 1) * 0.1
    lo = int(k)
    hi = min(lo + 1, len(xs) - 1)
    p10 = xs[lo] + (xs[hi] - xs[lo]) * (k - lo)
    return Summary(len(xs), statistics.median(xs), p10, sum(1 for v in xs if v > 0) / len(xs))


def direction_report(prices: PriceSeries, signal_times: Sequence[datetime], horizons: Sequence[int] = HORIZONS) -> dict:
    """신호 이후 vs 동일 기간 전체 분포 (중앙값·하위 10%·양의 수익률 비중)."""
    starts = sorted({i for t in signal_times if (i := next_tradable_index(prices, t)) is not None})
    out: dict = {"signals": len(signal_times), "usable_starts": len(starts), "horizons": {}}
    for h in horizons:
        cond = [r for i in starts if (r := forward_return(prices, i, h)) is not None]
        allv = [r for i in range(len(prices.closes)) if (r := forward_return(prices, i, h)) is not None]
        out["horizons"][h] = {"conditional": summarize(cond).__dict__, "unconditional": summarize(allv).__dict__}
    return out
