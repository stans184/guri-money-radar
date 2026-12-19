# Guri Money Radar — 거시경제·시장 내부·반도체/AI 투자 지표 모니터링 대시보드 Specsheet

> **문서 버전**: v1.0  
> **작성일**: 2026-12-20  
> **목표 배포 환경**: GitHub Pages (`https://stans184.github.io/guri-money-radar/`, 정적 웹 호스팅 + GitHub Actions 자동 데이터 파이프라인)  
> **대상 저장소**: `https://github.com/stans184/guri-money-radar.git` (`/Users/hyun/WP/guri-money-radar`)

---

## 1. 프로젝트 개요 및 설계 철학

### 1.1 프로젝트 목적
뉴스 헤드라인이나 사후 가공 지표(CPI, PCE 등)에 의존하지 않고, **실제 자금의 흐름(금리·유동성), 채권시장의 위험 인식(신용), 지수 이면의 참여 폭(Market Breadth), 실물경제 선행 데이터, 기업 이익 전망(EPS), 투자 심리, 그리고 반도체·AI 산업 특화 지표**를 한 화면에서 정량적으로 추적하는 개인 투자 모니터링 웹 대시보드를 구축한다.

### 1.2 핵심 설계 원칙
1. **이중 목표 분리 (Dual-Problem Architecture)**
   - **문제 A — 시장 방향성 및 상승 건강도 진단 (Regime & Return Monitoring)**: 유동성 환경, 시장 참여 폭(Breadth), 기업 실적(EPS Revision), 반도체 상대 강도를 통해 현재 추세의 질을 평가한다.
   - **문제 B — 대규모 하락 위험 조기 감지 (Drawdown & Tail-Risk Early Warning)**: 중기 현금화 이벤트(예: 2027년 여름 이사 자금 등)를 고려해 상승장을 맞히는 것만큼 **신용 경색·실질금리 부담·내부 폭 악화·고용 둔화**를 조기에 포착하는 데 집중한다.
   - *자금 관리 원칙 반영*: 반드시 지켜야 할 목적자금은 시장 지표 판단과 분리해 안전자산으로 별도 관리한다는 전제를 대시보드 원칙으로 명시한다.
2. **임의 종합 점수 배제 (No Arbitrary Composite Score in MVP)**
   - 초기 단계에서 자의적인 가중치로 종합 점수(0~100점)를 만들지 않는다.
   - 대신 각 지표의 **현재값, 1주/4주/3개월 변화량, 최근 5년 백분위, 변화 속도, 과거 시장 급락기 대비 위치**를 투명하게 병렬 제시한다.
   - 점수화나 예측 모델은 추후 **발표일 기준(Point-in-Time) 실증 검증(1M/3M/6M 수익률 및 최대 낙폭 MDD 분석)**을 통과한 지표에 한해 Phase 3에서 도입한다.
3. **원천 데이터 우선 & 하이브리드 수집 (Primary Source First + Honest Curation)**
   - 공식 기관 API(FRED/ALFRED, 미 재무부, SEC EDGAR, CFTC, 한국은행 ECOS, 관세청, OpenDART, KRX 등)로 완전 자동화할 수 있는 지표와, 무료 공식 API가 없는 보고서 기반 지표(ISM, FactSet, TrendForce, 빅테크 CAPEX 가이던스 등)를 명확히 분리한다.
   - 불안정한 웹 스크래핑에 의존하기보다, **Tier 1~2 자동 파이프라인 + Tier 3 구조화 큐레이션 JSON**의 하이브리드 아키텍처로 운영 안정성을 확보한다.
4. **Point-in-Time(Vintage) 검증 대비**
   - 경제지표의 사후 수정(Revision)과 발표 시차(Lag)로 인한 백테스트 왜곡(Look-ahead Bias)을 막기 위해, 데이터 스키마에 `observation_date`, `release_date`, `as_of_date`를 기본 필드로 포함하고 FRED/ALFRED Vintage 조회를 지원하도록 설계한다.

---

## 2. 시스템 아키텍처 (GitHub Pages 최적화)

GitHub Pages는 별도 백엔드 서버가 없는 정적 호스팅 환경이므로, **정적 프론트엔드 + GitHub Actions 기반 배치 데이터 파이프라인(Static-First ETL)** 구조를 채택한다.

```mermaid
flowchart LR
    subgraph Sources["신뢰 데이터 소스"]
        T1["Tier 1 공식 API<br/>FRED/ALFRED · Treasury · SEC EDGAR<br/>CFTC · ECOS · 관세청 · OpenDART · KRX"]
        T2["Tier 2 시세/원천 계산<br/>Yahoo Finance · CBOE CSV<br/>FINRA XLSX · S&P500 전 종목 Breadth"]
        T3["Tier 3 공식 리포트 큐레이션<br/>ISM · FactSet · TrendForce<br/>빅테크 CAPEX 가이던스 · HBM 트래커"]
    end

    subgraph Pipeline["GitHub Actions (Python ETL)"]
        Fetch["1. 수집 & 재시도/Fallback"]
        Validate["2. Pydantic 스키마 검증<br/>& 결측/지연 감지"]
        Transform["3. 표준 지표 연산<br/>1W/4W/3M · 5Y 백분위 · 변화속도 · DIO"]
        Publish["4. 정적 JSON 빌드<br/>(data/published/*.json)"]
    end

    subgraph Hosting["GitHub Pages (Static SPA)"]
        App["React + TypeScript + Vite<br/>ECharts 대시보드"]
    end

    T1 --> Fetch
    T2 --> Fetch
    T3 --> Validate
    Fetch --> Validate --> Transform --> Publish --> App
```

