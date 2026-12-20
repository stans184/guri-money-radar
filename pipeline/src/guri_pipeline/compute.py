"""시계열 연산 및 파생지표 정밀 규칙 (SPECSHEET §6.3).

모든 함수는 순수 함수이며 웹(web/src/lib/compute.ts)과 동일한 규칙을 따른다.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal, Sequence

Point = tuple[date, float]

ROUND = 6


def _r(x: float, nd: int = ROUND) -> float:
    return round(x + 0.0, nd)


# ---------------------------------------------------------------------------
# 1. 변화량
# ---------------------------------------------------------------------------

def delta_bp(current: float, previous: float) -> float:
    """원천이 % 단위인 금리·스프레드: Δbp = (현재 − 과거) × 100 (AC-04)."""
    return _r((current - previous) * 100, 4)


def delta(current: float, previous: float, unit: str, diff_unit: str) -> float | None:
    """카탈로그의 unit/diff_unit 정의에 따른 변화량."""
    if diff_unit == "bp":
        if unit not in ("%", "%p"):
            raise ValueError(f"bp diff requires % unit, got {unit}")
        return delta_bp(current, previous)
    if diff_unit == "%":
        if previous == 0:
            return None
        return _r((current / previous - 1) * 100, 4)
    return _r(current - previous, 6)


# ---------------------------------------------------------------------------
# 2. 주기별 비교일 선택
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Comparison:
    key: str
    label: str
    target_date: date
    compare_date: date | None
    prev_value: float | None
    delta: float | None

    def to_json(self, diff_unit: str) -> dict:
        d: dict = {
            "label": self.label,
            "target_date": self.target_date.isoformat(),
            "compare_date": self.compare_date.isoformat() if self.compare_date else None,
            "prev_value": self.prev_value,
            "delta": self.delta,
            "diff_unit": diff_unit,
        }
        if diff_unit == "bp":
            d["delta_bp"] = self.delta
        if self.compare_date is None:
            d["reason"] = "no_observation_on_or_before_target"
        return d


def value_on_or_before(points: Sequence[Point], target: date, hi: int | None = None) -> Point | None:
    """목표일이 휴일이면 목표일 이전 가장 가까운 유효 관측치를 사용한다.

    hi 가 주어지면 points[:hi] 범위에서만 찾는다 (현재 관측치 제외용).
    """
    lo, top = 0, (len(points) if hi is None else hi) - 1
    found: Point | None = None
    while lo <= top:
        mid = (lo + top) // 2
        if points[mid][0] <= target:
            found = points[mid]
            lo = mid + 1
        else:
            top = mid - 1
    return found


def _month_end(year: int, month: int) -> date:
    if month == 12:
        return date(year, 12, 31)
    return date(year, month + 1, 1) - timedelta(days=1)


def _add_months(d: date, months: int) -> date:
    y, m = divmod(d.month - 1 + months, 12)
    y += d.year
    m += 1
    # 말일 관측치(예: 11-30)는 대상 월의 말일(10-31)로 맞춘다
    if d == _month_end(d.year, d.month):
        return _month_end(y, m)
    for day in (d.day, 30, 29, 28):
        try:
            return date(y, m, day)
        except ValueError:
            continue
    raise ValueError("invalid date")


COMPARISON_SPECS: dict[str, list[tuple[str, str, int, str]]] = {
    # key, label, amount, unit(days|weeks|months)
    "daily": [("7d", "7일 전", 7, "days"), ("28d", "28일 전", 28, "days"), ("90d", "90일 전 (달력 3개월 아님)", 90, "days")],
    "weekly": [("1w", "1주 전", 1, "weeks"), ("4w", "4주 전", 4, "weeks"), ("13w", "13주 전", 13, "weeks")],
    "monthly": [("1m", "전월", 1, "months"), ("3m", "3개월 전", 3, "months"), ("12m", "전년 동월", 12, "months")],
    "quarterly": [("1q", "전분기", 3, "months"), ("4q", "전년 동기", 12, "months")],
}


def comparisons(points: Sequence[Point], frequency: str, unit: str, diff_unit: str) -> dict[str, Comparison]:
    if not points:
        return {}
    last_date, last_value = points[-1]
    specs = COMPARISON_SPECS.get(frequency, [])
    out: dict[str, Comparison] = {}
    for key, label, amount, kind in specs:
        if kind == "days":
            target = last_date - timedelta(days=amount)
            search_target = target
        elif kind == "weeks":
            target = last_date - timedelta(weeks=amount)
            search_target = target
        else:
            target = _add_months(last_date, -amount)
            # 월·분기 관측치는 월초(01일) 또는 월말(28~31일) 어느 형식이든 해당 월 안에서 찾는다
            search_target = _month_end(target.year, target.month)
        hit = value_on_or_before(points, search_target, hi=len(points) - 1)
        if kind == "months" and hit is not None and (hit[0].year, hit[0].month) != (target.year, target.month):
            hit = None  # 월·분기 자료는 동일 기간 관측치만 비교 (임의 대체 금지)
        if hit is None:
            out[key] = Comparison(key, label, target, None, None, None)
        else:
            out[key] = Comparison(key, label, target, hit[0], hit[1], delta(last_value, hit[1], unit, diff_unit))
    return out


# ---------------------------------------------------------------------------
# 3. 급변 감지 Z-score (현재 관측치는 기준 분포에서 제외)
# ---------------------------------------------------------------------------

def zscore_from_stats(current_change: float, mean: float, std: float) -> float | None:
    if std is None or std == 0 or not math.isfinite(std):
        return None
    return _r((current_change - mean) / std, 4)


def zscore(history_changes: Sequence[float], current_change: float, *, min_samples: int = 20) -> float | None:
    """z = (현재 변화량 − 과거 변화량 평균) / 과거 변화량 표준편차 (AC-05).

    history_changes 에는 현재 변화량을 포함하지 않는다. 표준편차 0 또는 표본 부족 시 None.
    """
    n = len(history_changes)
    if n < max(min_samples, 2):
        return None
    mean = statistics.fmean(history_changes)
    std = statistics.stdev(history_changes)
    return zscore_from_stats(current_change, mean, std)


@dataclass(frozen=True)
class Velocity:
    window: str
    horizon: str
    unit: str
    sample_size: int
    excludes_current: bool
    zscore: float | None
    current_change: float | None
    reason: str | None = None

    def to_json(self) -> dict:
        d = {
            "window": self.window,
            "horizon": self.horizon,
            "unit": self.unit,
            "sample_size": self.sample_size,
            "excludes_current": self.excludes_current,
            "zscore": self.zscore,
            "current_change": self.current_change,
        }
        if self.reason:
            d["reason"] = self.reason
        return d


def velocity(
    points: Sequence[Point],
    *,
    horizon_days: int,
    window_years: int,
    unit: str,
    diff_unit: str,
    min_samples: int = 20,
    horizon_label: str | None = None,
    step_days: int = 1,
) -> Velocity:
    """horizon 기간 변화량의 z-score. 저빈도 자료를 일별로 복제(forward-fill)하지 않는다."""
    label = horizon_label or f"{horizon_days}d"
    if len(points) < 3:
        return Velocity(f"{window_years}y", label, diff_unit, 0, True, None, None, "insufficient_history")
    last_date = points[-1][0]
    start = last_date - timedelta(days=365 * window_years)
    changes: list[float] = []
    current_change: float | None = None
    # 관측 시점에서만 변화량을 계산 (복제 없음)
    for i, (d, v) in enumerate(points):
        if d < start:
            continue
        prev = value_on_or_before(points, d - timedelta(days=horizon_days), hi=i)
        if prev is None:
            continue
        ch = delta(v, prev[1], unit, diff_unit)
        if ch is None:
            continue
        if i == len(points) - 1:
            current_change = ch
        else:
            changes.append(ch)
    if step_days > 1:
        changes = changes[::step_days]
    if current_change is None:
        return Velocity(f"{window_years}y", label, diff_unit, len(changes), True, None, None, "no_current_change")
    z = zscore(changes, current_change, min_samples=min_samples)
    reason = None if z is not None else ("zero_std" if len(changes) >= min_samples else "insufficient_samples")
    return Velocity(f"{window_years}y", label, diff_unit, len(changes), True, z, current_change, reason)


# ---------------------------------------------------------------------------
# 4. 백분위 (실제 기간과 관측 수를 함께 표기)
# ---------------------------------------------------------------------------

def percentile_rank(values: Sequence[float], current: float) -> float:
    n = len(values)
    below_or_equal = sum(1 for x in values if x <= current)
    return _r(below_or_equal / n * 100, 1)


def percentiles(points: Sequence[Point], *, years: Sequence[int] = (5, 3), history_window_years: int | None = None) -> dict:
    """요청 기간보다 이력이 짧으면 null + 사유 (AC-02)."""
    out: dict = {}
    if not points:
        for y in years:
            out[f"pct_{y}y"] = None
            out[f"pct_{y}y_reason"] = "no_data"
        return out
    last_date, current = points[-1]
    first_date = points[0][0]
    for y in years:
        key = f"pct_{y}y"
        start = last_date - timedelta(days=round(365.25 * y))
        if history_window_years is not None and history_window_years < y:
            out[key] = None
            out[f"{key}_reason"] = f"insufficient_history_{history_window_years}y_only"
            continue
        if first_date > start + timedelta(days=7):
            out[key] = None
            out[f"{key}_reason"] = "insufficient_history"
            continue
        window_vals = [v for d, v in points if d >= start]
        out[key] = {"value": percentile_rank(window_vals, current), "window": f"{y}y", "n": len(window_vals)}
    return out


# ---------------------------------------------------------------------------
# 5. 연준 순유동성 추정치 (단일 정의)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class NetLiquidityPoint:
    date: date
    value: float  # 십억 달러
    walcl: float
    wdtgal: float
    rrp: float


def net_liquidity(
    walcl: Sequence[Point], wdtgal: Sequence[Point], rrpontsyd: Sequence[Point]
) -> tuple[list[NetLiquidityPoint], list[dict]]:
    """(WALCL − WDTGAL) / 1000 − RRPONTSYD (십억 달러).

    세 항목이 동일 수요일 값인지 검증한다. 결측 시 임의 날짜를 대입하지 않고 건너뛴 사유를 기록한다.
    """
    tga = dict(wdtgal)
    rrp = dict(rrpontsyd)
    out: list[NetLiquidityPoint] = []
    skipped: list[dict] = []
    for d, w in walcl:
        if d.weekday() != 2:
            skipped.append({"date": d.isoformat(), "reason": "not_wednesday"})
            continue
        if d not in tga:
            skipped.append({"date": d.isoformat(), "reason": "missing_wdtgal_same_wednesday"})
            continue
        if d not in rrp:
            skipped.append({"date": d.isoformat(), "reason": "missing_rrpontsyd_same_wednesday"})
            continue
        value = _r((w - tga[d]) / 1000 - rrp[d], 3)
        out.append(NetLiquidityPoint(d, value, w, tga[d], rrp[d]))
    return out, skipped


# ---------------------------------------------------------------------------
# 6. 시장 참여 폭 (IVV 근사)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class BreadthResult:
    above_count: int
    eligible_count: int
    total_count: int
    above_ratio: float | None
    coverage_ratio: float | None

    def to_json(self) -> dict:
        return {
            "above_count": self.above_count,
            "eligible_count": self.eligible_count,
            "total_count": self.total_count,
            "above_ratio": self.above_ratio,
            "coverage_ratio": self.coverage_ratio,
        }


def breadth_from_counts(above_count: int, eligible_count: int, total_count: int) -> BreadthResult:
    """상회 비율 = above/eligible, 관측 가능 비율 = eligible/total (AC-06)."""
    if not (0 <= above_count <= eligible_count <= total_count):
        raise ValueError("require 0 <= above <= eligible <= total")
    above_ratio = _r(above_count / eligible_count * 100, 1) if eligible_count else None
    coverage = _r(eligible_count / total_count * 100, 1) if total_count else None
    return BreadthResult(above_count, eligible_count, total_count, above_ratio, coverage)


def breadth(closes_by_symbol: dict[str, Sequence[float]], window: int = 200) -> BreadthResult:
    """현금·선물 제외 주식 종목 종가 리스트(오래된 것→최신, 당일 포함)에서 close > SMA(window) 집계."""
    total = len(closes_by_symbol)
    eligible = 0
    above = 0
    for closes in closes_by_symbol.values():
        valid = [c for c in closes if c is not None and math.isfinite(c)]
        if len(valid) < window or len(closes) < window or any(c is None for c in closes[-window:]):
            continue
        eligible += 1
        sma = sum(closes[-window:]) / window
        if closes[-1] > sma:
            above += 1
    return breadth_from_counts(above, eligible, total)


# ---------------------------------------------------------------------------
# 7. 재고회전일수(DIO)
# ---------------------------------------------------------------------------

def quarter_cogs_from_cumulative(cumulative_current: float, cumulative_previous: float | None, fiscal_quarter: int) -> float:
    """누적 매출원가만 있으면 직전 누적을 차감해 당분기 단독 값을 만든다."""
    if fiscal_quarter == 1:
        return cumulative_current
    if cumulative_previous is None:
        raise ValueError("previous cumulative COGS required for Q2~Q4")
    return cumulative_current - cumulative_previous


def dio(inventory_begin: float, inventory_end: float, quarter_cogs: float, days_in_quarter: int) -> float | None:
    """((기초 재고 + 기말 재고) / 2) / 당분기 단독 매출원가 × 실제 분기 일수."""
    if quarter_cogs <= 0:
        return None
    return _r(((inventory_begin + inventory_end) / 2) / quarter_cogs * days_in_quarter, 1)


# ---------------------------------------------------------------------------
# 8. 한국 반도체 수출 월중 누계 (AC-08)
# ---------------------------------------------------------------------------

PartialWindow = Literal["1-10", "1-20", "month"]


def compare_partial_exports(entries: Sequence[dict]) -> list[dict]:
    """구간(1-10, 1-20, month)별로 별도 보존하고 전년 동일 구간과만 비교한다. 서로 합산하지 않는다.

    entries: {"period": "2026-12", "window": "1-10", "value": float, "working_days": float|None}
    """
    by_key: dict[tuple[str, str], dict] = {}
    for e in entries:
        by_key[(e["period"], e["window"])] = e
    out: list[dict] = []
    for (period, window), e in sorted(by_key.items()):
        y, m = period.split("-")
        prior_period = f"{int(y) - 1:04d}-{m}"
        prior = by_key.get((prior_period, window))
        row = {
            "period": period,
            "window": window,
            "value": e["value"],
            "working_days": e.get("working_days"),
            "prior_period": prior_period,
            "prior_value": prior["value"] if prior else None,
            "yoy_pct": None,
            "per_working_day_yoy_pct": None,
            "reason": None,
        }
        if prior is None:
            row["reason"] = "no_prior_year_same_window"
        else:
            if prior["value"]:
                row["yoy_pct"] = _r((e["value"] / prior["value"] - 1) * 100, 1)
            wd, pwd = e.get("working_days"), prior.get("working_days")
            if wd and pwd and prior["value"]:
                row["per_working_day_yoy_pct"] = _r(((e["value"] / wd) / (prior["value"] / pwd) - 1) * 100, 1)
        out.append(row)
    return out


# ---------------------------------------------------------------------------
# 9. CAPEX 달성률 (AC-09)
# ---------------------------------------------------------------------------

def capex_achievement(actual: dict, guidance: dict) -> dict:
    """집계 기준(basis)과 기간(period)이 일치할 때만 달성률을 계산한다.

    actual/guidance: {"value": float, "basis": "cash_ppe"|"company_defined_incl_leases"|..., "period": "FY27Q1"|"FY27"}
    """
    reasons = []
    if not actual.get("basis") or actual.get("basis") != guidance.get("basis"):
        reasons.append(f"basis_mismatch:{actual.get('basis')}!={guidance.get('basis')}")
    if not actual.get("period") and not actual.get("period_type"):
        reasons.append("period_missing")
    for key in ("period", "period_type"):
        if actual.get(key) != guidance.get(key):
            reasons.append(f"period_mismatch:{actual.get(key)}!={guidance.get(key)}")
    if reasons:
        return {"achievement_pct": None, "reason": ";".join(reasons)}
    if actual.get("value") is None:
        return {"achievement_pct": None, "reason": "actual_missing"}
    if not guidance.get("value"):
        return {"achievement_pct": None, "reason": "guidance_missing"}
    return {"achievement_pct": _r(actual["value"] / guidance["value"] * 100, 1), "reason": None}


# ---------------------------------------------------------------------------
# 10. 원화 기준 수익률 분해
# ---------------------------------------------------------------------------

def krw_return(usd_return: float, fx_change: float) -> dict:
    """(1 + 달러 수익률) × (1 + 원·달러 변동률) − 1, 두 요인을 구분 제시."""
    total = (1 + usd_return) * (1 + fx_change) - 1
    return {
        "usd_return": _r(usd_return, 6),
        "fx_change": _r(fx_change, 6),
        "cross_term": _r(usd_return * fx_change, 6),
        "krw_return": _r(total, 6),
    }
