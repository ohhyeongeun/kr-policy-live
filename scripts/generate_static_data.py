#!/usr/bin/env python3
"""Generate static JSON snapshots under public/data/ for GitHub Pages fallback."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server  # noqa: E402

DATA_DIR = ROOT / "public" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def main() -> None:
    print("[generate_static_data] Fetching live snapshot...", flush=True)
    live = server.STORE.refresh(force_macro=True)
    (DATA_DIR / "live-snapshot.json").write_text(
        json.dumps(live, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print("[generate_static_data] Fetching key historical checkpoints...", flush=True)
    checkpoints = [
        (2008, 4),
        (2011, 3),
        (2020, 2),
        (2022, 4),
        (2024, 4),
        (2025, 4),
    ]
    hist_map = {}
    for y, q in checkpoints:
        key = f"{y}-{q}"
        try:
            hist_map[key] = server.HIST_STORE.get_point(y, q)
            print(f"  - {key}: OK", flush=True)
        except Exception as exc:
            print(f"  - {key}: ERR ({exc})", flush=True)
    (DATA_DIR / "historical-presets.json").write_text(
        json.dumps(hist_map, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    raw_cat = json.loads((ROOT / "sources.json").read_text(encoding="utf-8"))
    items = raw_cat.get("sources", raw_cat) if isinstance(raw_cat, dict) else raw_cat
    (DATA_DIR / "catalog.json").write_text(
        json.dumps({"count": len(items), "sources": items}, ensure_ascii=False), encoding="utf-8"
    )
    print("[generate_static_data] Done.", flush=True)


if __name__ == "__main__":
    main()