### 2.1 핵심 아키텍처 결정 사항
- **API 키 보안**: 모든 API 키(`FRED_API_KEY`, `ECOS_API_KEY`, `DATA_GO_KR_API_KEY`, `OPENDART_API_KEY`, `KRX_API_KEY`)는 **GitHub Actions Secrets**에만 보관하며, 브라우저(프론트엔드)에서는 외부 API를 직접 호출하지 않고 빌드된 정적 JSON만 읽는다.
- **비용 제로(Free Tier)**: GitHub Pages, GitHub Actions, 아래 명시된 모든 Tier 1~2 API는 개인 모니터링 용도 기준 무료 티어로 운영 가능하다.
- **저장소 비대화 방지**: 매일 JSON을 `main` 브랜치에 누적 커밋하면 Git 히스토리가 커지므로, **원천·집계 산출물은 전용 `data` 브랜치(또는 GitHub Pages 배포 아티팩트)**에 게시하고 `main`에는 코드와 `curated/` 수동 입력 파일만 유지하는 전략을 권장한다.
- **장애 복원력 (Stale-Safe Design)**: 특정 외부 API가 일시 장애를 일으켜도 전체 배포가 실패하지 않도록 직전 정상 스냅샷(`last_known_good`)을 유지하되, 해당 지표 카드에 `stale` 상태와 마지막 정상 수집일을 명시한다.

---

## 3. 데이터 소스 신뢰도 등급 및 전체 매핑 명세

### 3.1 데이터 신뢰도 등급 정의
| 등급 | 정의 | 자동화 수준 | 운영 특성 |
| :--- | :--- | :--- | :--- |
| **Tier 1 (공식 기관 API)** | 중앙은행·정부·규제기관·거래소 공식 API 또는 공식 CDN 파일 | **100% 완전 자동화** | 최고 신뢰도, 안정적 스키마, 장기 운영 적합 |
| **Tier 2 (시세 피드 / 원천 자체 산출)** | 금융 시세 피드(`yfinance`/Stooq) 또는 구성종목 원천 시세 기반 자체 계산, 공식 Excel 다운로드 | **자동화 (Fallback/검증 병행)** | 무료·높은 투명성, Rate-limit/포맷 변경 대비 재시도·검증 필요 |
| **Tier 3 (공식 리포트 반자동 큐레이션)** | 무료 공식 API가 없거나 라이선스 제한이 있는 기관의 공식 보도자료/주간·월간 리포트 | **반자동/수동 JSON 입력** | 출처 신뢰도는 높으나 자동 파싱 불안정 → 스키마 검증 JSON + 공식 원문 URL 필수 첨부 |

---

### 3.2 우선순위 Core 12 지표 데이터 소스 명세 (Phase 1 MVP)

| 순위 | 지표명 | 확인 주기 | 1차 신뢰 소스 (Primary) | 엔드포인트 / 식별자 | 등급 | 보조/교차검증 소스 |
| :---: | :--- | :---: | :--- | :--- | :---: | :--- |
| **1** | **하이일드 스프레드 (HY OAS)** | 매일 | 세인트루이스 연준 FRED | `BAMLH0A0HYM2` (ICE BofA US High Yield OAS) | Tier 1 | ALFRED Vintage 동일 시리즈 |
| **2** | **미국 10년 실질금리 (10Y TIPS)** | 매일 | 세인트루이스 연준 FRED | `DFII10` (10-Year TIPS Constant Maturity) | Tier 1 | 미 재무부 Daily Treasury Par Real Yield Curve |
| **3** | **S&P500 200일선 위 종목 비율** | 매일 | **자체 원천 산출** (S&P500 전 종목 일별 종가) | 구성종목: iShares `IVV` 공식 Holdings CSV (보조: Wikipedia S&P500) + `yfinance` 일별 종가 기반 자체 계산 | Tier 2 | TradingView `INDEX:S5TH`, StockCharts `$SPXA200R` (웹 링크 교차검증) |
| **4** | **S&P500 예상 EPS 변화율** | 매주 | **FactSet Earnings Insight** (공식 주간 리포트) | `insight.factset.com` 주간 보고서 수치 `curated/sp500_eps.json` 기록 | Tier 3 | S&P Dow Jones Indices 공식 EPS 추정 엑셀(`sp-500-eps-est.xlsx`, 월간) |
| **5** | **VIX (변동성 지수)** | 매일 | 세인트루이스 연준 FRED & CBOE 공식 CDN | FRED `VIXCLS` / CBOE `https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv` | Tier 1 | Yahoo Finance `^VIX` |
| **6** | **신규 실업수당 청구 4주 평균** | 매주 | 세인트루이스 연준 FRED / ALFRED | `IC4WSA` (원천: 미 노동부 DOL, Vintage 지원) | Tier 1 | FRED `ICSA` (주간 원시값) |
| **7** | **ISM 제조업 신규주문 - 재고** | 매월 | **ISM 공식 월간 보고서** (*Report On Business*) | `ismworld.org` 매월 첫 영업일 발표 → `curated/ism_pmi.json` 기록 *(※ ISM은 2016년 라이선스 정책으로 FRED에서 제거됨)* | Tier 3 | FRED `NEWORDER` (핵심 자본재 수주), `DGORDER` (자동화 실물 보조지표) |
| **8** | **원·달러 환율 (USD/KRW)** | 매일 | 세인트루이스 연준 FRED & 한국은행 ECOS | FRED `DEXKOUS` / ECOS Open API (`StatisticSearch` 매매기준율) | Tier 1 | Yahoo Finance `KRW=X` (실시간/당일 근사) |
| **9** | **반도체지수 상대 강도** | 매일 | Yahoo Finance (`yfinance`) | `^SOX / ^GSPC` 및 ETF 기반 `SOXX / SPY` | Tier 2 | FRED `SP500` (분모 교차검증) |
| **10** | **DRAM 고정거래가격** *(서버·PC 분리)* | 발표 시 (월간/분기) | **TrendForce (DRAMeXchange)** 공식 보도자료/가격표 | `trendforce.com` 공식 발표 기반 `curated/memory_prices.json` 기록 | Tier 3 | 한국은행 ECOS 반도체 수출물가지수 (월간 자동화 보조 프록시) |
| **11** | **한국 반도체 수출 증가율** *(월 3회)* | 월 3회 (10일·20일·월간) | **관세청** (공공데이터포털 OpenAPI + 잠정 보도자료) | 월간 확정: 공공데이터포털 `관세청_품목별 수출입실적(GW)` (HS `8542`, 메모리 `854232`) / 1~10일·1~20일 잠정: 관세청 보도자료 큐레이션 | Tier 1 / Tier 3 | 산업통상자원부 월간 수출입 동향 보도자료, 한국은행 ECOS |
| **12** | **빅테크 CAPEX 가이던스** *(MSFT·GOOGL·AMZN·META)* | 분기별 | **SEC EDGAR XBRL API** (실적) + 실적발표 가이던스 | 실적: `data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json` / 연간 가이던스: 분기 실적발표 `curated/bigtech_capex.json` | Tier 1 / Tier 3 | 각 사 IR 공식 10-K/10-Q 및 Earnings Release 링크 |

