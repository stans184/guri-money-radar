"""빌드 파이프라인 통합 테스트 (가상 픽스처)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from guri_pipeline import build
from guri_pipeline.allowlist import verify_public_tree

ROOT = Path(__file__).resolve().parents[2]
CATALOG = json.loads((ROOT / "data/reference/indicators_catalog.json").read_text(encoding="utf-8"))


def run_fixture(state: Path, out: Path, now: str) -> int:
    return build.main(["--mode", "fixture", "--state-in", str(state), "--out", str(out), "--now", now])


def load(out: Path, rel: str) -> dict:
    return json.loads((out / rel).read_text(encoding="utf-8"))


@pytest.fixture()
def built(tmp_path: Path):
    state, out = tmp_path / "state", tmp_path / "data"
    for t in ("2099-01-14T07:30:00+09:00", "2099-01-15T07:30:00+09:00", "2099-01-15T23:40:00+09:00"):
        assert run_fixture(state, out, t) == 0
    return state, out


def test_public_tree_has_no_restricted_values(built):
    _, out = built
    assert verify_public_tree(out, CATALOG) == []
    latest = load(out, "latest.json")
    summary = load(out, latest["summary"])
    hy = next(c for c in summary["indicators"] if c["id"] == "hy_oas")
    assert hy["card_kind"] == "source_link" and "current_value" not in hy
    assert not (out / "series" / "hy_oas.json").exists()
    dollar = next(c for c in summary["indicators"] if c["id"] == "dtwexbgs")
    assert dollar["card_kind"] == "data" and dollar["current_value"] is not None
    assert (out / "series" / "dtwexbgs.json").exists()


def test_snapshot_index_and_atomic_switch_fields(built):
    _, out = built
    latest = load(out, "latest.json")
    index = load(out, "snapshots/index.json")
    assert [e["snapshot_id"] for e in index["snapshots"]] == [
        "snap_20990114T073000KST",
        "snap_20990115T073000KST",
        "snap_20990115T234000KST",
    ]
    assert latest["snapshot_id"] == "snap_20990115T234000KST"
    for sid in latest["series_ids"]:
        s = load(out, f"series/{sid}.json")
        assert s["snapshot_id"] == latest["snapshot_id"]  # 같은 버전의 요약·상세 검증용


def test_weekly_release_and_revision_detected(built):
    _, out = built
    summary = load(out, "snapshots/snap_20990115T234000KST/summary.json")
    changes = {c["indicator_id"]: c for c in summary["diff_since_previous"]["changes"]}
    # 2099-01-15(목) 22:30 KST 실업수당 청구 발표: 신규 관측 + 직전 주 정정
    assert changes["ic4wsa"]["change_type"] == "both"
    assert changes["ic4wsa"]["revisions"][0]["observation_date"] == "2099-01-03"
    ic = next(c for c in summary["indicators"] if c["id"] == "ic4wsa")
    assert ic["observation_date"] == "2099-01-10"
    assert ic["revisions_recent"][0]["observation_date"] == "2099-01-03"


def test_ac03_morning_snapshot_unchanged_after_later_runs(built):
    state, out = built
    # 오전 스냅샷 시점 값을 상세 시계열(append-only)로 재현해도 동일해야 한다
    morning = load(out, "snapshots/snap_20990115T073000KST/summary.json")
    ic_morning = next(c for c in morning["indicators"] if c["id"] == "ic4wsa")
    series = load(out, "series/ic4wsa.json")
    decision = morning["decision_at"]
    from guri_pipeline.timeutil import parse_dt

    chosen = {}
    for d, v, avail, _flags in series["rows"]:
        if parse_dt(avail) <= parse_dt(decision):
            chosen[d] = v
    assert chosen[ic_morning["observation_date"]] == ic_morning["current_value"]
    # 2099-01-03 값은 오전엔 정정 전 값이어야 한다
    rev = next(c for c in load(out, "snapshots/snap_20990115T234000KST/summary.json")["diff_since_previous"]["changes"] if c["indicator_id"] == "ic4wsa")
    assert chosen["2099-01-03"] == rev["revisions"][0]["old_value"]


def test_derived_available_at_rule(built):
    _, out = built
    summary = load(out, "snapshots/snap_20990115T234000KST/summary.json")
    nl = next(c for c in summary["indicators"] if c["id"] == "net_liquidity")
    assert nl["derived"]["available_at_rule"] == "max(max(inputs.available_at), derived_published_at)"
    assert nl["current_value"] is not None


def test_case_a_fixture_scenario_decomposes(built):
    _, out = built
    s = load(out, "series/dgs10.json")
    vals = {r[0]: r[1] for r in s["rows"]}
    r = {r[0]: r[1] for r in load(out, "series/dfii10.json")["rows"]}
    t = {r[0]: r[1] for r in load(out, "series/t10yie.json")["rows"]}
    d1, d2 = "2099-01-12", "2099-01-13"  # 01-14 값은 01-16 06:30 KST 발표 → 아직 미포함
    nominal = round((vals[d2] - vals[d1]) * 100)
    real = round((r[d2] - r[d1]) * 100)
    be = round((t[d2] - t[d1]) * 100)
    assert abs(nominal - (real + be)) <= 1


def test_failed_build_does_not_replace_outputs(tmp_path: Path, monkeypatch):
    state, out = tmp_path / "state", tmp_path / "data"
    assert run_fixture(state, out, "2099-01-14T07:30:00+09:00") == 0
    before = load(out, "latest.json")

    from guri_pipeline import allowlist

    def boom(*a, **k):
        raise allowlist.AllowlistViolation("forced")

    monkeypatch.setattr(build, "assert_public_tree", boom)
    with pytest.raises(allowlist.AllowlistViolation):
        run_fixture(state, out, "2099-01-15T07:30:00+09:00")
    assert load(out, "latest.json") == before
    idx = json.loads((state / "snapshots" / "index.json").read_text())
    assert [e["snapshot_id"] for e in idx["snapshots"]] == ["snap_20990114T073000KST"]


def test_state_persists_first_seen_at(built):
    state, _ = built
    lines = (state / "versions" / "dgs10.jsonl").read_text().splitlines()
    first = json.loads(lines[0])
    assert first["first_seen_at"] == "2099-01-14T07:30:00+09:00"
    assert first["backfill"] is True  # 최초 적재는 연구용 복원 구간
    last = json.loads(lines[-1])
    assert last["backfill"] is False  # 이후 실운영 재현 구간


def test_all_sources_failed_keeps_previous_state_and_outputs(tmp_path, monkeypatch):
    """모든 원천 실패 시 state·공개 산출물을 교체하지 않는다 (마지막 정상 배포 유지)."""
    from guri_pipeline import build as b

    state = tmp_path / "state"
    out = tmp_path / "out"
    assert b.main(["--mode", "fixture", "--state-in", str(state), "--out", str(out), "--now", "2099-01-12T07:30:00+09:00"]) == 0
    before_latest = (out / "latest.json").read_text(encoding="utf-8")
    before_state = sorted(p.name for p in (state / "versions").glob("*.jsonl"))

    def boom(*a, **k):
        raise RuntimeError("network down")

    monkeypatch.setattr(b.fixtures, "fetch_fixture", boom)
    rc = b.main(["--mode", "fixture", "--state-in", str(state), "--out", str(out), "--now", "2099-01-13T07:30:00+09:00", "--fail-if-all-failed"])
    assert rc == 2
    assert (out / "latest.json").read_text(encoding="utf-8") == before_latest
    assert sorted(p.name for p in (state / "versions").glob("*.jsonl")) == before_state


@pytest.mark.parametrize("file_id, row_id", [("retired", "retired"), ("dgs10", "hy_oas")])
def test_public_state_rejects_unknown_or_misfiled_series(tmp_path, file_id, row_id):
    from guri_pipeline.versions import Version, VersionStore

    state = tmp_path / "state"
    store = VersionStore(state)
    t = "2099-01-14T07:30:00+09:00"
    store.load(file_id).append(Version(
        indicator_id=row_id, period_start="2099-01-01", observation_date="2099-01-01", value=1,
        first_seen_at=t, available_at=t, vintage_id="test", source_ref="fixture",
    ))
    store.save_all()
    assert run_fixture(state, tmp_path / "out", t) == 3
    assert not (tmp_path / "out").exists()


def test_fetch_errors_do_not_publish_request_credentials(tmp_path, monkeypatch, capsys):
    secret = "synthetic-key-for-test"
    monkeypatch.setenv("FRED_API_KEY", secret)

    def fail(*args, **kwargs):
        raise build.fred.FetchError(f"Request failed at https://example.org/?api_key={secret}")

    monkeypatch.setattr(build.fred, "fetch_alfred_vintages", fail)
    monkeypatch.setattr(build.fred, "fetch_fred_api", fail)
    monkeypatch.setattr(build.cftc, "fetch_contract", fail)
    state, out = tmp_path / "state", tmp_path / "data"
    assert build.main(["--state-in", str(state), "--out", str(out), "--now", "2099-01-14T07:30:00+09:00"]) == 0
    summary = load(out, load(out, "latest.json")["summary"])
    assert summary["pipeline"]["fetch_results"]["dgs10"]["error_kind"] == "fetch_failed"
    logs = capsys.readouterr()
    assert secret not in json.dumps(summary)
    assert secret not in (state / "runs.jsonl").read_text()
    assert secret not in logs.out + logs.err


@pytest.mark.parametrize("failure", ["save", "replace", "reset"])
def test_failed_state_publication_keeps_matching_previous_outputs(tmp_path, monkeypatch, failure):
    state, out = tmp_path / "state", tmp_path / "out"
    assert run_fixture(state, out, "2099-01-14T07:30:00+09:00") == 0
    before = {p.relative_to(tmp_path): p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    when = "2099-01-15T07:30:00+09:00"
    if failure == "reset":
        fetch = build.fixtures.fetch_fixture

        def partial_failure(ind, *args):
            if ind["id"] == "dgs10":
                raise RuntimeError("source unavailable")
            return fetch(ind, *args)

        monkeypatch.setattr(build.fixtures, "fetch_fixture", partial_failure)
        assert build.main(["--mode", "fixture", "--state-in", str(state), "--out", str(out),
                           "--now", when, "--reset-backfill", "dgs10"]) != 0
    else:
        if failure == "save":
            def no_space(*args):
                raise OSError("disk full")

            monkeypatch.setattr(build.VersionStore, "save_all", no_space)
        else:
            rename = Path.rename
            failed = False

            def fail_once(self, target):
                nonlocal failed
                if not failed and target == state:
                    failed = True
                    raise OSError("state replacement failed")
                return rename(self, target)

            monkeypatch.setattr(Path, "rename", fail_once)
        with pytest.raises(OSError):
            run_fixture(state, out, when)
    assert {p.relative_to(tmp_path): p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()} == before
    assert set(tmp_path.iterdir()) == {state, out}
