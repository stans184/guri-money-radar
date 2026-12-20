"""CFTC 포지션 보고서 파싱·측정값·발표 일정 (가상 행)."""

from datetime import date

import pytest

from guri_pipeline.fetchers import cftc
from guri_pipeline.fetchers.fred import FetchError
from guri_pipeline.status import estimated_release_for_observation, next_expected_release


def row(d, oi=100, aml=40, ams=10, lml=20, lms=50, dl=5, ds=6):
    return {
        "report_date_as_yyyy_mm_dd": f"{d}T00:00:00.000",
        "open_interest_all": str(oi),
        "asset_mgr_positions_long": str(aml),
        "asset_mgr_positions_short": str(ams),
        "lev_money_positions_long": str(lml),
        "lev_money_positions_short": str(lms),
        "dealer_positions_long_all": str(dl),
        "dealer_positions_short_all": str(ds),
    }


def test_measures_net_positions_and_open_interest():
    rows = cftc.parse_rows([row("2099-01-13", oi=120), row("2099-01-06")])
    assert [r.report_date for r in rows] == ["2099-01-06", "2099-01-13"]
    assert [o.value for o in cftc.measure_series(rows, "lev_money_net")] == [-30.0, -30.0]
    assert [o.value for o in cftc.measure_series(rows, "asset_mgr_net")] == [30.0, 30.0]
    assert [o.value for o in cftc.measure_series(rows, "open_interest")] == [100.0, 120.0]


def test_incomplete_rows_skipped_and_negative_counts_rejected():
    bad = row("2099-01-13")
    del bad["lev_money_positions_short"]
    rows = cftc.parse_rows([row("2099-01-06"), bad])
    assert [r.report_date for r in rows] == ["2099-01-06"]
    with pytest.raises(FetchError):
        cftc.parse_rows([row("2099-01-06", oi=-1)])
    with pytest.raises(FetchError):
        cftc.parse_rows([])


def test_release_schedule_tuesday_to_friday_eastern():
    rel = {"kind": "weekly_offset", "offset_days": 3, "local_time": "15:30", "tz": "America/New_York"}
    est = estimated_release_for_observation(rel, date(2026, 12, 15))  # 화요일
    assert est.date() == date(2026, 12, 18) and est.hour == 15 and est.minute == 30
    nxt = next_expected_release(rel, date(2026, 12, 15))
    assert nxt.date() == date(2026, 12, 28)  # 12-25 성탄절 휴일 → 다음 영업일