> **Core 3번(S&P500 200일선 위 종목 비율) 자체 산출을 채택한 이유**:  
> TradingView(`INDEX:S5TH`)와 StockCharts(`$SPXA200R`)는 공식 무료 API를 제공하지 않으며 봇 차단(Anti-bot)이 강하다. 반면 S&P500 구성종목(~500개) 일별 종가로 200일·50일 이동평균선 상회 비율, Advance-Decline Line, 52주 신고가-신저가를 직접 계산하면 **차단 위험 없이 100% 재현 가능**하며, 원천 데이터 중심 철학에도 부합한다. (초기 검증 시 TradingView 수치와 ±1%p 이내 오차 확인 후 운영)

---

### 3.3 7대 영역 전체 확장 지표 데이터 소스 명세 (Phase 2)

#### 영역 1. 금리와 유동성 지표 (Rates & Liquidity)
| 지표명 | 주기 | 신뢰 소스 | API / 시리즈 ID | 등급 | 비고 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| 미국 10년물 국채금리 | 매일 | FRED | `DGS10` | Tier 1 | 명목금리 벤치마크 |
| 미국 10년물 실질금리 | 매일 | FRED | `DFII10` | Tier 1 | 10Y TIPS, 성장주 할인율 핵심 |
| 미국 2년물 국채금리 | 매일 | FRED | `DGS2` | Tier 1 | 연준 통화정책 기대 반영 |
| 장단기 금리차 (10Y-2Y) | 매일 | FRED | `T10Y2Y` | Tier 1 | 역전 및 해소(Steepening) 원인 병행 해석 |
| 달러인덱스 (DXY / Broad) | 매일 | Yahoo Finance / FRED | `DX-Y.NYB` (ICE DXY) & FRED `DTWEXBGS` (Broad Dollar) | Tier 2 / Tier 1 | 두 지수의 바스켓 차이 명시하여 병행 추적 |
| 미국 M2 통화량 | 매월 | FRED | `M2SL` | Tier 1 | YoY 증가율 파생 계산 |
| 연준 총자산 | 매주 | FRED | `WALCL` | Tier 1 | 매주 목요일 발표 (수요일 기준) |
| 미국 재무부 일반계정 (TGA) | 매일/매주 | 미 재무부 Fiscal Data API / FRED | `api.fiscaldata.treasury.gov/.../dts_table_1` (일별) / FRED `WTREGEN` (주간) | Tier 1 | API 키 불필요, 일별 추세 포착 가능 |
| 역레포 잔액 (ON RRP) | 매일 | FRED | `RRPONTSYD` | Tier 1 | 뉴욕연준 일별 발표 |
| *(파생)* 연준 순유동성 (Net Liquidity) | 매주 | 자체 계산 | `WALCL - TGA - ON RRP` (단위 통일: 십억 달러) | Tier 1 파생 | 유동성 환경 요약 차트용 |

#### 영역 2. 신용시장 지표 (Credit Market)
| 지표명 | 주기 | 신뢰 소스 | API / 시리즈 ID | 등급 | 모니터링 구간 기준 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| 미국 하이일드 스프레드 (HY OAS) | 매일 | FRED | `BAMLH0A0HYM2` | Tier 1 | `<3%p` 과열/안도 · `3~4%p` 안정 · `4~5%p` 경계 · `5~7%p` 불안 · `7~10%p` 심각 · `≥10%p` 위기급 *(+ 4주 급등 속도 경보)* |
| 미국 BBB 회사채 스프레드 | 매일 | FRED | `BAMLC0A4CBBB` | Tier 1 | 투자적격 하단 스트레스 선행 확인 |
| 시카고 연준 금융환경지수 (NFCI) | 매주 | FRED | `NFCI` | Tier 1 | `0` 기준(양수=평균 대비 긴축, 음수=완화) |

#### 영역 3. 시장 내부 지표 (Market Breadth)
| 지표명 | 주기 | 신뢰 소스 | 산출 방식 / 티커 | 등급 | 비고 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| S&P500 200일선 위 종목 비율 | 매일 | 자체 원천 산출 | S&P500 구성종목 종가 > SMA(200) 비율 | Tier 2 | TradingView `S5TH` 링크 병기 |
| S&P500 50일선 위 종목 비율 | 매일 | 자체 원천 산출 | S&P500 구성종목 종가 > SMA(50) 비율 | Tier 2 | TradingView `S5FI` 링크 병기 |
| Advance-Decline Line (S&P500) | 매일 | 자체 원천 산출 | 구성종목 일별 `(상승 종목 수 - 하락 종목 수)` 누적합 | Tier 2 | 지수 신고가 대비 다이버전스 감지 |
| 52주 신고가 - 신저가 | 매일 | 자체 원천 산출 | 구성종목 252거래일 최고가/최저가 도달 종목 수 차이 | Tier 2 | 강세·약세 확산 확인 |
| `RSP / SPY` 상대 강도 | 매일 | Yahoo Finance | `RSP` (동일가중) / `SPY` (시총가중) | Tier 2 | 초대형주 쏠림 여부 판별 |
| `IWM / SPY` 상대 강도 | 매일 | Yahoo Finance | `IWM` (러셀2000) / `SPY` | Tier 2 | 중소형주 위험 선호 확산 |
| `SOXX / SPY` & `^SOX / ^GSPC` | 매일 | Yahoo Finance | 반도체 섹터 상대 강도 | Tier 2 | 반도체 주도력 추적 |

