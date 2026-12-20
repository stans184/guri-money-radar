"""SPECSHEET §9.3 A. 데이터 권리 · 시점 · 연산 · 검증 회귀 기준 (AC-01 ~ AC-09 중 파이프라인 코어)."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from guri_pipeline import compute, status
from guri_pipeline.allowlist import (
    AllowlistViolation,
    assert_public_tree,
    is_publishable,
    link_only_card,
    public_catalog,
    verify_public_tree,
)
from guri_pipeline.timeutil import KST, parse_dt
from guri_pipeline.versions import IncomingObservation, VersionStore, select_as_of

ROOT = Path(__file__).resolve().parents[2]
CATALOG = json.loads((ROOT / "data/reference/indicators_catalog.json").read_text(encoding="utf-8"))


def ind(id_: str) -> dict:
    return next(i for i in CATALOG["indicators"] if i["id"] == id_)


# ---------------------------------------------------------------- AC-01
def test_ac01_link_only_public_output_has_no_values(tmp_path: Path):
    hy = ind("hy_oas")
    card = link_only_card(hy)
    assert card["state"]["data_validity"] == "restricted_link_only"
    assert card["source"]["series_id"] == "BAMLH0A0HYM2"
    for k in ("current_value", "value", "comparisons", "percentiles", "velocity"):
        assert k not in card
    out = tmp_path / "data"
    out.mkdir()
    (out / "summary.json").write_text(json.dumps({"indicators": [card]}), encoding="utf-8")
    (out / "catalog.json").write_text(json.dumps(public_catalog(CATALOG)), encoding="utf-8")
    assert verify_public_tree(out, CATALOG) == []


def test_ac01_violation_is_detected(tmp_path: Path):
    out = tmp_path / "data"
    (out / "series").mkdir(parents=True)
    (out / "summary.json").write_text(json.dumps({"indicators": [{"id": "hy_oas", "current_value": 4.15}]}), encoding="utf-8")
    (out / "series" / "hy_oas.json").write_text("{}", encoding="utf-8")
    (out / "hidden.json").write_text(json.dumps({"x": {"hy_oas": 4.15}}), encoding="utf-8")
    v = verify_public_tree(out, CATALOG)
    assert len(v) == 3
    with pytest.raises(AllowlistViolation):
        assert_public_tree(out, CATALOG)


def test_ac01_repository_public_files_have_no_restricted_values():
    """공개 저장소의 data/ (curated_public · fixtures · reference) 어디에도 제한 지표 수치가 없어야 한다."""
    assert verify_public_tree(ROOT / "data", CATALOG) == []


@pytest.mark.parametrize("payload", [
    {"indicator_id": "vix", "from_value": 11, "to_value": 12},
    {"indicator_id": "hy_oas", "revisions": [{"old_value": 4, "new_value": 5}]},
    {"id": "sp500", "recent": [["2099-01-01", 12]]},
    {"id": "vix", "rows": [["2099-01-01", 12, "2099-01-02T00:00:00Z", 0]]},
    {"build_mode": "local", "series_ids": []},
])
def test_ac01_rejects_restricted_diffs_history_and_local_snapshots(tmp_path, payload):
    (tmp_path / "summary.json").write_text(json.dumps(payload))
    assert verify_public_tree(tmp_path, CATALOG)


def test_ac01_series_must_be_in_the_public_catalog(tmp_path):
    (tmp_path / "series").mkdir()
    (tmp_path / "series" / "retired.json").write_text('{"indicator_id":"retired","rows":[1]}')
    assert verify_public_tree(tmp_path, CATALOG)


@pytest.mark.parametrize("scope", ["raw", "derived", "chart"])
def test_ac01_public_series_must_allow_every_output_used_by_data_cards(scope):
    rate = ind("dgs10")
    limited = {**rate, "publication_scope": {**rate["publication_scope"], scope: False}}
    assert not is_publishable(limited)
    # 직접 계산한 금리차는 원시 시계열을 별도로 공개하지 않는다.
    assert is_publishable(ind("t10y2y"))


# ---------------------------------------------------------------- AC-02
def test_ac02_three_year_history_yields_null_5y_percentile():
    end = date(2099, 1, 14)
    pts = [(end - timedelta(days=i), 4.0 + (i % 50) / 100) for i in range(0, 3 * 365)][::-1]
    pct = compute.percentiles(pts, years=(5, 3), history_window_years=3)
    assert pct["pct_5y"] is None
    assert pct["pct_5y_reason"] == "insufficient_history_3y_only"
    assert pct["pct_3y"]["window"] == "3y"
    assert pct["pct_3y"]["n"] > 700


def test_ac02_short_history_without_declared_window():
    end = date(2099, 1, 14)
    pts = [(end - timedelta(days=i), float(i)) for i in range(0, 400)][::-1]
    pct = compute.percentiles(pts, years=(5, 3))
    assert pct["pct_5y"] is None and pct["pct_5y_reason"] == "insufficient_history"
    assert pct["pct_3y"] is None


# ---------------------------------------------------------------- AC-03
def test_ac03_morning_snapshot_is_stable_after_afternoon_revision(tmp_path: Path):
    store = VersionStore(tmp_path)
    morning_run = parse_dt("2099-01-15T07:00:00+09:00")
    store.append(
        "synthetic_rate",
        [IncomingObservation("2099-01-14", 4.15)],
        run_at=morning_run,
        validated_at=parse_dt("2099-01-15T07:20:00+09:00"),
        source_ref="fixture",
    )
    decision_morning = parse_dt("2099-01-15T07:30:00+09:00")
    before = [(o.date_str, o.value) for o in store.as_of("synthetic_rate", decision_morning)]

    afternoon = parse_dt("2099-01-15T15:00:00+09:00")
    res = store.append(
        "synthetic_rate",
        [IncomingObservation("2099-01-14", 4.18)],
        run_at=afternoon,
        validated_at=afternoon,
        source_ref="fixture",
    )
    assert res.revisions == 1
    # 저장·재로딩 후에도 동일 (영속 복구)
    store.save_all()
    reloaded = VersionStore(tmp_path)
    after = [(o.date_str, o.value) for o in reloaded.as_of("synthetic_rate", decision_morning)]
    assert before == after == [("2099-01-14", 4.15)]
    latest = reloaded.as_of("synthetic_rate", parse_dt("2099-01-15T16:00:00+09:00"))
    assert latest[0].value == 4.18
    # 정정치는 덮어쓰지 않고 새 버전으로 추가
    assert len(reloaded.load("synthetic_rate")) == 2
    # first_seen_at 은 실제 수집 시각
    assert reloaded.load("synthetic_rate")[0].first_seen_at == "2099-01-15T07:00:00+09:00"


def test_ac03_backfill_vintages_never_overwrite_newer():
    from guri_pipeline.versions import Version

    v1 = Version(indicator_id="x", period_start="2099-01-01", observation_date="2099-01-01", value=1.0,
                 first_seen_at="2099-01-10T00:00:00+00:00", available_at="2099-01-02T00:00:00+00:00",
                 vintage_id="a", source_ref="t")
    v2 = v1.model_copy(update={"value": 2.0, "available_at": "2099-01-05T00:00:00+00:00", "vintage_id": "b"})
    obs = select_as_of([v2, v1], parse_dt("2099-01-03T00:00:00+00:00"))
    assert obs[0].value == 1.0
    obs = select_as_of([v2, v1], parse_dt("2099-01-06T00:00:00+00:00"))
    assert obs[0].value == 2.0


def test_ac03_timezone_naive_rejected():
    with pytest.raises(ValueError):
        parse_dt("2099-01-15T07:30:00")


# ---------------------------------------------------------------- AC-04
def test_ac04_spread_delta_minus_5bp():
    assert compute.delta_bp(4.15, 4.20) == -5.0
    fixture = json.loads((ROOT / "data/fixtures/synthetic_spread_summary.json").read_text())
    for c in fixture["comparisons"].values():
        assert compute.delta_bp(fixture["current_value"], c["prev_value"]) == c["delta_bp"]


def test_ac04_comparison_uses_previous_valid_observation_on_holiday():
    # 90일 전 목표일(2098-10-16)에 관측치가 없으면 이전 가장 가까운 유효 관측치 사용
    pts = [(date(2098, 10, 15), 3.12), (date(2099, 1, 7), 4.20), (date(2099, 1, 14), 4.15)]
    cmp = compute.comparisons(pts, "daily", "%", "bp")
    assert cmp["7d"].compare_date == date(2099, 1, 7)
    assert cmp["7d"].delta == -5.0
    assert cmp["90d"].target_date == date(2098, 10, 16)
    assert cmp["90d"].compare_date == date(2098, 10, 15)
    assert cmp["90d"].delta == 103.0


def test_monthly_comparison_never_substitutes_other_months():
    pts = [(date(2098, 1, 31), 100.0), (date(2098, 11, 30), 110.0), (date(2099, 1, 31), 120.0)]
    cmp = compute.comparisons(pts, "monthly", "억 달러", "%")
    assert cmp["1m"].compare_date is None  # 2098-12 관측치 없음 → 11월로 대체하지 않음
    assert cmp["12m"].compare_date == date(2098, 1, 31)
    assert cmp["12m"].delta == 20.0


def test_monthly_comparison_handles_30_day_month_after_31_day_month():
    pts = [(date(2026, 10, 31), 564.7), (date(2026, 11, 30), 630.0)]
    cmp = compute.comparisons(pts, "monthly", "억 달러", "%")
    assert cmp["1m"].target_date == date(2026, 10, 31)
    assert cmp["1m"].compare_date == date(2026, 10, 31)
    assert cmp["1m"].delta == pytest.approx(11.5637, abs=1e-3)
    # 2월 말일(28일) → 1월 말일(31일)도 정확히 매칭
    feb = [(date(2026, 1, 31), 100.0), (date(2026, 2, 28), 110.0)]
    cmp_feb = compute.comparisons(feb, "monthly", "억 달러", "%")
    assert cmp_feb["1m"].compare_date == date(2026, 1, 31)
    assert cmp_feb["1m"].delta == 10.0


# ---------------------------------------------------------------- AC-05
def test_ac05_zscore_excludes_current():
    assert compute.zscore_from_stats(8, 2, 3) == 2.0
    # 평균 2, 표본표준편차 3 인 과거 변화량 (현재 8 제외)
    assert compute.zscore([-1, 2, 5], 8, min_samples=3) == 2.0
    assert compute.zscore([2, 2, 2, 2], 8, min_samples=3) is None  # 표준편차 0
    assert compute.zscore([1, 3], 8, min_samples=20) is None  # 표본 부족


def test_velocity_reports_sample_size_and_excludes_current():
    start = date(2096, 1, 1)
    pts = [(start + timedelta(days=i), 4.0 + 0.01 * ((i * 7) % 11)) for i in range(0, 3 * 365)]
    v = compute.velocity(pts, horizon_days=28, window_years=3, unit="%", diff_unit="bp")
    assert v.excludes_current is True
    assert v.sample_size > 900
    assert v.zscore is not None


# ---------------------------------------------------------------- AC-06
def test_ac06_breadth_ratios():
    r = compute.breadth_from_counts(245, 490, 500)
    assert r.above_ratio == 50.0
    assert r.coverage_ratio == 98.0


def test_ac06_breadth_from_prices():
    closes = {}
    for i in range(10):
        closes[f"S{i}"] = [100.0] * 199 + [101.0 if i < 4 else 99.0]
    closes["NEW"] = [100.0] * 50  # 유효 200일 미달
    r = compute.breadth(closes)
    assert (r.above_count, r.eligible_count, r.total_count) == (4, 10, 11)
    assert r.above_ratio == 40.0
    assert r.coverage_ratio == 90.9


# ---------------------------------------------------------------- AC-07
def test_ac07_overdue_or_failed_inputs_hold_previous_decision():
    prev = {"status": "active", "decided_at": "2099-01-14T07:30:00+09:00"}
    inputs = [
        status.InputState("ic4wsa", "valid", "overdue"),
        status.InputState("nfci", "fetch_failed", "on_schedule"),
    ]
    d = status.apply_alert_safety("cleared", inputs, prev)
    assert d.status == "held"
    assert d.shown_status == "active"
    assert "ic4wsa:overdue" in d.reasons and "nfci:fetch_failed" in d.reasons
    ok = status.apply_alert_safety("cleared", [status.InputState("ic4wsa", "valid", "pending_release")], prev)
    assert ok.status == "cleared"  # pending_release 는 유효 관측치와 공존


def test_schedule_state_three_values():
    nxt = parse_dt("2099-01-15T15:30:00-06:00")
    assert status.schedule_state(nxt - timedelta(hours=30), nxt) == "on_schedule"
    assert status.schedule_state(nxt - timedelta(hours=2), nxt) == "pending_release"
    assert status.schedule_state(nxt + timedelta(hours=37), nxt, grace_hours=36) == "overdue"


def test_ic4wsa_release_lag_example():
    """2026-12-12 종료 주간 IC4WSA → 12월 17일 07:30 CST(=KST 22:30) 전후. KST 07:30 화면에 포함 불가."""
    rel = status.estimated_release_for_observation(ind("ic4wsa")["release"], date(2026, 12, 12))
    assert rel.astimezone(KST).isoformat().startswith("2026-12-17T22:30")
    assert rel > parse_dt("2026-12-17T07:30:00+09:00")


def test_next_expected_daily_skips_weekend_and_holiday():
    rel = ind("dgs10")["release"]
    # 2026-12-24(목) 관측 → 다음 관측 12-25는 휴일 → 12-28(월) 관측, 12-29 발표
    n = status.next_expected_release(rel, date(2026, 12, 24))
    assert n.date() == date(2026, 12, 29)


# ---------------------------------------------------------------- 동반 악화 점검 (v1.1 수정)
def test_vix_up_and_fear_greed_up_are_not_both_fear():
    c = status.volatility_conditions({"level": 32, "change_z": 2.5}, {"level": 70, "change_5d": 10})
    assert c["vix_spike"]["state"] == "observed"
    assert c["fear_greed_fear_move"]["state"] == "not_observed"  # 상승은 탐욕 방향
    c2 = status.volatility_conditions(None, {"level": 20, "change_5d": -20})
    assert c2["vix_spike"]["state"] == "unavailable"
    assert c2["fear_greed_fear_move"]["state"] == "observed"


def test_co_deterioration_independent_and_unconfirmed_when_pending():
    r = status.co_deterioration(
        {
            "credit": {"indicator_id": "nfci", "deteriorating": False, "data_validity": "valid", "schedule_state": "on_schedule"},
            "employment": {"indicator_id": "ic4wsa", "deteriorating": False, "data_validity": "valid", "schedule_state": "pending_release"},
            "earnings": {"indicator_id": "eps_fixed_year", "publication_policy": "link_only", "data_validity": "restricted_link_only"},
        }
    )
    assert r["domains"]["credit"]["state"] == "not_deteriorating"
    assert r["domains"]["employment"]["label"] == "아직 확인되지 않음"
    assert r["domains"]["earnings"]["state"] == "unconfirmed"
    assert r["causal_conclusion"] is None


def test_co_deterioration_local_mode_evaluates_valid_link_only_indicator():
    r = status.co_deterioration(
        {
            "credit": {
                "indicator_id": "hy_oas",
                "deteriorating": True,
                "data_validity": "valid",
                "schedule_state": "on_schedule",
                "publication_policy": "link_only",
            }
        }
    )
    assert r["domains"]["credit"]["state"] == "deteriorating"
    assert r["domains"]["credit"]["indicator_id"] == "hy_oas"


def test_ac07_missing_required_zscore_cannot_clear_a_previous_alert(tmp_path):
    from guri_pipeline.snapshot import BuildContext, checks

    ctx = BuildContext({"indicators": [ind("nfci")]}, {}, VersionStore(tmp_path), "public")
    card = {"id": "nfci", "card_kind": "data", "state": {"data_validity": "valid", "schedule_state": "on_schedule"},
            "velocity": {"zscore": None, "reason": "insufficient_samples"}}
    result = checks(ctx, [card], {"checks": {"alert": {"status": "active"}}}, parse_dt("2099-01-01T01:00:00Z"))
    assert result["alert"]["status"] == "held"
    assert result["alert"]["shown_status"] == "active"
    assert result["alert"]["reasons"] == ["nfci:insufficient_history"]


def test_overdue_domain_cannot_present_old_deterioration_as_current():
    result = status.co_deterioration({"credit": {
        "indicator_id": "nfci", "deteriorating": True, "data_validity": "valid", "schedule_state": "overdue",
    }})
    assert result["domains"]["credit"]["state"] == "unconfirmed"


# ---------------------------------------------------------------- 순유동성 단일 정의
def test_net_liquidity_requires_same_wednesday():
    wed = date(2099, 1, 14)
    assert wed.weekday() == 2
    walcl = [(wed, 6_600_000.0), (wed + timedelta(days=7), 6_590_000.0)]
    tga = [(wed, 800_000.0), (wed + timedelta(days=7), 790_000.0)]
    rrp = [(wed, 50.0), (wed + timedelta(days=6), 40.0)]  # 둘째 주는 화요일 값만 있음
    pts, skipped = compute.net_liquidity(walcl, tga, rrp)
    assert len(pts) == 1
    assert pts[0].value == 5750.0  # (6,600,000 − 800,000)/1000 − 50
    assert skipped == [{"date": "2099-01-21", "reason": "missing_rrpontsyd_same_wednesday"}]


def test_net_liquidity_wtregen_vs_wdtgal_difference_matches_spec():
    # SPECSHEET: 2026-12-16 WTREGEN 사용 시 5,890.132B vs WDTGAL 5,815.409B → 74.723B 차이
    # 차이 = (WDTGAL − WTREGEN)/1000 이므로 두 TGA 값의 차가 74,723 백만 달러일 때 동일
    wed = date(2026, 12, 16)
    base_walcl, rrp = 6_700_000.0, 5.0
    wdtgal = base_walcl - (5815.409 + rrp) * 1000
    wtregen = wdtgal - 74_723.0
    a, _ = compute.net_liquidity([(wed, base_walcl)], [(wed, wdtgal)], [(wed, rrp)])
    b, _ = compute.net_liquidity([(wed, base_walcl)], [(wed, wtregen)], [(wed, rrp)])
    assert a[0].value == 5815.409
    assert b[0].value == 5890.132


# ---------------------------------------------------------------- AC-08
def test_ac08_partial_exports_kept_separate_and_not_summed():
    entries = [
        {"period": "2099-01", "window": "1-10", "value": 50.0, "working_days": 7},
        {"period": "2099-01", "window": "1-20", "value": 110.0, "working_days": 14},
        {"period": "2098-01", "window": "1-10", "value": 40.0, "working_days": 8},
        {"period": "2098-01", "window": "1-20", "value": 100.0, "working_days": 14},
    ]
    rows = compute.compare_partial_exports(entries)
    assert len(rows) == 4
    cur = {r["window"]: r for r in rows if r["period"] == "2099-01"}
    assert cur["1-10"]["value"] == 50.0 and cur["1-20"]["value"] == 110.0  # 160 으로 합산하지 않음
    assert cur["1-10"]["prior_value"] == 40.0 and cur["1-10"]["yoy_pct"] == 25.0
    assert cur["1-20"]["prior_value"] == 100.0 and cur["1-20"]["yoy_pct"] == 10.0
    assert cur["1-10"]["per_working_day_yoy_pct"] == 42.9  # 조업일수 조정 별도 표시


# ---------------------------------------------------------------- AC-09
def test_ac09_capex_basis_mismatch_withholds_achievement():
    r = compute.capex_achievement(
        {"value": 39.4, "basis": "cash_ppe", "period_type": "quarter"},
        {"value": 150.0, "basis": "company_defined_incl_leases", "period_type": "annual"},
    )
    assert r["achievement_pct"] is None
    assert "basis_mismatch" in r["reason"] and "period_mismatch" in r["reason"]
    ok = compute.capex_achievement(
        {"value": 45.2, "basis": "company_defined_incl_leases", "period_type": "quarter"},
        {"value": 50.0, "basis": "company_defined_incl_leases", "period_type": "quarter"},
    )
    assert ok["achievement_pct"] == 90.4


def test_ac09_capex_requires_compatible_reporting_periods_and_basis():
    actual = {"value": 50, "basis": "cash_ppe", "period": "FY27Q1", "period_type": "quarter"}
    guidance = {**actual, "value": 100}
    assert compute.capex_achievement(actual, guidance)["achievement_pct"] == 50.0
    for invalid in ({**guidance, "period": "FY26Q1"}, {**guidance, "period": None}):
        result = compute.capex_achievement(actual, invalid)
        assert result["achievement_pct"] is None and "period_mismatch" in result["reason"]
    assert compute.capex_achievement({"value": 50}, {"value": 100})["achievement_pct"] is None
    assert compute.capex_achievement({**actual, "value": None}, guidance)["achievement_pct"] is None


def test_dio_with_cumulative_cogs():
    q2 = compute.quarter_cogs_from_cumulative(220.0, 100.0, 2)
    assert q2 == 120.0
    assert compute.dio(90.0, 110.0, q2, 91) == 75.8


def test_krw_return_decomposition():
    r = compute.krw_return(0.10, 0.05)
    assert r["krw_return"] == 0.155
    assert r["cross_term"] == 0.005
