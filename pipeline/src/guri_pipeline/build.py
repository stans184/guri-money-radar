"""수집·검증 → Allowlist 공개 JSON 생성 → 영속 state 원자적 교체.

사용 예:
  python -m guri_pipeline.build --mode public --state-in state_repo/state --state-out state_next --out dist_public/data
  python -m guri_pipeline.build --mode fixture --state-in /tmp/fx --out web/public/data --now 2099-01-15T07:30:00+09:00
  python -m guri_pipeline.build --mode local

종료 코드 0 이 아니면 state 와 공개 산출물을 교체하지 않는다 (마지막 정상 자료 유지).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
from contextlib import ExitStack
from datetime import date, datetime, timedelta
from pathlib import Path

from . import RULE_VERSION, SCHEMA_VERSION, compute, fixtures, snapshot
from .allowlist import assert_public_tree, is_publishable, public_catalog, public_ids
from .fetchers import cftc, fred
from .fetchers.curated import load_kr_semis, load_watchlist, monthly_incoming
from .local_config import REPO, is_local_output, load_local_env
from .status import estimated_release_for_observation
from .timeutil import iso, iso_kst, now_utc, parse_dt, snapshot_id_for
from .versions import IncomingObservation, Version, VersionStore, dump_json, dump_json_pretty

FETCH_HISTORY_YEARS = {"daily": 6.5, "weekly": 15.5, "monthly": 30, "quarterly": 30}
BACKFILL_MARGIN = timedelta(hours=2)


def _fetch_error_label(error: Exception) -> str:
    """오류 원문에 요청 URL·인증키가 들어갈 수 있으므로 유형과 HTTP 상태만 기록한다."""
    status = re.match(r"HTTP (\d{3})\b", str(error))
    return f"{type(error).__name__}: HTTP {status[1]}" if status else type(error).__name__


def load_reference(root: Path) -> tuple[dict, dict, dict]:
    ref = root / "data" / "reference"
    catalog = json.loads((ref / "indicators_catalog.json").read_text(encoding="utf-8"))
    cases = json.loads((ref / "learning_cases.json").read_text(encoding="utf-8"))
    crisis = json.loads((ref / "crisis_windows.json").read_text(encoding="utf-8"))
    attach_backgrounds(catalog, ref / "indicator_background.json")
    return catalog, cases, crisis


def attach_backgrounds(catalog: dict, path: Path) -> None:
    """지표별 '왜 보나' 배경 설명을 카탈로그 항목의 background 필드로 합친다 (내용은 별도 파일에서 관리)."""
    if not path.exists():
        return
    backgrounds = json.loads(path.read_text(encoding="utf-8")).get("backgrounds", {})
    for ind in catalog["indicators"]:
        bg = backgrounds.get(ind["id"])
        if bg:
            ind["background"] = bg


def _fetch_start(ind: dict, now: datetime) -> date:
    years = FETCH_HISTORY_YEARS.get(ind["frequency"], 30)
    return (now - timedelta(days=round(365.25 * years))).date()


def _mark_backfill(obs: list[IncomingObservation], ind: dict, validated_at: datetime) -> None:
    """빈 저장소 최초 적재: 보수적 발표 지연 추정을 적용한 연구용 복원 구간으로 표시."""
    release = ind.get("release", {})
    for o in obs:
        est = estimated_release_for_observation(release, date.fromisoformat(o.observation_date))
        avail = min(est + BACKFILL_MARGIN, validated_at) if est else validated_at
        o.available_at = iso(avail)
        o.backfill = True


def fetch_all(ctx: snapshot.BuildContext, now: datetime, api_key: str | None) -> dict[str, list[IncomingObservation]]:
    results: dict[str, list[IncomingObservation]] = {}
    client = fred.make_client() if ctx.mode in ("public", "local") else None
    cot_cache: dict[tuple[str, str], list] = {}
    try:
        for ind in ctx.catalog["indicators"]:
            f = ind.get("fetch", {})
            if f.get("kind") == "cftc":
                if ctx.mode != "local" and not is_publishable(ind):
                    continue
                fetch_cftc(ctx, ind, now, results, client, cot_cache)
                continue
            if f.get("kind") != "fred":
                continue
            if ctx.mode != "local" and not is_publishable(ind):
                continue  # 공개 CI는 제한 원천을 수집하지 않는다
            iid = ind["id"]
            start = _fetch_start(ind, now)
            if not ctx.store.is_empty(iid) and f.get("live_window_days"):
                # 과거 전체가 매주 재추정되는 지표: 정기 수집은 최근 구간의 신규·정정만 반영
                start = max(start, (now - timedelta(days=int(f["live_window_days"]))).date())
            keep_all_from = (now - timedelta(days=int(f["vintage_compaction_days"]))).date() if f.get("vintage_compaction_days") else None
            try:
                if ctx.mode == "fixture":
                    obs = fixtures.fetch_fixture(ind, now, start)
                    mode, ref = "fixture", f"fixture:{iid}"
                    if ctx.store.is_empty(iid):
                        _mark_backfill(obs, ind, now)
                else:
                    assert client is not None
                    res = None
                    if ctx.store.is_empty(iid) and api_key:
                        try:
                            res = fred.fetch_alfred_vintages(client, f["series_id"], start, api_key, ind.get("release", {}), keep_all_from)
                        except fred.FetchError as e:
                            ctx.validation_warnings.append(f"{iid}: ALFRED vintage backfill unavailable ({_fetch_error_label(e)}); using latest vintage with estimated lags")
                    if res is None:
                        res = fred.fetch_fred_api(client, f["series_id"], start, api_key) if api_key else fred.fetch_fredgraph_csv(client, f["series_id"], start)
                        if ctx.store.is_empty(iid):
                            _mark_backfill(res.observations, ind, now)
                    obs, mode, ref = res.observations, res.mode, res.source_ref
                results[iid] = obs
                ctx.fetch_results[iid] = {"ok": True, "mode": mode, "source_ref": ref, "count": len(obs)}
            except Exception as e:  # noqa: BLE001 - 지표별 실패는 격리하고 마지막 정상 자료 유지
                ctx.fetch_results[iid] = {"ok": False, "error_kind": "fetch_failed", "error": _fetch_error_label(e)}
    finally:
        if client is not None:
            client.close()
    if ctx.mode == "local":
        fetch_local(ctx, now, results)
    return results


def fetch_cftc(ctx, ind: dict, now: datetime, results: dict, client, cot_cache: dict) -> None:
    """CFTC 포지션 보고서: 같은 계약은 한 번만 요청해 측정값별 시계열로 나눈다."""
    iid = ind["id"]
    f = ind["fetch"]
    start = _fetch_start(ind, now)
    try:
        if ctx.mode == "fixture":
            obs = fixtures.fetch_fixture(ind, now, start)
            mode, ref = "fixture", f"fixture:{iid}"
        else:
            key = (f["dataset"], f["contract_code"])
            if key not in cot_cache:
                cot_cache[key] = cftc.fetch_contract(client, f["dataset"], f["contract_code"], start.isoformat())
            obs = cftc.measure_series(cot_cache[key], f["measure"])
            mode, ref = "cftc_socrata", f"cftc/{f['dataset']}?code={f['contract_code']}&measure={f['measure']}"
        if ctx.store.is_empty(iid):
            _mark_backfill(obs, ind, now)
        results[iid] = obs
        ctx.fetch_results[iid] = {"ok": True, "mode": mode, "source_ref": ref, "count": len(obs)}
    except Exception as e:  # noqa: BLE001 - 지표별 실패 격리
        ctx.fetch_results[iid] = {"ok": False, "error_kind": "fetch_failed", "error": _fetch_error_label(e)}


def fetch_local(ctx: snapshot.BuildContext, now: datetime, results: dict[str, list[IncomingObservation]]) -> None:
    """개인 PC 심화 분석 전용 원천 (pandas·yfinance 등 local extra 필요). 공개 CI에서는 호출되지 않는다."""
    from .fetchers import kr_exports
    from .fetchers import local as lf

    for ind in ctx.catalog["indicators"]:
        f = ind.get("fetch", {})
        kind = f.get("kind")
        iid = ind["id"]
        if kind not in ("breadth_ivv", "yahoo_ratio", "data_go_kr_itemtrade"):
            continue
        try:
            if kind == "breadth_ivv":
                above, cov = lf.fetch_breadth_ivv(now, int(f.get("window", 200)))
                cov_id = f.get("coverage_indicator", "breadth_ivv_coverage")
                results[iid] = above
                results[cov_id] = cov
                ctx.fetch_results[iid] = {"ok": True, "mode": "local_breadth_ivv", "source_ref": "ishares:IVV+yahoo", "count": 1}
                ctx.fetch_results[cov_id] = {"ok": True, "mode": "local_breadth_ivv", "source_ref": "ishares:IVV+yahoo", "count": 1}
            elif kind == "yahoo_ratio":
                obs = lf.fetch_yahoo_ratio(f["tickers"], _fetch_start(ind, now))
                if ctx.store.is_empty(iid):
                    _mark_backfill(obs, ind, now)
                results[iid] = obs
                ctx.fetch_results[iid] = {"ok": True, "mode": "local_yahoo_ratio", "source_ref": "yahoo:" + "/".join(f["tickers"]), "count": len(obs)}
            elif kind == "data_go_kr_itemtrade":
                key = os.environ.get("DATA_GO_KR_KEY")
                if not key:
                    ctx.fetch_results[iid] = {"ok": False, "error_kind": "fetch_failed", "error": "DATA_GO_KR_KEY not set (local .env)"}
                    continue
                start_ym = (now - timedelta(days=365 * int(f.get("years", 5)))).strftime("%Y-%m")
                obs = kr_exports.fetch_hs_exports(key, f["hs"], start_ym, now.strftime("%Y-%m"))
                if ctx.store.is_empty(iid):
                    _mark_backfill(obs, ind, now)
                results[iid] = obs
                ctx.fetch_results[iid] = {"ok": True, "mode": "data_go_kr", "source_ref": f"data.go.kr:Itemtrade:{f['hs']}", "count": len(obs)}
        except Exception as e:  # noqa: BLE001
            ctx.fetch_results[iid] = {"ok": False, "error_kind": "fetch_failed", "error": _fetch_error_label(e)}


def consistency_checks(ctx: snapshot.BuildContext, incoming: dict[str, list[IncomingObservation]]) -> None:
    """T10YIE ≈ DGS10 − DFII10 검증 (독립 증거가 아님을 데이터로도 확인)."""
    for ind in ctx.catalog["indicators"]:
        chk = ind.get("consistency_check")
        if not chk or ind["id"] not in incoming:
            continue
        a_id, b_id = ind["derived_from"]
        if a_id not in incoming or b_id not in incoming:
            continue
        a = {o.observation_date: o.value for o in incoming[a_id]}
        b = {o.observation_date: o.value for o in incoming[b_id]}
        tol = chk.get("tolerance", 0.011)
        checked = bad = 0
        for o in incoming[ind["id"]][-500:]:
            if o.observation_date in a and o.observation_date in b:
                checked += 1
                if abs((a[o.observation_date] - b[o.observation_date]) - o.value) > tol:
                    bad += 1
        if checked and bad / checked > 0.05:
            ctx.validation_warnings.append(f"{ind['id']}: {bad}/{checked} observations deviate from {chk['formula']} beyond ±{tol}")


def ingest_curated(ctx: snapshot.BuildContext, now: datetime) -> None:
    if ctx.kr_semis is None or ctx.mode == "fixture":
        return  # 픽스처 빌드는 가상 수치만 사용
    iid = ctx.kr_semis.monthly.indicator_id
    if not ctx.visible(ctx.indicator(iid)):
        return
    obs = [o for o in monthly_incoming(ctx.kr_semis.monthly) if parse_dt(o.available_at) <= now]
    r = ctx.store.append(iid, obs, run_at=now, validated_at=now, source_ref="data/curated_public/kr_semis_exports.json")
    ctx.fetch_results[iid] = {"ok": True, "mode": "curated_public", "count": len(obs), "added": r.added, "revisions": r.revisions}


def compute_derived(ctx: snapshot.BuildContext, validated_at: datetime) -> None:
    """파생지표 버전: available_at = max(max(inputs.available_at), derived_published_at)."""
    for ind in ctx.catalog["indicators"]:
        f = ind.get("fetch", {})
        if f.get("kind") != "derived" or not ctx.visible(ind):
            continue
        iid = ind["id"]
        inputs = f["inputs"]
        if any(ctx.store.is_empty(i) for i in inputs):
            ctx.fetch_results[iid] = {"ok": False, "error_kind": "fetch_failed", "error": "missing_inputs"}
            continue
        as_of = {i: {o.date_str: o for o in ctx.store.as_of(i, validated_at)} for i in inputs}
        points: list[tuple[str, float, list]] = []
        if f["op"] == "subtract":
            a, b = (as_of[i] for i in inputs)
            for d in sorted(set(a) & set(b)):
                points.append((d, round(a[d].value - b[d].value, 4), [a[d], b[d]]))
        elif f["op"] == "net_liquidity":
            w, t, r = (as_of[i] for i in inputs)
            nl, skipped = compute.net_liquidity(
                [(o.observation_date, o.value) for o in w.values()],
                [(o.observation_date, o.value) for o in t.values()],
                [(o.observation_date, o.value) for o in r.values()],
            )
            for p in nl:
                d = p.date.isoformat()
                points.append((d, p.value, [w[d], t[d], r[d]]))
            if skipped:
                recent = [s for s in skipped if s["date"] >= (validated_at.date() - timedelta(days=60)).isoformat()]
                if recent:
                    ctx.validation_warnings.append(f"{iid}: skipped {len(recent)} recent Wednesdays without same-day inputs (no substitution)")
        latest = ctx.store.latest_by_date(iid)
        added = revised = 0
        for d, value, srcs in points:
            prev = latest.get(d)
            if prev is not None and abs(prev.value - value) < 1e-9:
                continue
            inputs_avail = max(o.version.available_dt for o in srcs)
            backfill = all(o.version.backfill for o in srcs) and prev is None
            published = None if backfill else validated_at
            available = max(inputs_avail, published) if published else inputs_avail
            if prev is not None and available <= prev.available_dt:
                available = validated_at
            v = Version(
                indicator_id=iid,
                period_start=d,
                observation_date=d,
                value=value,
                released_at=None,
                released_at_precision="unknown",
                first_seen_at=iso(validated_at),
                scheduled_at=iso(ctx.scheduled_at) if ctx.scheduled_at else None,
                available_at=iso(available),
                vintage_id=f"derived:{iso(validated_at)}",
                source_ref=f"derived:{ind.get('formula_spec')}",
                backfill=backfill,
                derived_published_at=iso(published) if published else None,
                inputs_available_at=iso(inputs_avail),
            )
            ctx.store.append_version(v)
            latest[d] = v
            if prev is None:
                added += 1
            else:
                revised += 1
        ctx.fetch_results[iid] = {"ok": True, "mode": "derived", "added": added, "revisions": revised}


def _load_json(p: Path) -> dict | None:
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def _stage(stack: ExitStack, target: Path) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    base = stack.enter_context(tempfile.TemporaryDirectory(dir=target.parent, prefix=f".{target.name}."))
    staging = Path(base) / "new"
    staging.mkdir()
    return staging


def _publish(replacements: list[tuple[Path, Path]]) -> None:
    """두 디렉터리를 모두 준비한 뒤 교체한다. 교체 중 예외가 나면 역순으로 복구한다."""
    def restore(backup: Path, target: Path) -> None:
        previous = backup / "previous"
        if previous.exists():
            previous.rename(target)
        backup.rmdir()

    backups: list[Path] = []
    with ExitStack() as rollback:
        for staged, target in replacements:
            if target.exists():
                # 복구 자체가 실패해도 백업을 자동 정리하지 않는다.
                backup = Path(tempfile.mkdtemp(dir=target.parent, prefix=f".{target.name}.backup."))
                backups.append(backup)
                rollback.callback(restore, backup, target)
                target.rename(backup / "previous")
            staged.rename(target)
            rollback.callback(target.rename, staged)
        rollback.pop_all()
    for backup in backups:
        shutil.rmtree(backup, ignore_errors=True)


def run(args: argparse.Namespace) -> int:
    with ExitStack() as staging:
        return _build(args, staging)


def _build(args: argparse.Namespace, staging: ExitStack) -> int:
    root = Path(args.repo or REPO)
    local = args.mode == "local"
    state_in = Path(args.state_in or (root / "local_state/state" if local else "state"))
    state_out = Path(args.state_out) if args.state_out else None
    target = state_out or state_in
    out = Path(args.out or (root / "local_state/dist_private/data" if local else "dist_public/data"))
    # 디렉터리 전체를 교체하므로 상위·하위 경로가 겹치면 기존 자료까지 지워진다.
    for state_path in (state_in.resolve(), target.resolve()):
        if out.resolve().is_relative_to(state_path) or state_path.is_relative_to(out.resolve()):
            print("[guri] state and output directories must be separate", file=sys.stderr)
            return 4
    if target.resolve() in state_in.resolve().parents or state_in.resolve() in target.resolve().parents:
        print("[guri] state directories must be identical or disjoint", file=sys.stderr)
        return 4
    if local:
        if not is_local_output(out) or not is_local_output(target):
            print("[guri] local outputs must be subdirectories of local_state/", file=sys.stderr)
            return 4
        load_local_env(root)
    catalog, cases, crisis = load_reference(root)

    started = parse_dt(args.now) if args.now else now_utc()
    scheduled_at = parse_dt(args.scheduled_at) if args.scheduled_at else started
    store = VersionStore(state_in)
    reset_ids = {x.strip() for x in (args.reset_backfill or "").split(",") if x.strip()}
    known_ids = {ind["id"] for ind in catalog["indicators"]} if local else public_ids(catalog)
    if not reset_ids <= known_ids:
        print("[guri] unknown or unavailable backfill id", file=sys.stderr)
        return 4
    for iid in sorted(reset_ids):
        try:
            n = store.reset_backfill(iid)
            print(f"[guri] reset backfill for {iid}: removed {n} backfill-only versions (will re-backfill)")
        except ValueError as e:
            print(f"[guri][error] {e}", file=sys.stderr)
            return 4
    ctx = snapshot.BuildContext(
        catalog=catalog,
        learning_cases=cases,
        store=store,
        mode=args.mode,
        kr_semis=load_kr_semis(root),
        watchlist=load_watchlist(root),
        run_id=f"run_{snapshot_id_for(started)[5:]}",
        scheduled_at=scheduled_at,
    )

    # 1) 수집 & 시점·스키마 검증
    api_key = os.environ.get("FRED_API_KEY") or None
    incoming = fetch_all(ctx, started, api_key)
    consistency_checks(ctx, incoming)
    ok_count = sum(1 for k in incoming if ctx.fetch_results.get(k, {}).get("ok"))
    if args.fail_if_all_failed and ctx.fetch_results and ok_count == 0:
        # 모든 원천 실패: state·공개 산출물을 교체하지 않고 마지막 정상 배포를 유지
        for k, r in ctx.fetch_results.items():
            print(f"[guri][fail] {k}: {r.get('error')}")
        print("[guri] all sources failed — keeping last known good state and outputs", file=sys.stderr)
        return 2

    # 2) 검증 완료 시각 = 실운영 available_at
    validated_at = parse_dt(args.now) if args.now else now_utc()
    for iid, obs in incoming.items():
        r = store.append(iid, obs, run_at=started, validated_at=validated_at, source_ref=ctx.fetch_results[iid]["source_ref"], scheduled_at=scheduled_at)
        ctx.fetch_results[iid].update({"added": r.added, "revisions": r.revisions})
    ingest_curated(ctx, validated_at)
    compute_derived(ctx, validated_at)

    for iid in sorted(reset_ids):
        if not ctx.fetch_results.get(iid, {}).get("ok") or not store.as_of(iid, validated_at):
            print(f"[guri] re-backfill failed for {iid}; keeping prior state and outputs", file=sys.stderr)
            return 4

    # 공개 저장소에 남는 state 에도 제한 자료 수치가 없어야 한다 (SPECSHEET §4.3)
    if args.mode != "local":
        allowed = public_ids(catalog)
        leaked = {i for i in store.indicator_ids() if i not in allowed or any(v.indicator_id != i for v in store.load(i))}
        if leaked:
            print(f"[guri] unapproved or mismatched series in public state: {sorted(leaked)}", file=sys.stderr)
            return 3

    # 3) 스냅샷 생성 (decision_at = 게시 기준 시각)
    decision_at = validated_at
    prev_summary = _load_json(state_in / "last_known_good" / "summary.json")
    summary = snapshot.build_summary(ctx, decision_at, prev_summary, generated_at=validated_at)
    sid = summary["snapshot_id"]

    # 4) 공개 산출물 (임시 폴더에 생성 후 검증 통과 시 교체)
    tmp_out = _stage(staging, out)
    for iid in summary["series_ids"]:
        dump_json(tmp_out / "series" / f"{iid}.json", snapshot.build_series_file(ctx, ctx.indicator(iid), decision_at, sid))

    index = _load_json(state_in / "snapshots" / "index.json") or {"snapshots": []}
    retention = timedelta(days=args.retention_days)
    entries = [e for e in index["snapshots"] if e["snapshot_id"] != sid]
    entries.append({"snapshot_id": sid, "decision_at": summary["decision_at"]})
    entries.sort(key=lambda e: e["decision_at"])
    kept = [e for e in entries if parse_dt(e["decision_at"]) >= decision_at - retention]
    if len(kept) < 2:
        kept = entries[-2:]
    new_index = {"schema_version": SCHEMA_VERSION, "retention_days": args.retention_days, "snapshots": kept}

    summaries: dict[str, dict] = {sid: summary}
    for e in kept:
        if e["snapshot_id"] == sid:
            continue
        s = _load_json(state_in / "snapshots" / e["snapshot_id"] / "summary.json")
        if s is not None:
            summaries[e["snapshot_id"]] = s
    new_index["snapshots"] = [e for e in kept if e["snapshot_id"] in summaries]
    for k, s in summaries.items():
        dump_json(tmp_out / "snapshots" / k / "summary.json", s)
    dump_json(tmp_out / "snapshots" / "index.json", new_index)
    dump_json(tmp_out / "catalog.json", public_catalog(catalog) if args.mode != "local" else catalog)
    dump_json(tmp_out / "learning_cases.json", cases)
    dump_json(tmp_out / "crisis_windows.json", crisis)
    latest = {
        "schema_version": SCHEMA_VERSION,
        "rule_version": RULE_VERSION,
        "snapshot_id": sid,
        "decision_at": summary["decision_at"],
        "generated_at": summary["generated_at"],
        "build_mode": args.mode,
        "summary": f"snapshots/{sid}/summary.json",
        "series_ids": summary["series_ids"],
    }
    dump_json(tmp_out / "latest.json", latest)

    # 5) AC-01 공개 트리 검증 (위반 시 실패 → 아무것도 교체하지 않음)
    if args.mode != "local":
        assert_public_tree(tmp_out, catalog)

    # 6) 영속 state 준비 중에는 기존 배포 자료를 건드리지 않는다.
    tmp_state = _stage(staging, target)
    store.save_all(tmp_state)
    for k, s in summaries.items():
        dump_json(tmp_state / "snapshots" / k / "summary.json", s)
    dump_json_pretty(tmp_state / "snapshots" / "index.json", new_index)
    dump_json(tmp_state / "last_known_good" / "summary.json", summary)
    runs = (state_in / "runs.jsonl").read_text(encoding="utf-8") if (state_in / "runs.jsonl").exists() else ""
    run_line = json.dumps(
        {"run_id": ctx.run_id, "started_at": iso_kst(started), "validated_at": iso_kst(validated_at), "snapshot_id": sid,
         "fetch_results": {k: {kk: vv for kk, vv in v.items() if kk in ("ok", "mode", "added", "revisions", "error_kind")} for k, v in ctx.fetch_results.items()},
         "warnings": ctx.validation_warnings},
        ensure_ascii=False,
    )
    lines = (runs.splitlines() + [run_line])[-500:]
    (tmp_state / "runs.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")
    # 7) 일치하는 자료와 이력을 함께 게시
    _publish([(tmp_out, out), (tmp_state, target)])

    ok = sum(1 for r in ctx.fetch_results.values() if r.get("ok"))
    print(f"[guri] snapshot={sid} decision_at={summary['decision_at']} indicators_ok={ok}/{len(ctx.fetch_results)}")
    for w in ctx.validation_warnings:
        print(f"[guri][warn] {w}")
    for k, r in ctx.fetch_results.items():
        if not r.get("ok"):
            print(f"[guri][fail] {k}: {r.get('error')}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Guri Money Radar pipeline build")
    p.add_argument("--mode", choices=["public", "fixture", "local"], default="public")
    p.add_argument("--repo", help="repository root (default: auto)")
    p.add_argument("--state-in", help="default: state (local: local_state/state)")
    p.add_argument("--state-out", default=None, help="write new state here (default: atomic in-place swap of --state-in)")
    p.add_argument("--out", help="default: dist_public/data (local: local_state/dist_private/data)")
    p.add_argument("--now", default=None, help="override clock (ISO 8601 with tz) — fixture/testing only")
    p.add_argument("--scheduled-at", default=None)
    p.add_argument("--retention-days", type=int, default=45)
    p.add_argument("--fail-if-all-failed", action="store_true")
    p.add_argument(
        "--reset-backfill",
        default="",
        help="comma-separated indicator ids whose versions are ALL backfill (no live observation) to re-backfill",
    )
    args = p.parse_args(argv)
    if args.mode == "fixture" and not args.now:
        args.now = "2099-01-15T07:30:00+09:00"
    return run(args)


if __name__ == "__main__":
    raise SystemExit(main())