#### 영역 4. 실물경제 선행지표 (Real Economy Leading Indicators)
| 지표명 | 주기 | 신뢰 소스 | API / 시리즈 ID | 등급 | 비고 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| 미국 신규 실업수당 청구 건수 & 4주 평균 | 매주 | FRED / ALFRED | `ICSA`, `IC4WSA` | Tier 1 | 3개월 전 대비 증감률 강조 표시 |
| 계속 실업수당 청구 건수 | 매주 | FRED / ALFRED | `CCSA` | Tier 1 | 재취업 난이도(체류 기간) 확인 |
| ISM 제조업 신규주문 & 재고 | 매월 | ISM 공식 월간 보고서 | `curated/ism_pmi.json` | Tier 3 | `신규주문 - 재고` 스프레드 및 4분면(확장/비축/감산위험/조정) 시각화 |
| 미국 건축허가 건수 | 매월 | FRED / ALFRED | `PERMIT` | Tier 1 | 건설·주택 선행지표 |
| 내구재 신규주문 & 핵심 자본재 수주 | 매월 | FRED / ALFRED | `DGORDER`, `NEWORDER` | Tier 1 | 기업 설비투자 실물 선행지표 |
| 구리 가격 (Copper) | 매일/매월 | Yahoo Finance & FRED | `HG=F` (COMEX 일별 선물) / FRED `PCOPPUSDM` (IMF 월별) | Tier 2 / Tier 1 | 산업 수요 온도계 |
| 국제유가 (WTI / Brent) | 매일 | FRED | `DCOILWTICO`, `DCOILBRENTEU` | Tier 1 | 에너지 비용 및 인플레이션 충격 |
| 한국 반도체 수출액 | 월 3회 | 관세청 OpenAPI & 보도자료 | 공공데이터포털 HS `8542` (`854232` 메모리 분리) + 10/20일 잠정치 | Tier 1 / Tier 3 | 글로벌 IT 수요·메모리 업황 선행 |

#### 영역 5. 기업 실적과 밸류에이션 (Earnings & Valuation)
| 지표명 | 주기 | 신뢰 소스 | API / 접근 방식 | 등급 | 비고 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| S&P500 Forward 12M EPS / CY EPS / Forward PER / EPS Revision | 매주 | FactSet Earnings Insight | 주간 리포트 `curated/sp500_eps.json` + NVDA·MU 등 상위 기여도 메모 | Tier 3 | S&P Dow Jones Indices `sp-500-eps-est.xlsx` 월간 교차검증 |
| 미국 핵심 기업 실적 (매출성장률, OPM, FCF, CAPEX) | 분기별 | **SEC EDGAR Company Facts API** | `https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json` (`User-Agent` 헤더 필수, API 키 불필요) | Tier 1 | MSFT(`0000789019`), GOOGL(`0001652044`), AMZN(`0001018724`), META(`0001326801`), NVDA(`0001045810`), MU(`0000723125`) |
| 국내 핵심 기업 실적 (매출, 영업이익, 재고, CAPEX) | 분기별 | **금감원 OpenDART API** | `opendart.fss.or.kr` 단일회사 전체 재무제표 API | Tier 1 | 삼성전자(`corp_code: 00126380`), SK하이닉스(`corp_code: 00164779`) |
| 국내 기업 컨센서스(EPS Revision) | 주간/이벤트 | FnGuide (`comp.fnguide.com`) | 대시보드 내 종목별 원문 딥링크 + 주요 변곡점 수동 메모 | Tier 3 | 무단 크롤링 지양, 참고 링크·큐레이션 병행 |

#### 영역 6. 투자 심리 및 포지셔닝 (Sentiment & Positioning)
| 지표명 | 주기 | 신뢰 소스 | API / 엔드포인트 | 등급 | 비고 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| Fear & Greed Index | 매일 | CNN Business | `production.dataviz.cnn.io/index/fearandgreed/graphdata` *(비공식 공개 JSON)* | Tier 3 | 엔드포인트 변경/차단 시 `stale` 처리 및 CNN 웹 링크 제공 |
| VIX | 매일 | FRED & CBOE 공식 CDN | `VIXCLS` / `VIX_History.csv` | Tier 1 | 향후 30일 내재 변동성 |
| MOVE Index | 매일 | Yahoo Finance | `^MOVE` | Tier 2 | 미 국채시장 기대 변동성 |
| Put/Call Ratio | 매일 | CBOE Market Statistics | CBOE 일별 마켓 통계 페이지 참고 (`cboe.com/us/options/market_statistics/`) | Tier 3 | 무료 장기 영구 CSV 미제공 → 링크/보조 큐레이션 |
| AAII Sentiment (Bull/Bear Spread) | 매주 | AAII 공식 주간 조사 | 목요일 발표 수치 `curated/aaii_sentiment.json` | Tier 3 | 개인투자자 심리 극단값 확인 |
| FINRA Margin Debt | 매월 | **FINRA 공식 통계** | `finra.org` 공식 `margin-statistics.xlsx` 자동 파싱 (매월 3주차 갱신) | Tier 2 | YoY 변화율 및 S&P500 대비 레버리지 추이 |
| CFTC COT (S&P500·나스닥·국채·구리) | 매주 | **CFTC 공식 Socrata Open Data API** | `https://publicreporting.cftc.gov/resource/yw9f-hn96.json` (TFF Combined) / `jun7-fc8e.json` (Legacy Combined) | Tier 1 | API 키 불필요, 매주 금요일 발표 |

