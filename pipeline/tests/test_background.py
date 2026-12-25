"""지표 배경 설명(indicator_background.json) 검사: 모든 지표에 있고, 출처가 있으며, 공개 카탈로그에 실린다."""

from __future__ import annotations

import json
from pathlib import Path

from guri_pipeline.allowlist import public_catalog
from guri_pipeline.build import load_reference

ROOT = Path(__file__).resolve().parents[2]
BANNED = ("매수하세요", "매도하세요", "사세요", "파세요", "추천합니다", "매수 신호", "매도 신호")


def _backgrounds() -> dict:
    return json.loads((ROOT / "data" / "reference" / "indicator_background.json").read_text(encoding="utf-8"))["backgrounds"]


def test_every_indicator_has_background_with_sources():
    catalog, _, _ = load_reference(ROOT)
    ids = {i["id"] for i in catalog["indicators"]}
    bgs = _backgrounds()
    assert set(bgs) == ids, f"missing={ids - set(bgs)} unknown={set(bgs) - ids}"
    for ind in catalog["indicators"]:
        bg = ind["background"]
        assert len(bg["why"]) >= 40, ind["id"]
        assert bg["key_points"], ind["id"]
        assert isinstance(bg.get("episodes", []), list)
        assert bg["refs"], ind["id"]
        for r in bg["refs"]:
            assert r["label"].strip()
            assert r["url"].startswith("https://"), r["url"]


def test_background_has_no_trading_advice():
    for iid, bg in _backgrounds().items():
        text = " ".join([bg["why"], *bg["key_points"], *bg.get("episodes", [])])
        for word in BANNED:
            assert word not in text, f"{iid}: '{word}'"


def test_background_is_published_in_public_catalog():
    catalog, _, _ = load_reference(ROOT)
    pub = public_catalog(catalog)
    by_id = {i["id"]: i for i in pub["indicators"]}
    assert by_id["t10y2y"]["background"]["why"]
    assert by_id["dtwexbgs"]["background"]["why"]
    assert by_id["dgs10"]["reference_gauge"]["ticks"]
    # 권리 제한 지표도 배경 설명(메타데이터)은 싣되 값 필드는 여전히 없다
    assert by_id["vix"]["background"]["refs"]
    assert "current_value" not in by_id["vix"]
