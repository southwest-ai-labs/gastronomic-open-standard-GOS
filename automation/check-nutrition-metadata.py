#!/usr/bin/env python3
"""Gate the nutrition provenance flag, not the biological zero.

Every published ingredient must declare ``nutrition_source_status``:

* ``verified`` only when one of its source objects has an http(s) URL whose
  entry in ``automation/source-validation.json`` is ``ok``;
* ``missing`` otherwise.

A zero is valid data and is never converted to null. This gate replaces
``normalize_nutrition.py --check``, which wrongly required nulls.

Run: ``python3 automation/check-nutrition-metadata.py`` (exit 0 = clean).
"""
from __future__ import annotations

import json
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[1]
INGREDIENTS = REPO / "site" / "src" / "content" / "ingredients"
VALIDATION = REPO / "automation" / "source-validation.json"


def has_verified_source(record: dict, verdicts: dict) -> bool:
    sources = record.get("sources")
    if isinstance(sources, dict):
        sources = [sources]
    if not isinstance(sources, list):
        return False
    return any(
        isinstance(item, dict)
        and verdicts.get(str(item.get("url", "")).strip()) == "ok"
        for item in sources
    )


def main() -> int:
    artifact = json.loads(VALIDATION.read_text(encoding="utf-8"))
    verdicts = {url: item["verdict"] for url, item in artifact["urls"].items()}
    errors = []
    counts = {"verified": 0, "missing": 0}
    for path in sorted(INGREDIENTS.rglob("*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        expected = "verified" if has_verified_source(record, verdicts) else "missing"
        actual = record.get("nutrition_source_status")
        if actual not in {"verified", "missing"}:
            errors.append(f"{path.relative_to(REPO)}: missing nutrition_source_status")
            continue
        if actual != expected:
            errors.append(
                f"{path.relative_to(REPO)}: nutrition_source_status={actual}, "
                f"expected {expected}"
            )
            continue
        counts[actual] += 1
    print(
        f"ingredients checked={sum(counts.values())} "
        f"verified={counts['verified']} missing={counts['missing']}"
    )
    if errors:
        print("NUTRITION METADATA VIOLATIONS")
        for line in errors:
            print(line)
        return 1
    print("NUTRITION METADATA OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
