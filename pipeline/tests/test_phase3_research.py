"""Phase 3 연구 모듈: 방향성·위험 지표, 사건 단위 평가, Purging(AC-10), 공시 추출."""

from datetime import date, datetime, timedelta

import pytest

from guri_pipeline.filings import dart, sec
from guri_pipeline.research import baselines, events, outcomes, split
from guri_pipeline.timeutil import KST


def series(closes, start=date(2099, 1, 1)):
    return outcomes.PriceSeries([start + timedelta(days=i) for i in range(len(closes))], list(closes))


def test_risk_metrics_example_from_spec():
    # 100 → 120 → 105: 기준가 대비 최저 수익률 0%, 구간 MDD −12.5%
    m = outcomes.path_metrics([100, 120, 105])
    assert m["min_return"] == pytest.approx(0.0)
    assert m["mdd"] == pytest.approx(-0.125)
    p = series([100, 120, 105, 110])
    assert outcomes.min_close_return(p, 0, 2) == pytest.approx(0.0)
    assert outcomes.max_drawdown(p, 0, 2) == pytest.approx(-0.125)


def test_next_tradable_day_starts_after_signal_confirmation():
    p = series([100, 101, 102, 103])
    # KST 2099-01-02 09:00 확정 → 다음 거래일 2099-01-03 (index 2)
    t = datetime(2099, 1, 2, 9, 0, tzinfo=KST)
    assert outcomes.next_tradable_index(p, t) == 2
    assert outcomes.forward_return(p, 2, 1) == pytest.approx(103 / 102 - 1)
    assert outcomes.forward_return(p, 2, 5) is None  # 미래 부족


def test_min_close_le_minus_10pct_within_63_days():
    closes = [100] + [99] * 30 + [89] + [95] * 40
    p = series(closes)
    assert outcomes.min_close_return(p, 0, 63) == pytest.approx(-0.11)


def test_alert_merge_and_event_evaluation_excludes_late_alerts():
    closes = [100] * 10 + [101, 102, 103, 104, 105] + [100, 95, 92, 90, 88, 86, 90, 95, 100, 106] + [107] * 5
    p = series(closes)
    flags = [False] * len(closes)
    for i in (9, 10, 11):  # 고점(14) 이전 연속 경보 → 1건
        flags[i] = True
    flags[18] = True  # 하락 시작 후 경보 → 선행 경보로 세지 않음
    flags[27] = True  # 하락 없는 구간 → 오경보
    eps = events.merge_alerts(flags)
    assert [(e.start, e.end) for e in eps] == [(9, 11), (18, 18), (27, 27)]
    r = events.evaluate(p, flags, threshold=-0.10, lookback=10)
    assert r["drawdowns"] == 1
    assert r["captured"] == 1
    assert r["late_alerts_not_counted"] == 1
    assert r["false_alarms"] == 1
    assert r["lead_days"] == [17 - 9]  # 기준 하락(−10%) 최초 도달일 17 − 첫 경보 9


def test_ac10_purging_excludes_samples_whose_outcome_overlaps_test():
    train, dropped = split.purge(list(range(100)), test_start=100, horizon=63)
    assert max(train) + 63 < 100
    assert 37 in dropped and 36 not in dropped
    assert len(train) == 37
    folds = split.sequential_folds(n=400, n_folds=3, horizon=63, min_train=200)
    for f in folds:
        assert all(i + 63 < f.test[0] for i in f.train)
        assert set(f.purged).isdisjoint(f.train)


def test_condition_tags_pre_registered_vs_post_hoc():
    recs = [
        split.ConditionRecord("a", {"x": 1}, "2099-01-01T00:00:00+09:00", True),
        split.ConditionRecord("b", {"x": 2}, "2099-01-05T00:00:00+09:00", True),
    ]
    tags = split.tag_conditions(recs, first_result_seen_at="2099-01-03T00:00:00+09:00")
    assert [t["tag"] for t in tags] == ["pre_registered", "post_hoc"]


def test_baselines_and_common_period():
    closes = list(range(1, 251))
    sma = baselines.below_sma(closes, 200)
    assert sma[198] is None and sma[199] is False
    credit = baselines.credit_widening([3.0] * 63 + [4.1] * 10, lookback=63)
    assert credit[63] is True
    comp = baselines.composite([True, None, True], [True, True, False])
    assert comp == [True, None, False]
    assert baselines.common_period([None, True, False], [None, None, True]) == (2, 2)


def test_sec_ytd_differencing_and_first_report_wins():
    doc = {
        "facts": {
            "us-gaap": {
                sec.CAPEX_CASH: {
                    "units": {
                        "USD": [
                            {"start": "2026-07-01", "end": "2026-09-30", "val": 10.0, "fy": 2027, "fp": "Q1", "form": "10-Q", "filed": "2026-10-25"},
                            {"start": "2026-07-01", "end": "2026-12-31", "val": 25.0, "fy": 2027, "fp": "Q2", "form": "10-Q", "filed": "2027-01-25"},
                            {"start": "2026-07-01", "end": "2026-12-31", "val": 26.0, "fy": 2027, "fp": "Q2", "form": "10-Q", "filed": "2027-04-25"},
                        ]
                    }
                },
                sec.INVENTORY: {
                    "units": {
                        "USD": [
                            {"end": "2026-09-30", "val": 100.0, "form": "10-Q", "filed": "2026-10-25"},
                            {"end": "2026-12-31", "val": 120.0, "form": "10-Q", "filed": "2027-01-25"},
                        ]
                    }
                },
            }
        }
    }
    q = sec.quarterly_flows(sec.facts(doc, sec.CAPEX_CASH))
    assert [(r["start"], r["end"], r["value"]) for r in q] == [
        ("2026-07-01", "2026-09-30", 10.0),
        ("2026-10-01", "2026-12-31", 15.0),
    ]
    d = sec.dio_series(sec.facts(doc, sec.INVENTORY), [{"end": "2026-12-31", "value": 220.0}])
    assert d[0]["dio"] == pytest.approx(round((100 + 120) / 2 / 220 * 92, 1))
    # 직전 분기 재고가 빠져 180일 이상 떨어진 경우 DIO 계산을 건너뛴다
    gap_inv = [
        sec.Fact(sec.INVENTORY, None, date(2026, 3, 31), 100.0, 2026, "Q3", "10-Q", date(2026, 4, 25)),
        sec.Fact(sec.INVENTORY, None, date(2026, 12, 31), 120.0, 2027, "Q2", "10-Q", date(2027, 1, 25)),
    ]
    assert sec.dio_series(gap_inv, [{"end": "2026-12-31", "value": 220.0}]) == []


def test_sec_user_agent_required(monkeypatch):
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)
    with pytest.raises(RuntimeError):
        sec.user_agent()


def test_dart_extract_quarter_vs_cumulative():
    rows = [
        {"account_nm": "재고자산", "thstrm_amount": "50,000", "frmtrm_amount": "45,000"},
        {"account_nm": "매출원가", "thstrm_amount": "30,000", "thstrm_add_amount": "85,000"},
        {"account_nm": "유형자산의 취득", "thstrm_amount": "40,000"},
    ]
    x = dart.extract(rows, report="Q3")
    assert x["cogs"] == {"quarter": 30000.0, "cumulative": 85000.0}
    assert x["inventory"]["end"] == 50000.0
    assert x["capex_ppe"]["basis"] == "cash_ppe"
    fy = dart.extract(rows, report="FY")
    assert fy["cogs"]["quarter"] is None
    assert fy["cogs"]["cumulative"] == 30000.0
