# Guri Money Radar

> 진짜 데이터를 바탕으로 해석하는 힘을 길러서 시장의 현상을 이해한다.

실데이터 기반 **시장 해석 학습 모바일 웹앱(PWA)** 입니다. 기획·기술 명세는 [SPECSHEET.md](SPECSHEET.md) (v2.1) 를 따릅니다.

> **방향 변경 (2026-12):** 개인 기록(일지·가설·복기·자기 점검·백업)을 저장하지 않습니다. 대신 지표·사례 화면의 **‘AI로 더 알아보기’** 가 지금 보는 차트의 기간·수치·배경을 글로 복사해, 각자 쓰는 AI 앱(ChatGPT·Claude·Gemini 등)에 붙여 넣어 이어서 분석하게 합니다. 서버에 LLM API 를 붙이지 않습니다. SPECSHEET 의 기록·백업 관련 요구사항은 이 결정으로 대체됩니다.

- 배포: https://stans184.github.io/guri-money-radar/ (iPhone Safari · Galaxy Z Fold 삼성 인터넷/Chrome에서 “홈 화면에 추가”)
- 매수·매도 의견, 원인 단정, 종합 점수는 제공하지 않습니다. 투자 자문이 아닙니다.

## 구조

| 경로 | 내용 |
| :--- | :--- |
| `data/reference/` | 지표 카탈로그(SSOT: 산식·단위·권리·해석), 학습 사례 A/B, 위기 사례 날짜 |
| `data/curated_public/` | 공개 허용 수동 큐레이션 (한국 반도체 수출 보도자료 수치, 수동 확인 주기) |
| `data/fixtures/` | 가상(2099년) 테스트 자료 — 실데이터 아님 |
| `pipeline/` | Python 3.12 수집·Point-in-Time 버전 저장·3축 상태·Allowlist 공개 빌더, Phase 3 연구·공시 모듈 |
| `web/` | React 19 + TypeScript + Vite + Tailwind + ECharts PWA (`base: /guri-money-radar/`, HashRouter) |
| `.github/workflows/pipeline-and-deploy.yml` | 수집·검증 → PWA 빌드 → GitHub Pages 배포 (단일 워크플로) |
| `pipeline-state` 브랜치 | Actions 가 관리하는 영속 버전 저장소(append-only)와 마지막 정상 공개 자료. 공개 허용 시계열만 저장 |

## 프라이버시와 AI

- 앱은 개인 기록을 저장하지 않습니다. 기간 선택·고정한 날짜 같은 **화면 설정만** 각 기기 브라우저의 localStorage(`gmr-ui:` 접두어)에 남습니다.
- ‘AI로 더 알아보기’는 화면의 공개 자료를 **복사(또는 기기 공유 시트로 전달)만** 합니다. 앱은 어떤 AI 에도 연결하지 않고, 복사한 글을 저장하거나 전송하지 않습니다. 글에는 투자 권유·원인 단정을 하지 말라는 조건이 항상 붙습니다.
- 권리 제한(link_only) 지표는 복사 글에도 수치가 없고 원 출처 링크만 담깁니다.
- 이전 버전에서 기기 IndexedDB(`gmr-journal`)에 남은 기록은 **설정 → 이전 버전 기록**에서 파일로 내보내거나 지울 수 있습니다 (없으면 표시되지 않고, 저장소를 새로 만들지 않음).
- 공유 링크에는 `공개 질문 ID + snapshot_id + 기간`만 담깁니다.

## 운영 (GitHub Actions)

1. **필수: `FRED_API_KEY` 저장소 시크릿** — FRED 는 키 없는 CSV 엔드포인트를 GitHub 러너에서 403 으로 차단합니다.
   https://fred.stlouisfed.org/docs/api/api_key.html 에서 무료 키를 발급한 뒤
   GitHub 저장소 **Settings → Secrets and variables → Actions → New repository secret** 에 `FRED_API_KEY` 로 추가합니다.
   키가 있으면 빈 저장소 최초 적재 시 ALFRED 공식 빈티지로 시점을 복원합니다.
2. 실행: 매일 08:20 KST, 수·목 23:15 KST(주간 지표), `main` 의 `data/**`·`pipeline/**`·`web/**` 변경 시, Actions 탭의 수동 실행.
3. 모든 원천이 실패하면 state 를 바꾸지 않고 **마지막 정상 공개 자료로 앱만 다시 배포**하며, 마지막 `data_status` 잡이 실패로 표시됩니다.
   앱은 `next_expected_at` 과 현재 시각을 비교해 갱신 누락을 스스로 표시합니다.

## 개발

```bash
# 파이프라인 테스트 (AC-01~10 로직, Phase 2·3 모듈)
cd pipeline && uv sync && uv run pytest -q

# 가상 자료로 웹 미리보기 (저장소 루트에서 시작)
uv run --project pipeline python -m guri_pipeline.dev_data --out web/public/data
cd web && npm ci && npm run dev   # http://localhost:5173/guri-money-radar/

# 웹 테스트·빌드 (저장소 루트에서 시작)
cd web && npm test && npm run build
```

### 개인 PC 심화 분석 (공개 빌드에 포함되지 않음)

```bash
cp .env.example .env          # 키 입력 (커밋 금지)
cd pipeline && uv sync --extra local
uv run --extra local python -m guri_pipeline.build --mode local
# Phase 3 (선택, pipeline 디렉터리에서 실행)
uv run python -m guri_pipeline.research.cli --prices ../local_state/research/spx.csv --signals ../local_state/research/signals.csv --out ../local_state/research/report.json
uv run python -m guri_pipeline.filings.cli sec MSFT --out ../local_state/filings/msft.json
# 로컬 웹 미리보기 (이 상태의 빌드는 배포하지 마세요)
cd ../web && npm run data:local && npm run dev
```

`local_state/` 는 `.gitignore` 대상입니다. 로컬 빌드의 기본 경로는 이력 `local_state/state/`, 화면용 자료 `local_state/dist_private/data/`입니다. 두 경로는 겹치지 않게 지정합니다. HY OAS·VIX·S&P 500·IVV Breadth 등 권리 제한 자료는 로컬에서만 수치로 다룹니다.

## 권리 확인이 필요한 항목

- 비트코인 가격(FRED `CBBTCUSD`, Coinbase)은 시리즈 주석에 ‘Coinbase 사전 서면 허가 없는 복제 금지’가 있어 공개 앱은 출처 링크만 보여 줍니다. 공개 앱의 비트코인 흐름은 미 연방정부 저작물인 CFTC 투자자별 포지션 보고서(CME 비트코인 선물: 레버리지 펀드·자산운용사 순포지션, 미결제약정)로 봅니다.
- 관세청 품목별 수출입실적(HS 8542/854232)은 이용허락 범위 확인 전이라 `link_only` 로 두었습니다. 공개 전환에는 카탈로그의 `publication_policy`와 원값·파생값·차트 허용 범위(`publication_scope`) 확인, `fetch.local_only` 해제, 공개 수집 경로와 CI 키 설정이 모두 필요합니다.
- FRED `Copyrighted: Citation Required` 시리즈(T10YIE·NFCI·RRPONTSYD)는 출처 표기와 함께 공개합니다.

## 검증 기록

- [v2.1 코드 리뷰와 미검증 항목](docs/CODE_REVIEW.md)
- 인수 기준 매핑과 자동 테스트: [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)
- 실기기 검증 기록(AC-14·15·18·20): [docs/DEVICE_TEST_LOG.md](docs/DEVICE_TEST_LOG.md)
