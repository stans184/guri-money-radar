import json
import shutil

import pytest

from guri_pipeline import build
from guri_pipeline.filings import cli as filings
from guri_pipeline.research import cli as research


def test_local_default_outputs_are_private_and_do_not_replace_sibling_reports(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    shutil.copytree(build.REPO / "data", tmp_path / "data")
    monkeypatch.setattr(build, "fetch_all", lambda *args: {})
    private = tmp_path / "local_state"
    private.mkdir()
    (private / "report.json").write_text("{}")
    assert build.main(["--repo", str(tmp_path), "--mode", "local"]) == 0
    assert (private / "state/last_known_good/summary.json").exists()
    assert (private / "dist_private/data/latest.json").exists()
    assert (private / "report.json").exists()
    assert not (tmp_path / "dist_public").exists()


def test_nested_output_cannot_be_lost_during_state_replacement(tmp_path, monkeypatch):
    private = tmp_path / "local_state"
    private.mkdir()
    existing = private / "report.json"
    existing.write_text("{}")
    monkeypatch.setattr(build, "fetch_all", lambda *args: {})
    rc = build.main(["--mode", "local", "--state-in", str(private), "--out", str(private / "dist_private/data")])
    assert rc != 0
    assert existing.exists()


def test_local_reports_require_a_directory_not_a_substring(tmp_path, monkeypatch):
    monkeypatch.setattr(filings.sec, "fetch_company_facts", lambda cik: {})
    bad = str(tmp_path / "local_state_copy" / "report.json")
    with pytest.raises(SystemExit, match="local_state"):
        filings.main(["sec", "MSFT", "--out", bad])
    with pytest.raises(SystemExit, match="local_state"):
        research.main(["--prices", "prices.csv", "--signals", "signals.csv", "--out", bad])


def test_filings_reads_repo_env_before_contacting_provider(tmp_path, monkeypatch):
    monkeypatch.setattr(filings, "REPO", tmp_path)
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)
    (tmp_path / ".env").write_text("SEC_USER_AGENT=Test test@example.org\n")

    def facts(cik):
        assert filings.sec.user_agent() == "Test test@example.org"
        return {}

    monkeypatch.setattr(filings.sec, "fetch_company_facts", facts)
    out = tmp_path / "local_state" / "msft.json"
    assert filings.main(["sec", "MSFT", "--out", str(out)]) == 0
    assert json.loads(out.read_text())["ticker"] == "MSFT"
