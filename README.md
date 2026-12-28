# 한국 경제정책 실시간 시뮬레이터 (KR Policy Live)

[nasdaq100-lab/kr-policy](https://nasdaq100-lab.github.io/apps/kr-policy/)의 3대 정책축(한국은행 · 기재부 · 금융위) 시뮬레이터를 확장하여, [ohhyeongeun/open-data-api-hub](https://github.com/ohhyeongeun/open-data-api-hub)의 공식 금융·거시 API를 **실시간(SSE)**으로 연동하고 **과거 시점 타임머신(2000~2026)** 가상 시뮬레이션 기능을 추가한 오픈소스 웹앱입니다.

## 주요 기능

- **실시간 공식 금융 API 연동 (키 불필요)**:
  - **BIS**: 한국은행 기준금리 및 주요국(미국·유로존·일본·영국) 정책금리
  - **NY Fed**: 미국 실효연방기금금리(EFFR) 및 실시간 한·미 금리차(bp)
  - **ECB**: 원/달러 크로스 환율 및 최근 20영업일 추이
  - **US Treasury**: 미국채 2년·10년 수익률
  - **IMF WEO / Fiscal Monitor**: 한국 실질 GDP 성장률, CPI 물가, 실업률, 국가채무비율, 재정수지, 기초재정수지, 경상수지
  - **World Bank**: 외환보유액
- **실시간 SSE 푸시 스트림 (`/api/stream`)**: 로컬 Python 서버 실행 시 60초 주기 자동 갱신 및 하트비트 푸시
- **과거 시점 타임머신 (`/api/historical`)**: 2000~2026년 임의의 연도·분기(및 2008 금융위기, 2011 유럽위기, 2020 코로나19, 2022 고금리·PF, 2024 고환율 퀵 점프)의 실제 BIS·ECB·IMF 데이터를 불러오고, 초기 수치를 직접 조정한 뒤 16분기 가상 시뮬레이션 전개
- **BYOK 실시간 프록시 콘솔 (`/api/byok/*`)**: 본인 API 키로 한국은행 ECOS, 열린재정 OpenFiscal, 미국 FRED를 CORS 차단 없이 실시간 조회하고 시뮬레이션에 즉시 반영 (키는 저장·로깅되지 않음)
- **한국형 4대 통화정책 준칙 비교** & **Domar/Blanchard 5년 국가채무 동학**

## 로컬 실행 (실시간 SSE + 전체 과거 API + BYOK 프록시)

Python 3.10+ 외 외부 패키지 설치가 필요 없습니다.

```bash
python3 server.py
```

브라우저에서 `http://localhost:8080`으로 접속합니다. (포트 변경: `PORT=8081 python3 server.py`)

## 정적 배포 (GitHub Pages)

`.github/workflows/pages.yml` 워크플로가 푸시 시 및 매일 6시간마다 공식 API 스냅샷(`public/data/*.json`)을 자동 갱신하여 GitHub Pages에 배포합니다.

## 면책 조항

교육·연구 목적의 거시·재정·금융안정 시뮬레이터입니다. 투자 자문이나 공식 정책 판단 근거로 사용하지 마세요.

## 라이선스

MIT License (코드). 개별 공식 API 데이터의 이용·재배포 조건은 각 제공 기관의 약관을 따릅니다.

### 박웅용 교수 공동연구 모형: 일반화된 테일러 원리

정책 준칙 비교 탭에서 Saroj Bhattarai, Jae Won Lee, Woong Yong Park (2014), *Price indexation, habit formation, and the Generalized Taylor Principle*, JEDC 48, 218–225 ([Dallas Fed working paper 152 원문](https://www.dallasfed.org/-/media/documents/institute/wpapers/2013/0152.pdf))의 균형 결정 조건을 독립적으로 계산합니다.
논문 (1)–(3)의 동차 시스템에 z^t를 대입해 특성 5차 다항식을 만들고, (12)의 필요조건 및 (13)–(14), (17)의 충분조건을 모든 후보 cos(ω)에서 확인합니다. 필요조건만 충족되면 안정 균형을 단정하지 않습니다. (15)–(16)의 장기 반응 및 가격연동 민감도, 분석 JSON 저장을 제공합니다.
기본 모수는 가상 예제이며 실측치·한국은행 추정치가 아닙니다. 별도로 추정한 구조모수를 같은 관측 주기로 입력해야 하며, 논문 전체 DSGE 추정·예측이나 현행 정책 준칙 권고로 해석하지 않습니다. 전체 모델의 실증 타당성 검증과 정책 판단은 별개입니다. 원문의 표·그래픽·코드는 복사하지 않았습니다.
