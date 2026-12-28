(() => {
  "use strict";

  const STORAGE_KEY = "kr_policy_live_sim_v1";
  const MAX_QUARTERS = 16;

  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round1 = (v) => Math.round(v * 10) / 10;
  const round2 = (v) => Math.round(v * 100) / 100;
  const roundQ = (v) => Math.round(v * 4) / 4;
  const el = (id) => document.getElementById(id);

  function loadStore() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { bestScore: null, unlocked: {}, runs: 0 };
      const parsed = JSON.parse(raw);
      return {
        bestScore: typeof parsed.bestScore === "number" ? parsed.bestScore : null,
        unlocked: parsed.unlocked && typeof parsed.unlocked === "object" ? parsed.unlocked : {},
        runs: typeof parsed.runs === "number" ? parsed.runs : 0
      };
    } catch {
      return { bestScore: null, unlocked: {}, runs: 0 };
    }
  }

  function saveStore(s) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {}
  }

  function showToast(msg) {
    const t = el("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => { t.hidden = true; }, 2400);
  }

  // --- Static Scenario Presets + Dynamic Live Preset ---
  const STATIC_PRESETS = {
    base: {
      label: "기본 국면",
      rate: 3.0, fedEffr: 4.25, tone: "neutral", fxStance: "none",
      fiscal: "neutral", dsr: 2, pfStance: "manage",
      cpi: 2.5, cpiE: 2.4, gdp: 2.2, gPot: 2.0, unemp: 2.9, rStar: 0.75,
      fx: 1350, fxBase: 1320, hhDebt: 93.5, hhGrowth: 3.5,
      govDebt: 51.5, fiscalBal: -1.8, ktbYield: 3.3, pfRisk: 42, cred: 68
    },
    fx: {
      label: "고환율·고물가",
      rate: 3.5, fedEffr: 5.25, tone: "hawk", fxStance: "verbal",
      fiscal: "tight", dsr: 2, pfStance: "manage",
      cpi: 3.9, cpiE: 3.5, gdp: 1.8, gPot: 2.0, unemp: 3.2, rStar: 0.75,
      fx: 1465, fxBase: 1320, hhDebt: 94.0, hhGrowth: 2.8,
      govDebt: 52.0, fiscalBal: -2.1, ktbYield: 3.9, pfRisk: 48, cred: 58
    },
    pf: {
      label: "부동산·PF 경색",
      rate: 3.25, fedEffr: 4.5, tone: "neutral", fxStance: "none",
      fiscal: "neutral", dsr: 3, pfStance: "tight",
      cpi: 2.4, cpiE: 2.3, gdp: 1.3, gPot: 2.0, unemp: 3.5, rStar: 0.5,
      fx: 1385, fxBase: 1320, hhDebt: 97.5, hhGrowth: 4.5,
      govDebt: 52.8, fiscalBal: -2.4, ktbYield: 3.6, pfRisk: 72, cred: 56
    },
    slump: {
      label: "내수 침체·추경 압박",
      rate: 2.75, fedEffr: 4.0, tone: "dove", fxStance: "none",
      fiscal: "expand", dsr: 1, pfStance: "ease",
      cpi: 1.9, cpiE: 2.0, gdp: 0.9, gPot: 2.0, unemp: 3.8, rStar: 0.5,
      fx: 1395, fxBase: 1320, hhDebt: 95.0, hhGrowth: 4.0,
      govDebt: 54.0, fiscalBal: -3.2, ktbYield: 3.2, pfRisk: 54, cred: 61
    }
  };

  const CAST = {
    bokHawk: { name: "금통위 매파 위원", short: "금통위 매파", role: "물가·환율 안정 중시", color: "#dc2626", bg: "#fee2e2", accent: "#991b1b" },
    moef: { name: "기재부 예산실", short: "기재부 예산실", role: "재정건전성·r−g 관리", color: "#d97706", bg: "#fef3c7", accent: "#92400e" },
    fsc: { name: "금융위 사무처", short: "금융위 사무처", role: "DSR·PF 시스템 안정", color: "#0f766e", bg: "#ccfbf1", accent: "#115e59" },
    market: { name: "외환·채권시장", short: "외환·채권시장", role: "원/달러·국고채 수급", color: "#1d4ed8", bg: "#dbeafe", accent: "#1e3a8a" },
    household: { name: "가계·영끌 대표", short: "가계·영끌", role: "주담대·내수 체감경기", color: "#0369a1", bg: "#e0f2fe", accent: "#0c4a6e" }
  };

  function portraitSvg(id) {
    const c = CAST[id] || CAST.bokHawk;
    const shapes = {
      bokHawk: `<path d="M25 98c5-24 19-32 29-32s24 8 29 32" fill="${c.accent}"/><circle cx="54" cy="44" r="19" fill="#fde6d2"/><path d="M35 40c2-18 36-20 38 0-6-8-14-10-19-10s-13 2-19 10z" fill="#334155"/><rect x="41" y="42" width="10" height="6" rx="2" fill="none" stroke="#1e293b" stroke-width="2"/><rect x="57" y="42" width="10" height="6" rx="2" fill="none" stroke="#1e293b" stroke-width="2"/><line x1="51" y1="45" x2="57" y2="45" stroke="#1e293b" stroke-width="2"/><path d="M47 54c4-2 10-2 14 0" stroke="#7f1d1d" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      moef: `<path d="M23 98c6-25 20-33 31-33s25 8 31 33" fill="#334155"/><polygon points="54,65 48,88 54,96 60,88" fill="${c.color}"/><circle cx="54" cy="44" r="19" fill="#f5d5be"/><path d="M34 40c2-16 38-18 40 0-8-8-32-8-40 0z" fill="#64748b"/><circle cx="47" cy="45" r="2.1" fill="#1e293b"/><circle cx="61" cy="45" r="2.1" fill="#1e293b"/><line x1="47" y1="54" x2="61" y2="54" stroke="#78350f" stroke-width="2" stroke-linecap="round"/>`,
      fsc: `<path d="M24 98c5-25 19-33 30-33s25 8 30 33" fill="${c.accent}"/><circle cx="54" cy="44" r="19" fill="#f7d8c2"/><path d="M35 38c3-16 35-16 38 0-6-7-32-7-38 0z" fill="#1f2937"/><path d="M41 40l9 2M67 40l-9 2" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/><circle cx="47" cy="46" r="2.1" fill="#1e293b"/><circle cx="61" cy="46" r="2.1" fill="#1e293b"/><path d="M47 55h14" stroke="#134e4a" stroke-width="2" stroke-linecap="round"/>`,
      market: `<path d="M26 98c4-24 18-32 28-32s24 8 28 32" fill="${c.accent}"/><circle cx="54" cy="44" r="19" fill="#fde8d7"/><path d="M34 48c0-20 8-26 20-26s20 6 20 26c-4-12-10-18-20-18s-16 6-20 18z" fill="#1e3a8a"/><circle cx="47" cy="45" r="2.2" fill="#1e293b"/><circle cx="61" cy="45" r="2.2" fill="#1e293b"/><path d="M47 53c5 3 11 2 14-2" stroke="#1d4ed8" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      household: `<path d="M24 98c6-25 19-33 30-33s24 8 30 33" fill="${c.accent}"/><circle cx="54" cy="44" r="19" fill="#f9dec9"/><path d="M35 42c1-19 37-20 38 0-4-6-11-9-19-9s-15 3-19 9z" fill="#78350f"/><circle cx="47" cy="45" r="2.2" fill="#1e293b"/><circle cx="61" cy="45" r="2.2" fill="#1e293b"/><path d="M46 53c4 4 12 4 16 0" stroke="#0369a1" stroke-width="2" fill="none" stroke-linecap="round"/>`
    };
    return `<svg viewBox="0 0 108 108" xmlns="http://www.w3.org/2000/svg"><rect width="108" height="108" fill="${c.bg}"/><circle cx="54" cy="54" r="44" fill="#ffffff" fill-opacity="0.38"/>${shapes[id] || shapes.bokHawk}</svg>`;
  }

  const EVENTS = [
    {
      id: "fx-spike", speaker: "market", tag: "외환·금리차",
      headline: "미 국채금리 상승과 한·미 금리차로 원/달러 환율 변동성이 커졌습니다.",
      dialogue: "역외 NDF 매수가 유입되고 있습니다. 외환보유액 완충력을 유지하면서 수입물가 전이를 막아야 합니다.",
      choices: [
        { label: "구두개입·외환안정 의지를 분명히 밝힌다", hint: "환율↓ · 신뢰↑ · 외환시장 호감↑", effect: { dfx: -22, dcpi: -0.08, cred: 3, rel: { market: 9, bokHawk: 5, household: -2 } }, reply: "외환·채권시장: \"메시지가 명확하니 과도한 쏠림이 진정됩니다.\"" },
        { label: "펀더멘털에 맡기며 시장 개입을 최소화한다", hint: "환율 소폭↑ · 정책 일관성 유지", effect: { dfx: 16, dcpi: 0.1, cred: 1, rel: { market: -4, moef: 4, bokHawk: -2 } }, reply: "외환·채권시장: \"당분간 변동성 확대는 감수해야겠군요.\"" },
        { label: "실질금리 방어 기조를 강조하며 기대인플레를 누른다", hint: "환율↓ · CPI↓ · 성장 소폭↓", effect: { dfx: -18, dcpi: -0.16, dgdp: -0.12, cred: 4, rel: { bokHawk: 10, household: -6, market: 6 } }, reply: "외환·채권시장: \"원화 캐리 매력도가 일부 회복되고 있습니다.\"" }
      ]
    },
    {
      id: "apt-debt", speaker: "household", tag: "가계부채",
      headline: "수도권 아파트 거래가 살아나며 주담대가 빠르게 늘고 있습니다.",
      dialogue: "금리 인하 기대가 커지자 영끌 수요가 다시 붙고 있습니다. 대출 한도를 옥죄면 실수요자 반발이 거셀 텐데요.",
      choices: [
        { label: "스트레스 DSR 강화로 부채 급증을 선제 차단한다", hint: "가계부채↓ · PF위험↓ · 가계 호감↓", effect: { dhh: -1.4, dhhg: -0.8, dpf: -3, dgdp: -0.1, cred: 4, rel: { fsc: 10, bokHawk: 7, household: -9 } }, reply: "가계·영끌 대표: \"당장은 팍팍하지만 과열을 막는 데는 동의하는 목소리도 있습니다.\"" },
        { label: "정책대출만 선별 조정하고 시장 추이를 지켜본다", hint: "변동 완만 · 균형 유지", effect: { dhh: -0.4, dpf: -1, cred: 2, rel: { fsc: 3, household: 1, moef: 2 } }, reply: "가계·영끌 대표: \"실수요자 숨통은 트였는데, 집값 불안은 남네요.\"" },
        { label: "서민 주거안정을 우선해 대출 규제를 완화한다", hint: "성장↑ · 가계부채↑ · 금융안정↓", effect: { dhh: 1.6, dhhg: 1.1, dpf: 4, dgdp: 0.18, cred: -4, rel: { household: 10, fsc: -10, bokHawk: -7 } }, reply: "가계·영끌 대표: \"단기 숨통은 트였지만 이자 부담은 더 커질 수 있겠어요.\"" }
      ]
    },
    {
      id: "supp-budget", speaker: "moef", tag: "추경 압박",
      headline: "국회·지자체에서 민생 회복 추경 편성 요구가 커졌습니다.",
      dialogue: "세수 여건이 넉넉지 않은 상황에서 국채 발행이 늘면 국가채무비율과 국고채 금리가 동시에 뛸 수 있습니다.",
      choices: [
        { label: "재정준칙 기조를 지키며 기금·예산 재배치로 대응한다", hint: "국가채무↓ · 신뢰↑ · 성장 소폭↓", effect: { ddebt: -0.4, dfbal: 0.35, dyield: -0.12, dgdp: -0.1, cred: 5, rel: { moef: 11, market: 6, household: -4 } }, reply: "기재부 예산실: \"재정 신인도를 지키는 데 큰 힘이 됩니다.\"" },
        { label: "취약계층 선별 지원으로 규모를 최소화한다", hint: "균형적 재정 · 갈등 완화", effect: { ddebt: 0.35, dfbal: -0.25, dgdp: 0.12, cred: 2, rel: { moef: 3, household: 4, market: 1 } }, reply: "기재부 예산실: \"적자 확대는 불가피하지만 관리 가능한 범위입니다.\"" },
        { label: "대규모 확장 재정·추경으로 내수를 부양한다", hint: "성장↑ · 국가채무↑ · 물가·금리↑", effect: { ddebt: 1.35, dfbal: -0.95, dgdp: 0.35, dcpi: 0.22, dyield: 0.25, cred: -4, rel: { household: 9, moef: -11, market: -6 } }, reply: "기재부 예산실: \"국고채 수급 부담과 이자비용 증가가 우려됩니다.\"" }
      ]
    },
    {
      id: "pf-crunch", speaker: "fsc", tag: "부동산 PF",
      headline: "지방 미분양이 늘면서 중견 건설사 PF 만기 연장이 막혔습니다.",
      dialogue: "옥석 가리기가 늦어지면 부실이 금융권으로 번지고, 한꺼번에 정리하면 신용경색이 올 수 있습니다.",
      choices: [
        { label: "사업성 평가 강화로 부실 사업장을 신속 정리한다", hint: "PF위험 장기↓ · 단기 성장↓ · 금융위 신뢰↑", effect: { dpf: -7, dgdp: -0.16, dyield: 0.08, cred: 5, rel: { fsc: 12, market: 5, household: -5 } }, reply: "금융위 사무처: \"단기 아픔이 있어도 시스템 리스크 전이를 끊을 수 있습니다.\"" },
        { label: "대주단 협약·신보 보증으로 질서 있는 연착륙을 유도한다", hint: "PF위험↓ · 재정 소폭 부담", effect: { dpf: -4, ddebt: 0.3, cred: 3, rel: { fsc: 6, moef: -2, market: 4 } }, reply: "금융위 사무처: \"우량 사업장까지 무너지는 일은 막을 수 있겠습니다.\"" },
        { label: "유동성 공급을 확대해 만기를 전면 연장한다", hint: "단기 안정 · 중장기 PF위험↑", effect: { dpf: 6, dhh: 0.6, cred: -5, rel: { fsc: -9, bokHawk: -6, household: 4 } }, reply: "금융위 사무처: \"폭탄 돌리기라는 시장 비판을 피하기 어렵습니다.\"" }
      ]
    },
    {
      id: "agri-cpi", speaker: "bokHawk", tag: "생활물가",
      headline: "농산물·공공요금 인상이 겹쳐 체감물가가 다시 들썩입니다.",
      dialogue: "기대인플레이션이 2%대 중반 위로 안착하면 임금·서비스 가격까지 번지는 2차 파급을 막기 어렵습니다.",
      choices: [
        { label: "통화정책의 물가 안정 의지를 재확인한다", hint: "CPI↓ · 기대물가↓ · 매파 호감↑", effect: { dcpi: -0.22, dcpiE: -0.24, cred: 4, rel: { bokHawk: 10, household: -4, market: 3 } }, reply: "금통위 매파 위원: \"기대심리를 꺾으려면 원칙 있는 소통이 필수입니다.\"" },
        { label: "일시적 공급충격과 기조적 물가를 분리 설명한다", hint: "균형 소통 · 신뢰 소폭↑", effect: { dcpi: -0.05, dcpiE: -0.08, cred: 2, rel: { bokHawk: 2, household: 3, market: 2 } }, reply: "금통위 매파 위원: \"근원물가 흐름을 다음 달에도 꼼꼼히 확인합시다.\"" },
        { label: "공급 요인이니 통화긴축 부담을 줄여야 한다고 밝힌다", hint: "성장↑ · 기대물가↑ · 신뢰↓", effect: { dcpi: 0.16, dcpiE: 0.25, dgdp: 0.12, cred: -5, rel: { bokHawk: -11, household: 6, market: -4 } }, reply: "금통위 매파 위원: \"안일한 신호가 인플레 기대를 자극할까 걱정입니다.\"" }
      ]
    },
    {
      id: "semi-boom", speaker: "market", tag: "수출 호조",
      headline: "반도체·AI 서버 수출이 급증하며 경상수지가 크게 개선됐습니다.",
      dialogue: "달러 유입 덕분에 환율 방어 여력이 생겼지만, 내수 소비와의 양극화는 여전히 뚜렷합니다.",
      choices: [
        { label: "수출 호조로 확보한 여력을 국가채무·신뢰도 개선에 쓴다", hint: "환율↓ · 국가채무↓ · 성장↑", effect: { dfx: -24, dgdp: 0.28, ddebt: -0.45, cred: 4, rel: { moef: 8, market: 7, bokHawk: 3 } }, reply: "외환·채권시장: \"경상흑자 확대가 원화 약세 압력을 확실히 덜어줍니다.\"" },
        { label: "수출-내수 균형을 위해 선별적 내수 보강을 병행한다", hint: "성장↑ · 실업↓ · 가계 호감↑", effect: { dfx: -14, dgdp: 0.35, dunemp: -0.15, ddebt: 0.25, rel: { household: 8, moef: -2, market: 3 } }, reply: "외환·채권시장: \"균형 잡힌 회복 스토리가 외국인 수급에 우호적입니다.\"" },
        { label: "경기 과열 가능성에 대비해 통화·건전성 규율을 유지한다", hint: "물가↓ · 가계부채↓", effect: { dcpi: -0.12, dhh: -0.5, cred: 3, rel: { bokHawk: 7, fsc: 6, household: -3 } }, reply: "외환·채권시장: \"자산시장 쏠림을 억제하는 신중한 접근입니다.\"" }
      ]
    },
    {
      id: "us-rate-cut", speaker: "bokHawk", tag: "글로벌 금리",
      headline: "주요국 중앙은행의 금리 경로가 엇갈리며 자본 유출입이 출렁입니다.",
      dialogue: "한·미 금리차 축소는 반갑지만, 섣부른 동반 인하는 가계부채와 수도권 집값을 다시 자극할 수 있습니다.",
      choices: [
        { label: "국내 물가·가계부채를 확인하며 독자적 속도로 간다", hint: "신뢰↑ · 부채 억제 · 환율 안정", effect: { dfx: -12, dhh: -0.5, cred: 4, rel: { bokHawk: 9, fsc: 5, household: -4 } }, reply: "금통위 매파 위원: \"한국은행의 통화정책 독립성이 돋보이는 판단입니다.\"" },
        { label: "글로벌 여건과 국내 내수를 종합해 완만한 조정을 시사한다", hint: "시장 안정 · 균형 호감", effect: { dgdp: 0.14, dfx: -6, cred: 2, rel: { market: 6, household: 4, bokHawk: -2 } }, reply: "금통위 매파 위원: \"속도 조절만 지켜진다면 시장 충격은 크지 않겠습니다.\"" },
        { label: "내수 진작을 위해 선제적 동반 인하를 강조한다", hint: "성장↑ · 환율↑ · 부채↑", effect: { dgdp: 0.25, dfx: 15, dhh: 0.9, cred: -3, rel: { household: 9, bokHawk: -8, fsc: -6 } }, reply: "금통위 매파 위원: \"부동산과 환율에 다시 불씨를 당길 위험이 큽니다.\"" }
      ]
    },
    {
      id: "ktb-wgb", speaker: "market", tag: "채권 수급",
      headline: "국고채 발행 물량과 미 국채 10년물 변동이 겹쳐 장기금리가 흔들립니다.",
      dialogue: "국고채 10년물 금리가 튀면 회사채·PF 조달비용까지 동반 상승합니다. 재정·통화 공조 메시지가 필요합니다.",
      choices: [
        { label: "발행 물량 분산과 재정 지속가능성 로드맵을 제시한다", hint: "국고채금리↓ · 신뢰↑", effect: { dyield: -0.22, ddebt: -0.2, cred: 4, rel: { market: 10, moef: 7, fsc: 3 } }, reply: "외환·채권시장: \"예측 가능한 국채 발행 계획이 변동성을 빠르게 낮춥니다.\"" },
        { label: "필요시 시장안정조치를 가동하겠다고 구두 시사한다", hint: "금리 안정 · 단기 신뢰↑", effect: { dyield: -0.15, dpf: -2, cred: 2, rel: { market: 6, fsc: 5, bokHawk: -3 } }, reply: "외환·채권시장: \"채권시장 안전판이 작동하고 있다는 인식이 형성됐습니다.\"" },
        { label: "시장 가격 발견 기능에 맡기고 관망한다", hint: "장기금리↑ · PF위험↑", effect: { dyield: 0.22, dpf: 3, cred: -2, rel: { market: -6, moef: -2, fsc: -3 } }, reply: "외환·채권시장: \"투자심리가 위축되면서 회사채 스프레드가 벌어집니다.\"" }
      ]
    }
  ];

  const ENDINGS = [
    { id: "soft-landing", tier: "TRUE ENDING · S", title: "연착륙 성공 (3대 정책 공조)", desc: "물가(CPI 2.0% 근방), 환율, 가계부채, 부동산·PF, 국가채무까지 어느 하나 터뜨리지 않고 4년 임기를 이끌었습니다.", check: (s) => Math.abs(s.cpi - 2.0) <= 0.65 && s.fx <= 1385 && s.pfRisk <= 50 && s.govDebt <= 58 && s.cred >= 68 },
    { id: "fx-defense", tier: "ENDING · A", title: "외환방어 성공", desc: "글로벌 달러 강세와 대외 변동성 속에서도 원/달러 환율 급등을 차단하고 외환·채권시장 신뢰를 지켜냈습니다.", check: (s) => s.preset === "fx" && s.fx <= 1390 && s.cred >= 58 },
    { id: "volcker-kr", tier: "ENDING · B", title: "물가 안정 · 성장 희생", desc: "소비자물가를 목표치 아래로 눌러냈지만, 고강도 긴축과 대출 규제 여파로 내수와 고용이 위축됐습니다.", check: (s) => s.cpi <= 1.65 && s.gdp <= 1.25 },
    { id: "hh-bomb", tier: "BAD ENDING · C", title: "가계부채 폭탄", desc: "완화적 통화·대출 기조가 누적되며 GDP 대비 가계부채비율이 위험 임계치를 돌파했습니다.", check: (s) => s.hhDebt >= 103.5 },
    { id: "pf-crisis", tier: "BAD ENDING · D", title: "PF 연쇄 부실", desc: "부동산·PF 위험지수가 통제 범위를 넘어 금융권 건전성 우려가 확산됐습니다.", check: (s) => s.pfRisk >= 82 },
    { id: "stagflation", tier: "BAD ENDING · D", title: "스태그플레이션", desc: "고물가와 저성장이 동시에 굳어지며 정책 신뢰도가 급락했습니다.", check: (s) => s.cpi >= 3.6 && s.gdp <= 1.3 },
    { id: "fiscal-alarm", tier: "ENDING · C", title: "재정건전성 경보", desc: "반복된 확장 재정과 높은 조달금리(r > g)가 겹치며 국가채무비율이 가파르게 치솟았습니다.", check: (s) => s.govDebt >= 63.0 },
    { id: "survivor", tier: "ENDING · B", title: "무난한 임기 완주", desc: "크고 작은 대내외 충격 속에서도 치명적 위기 없이 16분기를 완주했습니다.", check: () => true }
  ];

  // --- Global State ---
  let liveSnap = null;
  let sim = null;
  let store = loadStore();
  let catalogCache = [];
  let lastByokPayload = null;
  let lastByokTargetMetric = null;
  let pollTimer = null;
  let sseSource = null;

  function livePresetParams() {
    const m = liveSnap?.metrics;
    if (!m) return { ...STATIC_PRESETS.base, label: "실시간 현실 국면 (Live API)" };
    return {
      label: "실시간 현실 국면 (Live API)",
      rate: clamp(roundQ(m.bokRate ?? 3.25), 0.5, 7.5),
      fedEffr: m.fedEffr ?? 3.89,
      tone: "neutral",
      fxStance: "none",
      fiscal: (m.fiscalBal ?? -1.5) < -2.5 ? "expand" : "neutral",
      dsr: 2,
      pfStance: "manage",
      cpi: clamp(round2(m.cpi ?? 2.5), 0.2, 8.0),
      cpiE: clamp(round2((m.cpi ?? 2.5) * 0.92), 0.5, 7.5),
      gdp: clamp(round2(m.gdp ?? 2.2), -1.5, 5.0),
      gPot: 2.0,
      unemp: clamp(round2(m.unemp ?? 2.8), 2.0, 7.5),
      rStar: 0.75,
      fx: clamp(round1(m.usdkrw ?? 1335), 1120, 1650),
      fxBase: 1320,
      hhDebt: m.hhDebt ?? 93.5,
      hhGrowth: m.hhGrowth ?? 3.2,
      govDebt: clamp(round1(m.govDebt ?? 47.3), 35, 95),
      fiscalBal: clamp(round2(m.fiscalBal ?? -1.3), -6.5, 3.0),
      ktbYield: clamp(round2(m.ktb10y ?? 3.4), 1.5, 7.5),
      pfRisk: m.pfRisk ?? 44,
      cred: 68
    };
  }

  const historicalSelection = HistoricalData.createHistoricalSelection();

  function newState(presetKey = "live", custom = null) {
    const p = custom
      ? { ...STATIC_PRESETS.base, ...custom }
      : presetKey === "live"
      ? livePresetParams()
      : (STATIC_PRESETS[presetKey] || STATIC_PRESETS.base);
    const now = new Date();
    const defaultYear = now.getFullYear();
    const defaultQ = Math.floor(now.getMonth() / 3) + 1;
    return {
      preset: presetKey,
      startYear: p.startYear ?? defaultYear,
      startQuarter: p.startQuarter ?? defaultQ,
      quarter: 1,
      score: 0,
      finished: false,
      ending: null,
      rate: p.rate,
      fedEffr: p.fedEffr ?? 3.89,
      tone: p.tone,
      fxStance: p.fxStance,
      fiscal: p.fiscal,
      fiscalNote: "",
      dsr: p.dsr,
      pfStance: p.pfStance,
      cpi: p.cpi,
      cpiE: p.cpiE ?? round2(p.cpi * 0.94),
      gdp: p.gdp,
      gPot: p.gPot ?? 2.0,
      unemp: p.unemp ?? 3.0,
      rStar: p.rStar ?? 0.75,
      fx: p.fx,
      fxBase: p.fxBase ?? 1320,
      hhDebt: p.hhDebt,
      hhGrowth: p.hhGrowth ?? 3.5,
      govDebt: p.govDebt,
      fiscalBal: p.fiscalBal ?? -1.5,
      ktbYield: p.ktbYield ?? round2(Math.max(1.5, p.rate + 0.4)),
      pfRisk: p.pfRisk,
      cred: p.cred ?? 64,
      rel: { bokHawk: 58, moef: 58, fsc: 58, market: 58, household: 58 },
      history: [{ q: 0, rate: p.rate, cpi: p.cpi, fx: p.fx, debt: p.govDebt, cred: p.cred ?? 64 }],
      logs: [],
      lastFeedback: "",
      deck: Array.from({ length: MAX_QUARTERS }, (_, i) => EVENTS[(i * 3 + Math.floor(i / 4)) % EVENTS.length])
    };
  }

  function simQuarterLabel(qOffset) {
    const totalQ = (sim.startYear * 4 + (sim.startQuarter - 1)) + (qOffset - 1);
    const yr = Math.floor(totalQ / 4);
    const q = (totalQ % 4) + 1;
    return `${yr} Q${q}`;
  }

  function computeRules(inp) {
    const piStar = 2.0;
    const hdStar = 3.0;
    const piGap = inp.pi - piStar;
    const taylorKR = clamp(round2(inp.rStar + inp.pi + 0.5 * piGap + 0.5 * inp.yGap), 0.5, 7.5);
    const fxTaylor = clamp(round2(taylorKR + 0.08 * inp.fxGap), 0.5, 7.5);
    const fsTaylor = clamp(round2(taylorKR + 0.12 * (inp.hdGrowth - hdStar)), 0.5, 7.5);
    const inertial = clamp(round2(inp.rho * inp.prevRate + (1 - inp.rho) * ((fxTaylor + fsTaylor) / 2)), 0.5, 7.5);
    return [
      { id: "taylor", name: "기본 테일러 (한국형)", short: "테일러", formula: "r* + π + 0.5(π−π*) + 0.5(g−g*)", rate: taylorKR, note: "물가안정과 성장 갭에 균형 가중치를 둔 기준 준칙" },
      { id: "fx", name: "환율 증강 테일러", short: "환율증강", formula: "Taylor + 0.08 × ΔFX(%)", rate: fxTaylor, note: "소규모 개방경제 특성상 원/달러 절하 압력을 추가 반영" },
      { id: "fs", name: "금융안정(가계부채) 준칙", short: "금융안정", formula: "Taylor + 0.12 × (ΔHD−3.0)", rate: fsTaylor, note: "가계부채 증가 속도가 임계치를 넘을 때 추가 긴축 시그널" },
      { id: "inertial", name: "관성·평활화 준칙", short: "관성평활", formula: "ρ·iₜ₋₁ + (1−ρ)·평균(FX,FS)", rate: inertial, note: "급격한 금리 변동으로 인한 시장 충격을 줄이는 점진 조정" }
    ];
  }

  function currentRulesFromSim() {
    const fxGap = ((sim.fx - sim.fxBase) / sim.fxBase) * 100;
    return computeRules({
      pi: sim.cpi, yGap: sim.gdp - sim.gPot, fxGap,
      hdGrowth: sim.hhGrowth, rStar: sim.rStar, prevRate: sim.rate, rho: 0.75
    });
  }

  function nominalGrowthFromSim() {
    return round2(sim.gdp + sim.cpi);
  }

  // --- Real-Time SSE & Live API Sync ---
  function handleLiveSnapshot(snap, fromManual = false) {
    liveSnap = snap;
    const m = snap.metrics || {};

    el("provider-count-badge").textContent = `${snap.liveProviderCount} / ${snap.totalProviderCount} API 정상`;
    el("provider-count-badge").className = `badge ${snap.liveProviderCount >= 8 ? "good" : "warn"}`;

    const ts = snap.updatedAt ? new Date(snap.updatedAt).toLocaleTimeString("ko-KR", { hour12: false }) : "-";
    el("live-updated-at").textContent = `최근 동기화 ${ts} (#${snap.seq})`;

    renderLiveTicker(m);
    renderTelemetryTab(snap);

    // Auto-seed simulation on Q1 if in live preset and auto-apply is enabled (never overwrite historical runs)
    if (sim && sim.preset === "live" && sim.quarter === 1 && sim.logs.length === 0 && el("chk-auto-apply").checked) {
      sim = newState("live");
      syncRulesFromSim();
      syncFiscalFromSim();
      renderAll();
    } else if (sim && sim.preset !== "historical") {
      sim.fedEffr = m.fedEffr ?? sim.fedEffr;
      renderControls();
    }

    if (fromManual) showToast("실시간 공식 금융 API 데이터를 갱신했습니다.");
  }

  function renderLiveTicker(m) {
    const spread = m.krUsSpreadBp ?? 0;
    const fxDelta = m.usdkrwDelta ?? 0;
    const items = [
      { label: "한은 기준금리", src: "BIS", val: `${Number(m.bokRate ?? 0).toFixed(2)}%`, sub: m.bokPeriod || "-" },
      { label: "미국 EFFR", src: "NYFed", val: `${Number(m.fedEffr ?? 0).toFixed(2)}%`, sub: `한·미 차 ${spread >= 0 ? "+" : ""}${spread}bp` },
      { label: "원/달러 환율", src: "ECB", val: `${Number(m.usdkrw ?? 0).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원`, sub: `${fxDelta >= 0 ? "+" : ""}${fxDelta.toFixed(1)}원 (${m.usdkrwPeriod || "-"})` },
      { label: "미국채 10년", src: "UST", val: `${Number(m.us10y ?? 0).toFixed(2)}%`, sub: `2Y ${Number(m.us2y ?? 0).toFixed(2)}%` },
      { label: "한국 CPI / GDP", src: "IMF", val: `${Number(m.cpi ?? 0).toFixed(1)}% / ${Number(m.gdp ?? 0).toFixed(1)}%`, sub: `실업률 ${Number(m.unemp ?? 0).toFixed(1)}% (${m.cpiPeriod || "-"})` },
      { label: "국가채무 / 수지", src: "IMF", val: `${Number(m.govDebt ?? 0).toFixed(1)}%`, sub: `재정수지 ${Number(m.fiscalBal ?? 0) >= 0 ? "+" : ""}${Number(m.fiscalBal ?? 0).toFixed(1)}%` },
      { label: "외환보유액", src: "WB", val: `$${Number(m.fxReservesBn ?? 0).toFixed(1)}B`, sub: `경상수지 ${Number(m.currentAccount ?? 0).toFixed(1)}%` }
    ];
    el("live-ticker").innerHTML = items.map((it) => `
      <div class="ticker-item">
        <span class="t-label"><span>${esc(it.label)}</span><span class="t-src">${esc(it.src)}</span></span>
        <strong class="t-val">${esc(it.val)}</strong>
        <span class="t-sub">${esc(it.sub)}</span>
      </div>
    `).join("");
  }

  function connectSSE() {
    if (sseSource) sseSource.close();
    const ind = el("sse-indicator");
    const txt = el("sse-status-text");
    ind.className = "live-indicator";
    txt.textContent = "실시간 SSE 연결 중…";

    try {
      sseSource = new EventSource("/api/stream");
      sseSource.addEventListener("open", () => {
        ind.className = "live-indicator connected";
        txt.textContent = "실시간 SSE 연동 중";
      });
      sseSource.addEventListener("snapshot", (ev) => {
        ind.className = "live-indicator connected";
        txt.textContent = "실시간 SSE 연동 중";
        try {
          handleLiveSnapshot(JSON.parse(ev.data), false);
        } catch {}
      });
      sseSource.addEventListener("heartbeat", (ev) => {
        ind.className = "live-indicator connected";
        try {
          const hb = JSON.parse(ev.data);
          const t = new Date(hb.ts).toLocaleTimeString("ko-KR", { hour12: false });
          el("live-updated-at").textContent = `SSE 하트비트 ${t} (#${hb.seq})`;
        } catch {}
      });
      sseSource.addEventListener("error", () => {
        ind.className = "live-indicator error";
        txt.textContent = "SSE 재연결 대기 중…";
      });
    } catch {
      ind.className = "live-indicator error";
      txt.textContent = "SSE 미지원 — 폴링 모드";
    }
  }

  async function fetchLiveNow(force = false) {
    const btn = el("btn-refresh-live");
    btn.disabled = true;
    btn.textContent = "동기화 중…";
    try {
      let resp = await fetch(`/api/live${force ? "?force=1" : ""}`, { cache: "no-store" });
      let usedStatic = false;
      if (!resp.ok) {
        resp = await fetch("./data/live-snapshot.json", { cache: "no-store" });
        usedStatic = true;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const snap = await resp.json();
      handleLiveSnapshot(snap, force);
      if (usedStatic) {
        el("sse-indicator").className = "live-indicator connected";
        el("sse-status-text").textContent = "GitHub Pages 정기 스냅샷 연동";
      }
    } catch (err) {
      showToast(`실시간 API 조회 실패: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "지금 동기화";
    }
  }

  function resetPollTimer() {
    if (pollTimer) clearInterval(pollTimer);
    const ms = Number(el("sync-interval").value);
    if (ms > 0) {
      pollTimer = setInterval(() => fetchLiveNow(false), ms);
    }
  }

  // --- Rendering: Tab 1 (Simulation) ---
  function renderKPIs() {
    const rMinusG = round2(sim.ktbYield - nominalGrowthFromSim());
    const cpiCls = Math.abs(sim.cpi - 2.0) <= 0.6 ? "good" : sim.cpi >= 3.2 ? "bad" : "warn";
    const fxCls = sim.fx <= 1370 ? "good" : sim.fx >= 1450 ? "bad" : "warn";
    const hhCls = sim.hhDebt <= 95 ? "good" : sim.hhDebt >= 101 ? "bad" : "warn";
    const pfCls = sim.pfRisk <= 50 ? "good" : sim.pfRisk >= 72 ? "bad" : "warn";
    const debtCls = sim.govDebt <= 55 ? "good" : sim.govDebt >= 61 ? "bad" : "warn";
    const rgCls = rMinusG <= 0 ? "good" : rMinusG >= 1.0 ? "bad" : "warn";
    const credCls = sim.cred >= 65 ? "good" : sim.cred < 45 ? "bad" : "warn";
    const isLive = sim.preset === "live" && liveSnap;

    const items = [
      { label: "CPI 물가 (목표 2.0%)", src: isLive ? "IMF" : "SIM", val: `${sim.cpi.toFixed(2)}%`, sub: `기대 ${sim.cpiE.toFixed(2)}%`, cls: cpiCls },
      { label: "GDP 성장률 / 실업률", src: isLive ? "IMF" : "SIM", val: `${sim.gdp.toFixed(2)}%`, sub: `실업률 ${sim.unemp.toFixed(1)}% · 잠재 ${sim.gPot.toFixed(1)}%`, cls: sim.gdp >= 1.8 ? "good" : sim.gdp < 1.2 ? "bad" : "warn" },
      { label: "원/달러 환율", src: isLive ? "ECB" : "SIM", val: `${Math.round(sim.fx).toLocaleString("ko-KR")}원`, sub: `기준 대비 ${(((sim.fx - sim.fxBase) / sim.fxBase) * 100).toFixed(1)}%`, cls: fxCls },
      { label: "가계부채비율 (GDP)", src: "BIS/기준", val: `${sim.hhDebt.toFixed(1)}%`, sub: `증가율 ${sim.hhGrowth.toFixed(1)}%`, cls: hhCls },
      { label: "국가채무비율 (GDP)", src: isLive ? "IMF" : "SIM", val: `${sim.govDebt.toFixed(1)}%`, sub: `국고채 ${sim.ktbYield.toFixed(2)}%`, cls: debtCls },
      { label: "관리재정수지 / r−g", src: isLive ? "IMF" : "SIM", val: `${sim.fiscalBal >= 0 ? "+" : ""}${sim.fiscalBal.toFixed(2)}%`, sub: `r−g = ${rMinusG >= 0 ? "+" : ""}${rMinusG.toFixed(2)}%p`, cls: rgCls },
      { label: "부동산·PF 위험지수", src: "FSC 모형", val: `${Math.round(sim.pfRisk)}`, sub: "0 안전 ~ 100 위기", cls: pfCls },
      { label: "정책·시장 신뢰도", src: "시장지수", val: `${Math.round(sim.cred)}`, sub: "0 붕괴 ~ 100 최고", cls: credCls }
    ];

    el("kpi-grid").innerHTML = items.map((k) => `
      <div class="kpi">
        <div class="kpi-top">
          <span class="kpi-label">${esc(k.label)}</span>
          <span class="kpi-src">${esc(k.src)}</span>
        </div>
        <strong class="kpi-val">${esc(k.val)}</strong>
        <span class="kpi-sub"><span class="badge ${k.cls}">${esc(k.sub)}</span></span>
      </div>
    `).join("");
  }

  function renderControls() {
    el("quarter-badge").textContent = `${Math.min(sim.quarter, MAX_QUARTERS)}Q / ${MAX_QUARTERS}Q`;
    el("score-badge").textContent = `점수 ${Math.round(sim.score)}`;
    el("v-rate").textContent = `${sim.rate.toFixed(2)}%`;
    el("in-rate").value = String(sim.rate);
    el("fiscal-note").value = sim.fiscalNote;

    const spreadBp = Math.round((sim.rate - sim.fedEffr) * 100);
    el("spread-pill").textContent = `한·미 금리차 ${spreadBp >= 0 ? "+" : ""}${spreadBp}bp (Fed ${sim.fedEffr.toFixed(2)}%)`;

    document.querySelectorAll("#tone-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tone === sim.tone));
    document.querySelectorAll("#fx-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.fx === sim.fxStance));
    document.querySelectorAll("#fiscal-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.fiscal === sim.fiscal));
    document.querySelectorAll("#dsr-group .seg-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.dsr) === sim.dsr));
    document.querySelectorAll("#pf-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.pf === sim.pfStance));
    document.querySelectorAll("#preset-buttons .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.preset === sim.preset));

    const rules = currentRulesFromSim();
    const avgRef = roundQ(rules.reduce((a, r) => a + r.rate, 0) / rules.length);
    el("v-rule-ref").textContent = `${avgRef.toFixed(2)}%`;
    const pct = (v) => clamp(((v - 0.5) / 7.0) * 100, 0, 100);
    el("marker-ref").style.left = `${pct(avgRef)}%`;
    el("marker-rate").style.left = `${pct(sim.rate)}%`;

    el("mini-rules-grid").innerHTML = rules.map((r) => `
      <div class="mini-rule" title="${esc(r.name)}">
        <span>${esc(r.short)}</span>
        <strong>${r.rate.toFixed(2)}%</strong>
      </div>
    `).join("");

    const diff = sim.rate - avgRef;
    const statusBadge = el("rule-status-badge");
    if (Math.abs(diff) <= 0.35) {
      statusBadge.textContent = "적정 구간";
      statusBadge.className = "badge good";
      el("rule-note").textContent = "현재 기준금리가 4대 정책 준칙 평균과 잘 맞습니다.";
    } else if (diff > 0.35) {
      statusBadge.textContent = "긴축 우위";
      statusBadge.className = "badge warn";
      el("rule-note").textContent = `준칙 평균 대비 +${diff.toFixed(2)}%p 높습니다 (물가·환율 방어 우위, 성장 둔화 유의).`;
    } else {
      statusBadge.textContent = "완화 우위";
      statusBadge.className = "badge bad";
      el("rule-note").textContent = `준칙 평균 대비 ${diff.toFixed(2)}%p 낮습니다 (내수 지지 우위, 환율·부채 자극 유의).`;
    }

    const gNom = nominalGrowthFromSim();
    const rg = round2(sim.ktbYield - gNom);
    el("domar-mini").innerHTML = `
      <div class="domar-chip"><span>명목 g (g+π)</span><strong>${gNom.toFixed(2)}%</strong></div>
      <div class="domar-chip"><span>r − g</span><strong style="color:${rg > 0 ? "var(--bad)" : "var(--good)"}">${rg >= 0 ? "+" : ""}${rg.toFixed(2)}%p</strong></div>
      <div class="domar-chip"><span>국가채무</span><strong>${sim.govDebt.toFixed(1)}%</strong></div>
    `;

    el("cast-bars").innerHTML = Object.entries(CAST).map(([id, c]) => {
      const v = Math.round(clamp(sim.rel[id], 0, 100));
      const cls = v >= 65 ? "good" : v < 40 ? "bad" : "warn";
      return `
        <div class="cast-row">
          <span class="cast-name">${esc(c.short)}</span>
          <div class="bar-track"><div class="bar-fill ${cls}" style="width:${v}%"></div></div>
          <span class="cast-val">${v}</span>
        </div>
      `;
    }).join("");

    el("best-score-text").textContent = store.bestScore !== null ? `최고 기록: ${Math.round(store.bestScore)}점` : "최고 기록: -";
  }

  function renderEvent() {
    if (sim.finished && sim.ending) {
      el("vn-active-view").hidden = true;
      el("vn-ending-view").hidden = false;
      el("ending-tier").textContent = sim.ending.tier;
      el("ending-title").textContent = sim.ending.title;
      el("ending-desc").textContent = sim.ending.desc;
      el("ending-stats").innerHTML = [
        { k: "최종 점수", v: `${Math.round(sim.score)}점` },
        { k: "CPI 물가", v: `${sim.cpi.toFixed(2)}%` },
        { k: "원/달러", v: `${Math.round(sim.fx).toLocaleString("ko-KR")}원` },
        { k: "가계부채", v: `${sim.hhDebt.toFixed(1)}%` },
        { k: "국가채무", v: `${sim.govDebt.toFixed(1)}%` },
        { k: "신뢰도", v: `${Math.round(sim.cred)}` }
      ].map((x) => `<div class="ending-stat"><span>${esc(x.k)}</span><strong>${esc(x.v)}</strong></div>`).join("");
      return;
    }

    el("vn-active-view").hidden = false;
    el("vn-ending-view").hidden = true;

    const ev = sim.deck[sim.quarter - 1] || EVENTS[0];
    const sp = CAST[ev.speaker] || CAST.bokHawk;
    const modeTag = sim.preset === "historical" ? " · 가상 경로" : "";

    el("event-tag").textContent = ev.tag;
    el("event-quarter-label").textContent = `${simQuarterLabel(sim.quarter)} · 임기 ${sim.quarter}분기${modeTag}`;
    el("vn-portrait").innerHTML = portraitSvg(ev.speaker);
    el("vn-speaker-name").textContent = sp.name;
    el("vn-speaker-role").textContent = sp.role;
    el("vn-headline").textContent = ev.headline;
    el("vn-dialogue").textContent = ev.dialogue;

    el("vn-choices").innerHTML = ev.choices.map((ch, idx) => `
      <button type="button" class="choice-btn" data-choice-idx="${idx}">
        <span class="choice-title">${esc(ch.label)}</span>
        <span class="choice-meta">${esc(ch.hint)}</span>
      </button>
    `).join("");

    const fb = el("vn-feedback");
    if (sim.lastFeedback) {
      fb.hidden = false;
      fb.innerHTML = sim.lastFeedback;
    } else {
      fb.hidden = true;
    }
  }

  function stepQuarter(choiceIdx) {
    if (sim.finished) return;
    const ev = sim.deck[sim.quarter - 1] || EVENTS[0];
    const choice = ev.choices[choiceIdx];
    if (!choice) return;

    const rules = currentRulesFromSim();
    const ruleAvg = rules.reduce((a, r) => a + r.rate, 0) / rules.length;
    const rateGap = sim.rate - ruleAvg;
    const toneBias = sim.tone === "hawk" ? 0.35 : sim.tone === "dove" ? -0.35 : 0;
    const effTight = rateGap + toneBias;

    // Realistic KR-US spread FX pressure
    const spreadGap = sim.fedEffr - sim.rate; // positive = US rate higher -> KRW depreciation pressure
    let dCpi = -0.18 * effTight + 0.08 * (sim.cpiE - 2.0) * -0.4;
    let dCpiE = -0.16 * effTight - 0.12 * (sim.cpiE - sim.cpi);
    let dGdp = -0.16 * effTight;
    let dUnemp = 0.08 * effTight;
    let dFx = -20 * effTight + Math.max(0, spreadGap - 0.75) * 9;
    let dHh = -0.45 * effTight;
    let dHhG = -0.35 * effTight;
    let dPf = 1.6 * Math.max(0, sim.rate - 3.5) - 0.6 * Math.max(0, 3.0 - sim.rate);
    let dCred = Math.abs(effTight) <= 0.6 ? 2.5 : -1.5;

    if (sim.fxStance === "verbal") dFx -= 10;
    if (sim.fxStance === "smooth") { dFx -= 22; dCred += 1.0; }

    if (sim.fiscal === "tight") {
      sim.fiscalBal = clamp(sim.fiscalBal + 0.35, -6.0, 2.5);
      dGdp -= 0.18; dCpi -= 0.08;
      sim.ktbYield = clamp(sim.ktbYield - 0.08, 1.5, 7.5);
      dCred += 1.5;
    } else if (sim.fiscal === "expand") {
      sim.fiscalBal = clamp(sim.fiscalBal - 0.65, -6.5, 2.5);
      dGdp += 0.3; dCpi += 0.16; dFx += 8;
      sim.ktbYield = clamp(sim.ktbYield + 0.16, 1.5, 7.5);
      dCred -= 1.2;
    } else {
      sim.fiscalBal = clamp(sim.fiscalBal + (sim.gdp - 2.0) * 0.15, -6.0, 2.5);
    }

    if (sim.dsr === 3) {
      dHh -= 0.9; dHhG -= 0.7; dPf -= 2.2; dGdp -= 0.1;
      sim.rel.fsc += 2; sim.rel.household -= 2;
    } else if (sim.dsr === 1) {
      dHh += 1.0; dHhG += 0.8; dPf += 1.8; dGdp += 0.12;
      sim.rel.fsc -= 2; sim.rel.household += 2;
    }

    if (sim.pfStance === "tight") { dPf -= 3.5; dCred += 1.2; }
    else if (sim.pfStance === "ease") { dPf += 3.0; dCred -= 1.2; }

    const ef = choice.effect || {};
    dCpi += ef.dcpi || 0; dCpiE += ef.dcpiE || 0; dGdp += ef.dgdp || 0;
    dUnemp += ef.dunemp || 0; dFx += ef.dfx || 0; dHh += ef.dhh || 0;
    dHhG += ef.dhhg || 0; dPf += ef.dpf || 0; dCred += ef.cred || 0;
    sim.govDebt = clamp(sim.govDebt + (ef.ddebt || 0), 35, 95);
    sim.fiscalBal = clamp(sim.fiscalBal + (ef.dfbal || 0), -7.0, 3.0);
    sim.ktbYield = clamp(sim.ktbYield + (ef.dyield || 0) + (sim.rate - sim.ktbYield) * 0.25, 1.5, 7.8);

    if (ef.rel) {
      Object.entries(ef.rel).forEach(([k, v]) => {
        if (k in sim.rel) sim.rel[k] = clamp(sim.rel[k] + v, 0, 100);
      });
    }

    sim.cpi = clamp(round2(sim.cpi + dCpi), 0.2, 8.0);
    sim.cpiE = clamp(round2(sim.cpiE + dCpiE), 0.5, 7.5);
    sim.gdp = clamp(round2(sim.gdp + dGdp + (sim.gPot - sim.gdp) * 0.08), -1.5, 5.0);
    sim.unemp = clamp(round2(sim.unemp + dUnemp), 2.0, 7.5);
    sim.fx = clamp(round1(sim.fx + dFx), 1120, 1650);
    sim.hhDebt = clamp(round1(sim.hhDebt + dHh), 75, 120);
    sim.hhGrowth = clamp(round1(sim.hhGrowth + dHhG), -2.0, 12.0);
    sim.pfRisk = clamp(round1(sim.pfRisk + dPf), 10, 100);
    sim.cred = clamp(round1(sim.cred + dCred), 5, 100);

    const gNom = nominalGrowthFromSim();
    const rgQuarter = (sim.ktbYield - gNom) / 100 / 4;
    const pbQuarter = -sim.fiscalBal / 4;
    sim.govDebt = clamp(round2(sim.govDebt + rgQuarter * sim.govDebt + pbQuarter), 35, 95);

    const qScore =
      Math.max(0, 12 - Math.abs(sim.cpi - 2.0) * 6) +
      Math.max(0, 10 - Math.abs(sim.fx - 1340) / 18) +
      Math.max(0, 10 - Math.max(0, sim.pfRisk - 45) * 0.25) +
      Math.max(0, 10 - Math.max(0, sim.hhDebt - 94) * 1.1) +
      sim.cred * 0.12;
    sim.score += qScore;

    const noteTxt = el("fiscal-note").value.trim();
    const fiscalLabel = sim.fiscal === "tight" ? "긴축" : sim.fiscal === "expand" ? "확장/추경" : "중립";
    const fxLabel = sim.fxStance === "verbal" ? "구두개입" : sim.fxStance === "smooth" ? "시장안정" : "무개입";
    const pfLabel = sim.pfStance === "tight" ? "강화" : sim.pfStance === "ease" ? "완화" : "관리";
    const toneLabel = sim.tone === "hawk" ? "매파" : sim.tone === "dove" ? "비둘기" : "중립";

    sim.logs.unshift({
      q: `${simQuarterLabel(sim.quarter)} (${sim.quarter}Q)`,
      bok: `${sim.rate.toFixed(2)}% / ${toneLabel} / ${fxLabel}`,
      mf: `${fiscalLabel} · DSR ${sim.dsr}단 · PF ${pfLabel}${noteTxt ? ` (${noteTxt})` : ""}`,
      choice: `${CAST[ev.speaker].short}: ${choice.label.slice(0, 22)}`,
      cpi: `${sim.cpi.toFixed(2)}%`,
      fx: `${Math.round(sim.fx)}`,
      debt: `${sim.govDebt.toFixed(1)}%`,
      cred: `${Math.round(sim.cred)}`
    });

    sim.history.push({ q: sim.quarter, rate: sim.rate, cpi: sim.cpi, fx: sim.fx, debt: sim.govDebt, cred: sim.cred });
    sim.lastFeedback = `<strong>${esc(ev.tag)} 결과:</strong> ${esc(choice.reply)}`;
    sim.fiscalNote = "";

    const earlyFail = sim.pfRisk >= 90 || sim.hhDebt >= 110 || sim.cred <= 12;
    if (sim.quarter >= MAX_QUARTERS || earlyFail) {
      sim.finished = true;
      sim.ending = ENDINGS.find((e) => e.check(sim)) || ENDINGS[ENDINGS.length - 1];
      store.runs += 1;
      store.unlocked[sim.ending.id] = (store.unlocked[sim.ending.id] || 0) + 1;
      if (store.bestScore === null || sim.score > store.bestScore) store.bestScore = Math.round(sim.score);
      saveStore(store);
    } else {
      sim.quarter += 1;
    }
    renderAll();
  }

  function renderLog() {
    el("log-count").textContent = `${sim.logs.length}건`;
    if (!sim.logs.length) {
      el("log-tbody").innerHTML = `<tr><td colspan="8" class="muted">아직 진행된 분기가 없습니다. 오른쪽 브리핑 카드에서 선택지를 골라 시작하세요.</td></tr>`;
      return;
    }
    el("log-tbody").innerHTML = sim.logs.map((r) => `
      <tr>
        <td>${esc(r.q)}</td>
        <td>${esc(r.bok)}</td>
        <td class="wrap">${esc(r.mf)}</td>
        <td class="wrap">${esc(r.choice)}</td>
        <td class="num">${esc(r.cpi)}</td>
        <td class="num">${esc(r.fx)}</td>
        <td class="num">${esc(r.debt)}</td>
        <td class="num">${esc(r.cred)}</td>
      </tr>
    `).join("");
  }

  function renderMacroChart() {
    const W = 560, H = 200, P = { l: 34, r: 14, t: 14, b: 26 };
    const pw = W - P.l - P.r, ph = H - P.t - P.b;
    const pts = sim.history;
    const xOf = (q) => P.l + (q / MAX_QUARTERS) * pw;
    const yOf = (v) => P.t + ph - (clamp(v, 0, 10) / 10) * ph;

    const poly = (fn, color) => {
      if (pts.length < 2) {
        const p = pts[0];
        return `<circle cx="${xOf(p.q).toFixed(1)}" cy="${yOf(fn(p)).toFixed(1)}" r="3.5" fill="${color}"/>`;
      }
      const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.q).toFixed(1)},${yOf(fn(p)).toFixed(1)}`).join(" ");
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    };

    const gridY = [0, 2, 4, 6, 8, 10].map((v) => `
      <line x1="${P.l}" y1="${yOf(v).toFixed(1)}" x2="${W - P.r}" y2="${yOf(v).toFixed(1)}" stroke="var(--border)" stroke-width="1"/>
      <text x="${P.l - 6}" y="${(yOf(v) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-soft)">${v}</text>
    `).join("");

    const gridX = [0, 4, 8, 12, 16].map((q) => `
      <text x="${xOf(q).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--text-soft)">${q}Q</text>
    `).join("");

    el("macro-chart").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="거시 지표 추이 차트">
        ${gridY}${gridX}
        <line x1="${P.l}" y1="${yOf(2.0).toFixed(1)}" x2="${W - P.r}" y2="${yOf(2.0).toFixed(1)}" stroke="#dc2626" stroke-width="1.1" stroke-dasharray="4 3" opacity="0.7"/>
        ${poly((p) => p.rate, "#1d4ed8")}
        ${poly((p) => p.cpi, "#dc2626")}
        ${poly((p) => (p.fx - 1000) / 100, "#d97706")}
        ${poly((p) => p.debt / 10, "#0f766e")}
        ${poly((p) => p.cred / 10, "#16a34a")}
      </svg>
    `;
  }

  // --- Tab 2: Policy Rules ---
  function renderRulesTab() {
    const inp = {
      pi: Number(el("r-pi").value), yGap: Number(el("r-gap").value),
      fxGap: Number(el("r-fx").value), hdGrowth: Number(el("r-hd").value),
      rStar: Number(el("r-rstar").value), prevRate: Number(el("r-prev").value),
      rho: Number(el("r-rho").value)
    };
    el("rv-pi").textContent = `${inp.pi.toFixed(2)}%`;
    el("rv-gap").textContent = `${inp.yGap >= 0 ? "+" : ""}${inp.yGap.toFixed(2)}%p`;
    el("rv-fx").textContent = `${inp.fxGap >= 0 ? "+" : ""}${inp.fxGap.toFixed(1)}%`;
    el("rv-hd").textContent = `${inp.hdGrowth.toFixed(1)}%`;
    el("rv-rstar").textContent = `${inp.rStar.toFixed(2)}%`;
    el("rv-prev").textContent = `${inp.prevRate.toFixed(2)}%`;
    el("rv-rho").textContent = inp.rho.toFixed(2);

    const rules = computeRules(inp);
    const W = 680, H = 220, P = { l: 42, r: 20, t: 22, b: 36 };
    const pw = W - P.l - P.r, ph = H - P.t - P.b;
    const yOf = (v) => P.t + ph - (clamp(v, 0, 8.0) / 8.0) * ph;
    const colors = ["#1d4ed8", "#d97706", "#0f766e", "#0369a1"];

    const bars = rules.map((r, i) => {
      const slot = pw / rules.length;
      const bw = Math.min(82, slot * 0.56);
      const x = P.l + slot * i + (slot - bw) / 2;
      const y = yOf(r.rate);
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(P.t + ph - y).toFixed(1)}" rx="6" fill="${colors[i]}" opacity="0.88"/>
        <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text)">${r.rate.toFixed(2)}%</text>
        <text x="${(x + bw / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--text-muted)">${esc(r.short)}</text>
      `;
    }).join("");

    const curY = yOf(sim.rate).toFixed(1);
    el("rules-chart").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="한국형 정책 준칙 비교 막대 차트">
        ${[0, 2, 4, 6, 8].map((v) => `
          <line x1="${P.l}" y1="${yOf(v).toFixed(1)}" x2="${W - P.r}" y2="${yOf(v).toFixed(1)}" stroke="var(--border)" stroke-width="1"/>
          <text x="${P.l - 6}" y="${(yOf(v) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-soft)">${v}%</text>
        `).join("")}
        ${bars}
        <line x1="${P.l}" y1="${curY}" x2="${W - P.r}" y2="${curY}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="5 3"/>
        <text x="${W - P.r}" y="${(Number(curY) - 5).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="#dc2626">현재 결정 ${sim.rate.toFixed(2)}%</text>
      </svg>
    `;

    el("rules-tbody").innerHTML = rules.map((r) => {
      const gap = sim.rate - r.rate;
      return `
        <tr>
          <td><strong>${esc(r.name)}</strong></td>
          <td class="mono">${esc(r.formula)}</td>
          <td class="num"><strong>${r.rate.toFixed(2)}%</strong></td>
          <td class="num" style="color:${Math.abs(gap) <= 0.35 ? "var(--good)" : "var(--warn)"}">${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%p</td>
          <td class="wrap">${esc(r.note)}</td>
        </tr>
      `;
    }).join("");
  }

  function syncRulesFromSim() {
    el("r-pi").value = String(clamp(sim.cpi, -0.5, 7.5));
    el("r-gap").value = String(clamp(round1(sim.gdp - sim.gPot), -3.0, 3.0));
    el("r-fx").value = String(clamp(round1(((sim.fx - sim.fxBase) / sim.fxBase) * 100), -10, 20));
    el("r-hd").value = String(clamp(sim.hhGrowth, -2.0, 12.0));
    el("r-rstar").value = String(clamp(sim.rStar, -0.5, 2.5));
    el("r-prev").value = String(clamp(sim.rate, 0.5, 7.5));
    renderRulesTab();
  }

  function syncRulesFromLive() {
    if (!liveSnap?.metrics) return showToast("실시간 API 데이터를 먼저 기다려주세요.");
    const m = liveSnap.metrics;
    el("r-pi").value = String(clamp(m.cpi ?? 2.5, -0.5, 7.5));
    el("r-gap").value = String(clamp(round1((m.gdp ?? 2.0) - 2.0), -3.0, 3.0));
    el("r-fx").value = String(clamp(round1((((m.usdkrw ?? 1320) - 1320) / 1320) * 100), -10, 20));
    el("r-hd").value = String(clamp(m.hhGrowth ?? 3.2, -2.0, 12.0));
    el("r-prev").value = String(clamp(m.bokRate ?? 3.25, 0.5, 7.5));
    renderRulesTab();
    showToast("실시간 BIS·ECB·IMF 현실 지표를 정책 준칙에 반영했습니다.");
  }

  // --- Tab 3: Domar Dynamics & Live Telemetry ---
  function renderDomarTab() {
    const d0 = Number(el("f-d0").value);
    const r = Number(el("f-r").value);
    const g = Number(el("f-g").value);
    const pb = Number(el("f-pb").value);

    el("fv-d0").textContent = `${d0.toFixed(1)}%`;
    el("fv-r").textContent = `${r.toFixed(2)}%`;
    el("fv-g").textContent = `${g.toFixed(2)}%`;
    el("fv-pb").textContent = `${pb >= 0 ? "+" : ""}${pb.toFixed(1)}%`;

    const rg = r - g;
    const pbStar = ((r - g) / (100 + g)) * d0;
    const series = [d0];
    let cur = d0;
    for (let t = 1; t <= 5; t += 1) {
      cur = cur + ((r - g) / (100 + g)) * cur - pb;
      series.push(round2(cur));
    }
    const endD = series[series.length - 1];

    el("domar-summary").innerHTML = `
      <div class="domar-chip"><span>r − g 격차</span><strong style="color:${rg > 0 ? "var(--bad)" : "var(--good)"}">${rg >= 0 ? "+" : ""}${rg.toFixed(2)}%p</strong></div>
      <div class="domar-chip"><span>안정화 pb*</span><strong>${pbStar >= 0 ? "+" : ""}${pbStar.toFixed(2)}% GDP</strong></div>
      <div class="domar-chip"><span>5년 후 채무비율</span><strong style="color:${endD > d0 ? "var(--warn)" : "var(--good)"}">${endD.toFixed(1)}%</strong></div>
    `;

    const W = 520, H = 185, P = { l: 42, r: 16, t: 18, b: 28 };
    const pw = W - P.l - P.r, ph = H - P.t - P.b;
    const minV = Math.floor((Math.min(...series) - 3) / 5) * 5;
    const maxV = Math.ceil((Math.max(...series) + 3) / 5) * 5;
    const span = Math.max(5, maxV - minV);
    const xOf = (i) => P.l + (i / 5) * pw;
    const yOf = (v) => P.t + ph - ((v - minV) / span) * ph;

    const dPath = series.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    const dots = series.map((v, i) => `
      <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.8" fill="var(--accent)"/>
      <text x="${xOf(i).toFixed(1)}" y="${(yOf(v) - 8).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text)">${v.toFixed(1)}%</text>
      <text x="${xOf(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--text-soft)">${i === 0 ? "현재" : `+${i}년`}</text>
    `).join("");

    el("domar-chart").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Domar 5년 국가채무 투영 차트">
        <line x1="${P.l}" y1="${yOf(minV)}" x2="${W - P.r}" y2="${yOf(minV)}" stroke="var(--border)"/>
        <line x1="${P.l}" y1="${yOf(maxV)}" x2="${W - P.r}" y2="${yOf(maxV)}" stroke="var(--border)"/>
        <path d="${dPath}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round"/>
        ${dots}
      </svg>
    `;
  }

  function syncFiscalFromSim() {
    el("f-d0").value = String(clamp(sim.govDebt, 30, 120));
    el("f-r").value = String(clamp(sim.ktbYield, 1.0, 7.5));
    el("f-g").value = String(clamp(nominalGrowthFromSim(), -1.0, 9.0));
    el("f-pb").value = String(clamp(sim.fiscalBal, -6.0, 4.0));
    renderDomarTab();
  }

  function syncFiscalFromLive() {
    if (!liveSnap?.metrics) return showToast("실시간 IMF 데이터를 먼저 기다려주세요.");
    const m = liveSnap.metrics;
    el("f-d0").value = String(clamp(m.govDebt ?? 47.3, 30, 120));
    el("f-r").value = String(clamp(m.ktb10y ?? 3.4, 1.0, 7.5));
    el("f-g").value = String(clamp(round2((m.gdp ?? 2.5) + (m.cpi ?? 2.5)), -1.0, 9.0));
    el("f-pb").value = String(clamp(m.primaryBal ?? m.fiscalBal ?? -1.0, -6.0, 4.0));
    renderDomarTab();
    showToast("실시간 IMF 한국 국가채무·기초재정수지를 반영했습니다.");
  }

  function renderTelemetryTab(snap) {
    const m = snap.metrics || {};
    const fxSeries = snap.series?.usdkrw || [];
    const cbList = snap.series?.centralBanks || [];

    // FX Sparkline
    el("fx-spark-val").textContent = m.usdkrw ? `${m.usdkrw.toLocaleString("ko-KR")}원` : "—";
    if (fxSeries.length >= 2) {
      const W = 280, H = 96, P = 10;
      const vals = fxSeries.map((x) => x.value);
      const lo = Math.min(...vals) - 2, hi = Math.max(...vals) + 2;
      const xOf = (i) => P + (i / (fxSeries.length - 1)) * (W - 2 * P);
      const yOf = (v) => P + (H - 2 * P) - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
      const d = fxSeries.map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt.value).toFixed(1)}`).join(" ");
      el("fx-spark-chart").innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
          <path d="${d}" fill="none" stroke="#d97706" stroke-width="2.2" stroke-linejoin="round"/>
          <circle cx="${xOf(fxSeries.length - 1).toFixed(1)}" cy="${yOf(vals[vals.length - 1]).toFixed(1)}" r="3.5" fill="#d97706"/>
          <text x="${P}" y="${H - 2}" font-size="9.5" fill="var(--text-soft)">${esc(fxSeries[0].period)}</text>
          <text x="${W - P}" y="${H - 2}" text-anchor="end" font-size="9.5" fill="var(--text-soft)">${esc(fxSeries[fxSeries.length - 1].period)}</text>
        </svg>
      `;
    }

    // Central Bank Bar Chart
    const spread = m.krUsSpreadBp ?? 0;
    el("cb-bar-val").textContent = `한·미 ${spread >= 0 ? "+" : ""}${spread}bp`;
    if (cbList.length) {
      const W = 280, H = 96, P = { l: 10, r: 10, t: 18, b: 18 };
      const maxR = Math.max(5.5, ...cbList.map((c) => c.value + 0.5));
      const slot = (W - P.l - P.r) / cbList.length;
      const bars = cbList.map((c, i) => {
        const bw = slot * 0.58;
        const x = P.l + i * slot + (slot - bw) / 2;
        const bh = (c.value / maxR) * (H - P.t - P.b);
        const y = H - P.b - bh;
        const fill = c.area === "KR" ? "#1d4ed8" : c.area === "US" ? "#dc2626" : "#64748b";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}"/>
          <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--text)">${c.value.toFixed(2)}%</text>
          <text x="${(x + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">${esc(c.area)}</text>
        `;
      }).join("");
      el("cb-bar-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
    }

    // Telemetry Table
    const rows = [
      { name: "BIS · 한국은행 기준금리", val: `${m.bokRate?.toFixed(2) ?? "-"}%`, period: m.bokPeriod, pKey: "bis" },
      { name: "NY Fed · 미국 실효연방기금금리 (EFFR)", val: `${m.fedEffr?.toFixed(2) ?? "-"}%`, period: m.fedPeriod, pKey: "nyfed" },
      { name: "ECB · 원/달러 크로스 환율", val: `${m.usdkrw?.toLocaleString("ko-KR") ?? "-"}원`, period: m.usdkrwPeriod, pKey: "ecb_fx" },
      { name: "US Treasury · 미국채 10년물", val: `${m.us10y?.toFixed(2) ?? "-"}%`, period: m.us10yPeriod, pKey: "us10y" },
      { name: "IMF WEO · 한국 실질 GDP 성장률", val: `${m.gdp?.toFixed(2) ?? "-"}%`, period: m.gdpPeriod, pKey: "imf_gdp" },
      { name: "IMF WEO · 한국 CPI 물가상승률", val: `${m.cpi?.toFixed(2) ?? "-"}%`, period: m.cpiPeriod, pKey: "imf_cpi" },
      { name: "IMF WEO · 한국 국가채무비율 (GDP)", val: `${m.govDebt?.toFixed(1) ?? "-"}%`, period: m.govDebtPeriod, pKey: "imf_debt" },
      { name: "IMF FM · 한국 기초재정수지 (GDP)", val: `${m.primaryBal?.toFixed(2) ?? "-"}%`, period: m.primaryBalPeriod, pKey: "imf_pbal" },
      { name: "World Bank · 한국 외환보유액", val: `$${m.fxReservesBn?.toFixed(1) ?? "-"}B`, period: m.fxReservesPeriod, pKey: "wb_reserves" }
    ];

    const prov = snap.providers || {};
    el("telemetry-tbody").innerHTML = rows.map((r) => {
      const p = prov[r.pKey] || {};
      const ok = p.status === "ok";
      return `
        <tr>
          <td>${esc(r.name)}</td>
          <td class="num"><strong>${esc(r.val)}</strong></td>
          <td class="mono-sm">${esc(r.period || "-")}</td>
          <td><span class="badge ${ok ? "good" : "warn"}">${ok ? `OK ${p.ms ?? 0}ms` : esc(p.status || "대기")}</span></td>
        </tr>
      `;
    }).join("");
  }

  // --- BYOK Real-time Proxy ---
  async function runByokQuery() {
    const provider = el("byok-provider").value;
    const apiKey = el("byok-key").value.trim();
    const code = el("byok-code").value.trim();
    const item = el("byok-item").value.trim();
    const out = el("byok-result");
    const badge = el("byok-status-badge");

    if (!apiKey) {
      showToast("API 인증키를 먼저 입력하세요.");
      return;
    }

    badge.textContent = "조회 중…";
    badge.className = "badge warn";
    out.innerHTML = `<span class="muted">로컬 백엔드 프록시(/api/byok/${esc(provider)})로 기관 API를 호출하고 있습니다…</span>`;

    const endpoint = `/api/byok/${provider}`;
    let payload = {};
    if (provider === "ecos") {
      payload = { table: code || "722Y001", cycle: "M", items: item || "0101000", start: "202401", end: new Date().toISOString().slice(0, 7).replace("-", "") };
    } else if (provider === "openfiscal") {
      payload = { service: code || "ExpendituresSettlement", year: item || String(new Date().getFullYear() - 1), pSize: 10 };
    } else {
      payload = { series: code || "DEXKOUS" };
    }

    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);

      lastByokPayload = data;
      badge.textContent = `연동 성공 (${data.count ?? (data.rows || []).length}건)`;
      badge.className = "badge good";
      const rows = data.rows || [];
      const latest = rows[rows.length - 1];
      el("btn-inject-byok").disabled = !(latest && typeof latest.value === "number");

      out.innerHTML = `
        <strong>${esc(provider.toUpperCase())} 실시간 조회 성공 (${rows.length}건)</strong>
        ${latest ? `<p class="mt-8 mb-0">최신 관측치: <code>${esc(latest.period || latest.FSCL_YY || "-")}</code> → <strong>${esc(latest.value ?? JSON.stringify(latest).slice(0, 120))}</strong> ${esc(latest.unit || "")}</p>` : ""}
        <pre class="mono-sm mt-8" style="white-space:pre-wrap;margin:8px 0 0;">${esc(JSON.stringify(rows.slice(-4), null, 2))}</pre>
      `;
      showToast(`${provider.toUpperCase()} 실시간 데이터를 불러왔습니다.`);
    } catch (err) {
      badge.textContent = "조회 오류";
      badge.className = "badge bad";
      el("btn-inject-byok").disabled = true;
      out.innerHTML = `<strong style="color:var(--bad)">조회 실패:</strong> ${esc(err.message)}`;
    }
  }

  function injectByokToSim() {
    const rows = lastByokPayload?.rows || [];
    const latest = rows[rows.length - 1];
    if (!latest || typeof latest.value !== "number") return;
    const v = latest.value;
    if (lastByokTargetMetric === "bokRate") sim.rate = clamp(roundQ(v), 0.5, 7.5);
    else if (lastByokTargetMetric === "ktb10y") sim.ktbYield = clamp(round2(v), 1.5, 7.5);
    else if (lastByokTargetMetric === "usdkrw") sim.fx = clamp(round1(v), 1120, 1650);
    else if (lastByokTargetMetric === "cpi") sim.cpi = clamp(round2(v), 0.2, 8.0);
    else sim.rate = clamp(roundQ(v), 0.5, 7.5);
    syncRulesFromSim();
    syncFiscalFromSim();
    renderAll();
    showToast(`BYOK 최신값(${v})을 시뮬레이션에 반영했습니다.`);
  }

  // --- Source Catalog ---
  async function loadCatalog() {
    try {
      let resp = await fetch("/api/catalog");
      if (!resp.ok) resp = await fetch("./data/catalog.json");
      const data = await resp.json();
      catalogCache = data.sources || [];
      renderCatalog("");
    } catch {
      el("catalog-tbody").innerHTML = `<tr><td colspan="5" class="muted">카탈로그를 불러오지 못했습니다.</td></tr>`;
    }
  }

  function renderCatalog(query) {
    const q = query.trim().toLowerCase();
    const list = q
      ? catalogCache.filter((s) => JSON.stringify(s).toLowerCase().includes(q))
      : catalogCache;
    const sliced = list.slice(0, 60);
    el("catalog-tbody").innerHTML = sliced.map((s) => {
      const auth = s.auth || "none";
      const link = s.docs || s.url || "";
      return `
      <tr>
        <td class="mono-sm">${esc(s.id || "-")}</td>
        <td class="wrap"><strong>${esc(s.id || "-")}</strong> <span class="muted small-note">(${esc(s.area || "-")})</span><br/><span class="muted small-note">${esc(s.note || s.description || "")}</span></td>
        <td>${esc(s.category || "-")}</td>
        <td><span class="badge ${auth === "none" ? "good" : "warn"}">${esc(auth)}</span></td>
        <td>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">공식 문서 ↗</a>` : "-"}</td>
      </tr>
    `;
    }).join("") || `<tr><td colspan="5" class="muted">검색 결과가 없습니다.</td></tr>`;
  }

  // --- Archive & Theme ---
  function openArchive() {
    const unlockedCount = Object.keys(store.unlocked).length;
    el("archive-summary").textContent = `누적 완주 ${store.runs}회 · 해금 엔딩 ${unlockedCount} / ${ENDINGS.length}종 · 최고 점수 ${store.bestScore ?? "-"}`;
    el("archive-grid").innerHTML = ENDINGS.map((e) => {
      const n = store.unlocked[e.id] || 0;
      return `
        <div class="archive-item ${n > 0 ? "unlocked" : ""}">
          <h3>${n > 0 ? esc(e.title) : "??? (미해금)"} ${n > 0 ? `<span class="badge good">${n}회</span>` : ""}</h3>
          <p>${n > 0 ? esc(e.desc) : "조건을 달성하면 엔딩이 해금됩니다."}</p>
        </div>
      `;
    }).join("");
    el("archive-modal").hidden = false;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    el("theme-btn").textContent = theme === "dark" ? "라이트" : "다크";
    try { window.localStorage.setItem("kr-policy-live-theme", theme); } catch {}
  }

  function renderAll() {
    renderKPIs();
    renderControls();
    renderEvent();
    renderLog();
    renderMacroChart();
    renderRulesTab();
    renderDomarTab();
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".panel").forEach((p) => { p.hidden = p.id !== `panel-${target}`; });
      });
    });

    // Live Controls
    el("btn-refresh-live").addEventListener("click", () => fetchLiveNow(true));
    el("sync-interval").addEventListener("change", resetPollTimer);
    el("btn-apply-live-sim").addEventListener("click", () => {
      clearHistoricalSelection();
      sim = newState("live");
      syncRulesFromSim();
      syncFiscalFromSim();
      renderAll();
      showToast("최신 실시간 API 지표로 시뮬레이션을 초기화했습니다.");
    });

    // Theme & Reset
    el("theme-btn").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    // Historical Time Machine helpers
    function clearHistoricalSelection() {
      const token = historicalSelection.clear();
      for (const id of ["h-rate", "h-fed", "h-fx", "h-cpi", "h-gdp", "h-debt", "h-hh", "h-pf"]) {
        el(id).value = "";
      }
      el("hist-active-badge").textContent = "수동 가정 / 데이터 미조회";
      el("hist-active-badge").className = "badge warn";
      el("hist-source-meta").textContent = "선택 시점의 데이터를 조회하거나 값을 직접 입력하세요. 비어 있는 입력은 교육용 기본 가정으로 처리됩니다.";
      el("btn-fetch-hist").disabled = false;
      el("btn-fetch-hist").textContent = "실제 데이터 불러오기";
      return token;
    }
    async function fetchHistoricalPoint(year, quarter) {
      const token = clearHistoricalSelection();
      const btn = el("btn-fetch-hist");
      const meta = el("hist-source-meta");
      btn.disabled = true;
      btn.textContent = "불러오는 중…";
      meta.textContent = `${year}년 Q${quarter} 공식 과거 데이터(BIS · ECB · IMF)를 불러오는 중입니다…`;
      try {
        let data;
        let mode = "서버 조회";
        let resp;
        try {
          resp = await fetch(`/api/historical?year=${year}&quarter=${quarter}`, { cache: "no-store" });
        } catch { /* network unavailable; try exact static checkpoint */ }
        if (resp?.ok) {
          data = HistoricalData.requireExactPoint(await resp.json(), year, quarter);
        } else {
          const sResp = await fetch("./data/historical-presets.json", { cache: "no-store" });
          if (!sResp.ok) throw new Error(`정적 스냅샷 HTTP ${sResp.status}`);
          data = HistoricalData.selectSnapshot(await sResp.json(), year, quarter);
          mode = "정적 스냅샷";
        }
        if (!historicalSelection.accept(token, data, year, quarter)) return;
        const m = data.metrics || {};
        el("h-rate").value = String(clamp(roundQ(m.bokRate ?? 3.0), 0.5, 7.5));
        el("h-fed").value = String(clamp(round2(m.fedEffr ?? 2.0), 0, 8.0));
        el("h-fx").value = String(Math.round(m.usdkrw ?? 1200));
        el("h-cpi").value = String(round1(m.cpi ?? 2.5));
        el("h-gdp").value = String(round1(m.gdp ?? 2.5));
        el("h-debt").value = String(round1(m.govDebt ?? 40.0));
        el("h-hh").value = String(round1(m.hhDebt ?? 85.0));
        el("h-pf").value = String(Math.round(m.pfRisk ?? 45));

        const s = data.sources || {};
        meta.innerHTML = `<strong>${esc(data.label)} ${esc(mode)} 로드:</strong> 한은 ${esc(s.bokRate)} · 미국 ${esc(s.fedEffr)} · 환율 ${esc(s.usdkrw)} · 거시 ${esc(s.macro)}. 일부 이전 관측치·연간 추정치·교육용 가정(가계부채·PF 위험·한국 국고채 추정 등)이 포함됩니다. 아래 입력값은 직접 조정할 수 있습니다.`;
        el("hist-active-badge").textContent = `${data.label} ${mode}`;
        el("hist-active-badge").className = "badge good";
        showToast(`${data.label} ${mode}을 불러왔습니다 (혼합 데이터).`);
      } catch (err) {
        if (!historicalSelection.isCurrent(token)) return;
        meta.innerHTML = `<strong style="color:var(--bad)">과거 데이터 조회 실패:</strong> ${esc(err.message)} — 이전 시점의 값은 사용하지 않습니다. 수동 가정으로 시작할 수 있습니다.`;
      } finally {
        if (historicalSelection.isCurrent(token)) {
          btn.disabled = false;
          btn.textContent = "실제 데이터 불러오기";
        }
      }
    }

    function startHistoricalSim() {
      const year = Number(el("hist-year").value) || 2008;
      const quarter = Number(el("hist-quarter").value) || 4;
      const rate = clamp(roundQ(HistoricalData.finiteInput(el("h-rate").value, 3.0)), 0.5, 7.5);
      const fedEffr = clamp(round2(HistoricalData.finiteInput(el("h-fed").value, 2.0)), 0, 8.0);
      const fx = clamp(round1(HistoricalData.finiteInput(el("h-fx").value, 1250)), 900, 1700);
      const cpi = clamp(round2(HistoricalData.finiteInput(el("h-cpi").value, 2.5)), -1.0, 8.0);
      const gdp = clamp(round2(HistoricalData.finiteInput(el("h-gdp").value, 2.0)), -5.0, 8.0);
      const govDebt = clamp(round1(HistoricalData.finiteInput(el("h-debt").value, 40.0)), 15, 110);
      const hhDebt = clamp(round1(HistoricalData.finiteInput(el("h-hh").value, 85.0)), 50, 120);
      const pfRisk = clamp(round1(HistoricalData.finiteInput(el("h-pf").value, 48)), 10, 95);

      const point = historicalSelection.get(year, quarter);
      const m = point?.metrics || {};
      sim = newState("historical", {
        startYear: year,
        startQuarter: quarter,
        rate,
        fedEffr,
        fx,
        cpi,
        gdp,
        govDebt,
        hhDebt,
        pfRisk,
        unemp: m.unemp ?? 3.3,
        fiscalBal: m.fiscalBal ?? -1.5,
        ktbYield: m.ktb10y ?? round2(Math.max(1.5, rate + 0.45)),
        hhGrowth: m.hhGrowth ?? 4.0
      });
      el("hist-active-badge").textContent = `${year} Q${quarter} 출발 · ${point ? "조회값/가정" : "수동 가정"} · 가상 시뮬 중`;
      el("hist-active-badge").className = "badge";
      syncRulesFromSim();
      syncFiscalFromSim();
      renderAll();
      showToast(`${year} Q${quarter} 시점에서 16분기 가상 시뮬레이션을 시작합니다!`);
    }

    el("hist-year").addEventListener("input", (e) => {
      el("hist-year-val").textContent = `${e.target.value}년`;
      clearHistoricalSelection();
    });
    el("hist-quarter").addEventListener("change", clearHistoricalSelection);
    el("btn-fetch-hist").addEventListener("click", () => {
      fetchHistoricalPoint(Number(el("hist-year").value), Number(el("hist-quarter").value));
    });
    document.querySelectorAll("[data-hist-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [y, q] = btn.dataset.histJump.split("-").map(Number);
        el("hist-year").value = String(y);
        el("hist-year-val").textContent = `${y}년`;
        el("hist-quarter").value = String(q);
        fetchHistoricalPoint(y, q);
      });
    });
    el("btn-start-hist-sim").addEventListener("click", startHistoricalSim);

    document.querySelectorAll("#preset-buttons .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.preset === "historical") {
          el("hist-panel").open = true;
          el("hist-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
          if (!historicalSelection.get(Number(el("hist-year").value), Number(el("hist-quarter").value))) fetchHistoricalPoint(Number(el("hist-year").value), Number(el("hist-quarter").value));
          return;
        }
        clearHistoricalSelection();
        sim = newState(btn.dataset.preset);
        syncRulesFromSim();
        syncFiscalFromSim();
        renderAll();
      });
    });

    el("btn-reset").addEventListener("click", () => {
      if (sim.preset === "historical") startHistoricalSim();
      else { sim = newState(sim.preset); renderAll(); showToast("새 임기를 시작했습니다."); }
    });
    el("btn-replay").addEventListener("click", () => {
      if (sim.preset === "historical") startHistoricalSim();
      else { sim = newState(sim.preset); renderAll(); }
    });

    // Rate & Stance Controls
    el("in-rate").addEventListener("input", (e) => {
      sim.rate = clamp(roundQ(Number(e.target.value)), 0.5, 7.5);
      renderControls(); renderRulesTab();
    });
    document.querySelectorAll("[data-rate-delta]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sim.rate = clamp(roundQ(sim.rate + Number(btn.dataset.rateDelta)), 0.5, 7.5);
        renderControls(); renderRulesTab();
      });
    });
    el("btn-snap-taylor").addEventListener("click", () => {
      const t = currentRulesFromSim()[0];
      sim.rate = clamp(roundQ(t.rate), 0.5, 7.5);
      renderControls(); renderRulesTab();
      showToast(`한국형 테일러 룰(${sim.rate.toFixed(2)}%)에 맞췄습니다.`);
    });

    document.querySelectorAll("#tone-group .seg-btn").forEach((b) => b.addEventListener("click", () => { sim.tone = b.dataset.tone; renderControls(); }));
    document.querySelectorAll("#fx-group .seg-btn").forEach((b) => b.addEventListener("click", () => { sim.fxStance = b.dataset.fx; renderControls(); }));
    document.querySelectorAll("#fiscal-group .seg-btn").forEach((b) => b.addEventListener("click", () => { sim.fiscal = b.dataset.fiscal; renderControls(); }));
    document.querySelectorAll("#dsr-group .seg-btn").forEach((b) => b.addEventListener("click", () => { sim.dsr = Number(b.dataset.dsr); renderControls(); }));
    document.querySelectorAll("#pf-group .seg-btn").forEach((b) => b.addEventListener("click", () => { sim.pfStance = b.dataset.pf; renderControls(); }));
    el("fiscal-note").addEventListener("input", (e) => { sim.fiscalNote = e.target.value; });

    el("vn-choices").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-choice-idx]");
      if (btn) stepQuarter(Number(btn.dataset.choiceIdx));
    });

    // Archive Modal
    el("btn-archive").addEventListener("click", openArchive);
    el("btn-ending-archive").addEventListener("click", openArchive);
    el("btn-close-archive").addEventListener("click", () => { el("archive-modal").hidden = true; });
    el("archive-modal").addEventListener("click", (e) => { if (e.target === el("archive-modal")) el("archive-modal").hidden = true; });
    el("btn-clear-archive").addEventListener("click", () => {
      store = { bestScore: null, unlocked: {}, runs: 0 };
      saveStore(store); openArchive(); renderControls();
      showToast("엔딩 기록을 초기화했습니다.");
    });

    // Rules & Domar Sliders
    ["r-pi", "r-gap", "r-fx", "r-hd", "r-rstar", "r-prev", "r-rho"].forEach((id) => el(id).addEventListener("input", renderRulesTab));
    el("btn-sync-rules").addEventListener("click", () => { syncRulesFromSim(); showToast("현재 시뮬레이션 상태를 반영했습니다."); });
    el("btn-sync-rules-live").addEventListener("click", syncRulesFromLive);

    ["f-d0", "f-r", "f-g", "f-pb"].forEach((id) => el(id).addEventListener("input", renderDomarTab));
    el("btn-sync-fiscal").addEventListener("click", () => { syncFiscalFromSim(); showToast("시뮬레이션 재정 지표를 반영했습니다."); });
    el("btn-sync-fiscal-live").addEventListener("click", syncFiscalFromLive);

    // BYOK Console
    el("byok-provider").addEventListener("change", (e) => {
      const v = e.target.value;
      el("ecos-presets").style.display = v === "ecos" ? "flex" : "none";
      if (v === "ecos") { el("byok-code").value = "722Y001"; el("byok-item").value = "0101000"; }
      else if (v === "openfiscal") { el("byok-code").value = "ExpendituresSettlement"; el("byok-item").value = String(new Date().getFullYear() - 1); }
      else { el("byok-code").value = "DEXKOUS"; el("byok-item").value = ""; }
    });
    document.querySelectorAll("[data-ecos]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [tbl, , item, metric] = btn.dataset.ecos.split("|");
        el("byok-provider").value = "ecos";
        el("byok-code").value = tbl;
        el("byok-item").value = item;
        lastByokTargetMetric = metric;
        showToast(`ECOS 프리셋(${tbl})을 선택했습니다.`);
      });
    });
    el("btn-run-byok").addEventListener("click", runByokQuery);
    el("btn-inject-byok").addEventListener("click", injectByokToSim);
    el("btn-clear-byok").addEventListener("click", () => {
      el("byok-key").value = "";
      el("btn-inject-byok").disabled = true;
      el("byok-status-badge").textContent = "로컬 백엔드 CORS 우회 지원";
      el("byok-status-badge").className = "badge neutral";
      showToast("입력된 API 키를 즉시 지웠습니다.");
    });

    el("catalog-search").addEventListener("input", (e) => renderCatalog(e.target.value));
  }

  function init() {
    const savedTheme = (() => { try { return window.localStorage.getItem("kr-policy-live-theme"); } catch { return null; } })();
    applyTheme(savedTheme === "dark" ? "dark" : "light");

    sim = newState("live");
    bindEvents();
    syncRulesFromSim();
    syncFiscalFromSim();
    renderAll();

    // Start Real-time SSE & Catalog fetch
    connectSSE();
    fetchLiveNow(false);
    resetPollTimer();
    loadCatalog();
  }

  init();
})();