#### 영역 7. 반도체·AI 산업 특화 지표 (Semiconductor & AI Industry)
| 영역 | 지표명 | 주기 | 신뢰 소스 | API / 식별자 | 등급 |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **AI 수요** | 빅테크 4사 CAPEX 실적 & 가이던스 | 분기별 | SEC EDGAR XBRL + IR 가이던스 | MSFT(`0000789019`), GOOGL(`0001652044`), AMZN(`0001018724`), META(`0001326801`) | Tier 1 / Tier 3 |
| **AI 수익화** | AWS · Azure · GCP 매출 성장률 & 영업이익률 | 분기별 | 각 사 10-Q/10-K Segment 공시 | `curated/cloud_monetization.json` (SEC 공시 URL 첨부) | Tier 3 |
| **메모리 가격** | 서버 DRAM / 소비자 DRAM 고정거래·현물, NAND 고정거래가격 | 월간/주간 | TrendForce (DRAMeXchange) | `curated/memory_prices.json` *(서버용 vs 소비자용 분리 필드 필수)* + ECOS 반도체 수출물가지수(보조 자동화) | Tier 3 / Tier 1 |
| **HBM** | 고객사 주문·공급계약·출하 전망 | 수시/분기 | 실적발표·DART/SEC 공시·TrendForce | `curated/hbm_events.json` (타임라인 로그) | Tier 3 |
| **재고** | 삼성전자·SK하이닉스·마이크론 재고자산 & **회전일수(DIO)** | 분기별 | **OpenDART API + SEC EDGAR XBRL API** | 삼성(`00126380`), 하이닉스(`00164779`), MU(`0000723125`) — `DIO = (재고자산 / 분기매출원가) × 90` 자동 산출 | Tier 1 |
| **수출** | 한국 반도체 수출액 및 YoY 증가율 | 월 3회 | 관세청 OpenAPI (월간 확정) + 관세청 잠정치 보도자료 (10일/20일) | HS `8542` 및 `854232`(메모리) | Tier 1 / Tier 3 |
| **공급** | 주요 메모리 3사 CAPEX & 웨이퍼 생산능력(Capa) 증가율 | 분기별 | OpenDART + SEC EDGAR (CAPEX 자동) + Capa 큐레이션 | 재무제표 유무형자산 취득액 자동 추출 + Capa 가이던스 기록 | Tier 1 / Tier 3 |
| **주식시장** | SOX / S&P500 상대 강도 | 매일 | Yahoo Finance | `^SOX / ^GSPC`, `SOXX / SPY` | Tier 2 |
| **국내 수급** | 외국인 KOSPI · 삼성전자 · SK하이닉스 순매수 | 매일 | **KRX Open API** (공식) / `pykrx` (보조) | 삼성전자(`005930`), SK하이닉스(`000660`), KOSPI 20일·60일 누적 순매수 | Tier 1 / Tier 2 |
| **환율** | 원·달러 환율 | 매일 | FRED `DEXKOUS` + 한국은행 ECOS | 매매기준율 및 종가 | Tier 1 |

---

## 4. 공통 지표 연산 스펙 및 데이터 모델

### 4.1 모든 지표에 공통 계산하는 7대 표준 메타 지표
각 지표는 시계열 원천 데이터(`series/{id}.json`)와 별도로 아래 요약 스냅샷(`summary.json`)을 자동 생성한다.

| 필드명 | 정의 | 계산 규칙 |
| :--- | :--- | :--- |
| `current_value` | 최신 관측값 | 결측 제외 최신 유효 값 (`observation_date`, `release_date` 병기) |
| `chg_1w` | 1주 전 대비 변화 | 최근 관측일 기준 7일 전(또는 직전 주간 데이터) 대비 `abs_diff` 및 `pct_diff` (금리·비율형은 `%p`/`bp`, 가격·지수형은 `%`) |
| `chg_4w` | 4주 전 대비 변화 | 28일 전(또는 1개월 전) 대비 변화량 |
| `chg_3m` | 3개월 전 대비 변화 | 90일 전(또는 1분기 전) 대비 변화량 |
| `pct_5y` | 최근 5년 내 백분위 | 최근 5년 관측 분포 내 현재값의 백분위 순위 (`0.0 ~ 100.0%`) |
| `velocity` | 변화 속도 (급변 감지) | 4주 변화량을 최근 5년 4주 변화량 표준편차로 나눈 **Z-score** (예: `|Z| ≥ 2.0`이면 급변 배지 표시) |
| `crisis_benchmarks` | 과거 시장 급락기 기준값 | 주요 급락 국면 당시의 동일 지표 값 비교 테이블 (2008 금융위기 피크, 2020.03 코로나 쇼크, 2022.10 금리인상 저점, 2024.08 엔캐리 쇼크 등) |

### 4.2 데이터 파일 구조 및 JSON 스키마 예시

```text
data/
├── curated/                    # Tier 3 수동/반자동 입력 (main 브랜치 관리, PR/커밋 시 스키마 자동 검증)
│   ├── ism_pmi.json
│   ├── sp500_eps.json
│   ├── memory_prices.json
│   ├── bigtech_capex.json
│   ├── cloud_monetization.json
│   ├── hbm_events.json
│   └── kr_semi_export_prelim.json
├── reference/                  # 과거 급락기 벤치마크 & 지표 메타데이터 정의서
│   ├── indicators_catalog.json
│   └── crisis_windows.json
└── published/                  # GitHub Actions가 빌드하여 프론트엔드에 배포하는 정적 JSON
    ├── manifest.json           # 전체 파이프라인 실행 시각, 지표별 성공/지연(stale) 상태
    ├── summary.json            # Core 12 + 전체 지표 7대 표준 메타 값
    ├── risk_signals.json       # 다중 리스크 체크리스트 & 공포 원인 분해 상태
    └── series/
        ├── hy_oas.json
        ├── us10y_real.json
        ├── sp500_above_200dma.json
        └── ...
```

