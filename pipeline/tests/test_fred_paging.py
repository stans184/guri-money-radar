"""FRED API 페이지 수집·잘림 감지·빈티지 압축·백필 재수집 가드 (네트워크 없이 MockTransport)."""

from datetime import date, datetime, timezone

import httpx
import pytest

from guri_pipeline.fetchers import fred
from guri_pipeline.versions import IncomingObservation, VersionStore


def _client(rows: list[dict], *, report_count: int | None = None, cap: int | None = None) -> httpx.Client:
    def handler(req: httpx.Request) -> httpx.Response:
        q = req.url.params
        limit, offset = int(q["limit"]), int(q["offset"])
        if cap is not None:
            limit = min(limit, cap)
        page = rows[offset : offset + limit]
        return httpx.Response(200, json={"count": report_count if report_count is not None else len(rows), "observations": page})

    return httpx.Client(transport=httpx.MockTransport(handler))


def _vintage_rows(n_dates: int, n_vintages: int) -> list[dict]:
    rows = []
    for i in range(n_dates):
        d = date(2020, 1, 3).toordinal() + 7 * i
        for k in range(n_vintages):
            rows.append({"date": date.fromordinal(d).isoformat(), "realtime_start": date.fromordinal(d + 5 + 7 * k).isoformat(), "value": str(0.1 * k - i * 0.01)})
    return rows


def test_all_pages_are_collected():
    rows = _vintage_rows(30, 10)  # 300 rows
    got = fred.get_all_observations(_client(rows), {"series_id": "X"}, page_limit=64)
    assert len(got) == 300


def test_truncated_response_is_rejected():
    rows = _vintage_rows(10, 10)
    # 서버가 count 보다 적게 주고 끝나면 실패해야 한다 (조용한 잘림 금지)
    with pytest.raises(fred.FetchError):
        fred.get_all_observations(_client(rows, report_count=150), {"series_id": "X"}, page_limit=64)


def test_compaction_keeps_first_and_latest_before_cutoff_and_all_after():
    rows = _vintage_rows(20, 6)
    cutoff = date.fromisoformat(rows[-1]["date"])  # 마지막 관측일만 전체 보존
    out = fred.compact_vintages(rows, cutoff)
    by = {}
    for r in out:
        by.setdefault(r["date"], []).append(r)
    old = by[rows[0]["date"]]
    assert [r["realtime_start"] for r in old] == [rows[0]["realtime_start"], rows[5]["realtime_start"]]
    assert len(by[rows[-1]["date"]]) == 6
    assert len(out) == 19 * 2 + 6


def test_alfred_backfill_with_compaction_preserves_first_release_time():
    rows = _vintage_rows(5, 4)
    res = fred.fetch_alfred_vintages(_client(rows), "NFCI", date(2020, 1, 1), "k", {"tz": "America/Chicago"}, keep_all_from=date(2030, 1, 1))
    first = [o for o in res.observations if o.observation_date == rows[0]["date"]]
    assert len(first) == 2
    assert first[0].vintage_id == f"alfred:{rows[0]['realtime_start']}"
    assert all(o.backfill for o in res.observations)


def test_reset_backfill_refuses_when_live_versions_exist(tmp_path):
    store = VersionStore(tmp_path)
    run = datetime(2026, 12, 20, tzinfo=timezone.utc)
    store.append("nfci", [IncomingObservation(observation_date="2026-12-11", value=-0.5, available_at="2026-12-17T08:30:00-06:00", backfill=True)], run_at=run, validated_at=run, source_ref="t")
    assert store.reset_backfill("nfci") == 1
    assert store.is_empty("nfci")
    store.append("nfci", [IncomingObservation(observation_date="2026-12-18", value=-0.4)], run_at=run, validated_at=run, source_ref="t")
    with pytest.raises(ValueError):
        store.reset_backfill("nfci")
