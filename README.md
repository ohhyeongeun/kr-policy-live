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