#### `summary.json` 개별 지표 레코드 예시
```json
{
  "id": "hy_oas",
  "name": "미국 하이일드 스프레드 (HY OAS)",
  "domain": "credit",
  "is_core12": true,
  "priority": 1,
  "unit": "%p",
  "frequency": "daily",
  "source": {
    "provider": "FRED",
    "series_id": "BAMLH0A0HYM2",
    "tier": 1,
    "url": "https://fred.stlouisfed.org/series/BAMLH0A0HYM2"
  },
  "status": "fresh",
  "observation_date": "2026-12-17",
  "release_date": "2026-12-18",
  "fetched_at": "2026-12-20T07:30:00+09:00",
  "current_value": 3.71,
  "changes": {
    "1w": { "abs": 0.08, "pct": 2.20 },
    "4w": { "abs": 0.19, "pct": 5.40 },
    "3m": { "abs": 0.34, "pct": 10.09 }
  },
  "percentile_5y": 42.6,
  "velocity_4w_zscore": 0.65,
  "zone": {
    "label": "비교적 안정적 (3~4%p)",
    "level": "normal"
  },
  "crisis_benchmarks": {
    "gfc_2008_peak": 21.82,
    "covid_2020_peak": 10.87,
    "tightening_2022_peak": 5.99,
    "yen_carry_2024_aug": 3.93
  }
}
```

---

## 5. 대시보드 화면 구성 및 UX 설계 (Information Architecture)

### 5.1 페이지 구조 (4개 핵심 뷰)

1. **`/` — Executive Overview (핵심 12개 지표 & 리스크 조기 경보)**
   - **상단: 이중 목표 상태 배너**
     - *좌측 — 시장 방향성 스냅샷*: S&P500 vs SOX 추세, Breadth(200DMA%), Forward EPS 추이, 실질금리 레벨을 한눈에 표시.
     - *우측 — 하락 위험 조기 경보 체크리스트*: HY 스프레드(절대값 + 4주 급등 속도), NFCI, 신규실업수당 4주 평균(3개월 대비), S&P500 200DMA% 50% 하회 여부를 🟢/🟡/🔴 상태등으로 표시.
   - **중단: 공포 원인 분해 매트릭스 (Fear Diagnosis Widget)**
     - VIX·Fear&Greed가 급등/극단 구간에 진입했을 때, **HY 스프레드 + EPS 전망 + 신규 실업수당**이 안정인지 악화인지를 자동으로 대조해 *"심리적 과매도 가능성"* vs *"실물경제·신용 악화 가능성"*을 구분해 보여준다.
   - **하단: Core 12 모니터링 테이블 & 스파크라인**
     - 각 지표별 현재값, 1W/4W/3M 변화량, 5년 백분위 게이지, 변화 속도(Z-score) 배지, 과거 급락기 대비 거리, 클릭 시 상세 드로어(Drawer)로 장기 차트 및 출처 링크 열람.

2. **`/macro` — 6대 거시·시장 영역 심화 뷰 (Domain Tabs)**
   - **금리·유동성 탭**: 명목/실질금리 추이, 장단기 금리차, **연준 순유동성(`WALCL - TGA - ON RRP`)** 복합 차트.
   - **신용시장 탭**: HY OAS 구간별 배경 밴드(`3/4/5/7/10%p`) 차트, BBB 스프레드, NFCI.
   - **시장 내부 폭 탭**: S&P500 지수 vs `200DMA%`·`50DMA%` 오버레이 차트(다이버전스 강조), `RSP/SPY`·`IWM/SPY`·`SOXX/SPY` 상대 강도, A/D Line.
   - **실물경제 탭**: 신규/계속 실업수당 4주 평균 추세, **ISM 신규주문 vs 재고 4분면(Quadrant) 궤적 차트**, 건축허가·핵심 자본재 수주·구리·유가.
   - **실적·밸류에이션 탭**: S&P500 주가 vs Forward EPS(주가 = EPS × PER 분해 차트), EPS Revision 추이, 상위 종목 이익 기여 집중도 메모.
   - **투자 심리·포지셔닝 탭**: Fear & Greed, VIX vs MOVE, FINRA Margin Debt YoY, CFTC COT 투기적 순포지션.

3. **`/semi-ai` — 반도체·AI 산업 전용 콕핏 (Semiconductor & AI Cockpit)**
   - **수급·모멘텀 바**: `SOX/S&P500` 상대 강도, 원/달러 환율, 외국인 KOSPI·삼성전자·SK하이닉스 20일/60일 누적 순매수.
   - **AI 수요 & 수익화 패널**: MSFT·GOOGL·AMZN·META 분기 CAPEX 실적(자동) + 연간 가이던스(큐레이션) 바 차트, AWS·Azure·GCP 매출 성장률 및 영업이익률 비교.
   - **메모리 사이클 패널**:
     - 삼성전자·SK하이닉스·마이크론 **재고자산 & 재고회전일수(DIO)** 분기 추이(OpenDART + SEC EDGAR 자동 산출).
     - **서버용 vs 소비자용 DRAM 고정거래/현물가격 및 NAND 가격 분리 차트** (TrendForce 기반).
     - 한국 반도체 수출액 YoY (월중 10일·20일 잠정치 + 월간 확정치 통합 뷰).
   - **HBM 이벤트 로그**: 주요 고객사 수주·인증·출하 전망 타임라인(출처 URL 링크 포함).

4. **`/lab` — 과거 급락기 비교 & 실증 검증 랩 (Crisis Overlay & Validation Lab — Phase 3)**
   - **과거 급락기 비교 뷰**: 현재 12대 지표의 백분위와 수치를 2008·2020·2022·2024 급락 직전/정점 스냅샷과 레이더/테이블로 비교.
   - **Point-in-Time 검증 리포트 뷰**: Python 리서치 노트북에서 ALFRED Vintage 데이터로 산출한 각 지표별 향후 1M/3M/6M S&P500·SOX 수익률 및 MDD 조건부 분포 결과를 정적 차트로 게시.

