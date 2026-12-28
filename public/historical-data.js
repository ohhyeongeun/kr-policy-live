// Shared historical selection logic for the browser and Node regression tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HistoricalData = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  function requireExactPoint(point, year, quarter) {
    if (!point || point.year !== year || point.quarter !== quarter || !point.metrics)
      throw new Error(`${year} Q${quarter}에 일치하는 데이터가 없습니다.`);
    return point;
  }
  function selectSnapshot(all, year, quarter) {
    const key = `${year}-${quarter}`;
    if (!Object.prototype.hasOwnProperty.call(all, key)) {
      throw new Error(`정적 스냅샷에 ${year} Q${quarter} 없음. 지원 시점: ${Object.keys(all).sort().join(", ")}`);
    }
    return requireExactPoint(all[key], year, quarter);
  }
  function createHistoricalSelection() {
    let revision = 0;
    let point = null;
    return {
      clear() { point = null; return ++revision; },
      isCurrent(token) { return token === revision; },
      accept(token, value, year, quarter) {
        if (token !== revision) return false;
        point = requireExactPoint(value, year, quarter);
        return true;
      },
      get(year, quarter) {
        return point?.year === year && point?.quarter === quarter ? point : null;
      }
    };
  }
  function finiteInput(value, fallback) {
    if (value == null || String(value).trim() === "") return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  return { requireExactPoint, selectSnapshot, createHistoricalSelection, finiteInput };
});
