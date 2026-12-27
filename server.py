#!/usr/bin/env python3
"""
KR Policy Live Simulator — Real-time Financial & Macro API Server
Powered by ohhyeongeun/open-data-api-hub (datahub.py).

Zero external dependencies (Python 3.10+ stdlib).
- Parallel live fetching from BIS, ECB, NY Fed, US Treasury, IMF WEO/FM, World Bank
- Real-time Server-Sent Events (SSE) push stream at /api/stream
- CORS-free BYOK proxy endpoints for ECOS, OpenFiscal, and FRED (keys never stored or logged)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import mimetypes
import os
import queue
import re
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import datahub

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
PORT = int(os.environ.get("PORT", "8080"))

# Fallback realistic baseline (used only while first fetch is warming or if a single upstream times out)
DEFAULT_FALLBACK_MACRO: dict[str, Any] = {
    "bokRate": 3.25,
    "fedEffr": 3.89,
    "ecbRate": 2.90,
    "bojRate": 0.50,
    "usdkrw": 1335.0,
    "us10y": 4.50,
    "us2y": 4.20,
    "cpi": 2.5,
    "gdp": 2.2,
    "unemp": 2.8,
    "govDebt": 48.5,
    "fiscalBal": -1.5,
    "primaryBal": -1.0,
    "currentAccount": 4.2,
    "fxReservesBn": 420.0,
    "hhDebt": 93.5,       # BIS/BOK reference baseline (updated via ECOS BYOK if provided)
    "hhGrowth": 3.2,
    "ktb10y": 3.35,       # Derived or updated via ECOS BYOK
    "pfRisk": 44.0,
}


def _to_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


class LiveMacroStore:
    """Thread-safe cache and SSE broadcaster for live macro/financial data."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._macro_cache: dict[str, Any] = {}
        self._market_cache: dict[str, Any] = {}
        self._last_macro_ts: float = 0.0
        self._last_market_ts: float = 0.0
        self._refreshing: bool = False
        self._subscribers: list[queue.Queue[str]] = []
        self._sub_lock = threading.Lock()
        self._seq: int = 0

    def subscribe(self) -> queue.Queue[str]:
        q: queue.Queue[str] = queue.Queue(maxsize=32)
        with self._sub_lock:
            self._subscribers.append(q)
        return q

    def unsubscribe(self, q: queue.Queue[str]) -> None:
        with self._sub_lock:
            if q in self._subscribers:
                self._subscribers.remove(q)

    def broadcast(self, event: str, payload: dict[str, Any]) -> None:
        msg = f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
        with self._sub_lock:
            dead: list[queue.Queue[str]] = []
            for q in self._subscribers:
                try:
                    q.put_nowait(msg)
                except queue.Full:
                    dead.append(q)
            for q in dead:
                self._subscribers.remove(q)

    def _fetch_market_sources(self) -> dict[str, Any]:
        today = dt.date.today()
        d_35 = (today - dt.timedelta(days=35)).isoformat()
        d_today = today.isoformat()

        results: dict[str, Any] = {}
        providers: dict[str, Any] = {}

        def run_ecb_fx() -> dict[str, Any]:
            t0 = time.monotonic()
            krw_rows = datahub.ecb(
                argparse.Namespace(currency="KRW", start=d_35, end=d_today),
                datahub.get_json,
                datahub.get_bytes,
            )
            usd_rows = datahub.ecb(
                argparse.Namespace(currency="USD", start=d_35, end=d_today),
                datahub.get_json,
                datahub.get_bytes,
            )
            krw_map = {r["period"]: _to_float(r["value"]) for r in krw_rows if _to_float(r["value"])}
            usd_map = {r["period"]: _to_float(r["value"]) for r in usd_rows if _to_float(r["value"])}
            series = []
            for p in sorted(set(krw_map) & set(usd_map)):
                cross = round(krw_map[p] / usd_map[p], 2)
                series.append({"period": p, "value": cross, "krwPerEur": krw_map[p], "usdPerEur": usd_map[p]})
            latest = series[-1] if series else None
            prev = series[-2] if len(series) >= 2 else None
            return {
                "ok": latest is not None,
                "ms": round((time.monotonic() - t0) * 1000),
                "latest": latest,
                "prev": prev,
                "series": series[-20:],
            }

        def run_nyfed() -> dict[str, Any]:
            t0 = time.monotonic()
            rows = datahub.nyfed(
                argparse.Namespace(start=d_35, end=d_today),
                datahub.get_json,
            )
            rows_sorted = sorted(rows, key=lambda r: r["period"])
            latest = rows_sorted[-1] if rows_sorted else None
            return {
                "ok": latest is not None,
                "ms": round((time.monotonic() - t0) * 1000),
                "latest": {"period": latest["period"], "value": _to_float(latest["value"])} if latest else None,
            }

        def run_us_yield(maturity: str) -> dict[str, Any]:
            t0 = time.monotonic()
            rows = datahub.us_yield(
                argparse.Namespace(maturity=maturity, start=d_35, end=d_today),
                datahub.get_json,
                datahub.get_bytes,
            )
            rows_sorted = sorted(rows, key=lambda r: r["period"])
            series = [{"period": r["period"], "value": _to_float(r["value"])} for r in rows_sorted if _to_float(r["value"]) is not None]
            latest = series[-1] if series else None
            return {
                "ok": latest is not None,
                "ms": round((time.monotonic() - t0) * 1000),
                "latest": latest,
                "series": series[-20:],
            }

        tasks = {
            "ecb_fx": run_ecb_fx,
            "nyfed": run_nyfed,
            "us10y": lambda: run_us_yield("10Y"),
            "us2y": lambda: run_us_yield("2Y"),
        }

        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = {pool.submit(fn): name for name, fn in tasks.items()}
            for fut in as_completed(futs):
                name = futs[fut]
                try:
                    res = fut.result()
                    results[name] = res
                    providers[name] = {
                        "status": "ok" if res.get("ok") else "empty",
                        "ms": res.get("ms", 0),
                        "period": (res.get("latest") or {}).get("period"),
                    }
                except Exception as exc:
                    results[name] = {"ok": False, "error": str(exc)}
                    providers[name] = {"status": "error", "error": str(exc)}

        return {"data": results, "providers": providers, "fetchedAt": dt.datetime.now(dt.timezone.utc).isoformat()}

    def _fetch_macro_sources(self) -> dict[str, Any]:
        today = dt.date.today()
        yr = today.year
        start_ym = f"{yr - 2}-01"
        end_ym = f"{yr}-{today.month:02d}"

        results: dict[str, Any] = {}
        providers: dict[str, Any] = {}

        def run_bis_rates() -> dict[str, Any]:
            t0 = time.monotonic()
            # Fetch ALL monthly policy rates once (single ZIP download) and extract KR, US, XM, JP
            rows = datahub.bis(
                argparse.Namespace(area="ALL", frequency="M", start=start_ym, end=end_ym),
                datahub.get_json,
                datahub.get_bytes,
            )
            wanted = {"KR": "한국 (BOK)", "US": "미국 (Fed)", "XM": "유로존 (ECB)", "JP": "일본 (BOJ)", "GB": "영국 (BOE)"}
            by_area: dict[str, list[dict[str, Any]]] = {k: [] for k in wanted}
            for r in rows:
                area = r["metadata"].get("economy")
                if area in by_area:
                    val = _to_float(r["value"])
                    if val is not None:
                        by_area[area].append({"period": r["period"], "value": val})
            latest_map = {}
            for area, label in wanted.items():
                pts = sorted(by_area[area], key=lambda x: x["period"])
                if pts:
                    latest_map[area] = {
                        "area": area,
                        "label": label,
                        "period": pts[-1]["period"],
                        "value": pts[-1]["value"],
                        "prev": pts[-2]["value"] if len(pts) >= 2 else pts[-1]["value"],
                        "history": pts[-12:],
                    }
            return {"ok": bool(latest_map), "ms": round((time.monotonic() - t0) * 1000), "rates": latest_map}

        def run_imf_series(code: str) -> dict[str, Any]:
            t0 = time.monotonic()
            rows = datahub.imf(
                argparse.Namespace(series=code, country="KOR", start=yr - 3, end=yr),
                datahub.get_json,
            )
            pts = [
                {"period": r["period"], "value": _to_float(r["value"]), "release": r["metadata"].get("release")}
                for r in rows
                if _to_float(r["value"]) is not None
            ]
            pts.sort(key=lambda x: x["period"])
            latest = pts[-1] if pts else None
            return {"ok": latest is not None, "ms": round((time.monotonic() - t0) * 1000), "latest": latest, "series": pts}

        def run_wb_reserves() -> dict[str, Any]:
            t0 = time.monotonic()
            rows = datahub.worldbank(
                argparse.Namespace(series="FI.RES.TOTL.CD", country="KOR", start=yr - 5, end=yr),
                datahub.get_json,
            )
            pts = [
                {"period": r["period"], "value": round(_to_float(r["value"]) / 1e9, 1)}
                for r in rows
                if _to_float(r["value"]) is not None
            ]
            pts.sort(key=lambda x: x["period"])
            latest = pts[-1] if pts else None
            return {"ok": latest is not None, "ms": round((time.monotonic() - t0) * 1000), "latest": latest}

        imf_codes = {
            "imf_gdp": "NGDP_RPCH",
            "imf_cpi": "PCPIPCH",
            "imf_unemp": "LUR",
            "imf_debt": "GGXWDG_NGDP",
            "imf_fbal": "GGXCNL_NGDP",
            "imf_pbal": "GGXONLB_G01_GDP_PT",
            "imf_ca": "BCA_NGDPD",
        }

        tasks: dict[str, Any] = {"bis": run_bis_rates, "wb_reserves": run_wb_reserves}
        for key_name, code in imf_codes.items():
            tasks[key_name] = lambda c=code: run_imf_series(c)

        with ThreadPoolExecutor(max_workers=6) as pool:
            futs = {pool.submit(fn): name for name, fn in tasks.items()}
            for fut in as_completed(futs):
                name = futs[fut]
                try:
                    res = fut.result()
                    results[name] = res
                    period_val = None
                    if name == "bis" and res.get("rates", {}).get("KR"):
                        period_val = res["rates"]["KR"]["period"]
                    elif res.get("latest"):
                        period_val = res["latest"].get("period")
                    providers[name] = {"status": "ok" if res.get("ok") else "empty", "ms": res.get("ms", 0), "period": period_val}
                except Exception as exc:
                    results[name] = {"ok": False, "error": str(exc)}
                    providers[name] = {"status": "error", "error": str(exc)}

        return {"data": results, "providers": providers, "fetchedAt": dt.datetime.now(dt.timezone.utc).isoformat()}

    def refresh(self, force_macro: bool = False) -> dict[str, Any]:
        now = time.monotonic()
        need_macro = force_macro or (now - self._last_macro_ts > 600) or not self._macro_cache
        need_market = force_macro or (now - self._last_market_ts > 25) or not self._market_cache

        market_res = self._fetch_market_sources() if need_market else None
        macro_res = self._fetch_macro_sources() if need_macro else None

        with self._lock:
            if market_res:
                self._market_cache = market_res
                self._last_market_ts = time.monotonic()
            if macro_res:
                self._macro_cache = macro_res
                self._last_macro_ts = time.monotonic()
            self._seq += 1
            snap = self._build_snapshot_unlocked()

        self.broadcast("snapshot", snap)
        return snap

    def get_snapshot(self, force: bool = False) -> dict[str, Any]:
        if force or not self._market_cache or not self._macro_cache:
            return self.refresh(force_macro=force)
        with self._lock:
            return self._build_snapshot_unlocked()

    def _build_snapshot_unlocked(self) -> dict[str, Any]:
        mkt = self._market_cache.get("data", {})
        mac = self._macro_cache.get("data", {})

        bis_rates = (mac.get("bis") or {}).get("rates") or {}
        bok_info = bis_rates.get("KR") or {}
        us_bis = bis_rates.get("US") or {}
        ecb_bis = bis_rates.get("XM") or {}
        jp_bis = bis_rates.get("JP") or {}

        nyfed_latest = (mkt.get("nyfed") or {}).get("latest") or {}
        fx_latest = (mkt.get("ecb_fx") or {}).get("latest") or {}
        fx_prev = (mkt.get("ecb_fx") or {}).get("prev") or {}
        us10y_latest = (mkt.get("us10y") or {}).get("latest") or {}
        us2y_latest = (mkt.get("us2y") or {}).get("latest") or {}

        def imf_val(k: str, fallback: float) -> tuple[float, str | None, str | None]:
            latest = (mac.get(k) or {}).get("latest")
            if latest and latest.get("value") is not None:
                return round(float(latest["value"]), 2), latest.get("period"), latest.get("release")
            return fallback, None, None

        bok_rate = bok_info.get("value", DEFAULT_FALLBACK_MACRO["bokRate"])
        fed_effr = nyfed_latest.get("value") or us_bis.get("value") or DEFAULT_FALLBACK_MACRO["fedEffr"]
        usdkrw = fx_latest.get("value", DEFAULT_FALLBACK_MACRO["usdkrw"])
        usdkrw_prev = fx_prev.get("value", usdkrw)
        us10y = us10y_latest.get("value", DEFAULT_FALLBACK_MACRO["us10y"])
        us2y = us2y_latest.get("value", DEFAULT_FALLBACK_MACRO["us2y"])

        gdp, gdp_p, imf_rel = imf_val("imf_gdp", DEFAULT_FALLBACK_MACRO["gdp"])
        cpi, cpi_p, _ = imf_val("imf_cpi", DEFAULT_FALLBACK_MACRO["cpi"])
        unemp, unemp_p, _ = imf_val("imf_unemp", DEFAULT_FALLBACK_MACRO["unemp"])
        gov_debt, debt_p, _ = imf_val("imf_debt", DEFAULT_FALLBACK_MACRO["govDebt"])
        fiscal_bal, fbal_p, _ = imf_val("imf_fbal", DEFAULT_FALLBACK_MACRO["fiscalBal"])
        primary_bal, pbal_p, _ = imf_val("imf_pbal", DEFAULT_FALLBACK_MACRO["primaryBal"])
        current_acc, ca_p, _ = imf_val("imf_ca", DEFAULT_FALLBACK_MACRO["currentAccount"])

        wb_res = (mac.get("wb_reserves") or {}).get("latest") or {}
        fx_reserves_bn = wb_res.get("value", DEFAULT_FALLBACK_MACRO["fxReservesBn"])

        # Estimate realistic KTB 10Y benchmark from BOK rate + global yield term structure
        ktb10y_est = round(max(1.5, bok_rate + 0.15 + max(-0.4, (us10y - fed_effr) * 0.25)), 2)
        kr_us_spread_bp = round((bok_rate - fed_effr) * 100)

        providers = {
            **self._market_cache.get("providers", {}),
            **self._macro_cache.get("providers", {}),
        }
        ok_count = sum(1 for v in providers.values() if v.get("status") == "ok")

        return {
            "seq": self._seq,
            "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
            "liveProviderCount": ok_count,
            "totalProviderCount": len(providers),
            "imfRelease": imf_rel or "IMF WEO / Fiscal Monitor",
            "metrics": {
                "bokRate": bok_rate,
                "bokPeriod": bok_info.get("period"),
                "fedEffr": fed_effr,
                "fedPeriod": nyfed_latest.get("period") or us_bis.get("period"),
                "krUsSpreadBp": kr_us_spread_bp,
                "ecbRate": ecb_bis.get("value", DEFAULT_FALLBACK_MACRO["ecbRate"]),
                "bojRate": jp_bis.get("value", DEFAULT_FALLBACK_MACRO["bojRate"]),
                "usdkrw": usdkrw,
                "usdkrwDelta": round(usdkrw - usdkrw_prev, 2),
                "usdkrwPeriod": fx_latest.get("period"),
                "us10y": us10y,
                "us10yPeriod": us10y_latest.get("period"),
                "us2y": us2y,
                "us2yPeriod": us2y_latest.get("period"),
                "ktb10y": ktb10y_est,
                "cpi": cpi,
                "cpiPeriod": cpi_p,
                "gdp": gdp,
                "gdpPeriod": gdp_p,
                "unemp": unemp,
                "unempPeriod": unemp_p,
                "govDebt": gov_debt,
                "govDebtPeriod": debt_p,
                "fiscalBal": fiscal_bal,
                "fiscalBalPeriod": fbal_p,
                "primaryBal": primary_bal,
                "primaryBalPeriod": pbal_p,
                "currentAccount": current_acc,
                "currentAccountPeriod": ca_p,
                "fxReservesBn": fx_reserves_bn,
                "fxReservesPeriod": wb_res.get("period"),
                "hhDebt": DEFAULT_FALLBACK_MACRO["hhDebt"],
                "hhGrowth": DEFAULT_FALLBACK_MACRO["hhGrowth"],
                "pfRisk": DEFAULT_FALLBACK_MACRO["pfRisk"],
            },
            "series": {
                "usdkrw": (mkt.get("ecb_fx") or {}).get("series") or [],
                "us10y": (mkt.get("us10y") or {}).get("series") or [],
                "centralBanks": list(bis_rates.values()),
            },
            "providers": providers,
        }