### 5.2 공통 UI/UX 가이드
- **정보 밀도와 가독성**: 다크 모드 기본(라이트 모드 토글 지원), 숫자는 등폭 글꼴(`tabular-nums`) 적용, 긍정/경계/위험 색상과 아이콘 병행(색맹 접근성 고려).
- **출처 투명성**: 모든 카드·차트 우측 상단에 `[출처명 · 최종 기준일 · 공식 사이트 바로가기 ↗]` 표시.
- **지연(Stale) 경고**: 업데이트 주기를 초과한 데이터는 노란색 `Stale (N일 지연)` 배지로 즉시 인지 가능하게 표시.

---

## 6. 기술 스택 및 저장소 구조

### 6.1 기술 스택
| 레이어 | 선정 기술 | 선정 이유 |
| :--- | :--- | :--- |
| **Frontend** | React 19 + TypeScript + Vite | 빠른 정적 빌드, GitHub Pages 친화적, 생태계 안정성 |
| **Styling** | Tailwind CSS | 높은 정보 밀도의 금융 대시보드 레이아웃을 일관되게 빠르게 구현 |
| **Charting** | Apache ECharts (`echarts`) | 금융 시계열, 다중 Y축, 구간 배경 밴드(HY OAS), 4분면 궤적(ISM), 줌/브러시 기능 강력 |
| **Routing** | React Router (`HashRouter`) | GitHub Pages 서브패스(`/guri-money-radar/`) 환경에서 새로고침 404 문제 원천 방지 |
| **Data Pipeline** | Python 3.12 (`uv` + `pyproject.toml`), `httpx`, `pandas`, `numpy`, `yfinance`, `pykrx`, `openpyxl`, `pydantic` | 금융·공공 API 연동 및 수치 연산·스키마 검증에 최적 |
| **CI/CD & Hosting** | GitHub Actions + GitHub Pages | 완전 무료 자동화 스케줄 수집 + 정적 사이트 무중단 배포 |

### 6.2 프로젝트 디렉토리 구조 (안)
```text
guri-money-radar/
├── SPECSHEET.md                    # 본 기획·기술 명세서
├── README.md                       # 실행·배포·API 키 발급 가이드
├── .github/
│   └── workflows/
│       ├── update-data.yml         # 일/주/월 스케줄 데이터 수집 & 검증 파이프라인
│       └── deploy-pages.yml        # Vite 빌드 & GitHub Pages 배포
├── pipeline/                       # Python 데이터 수집·연산 엔진
│   ├── pyproject.toml
│   ├── src/guri_money_radar/
│   │   ├── config.py               # 지표 카탈로그 & API 환경변수
│   │   ├── fetchers/
│   │   │   ├── fred.py             # FRED & ALFRED Vintage 수집기
│   │   │   ├── treasury.py         # 미 재무부 Daily TGA 수집기
│   │   │   ├── market_prices.py    # Yahoo Finance 시세 & S&P500 Breadth 자체 산출
│   │   │   ├── sec_edgar.py        # SEC XBRL (빅테크 CAPEX, 마이크론 재고/매출원가)
│   │   │   ├── opendart.py         # 삼성전자·SK하이닉스 재무제표/DIO
│   │   │   ├── korea_macro.py      # 관세청 OpenAPI(HS 8542), ECOS(환율/수출물가), KRX 외국인 수급
│   │   │   ├── positioning.py      # CFTC Socrata API, FINRA Margin XLSX, CBOE VIX CSV
│   │   │   └── curated.py          # Tier 3 수동 JSON 로더 & Pydantic 검증
│   │   ├── analytics/
│   │   │   ├── metrics.py          # 1W/4W/3M 변화량, 5Y 백분위, 변화 속도(Z-score)
│   │   │   ├── breadth.py          # 200DMA%, 50DMA%, A/D Line, 52W High-Low 산출
│   │   │   ├── risk_rules.py       # 다중 리스크 체크리스트 & 공포 원인 분해
│   │   │   └── backtest_pit.py     # (Phase 3) Point-in-Time 1M/3M/6M 수익률·MDD 검증
│   │   └── build_published.py      # 정적 JSON 산출물 생성 엔트리포인트
│   └── tests/                      # 스키마 검증·계산 정확도 유닛 테스트
├── data/
│   ├── curated/                    # Tier 3 수동/반자동 입력 JSON
│   ├── reference/                  # 지표 정의서 & 과거 급락기 벤치마크
│   └── published/                  # 대시보드 소비용 최종 JSON (로컬/배포)
└── web/                            # React + Vite 프론트엔드
    ├── package.json
    ├── vite.config.ts              # base: '/guri-money-radar/' 설정
    └── src/
        ├── pages/                  # Overview, MacroDomains, SemiAICockpit, ResearchLab
        ├── components/             # KpiCard, SignalMatrix, EChartsWrappers, SourceBadge
        └── hooks/                  # usePublishedData (JSON fetch & 타입 안전성)
```

### 6.3 GitHub Actions 스케줄 설계
- **일별 미국장 마감 후 (`cron: '30 22 * * 1-5'` UTC / KST 07:30 화~토)**: FRED, 미 재무부 TGA, CBOE VIX, Yahoo Finance 시세, S&P500 Breadth 산출, CFTC/FINRA 최신 체크.
- **일별 한국장 마감 후 (`cron: '30 7 * * 1-5'` UTC / KST 16:30 월~금)**: KRX 외국인 수급(KOSPI·삼성전자·하이닉스), ECOS 환율, 관세청 월간 수출 API 체크.
- **수동 실행 (`workflow_dispatch`)**: Tier 3 큐레이션 JSON(ISM, FactSet, TrendForce, 10/20일 반도체 수출 잠정치, 빅테크 가이던스) 커밋 시 즉시 재빌드 & Pages 재배포 트리거.

---

