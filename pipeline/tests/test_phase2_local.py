"""Phase 2 로컬 수집기 파싱·산식 (네트워크 없이 가상 입력)."""

import pytest

from guri_pipeline.fetchers import kr_exports, local


def test_ivv_holdings_parse_excludes_cash_and_futures():
    head = "iShares Core S&P 500 ETF\nFund Holdings as of,\"Dec 18, 2026\"\n\n"
    cols = "Ticker,Name,Sector,Asset Class,Market Value,Weight (%),Notional Value,Quantity,Price,Location,Exchange,Currency,FX Rate,Market Currency\n"
    eq = "".join(f"T{i},Name {i},IT,Equity,1,0.2,1,1,1,US,NYSE,USD,1,USD\n" for i in range(450))
    other = "BRKB,BERKSHIRE,Fin,Equity,1,1.5,1,1,1,US,NYSE,USD,1,USD\nUSD,USD CASH,Cash,Cash,1,0.1,1,1,1,US,-,USD,1,USD\nESZ6,S&P500 EMINI,Cash,Futures,1,0.1,1,1,1,US,CME,USD,1,USD\n"
    hs = local.parse_ivv_holdings(head + cols + eq + other)
    assert len(hs) == 451
    assert any(h.ticker == "BRK-B" for h in hs)
    assert all(h.asset_class == "Equity" for h in hs)


def test_breadth_on_counts_only_eligible_symbols():
    closes = {
        "UP": [(f"d{i:03d}", 100.0 + i) for i in range(200)],
        "DOWN": [(f"d{i:03d}", 300.0 - i) for i in range(200)],
        "NEW": [(f"d{i:03d}", 10.0) for i in range(150, 200)],
    }
    b = local.breadth_on(closes, "d199", 200)
    assert (b.above_count, b.eligible_count, b.total_count) == (1, 2, 3)
    assert b.above_ratio == 50.0 and b.coverage_ratio == pytest.approx(66.7)


def test_breadth_on_excludes_symbol_missing_target_day():
    closes = {
        "UP": [(f"d{i:03d}", 100.0 + i) for i in range(200)],
        "STALE": [(f"c{i:03d}", 100.0 + i) for i in range(200)],  # 200일은 있으나 당일(d199) 종가 없음
    }
    b = local.breadth_on(closes, "d199", 200)
    assert (b.above_count, b.eligible_count, b.total_count) == (1, 1, 2)
    assert b.above_ratio == 100.0 and b.coverage_ratio == 50.0


def test_ratio_series_same_dates_only():
    assert local.ratio_series([("a", 2.0), ("b", 3.0)], [("b", 1.5), ("c", 1.0)]) == [("b", 2.0)]


def test_itemtrade_xml_parse_and_exact_hs_totals():
    xml = """<response><header><resultCode>00</resultCode><resultMsg>OK</resultMsg></header><body><items>
      <item><year>2026.10</year><hsCd>8542</hsCd><expDlr>12,000,000,000</expDlr><impDlr>5000</impDlr></item>
      <item><year>2026.10</year><hsCd>854232</hsCd><expDlr>7,000,000,000</expDlr></item>
      <item><year>총계</year><hsCd>-</hsCd><expDlr>1</expDlr></item>
      <item><year>2026.11</year><hsCd>8542</hsCd><expDlr>13,500,000,000</expDlr></item>
    </items></body></response>"""
    rows = kr_exports.parse_itemtrade_xml(xml, "8542")
    assert len(rows) == 3
    assert kr_exports.monthly_export_totals(rows, "8542") == [("2026-10", 120.0), ("2026-11", 135.0)]
    assert kr_exports.monthly_export_totals(rows, "854232") == [("2026-10", 70.0)]


def test_itemtrade_error_code_raises():
    with pytest.raises(ValueError):
        kr_exports.parse_itemtrade_xml("<response><header><resultCode>30</resultCode><resultMsg>SERVICE KEY IS NOT REGISTERED</resultMsg></header></response>", "8542")


def test_year_windows_split_at_most_12_months():
    w = kr_exports.year_windows("2024-03", "2026-02")
    assert w == [("202403", "202502"), ("202503", "202602")]
    assert kr_exports.year_windows("2026-01", "2026-01") == [("202601", "202601")]