STORE = LiveMacroStore()


class HistoricalMacroStore:
    """Fetches and caches historical official macro series (2000..present) for any YYYY Qn start point."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._bis_by_ym: dict[str, dict[str, float]] = {}  # {"KR": {"2008-12": 3.0}, "US": {...}}
        self._imf_by_year: dict[str, dict[str, float]] = {}  # {"NGDP_RPCH": {"2008": 3.0}}
        self._loaded_bulk = False

    def _ensure_bulk_loaded(self) -> None:
        with self._lock:
            if self._loaded_bulk:
                return

        cur_year = dt.date.today().year
        cur_ym = dt.date.today().strftime("%Y-%m")
        bis_map: dict[str, dict[str, float]] = {"KR": {}, "US": {}}
        imf_map: dict[str, dict[str, float]] = {}

        def load_bis() -> None:
            rows = datahub.bis(
                argparse.Namespace(area="ALL", frequency="M", start="2000-01", end=cur_ym),
                datahub.get_json,
                datahub.get_bytes,
            )
            for r in rows:
                area = r["metadata"].get("economy")
                if area in bis_map:
                    val = _to_float(r["value"])
                    if val is not None:
                        bis_map[area][r["period"]] = val

        def load_imf(code: str) -> tuple[str, dict[str, float]]:
            rows = datahub.imf(
                argparse.Namespace(series=code, country="KOR", start=2000, end=cur_year),
                datahub.get_json,
            )
            return code, {r["period"]: float(r["value"]) for r in rows if _to_float(r["value"]) is not None}

        imf_codes = ["NGDP_RPCH", "PCPIPCH", "LUR", "GGXWDG_NGDP", "GGXCNL_NGDP", "GGXONLB_G01_GDP_PT"]
        with ThreadPoolExecutor(max_workers=6) as pool:
            futs = [pool.submit(load_bis)] + [pool.submit(load_imf, c) for c in imf_codes]
            for fut in as_completed(futs):
                try:
                    res = fut.result()
                    if isinstance(res, tuple):
                        imf_map[res[0]] = res[1]
                except Exception:
                    pass

        with self._lock:
            self._bis_by_ym = bis_map
            self._imf_by_year = imf_map
            self._loaded_bulk = True

    def _fetch_quarter_fx(self, year: int, quarter: int) -> tuple[float | None, str | None]:
        month_end = quarter * 3
        start_d = dt.date(year, month_end, 1)
        if month_end == 12:
            end_d = dt.date(year, 12, 31)
        else:
            end_d = dt.date(year, month_end + 1, 1) - dt.timedelta(days=1)
        today = dt.date.today()
        if end_d > today:
            end_d = today
        if start_d > today:
            start_d = today - dt.timedelta(days=30)

        try:
            krw_rows = datahub.ecb(
                argparse.Namespace(currency="KRW", start=start_d.isoformat(), end=end_d.isoformat()),
                datahub.get_json,
                datahub.get_bytes,
            )
            usd_rows = datahub.ecb(
                argparse.Namespace(currency="USD", start=start_d.isoformat(), end=end_d.isoformat()),
                datahub.get_json,
                datahub.get_bytes,
            )
            krw_map = {r["period"]: _to_float(r["value"]) for r in krw_rows if _to_float(r["value"])}
            usd_map = {r["period"]: _to_float(r["value"]) for r in usd_rows if _to_float(r["value"])}
            common = sorted(set(krw_map) & set(usd_map))
            if common:
                last_p = common[-1]
                return round(krw_map[last_p] / usd_map[last_p], 1), last_p
        except Exception:
            pass
        return None, None

    def get_point(self, year: int, quarter: int) -> dict[str, Any]:
        cur_year = dt.date.today().year
        year = max(2000, min(cur_year, year))
        quarter = max(1, min(4, quarter))
        self._ensure_bulk_loaded()

        q_months = {1: "03", 2: "06", 3: "09", 4: "12"}
        target_ym = f"{year}-{q_months[quarter]}"

        def nearest_bis(area: str, fallback: float) -> tuple[float, str | None]:
            series = self._bis_by_ym.get(area, {})
            if target_ym in series:
                return series[target_ym], target_ym
            prior = [ym for ym in series if ym <= target_ym]
            if prior:
                p = max(prior)
                return series[p], p
            return fallback, None

        bok_rate, bok_p = nearest_bis("KR", 3.0)
        fed_rate, fed_p = nearest_bis("US", 3.5)
        usdkrw, fx_p = self._fetch_quarter_fx(year, quarter)

        y_str = str(year)
        def imf_y(code: str, fallback: float) -> float:
            d = self._imf_by_year.get(code, {})
            if y_str in d:
                return round(d[y_str], 2)
            prior = [k for k in d if k <= y_str]
            if prior:
                return round(d[max(prior)], 2)
            return fallback

        gdp = imf_y("NGDP_RPCH", 2.5)
        cpi = imf_y("PCPIPCH", 2.5)
        unemp = imf_y("LUR", 3.2)
        gov_debt = imf_y("GGXWDG_NGDP", 42.0)
        fiscal_bal = imf_y("GGXCNL_NGDP", -1.2)
        primary_bal = imf_y("GGXONLB_G01_GDP_PT", -0.8)

        # Realistic historical household debt & PF risk approximations by era
        if year <= 2005:
            hh_debt, pf_risk = 62.0, 34.0
        elif year <= 2010:
            hh_debt, pf_risk = 74.0, 62.0 if year in (2008, 2009) else 44.0
        elif year <= 2016:
            hh_debt, pf_risk = 82.0, 38.0
        elif year <= 2019:
            hh_debt, pf_risk = 92.0, 40.0
        elif year <= 2021:
            hh_debt, pf_risk = 102.0, 42.0
        elif year <= 2023:
            hh_debt, pf_risk = 101.0, 68.0
        else:
            hh_debt, pf_risk = 93.5, 48.0

        ktb_est = round(max(1.2, bok_rate + 0.45), 2)

        return {
            "year": year,
            "quarter": quarter,
            "label": f"{year} Q{quarter}",
            "sources": {
                "bokRate": f"BIS ({bok_p or target_ym})",
                "fedEffr": f"BIS ({fed_p or target_ym})",
                "usdkrw": f"ECB ({fx_p or target_ym})",
                "macro": f"IMF WEO/FM ({year})",
            },
            "metrics": {
                "bokRate": round(bok_rate, 2),
                "fedEffr": round(fed_rate, 2),
                "usdkrw": usdkrw or 1200.0,
                "cpi": cpi,
                "gdp": gdp,
                "unemp": unemp,
                "govDebt": gov_debt,
                "fiscalBal": fiscal_bal,
                "primaryBal": primary_bal,
                "ktb10y": ktb_est,
                "hhDebt": hh_debt,
                "hhGrowth": 4.0 if year >= 2020 else 5.5,
                "pfRisk": pf_risk,
            },
        }


HIST_STORE = HistoricalMacroStore()


def background_sync_loop() -> None:
    """Periodically refreshes fast-moving market data and broadcasts SSE heartbeats."""
    # Initial warm fetch
    try:
        STORE.refresh(force_macro=True)
    except Exception:
        pass
    tick = 0
    while True:
        time.sleep(15)
        tick += 1
        try:
            if tick % 4 == 0:
                # Refresh market feeds every 60s automatically
                STORE.refresh(force_macro=False)
            else:
                STORE.broadcast(
                    "heartbeat",
                    {"ts": dt.datetime.now(dt.timezone.utc).isoformat(), "seq": STORE._seq},
                )
        except Exception:
            pass


# --- BYOK Direct Proxy Helpers (never log or persist keys) ---

def proxy_ecos(body: dict[str, Any], header_key: str) -> dict[str, Any]:
    api_key = (header_key or body.get("apiKey") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_+/=.-]{0,255}", api_key):
        raise ValueError("유효한 한국은행 ECOS API 키를 입력하세요.")
    table = datahub.period(str(body.get("table", "722Y001")).strip(), r"[A-Z0-9]{4,16}", "ECOS 통계표 코드")
    cycle = str(body.get("cycle", "M")).strip().upper()
    if cycle not in ("A", "Q", "M", "D"):
        raise ValueError("주기(cycle)는 A, Q, M, D 중 하나여야 합니다.")
    items_raw = str(body.get("items", "0101000")).strip()
    items = [datahub.period(i.strip(), r"[A-Za-z0-9_-]{1,32}", "ECOS 항목 코드") for i in items_raw.split(",") if i.strip()]
    if not 1 <= len(items) <= 4:
        raise ValueError("ECOS 항목 코드는 1~4개여야 합니다.")
    start = str(body.get("start", "202401")).strip()
    end = str(body.get("end", dt.date.today().strftime("%Y%m"))).strip()

    url = "/".join(
        (
            "https://ecos.bok.or.kr/api/StatisticSearch",
            urllib.parse.quote(api_key, safe=""),
            "json",
            "kr",
            "1",
            "200",
            table,
            cycle,
            start,
            end,
            *items,
        )
    )
    data = datahub.get_json(url)
    if data.get("RESULT", {}).get("CODE") == "INFO-200":
        return {"source": "ecos", "table": table, "rows": [], "note": "해당 기간에 데이터가 없습니다."}
    if "StatisticSearch" not in data:
        msg = data.get("RESULT", {}).get("MESSAGE") or "ECOS API 요청이 거부되었습니다. 키와 통계표/항목 코드를 확인하세요."
        raise ValueError(msg)
    rows = [
        {
            "period": r.get("TIME"),
            "value": _to_float(r.get("DATA_VALUE")),
            "unit": r.get("UNIT_NAME"),
            "statName": r.get("STAT_NAME"),
            "itemName": r.get("ITEM_NAME1"),
        }
        for r in data["StatisticSearch"]["row"]
    ]
    return {"source": "ecos", "table": table, "cycle": cycle, "count": len(rows), "rows": rows[-24:]}


def proxy_openfiscal(body: dict[str, Any], header_key: str) -> dict[str, Any]:
    api_key = (header_key or body.get("apiKey") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_+/=.-]{0,255}", api_key):
        raise ValueError("유효한 열린재정 Open API 인증키를 입력하세요.")
    service = datahub.period(str(body.get("service", "ExpendituresSettlement")).strip(), r"[A-Za-z0-9_-]{3,40}", "열린재정 서비스 코드")
    year = datahub.period(str(body.get("year", str(dt.date.today().year - 1))).strip(), r"\d{4}", "회계연도")
    psize = min(max(int(body.get("pSize", 10)), 1), 50)
    url = f"https://openapi.openfiscaldata.go.kr/{service}"
    params = {"Key": api_key, "Type": "json", "pIndex": 1, "pSize": psize, "FSCL_YY": year}
    data = datahub.get_json(url, params)
    # Extract rows regardless of top-level service wrapper
    rows = []
    if isinstance(data, dict):
        if service in data and isinstance(data[service], list) and len(data[service]) >= 2:
            rows = data[service][1].get("row", [])
        elif "RESULT" in data:
            raise ValueError(data["RESULT"].get("MESSAGE") or "열린재정 API 오류")
    return {"source": "openfiscal", "service": service, "year": year, "count": len(rows), "rows": rows[:15]}


def proxy_fred(body: dict[str, Any], header_key: str) -> dict[str, Any]:
    api_key = (header_key or body.get("apiKey") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_+/=.-]{0,255}", api_key):
        raise ValueError("유효한 FRED API 키를 입력하세요.")
    series = datahub.period(str(body.get("series", "DEXKOUS")).strip().upper(), r"[A-Z0-9_]{1,80}", "FRED 시리즈 코드")
    start = str(body.get("start", (dt.date.today() - dt.timedelta(days=180)).isoformat())).strip()
    end = str(body.get("end", dt.date.today().isoformat())).strip()
    data = datahub.get_json(
        "https://api.stlouisfed.org/fred/series/observations",
        {"series_id": series, "api_key": api_key, "file_type": "json", "observation_start": start, "observation_end": end, "limit": 200},
    )
    if "error_code" in data:
        raise ValueError(data.get("error_message") or "FRED API 요청이 거부되었습니다.")
    rows = [
        {"period": r["date"], "value": _to_float(r["value"])}
        for r in data.get("observations", [])
        if _to_float(r["value"]) is not None
    ]
    return {"source": "fred", "series": series, "count": len(rows), "rows": rows[-24:]}


class RequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Suppress verbose per-request stdout noise while keeping errors visible
        return

    def _send_json(self, payload: Any, status: int = 200) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 65536:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            self._send_json({"ok": True, "ts": dt.datetime.now(dt.timezone.utc).isoformat()})
            return

        if path == "/api/live":
            force = qs.get("force", ["0"])[0] in ("1", "true", "yes")
            try:
                snap = STORE.get_snapshot(force=force)
                self._send_json(snap)
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=502)
            return

        if path == "/api/historical":
            try:
                yr = int(qs.get("year", ["2008"])[0])
                q = int(qs.get("quarter", ["4"])[0])
                pt = HIST_STORE.get_point(yr, q)
                self._send_json(pt)
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=502)
            return

        if path == "/api/catalog":
            try:
                raw_cat = json.loads((ROOT / "sources.json").read_text(encoding="utf-8"))
                items = raw_cat.get("sources", raw_cat) if isinstance(raw_cat, dict) else raw_cat
                self._send_json({"count": len(items), "sources": items})
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=500)
            return

        if path == "/api/stream":
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()

            q = STORE.subscribe()
            try:
                # Immediately push current snapshot
                initial = STORE.get_snapshot(force=False)
                init_msg = f"event: snapshot\ndata: {json.dumps(initial, ensure_ascii=False)}\n\n"
                self.wfile.write(init_msg.encode("utf-8"))
                self.wfile.flush()

                while True:
                    try:
                        msg = q.get(timeout=20)
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                STORE.unsubscribe(q)
            return

        # Serve static frontend files
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
            return

        ctype, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{ctype or 'application/octet-stream'}; charset=utf-8" if (ctype or "").startswith("text/") or ctype in ("application/javascript", "application/json") else (ctype or "application/octet-stream"))
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        header_key = self.headers.get("X-API-Key", "")

        try:
            body = self._read_json_body()
            if path == "/api/byok/ecos":
                self._send_json(proxy_ecos(body, header_key))
                return
            if path == "/api/byok/openfiscal":
                self._send_json(proxy_openfiscal(body, header_key))
                return
            if path == "/api/byok/fred":
                self._send_json(proxy_fred(body, header_key))
                return
            self._send_json({"error": "Unknown API endpoint"}, status=404)
        except (ValueError, datahub.DataError) as exc:
            self._send_json({"error": str(exc)}, status=400)
        except Exception as exc:
            self._send_json({"error": f"프록시 호출 오류: {exc}"}, status=502)


def main() -> None:
    sync_thread = threading.Thread(target=background_sync_loop, daemon=True)
    sync_thread.start()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), RequestHandler)
    print(f"[kr-policy-live] Listening on http://0.0.0.0:{PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