## 7. 단계별 개발 로드맵 (Phased Execution Plan)

### Phase 1 — MVP: Core 12 모니터링 & GitHub Pages 자동 배포
- [ ] 저장소 초기화 (`pipeline/` + `web/` + GitHub Actions 워크플로우)
- [ ] Tier 1 핵심 Fetcher 구현: FRED (`BAMLH0A0HYM2`, `DFII10`, `VIXCLS`, `IC4WSA`, `DEXKOUS`, `SP500`), 관세청 HS `8542`, ECOS 환율
- [ ] Tier 2 핵심 Fetcher 구현: `^SOX/^GSPC`, `SOXX/SPY` 및 **S&P500 전 종목 기반 200일선 위 종목 비율 자체 산출 엔진**
- [ ] Tier 3 Curated JSON 스키마 및 초기 데이터 구축 (ISM, FactSet EPS, DRAM 가격, 빅테크 CAPEX 가이던스, 월중 반도체 수출 잠정치)
- [ ] 7대 표준 메타 지표 연산 엔진(1W/4W/3M, 5Y 백분위, 변화 속도, 과거 급락기 벤치마크) 및 유닛 테스트
- [ ] **Executive Overview + Core 12 대시보드** UI 구현 및 GitHub Pages 자동 배포 완료

### Phase 2 — 7대 영역 완전 확장 & 반도체·AI 콕핏
- [ ] 영역 1~6 확장 Fetcher 구현: 미 재무부 일별 TGA & Net Liquidity, NFCI, BBB 스프레드, CFTC COT Socrata, FINRA Margin XLSX, A/D Line, 52W High-Low, `RSP/SPY`, `IWM/SPY`, 구리/유가/건축허가/핵심자본재
- [ ] **SEC EDGAR XBRL + OpenDART 자동화**: 빅테크 4사 확정 CAPEX 및 삼성전자·SK하이닉스·마이크론 재고자산/DIO 자동 산출
- [ ] KRX Open API / `pykrx` 외국인 KOSPI·삼성전자·SK하이닉스 누적 순매수 연동
- [ ] **6대 거시 영역 탭 + 반도체·AI 전용 콕핏 + 공포 원인 분해 매트릭스** UI 완성

### Phase 3 — Point-in-Time 실증 검증 & 리스크 조기 경보 고도화
- [ ] FRED/ALFRED Vintage(`realtime_start`/`realtime_end`) 기반 과거 시점 복원 파이프라인 구축
- [ ] 각 지표(및 조합)의 향후 **1개월·3개월·6개월 S&P500/SOX 수익률 및 최대 낙폭(MDD)** 실증 검증 리서치 파이프라인 작성
- [ ] 검증 결과를 바탕으로 경보 임계치·변화 속도 기준 튜닝 및 `/lab` 검증 리포트 뷰 추가

---

## 8. 운영 리스크 및 대응 방안

| 리스크 | 원인 | 대응 방안 |
| :--- | :--- | :--- |
| **GitHub Actions IP 차단** | `yfinance`, `pykrx`, CNN 비공식 JSON은 클라우드 IP에서 간헐적 Rate-limit/403 발생 가능 | 요청 간격 조절 + Exponential Backoff 재시도 + 직전 정상 데이터 유지(`stale` 배지) + 필요 시 로컬 실행 후 `data` 브랜치 푸시 Fallback 스크립트 제공 |
| **라이선스 및 재배포 이슈** | ISM, FactSet, TrendForce 등은 유료/저작권 보호 데이터 포함 | 본 프로젝트는 **개인 투자 모니터링 목적**으로 설계. 공개 저장소(Public Repo) 사용 시 유료 원문/대량 시계열 재배포를 지양하고, 핵심 요약 지표·출처 링크 중심 또는 Private Repo(+ GitHub Pro Pages / Cloudflare Pages) 운영 검토 |
| **지표 발표 시차·휴장일 불일치** | 미국·한국 공휴일 차이, 월간/분기 지표의 발표 지연(Lag) | 모든 레코드에 `observation_date`(기준 시점)와 `release_date`(실제 발표일)를 분리 저장하고 UI에 명시 |
| **S&P500 구성종목 변경(생존 편향)** | 지수 편출입으로 과거 자체 Breadth 계산에 미세 오차 발생 | Phase 1~2는 현재 구성종목 기준 일별 스냅샷을 매일 누적 저장하여 앞으로의 이력은 편향 없이 축적; 과거 구간은 TradingView/StockCharts 대비 ±1~2%p 참고 오차 명시 |
| **Tier 3 수동 입력 피로도** | 월간/분기 큐레이션 지표 업데이트가 번거로우면 방치 위험 | 업데이트 주기를 월 1~2회(매월 초 ISM/수출, 월말 DRAM, 분기 실적 시즌)로 최소화하고, GitHub Issue Form 또는 간단 CLI 스크립트(`uv run mr-curate`)로 1분 내 입력·검증되도록 자동화 |

---

## 9. 사전 준비 체크리스트 (개발 착수 전)

개발을 시작하기 전에 아래 무료 API 키를 발급해 두면 Phase 1~2 파이프라인을 바로 연결할 수 있다.
1. **FRED API Key** (`fred.stlouisfed.org` — 즉시 무료 발급)
2. **한국은행 ECOS API Key** (`ecos.bok.or.kr` — 무료 발급)
3. **공공데이터포털 OpenAPI Key** (`data.go.kr` — `관세청_품목별 수출입실적(GW)` 활용 신청, 자동 승인)
4. **금감원 OpenDART API Key** (`opendart.fss.or.kr` — 무료 발급, Phase 2)
5. **KRX Open API Key** *(선택)* (`openapi.krx.co.kr` — 미발급 시 `pykrx`로 Phase 2 우선 구현 가능)
6. *(키 불필요)* 미 재무부 Fiscal Data API, SEC EDGAR API (`User-Agent`에 본인 이메일 기입), CFTC Socrata API, CBOE 공식 CSV
