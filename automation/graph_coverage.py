#!/usr/bin/env python3
"""Measure how many graph USES mentions resolve to the ingredient catalogue.

The graph builds ingredient ids from the mention text
(``ingredient_1_2_kg_de_paleta_de_cerdo``), so most USES targets are free
strings, not catalogue entries.  This script is the measurable normalizer: it
strips quantities, units, parentheses and serving notes, folds accents and
punctuation, and matches names, aliases and file slugs from the catalogue.
A mention only counts when the normalized key resolves to exactly one
published ingredient; ambiguous keys stay unresolved.

It does not rewrite ``site/scripts/generate-graph.js`` (out of this change's
scope) and it does not invent links.  Run with ``--write`` to replace
``automation/graph-coverage.json``.

Usage:
    node site/scripts/generate-graph.js          # produces docs/graph.json
    python3 automation/graph_coverage.py --write
    python3 automation/graph_coverage.py --graph docs/graph.json
"""
from __future__ import annotations

import argparse
import collections
import json
import pathlib
import re
import sys
import unicodedata

REPO = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_GRAPH = REPO / "docs" / "graph.json"
PUBLISHED = REPO / "site" / "src" / "content" / "ingredients"
REPORT = REPO / "automation" / "graph-coverage.json"
QTY_UNIT = re.compile(
    r"^\s*(?:\d+(?:[.,/]\d+)?|½|¼|¾|⅓|⅔|un|una|unos|unas|dos|tres|cuatro|"
    r"cinco|seis|siete|ocho|nueve|diez)\s*(?:kg|kilos?|g|gramos?|mg|l|litros?|"
    r"ml|cc|lb|libras?|oz|onzas?|tazas?|cucharadas?|cucharaditas?|cdtas?|cdas?|"
    r"dientes?|unidades?|manojos?|pizcas?|puñados?|sobres?|latas?|botellas?)?"
    r"\s+(?:de\s+)?",
    re.I,
)
TRAILING = re.compile(
    r"\s*,?\s*(?:al gusto|opcional|aproximadamente|para servir|para decorar)\s*$",
    re.I,
)


def fold(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text))
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = value.lower()
    value = re.sub(r"\([^)]*\)", " ", value)
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def normalize_mention(text: str) -> str:
    value = str(text)
    previous = None
    while previous != value:
        previous = value
        value = QTY_UNIT.sub("", value, count=1)
    return fold(TRAILING.sub("", value))


def catalogue_index(root: pathlib.Path, include_pending: bool):
    keys: dict[str, set[str]] = {}
    count = 0
    for path in sorted(root.rglob("*.json")):
        if "pending_review" in path.parts and not include_pending:
            continue
        count += 1
        record = json.loads(path.read_text(encoding="utf-8"))
        relative = path.relative_to(root).with_suffix("").as_posix()
        candidates = [record.get("name", ""), relative.split("/")[-1]]
        aliases = record.get("aliases") or {}
        for values in aliases.values():
            if isinstance(values, list):
                candidates.extend(values)
            elif isinstance(values, str):
                candidates.append(values)
        for candidate in candidates:
            key = fold(candidate)
            if key:
                keys.setdefault(key, set()).add(relative)
    return count, keys


def measure(keys, targets, nodes):
    resolved: list[dict] = []
    ambiguous = 0
    unresolved: list[dict] = []
    for target_id, uses in targets.items():
        label = str(nodes.get(target_id, {}).get("label", target_id))
        matches = keys.get(normalize_mention(label))
        if matches and len(matches) == 1:
            resolved.append(
                {"mention": label, "catalog": next(iter(matches)), "uses": uses}
            )
        elif matches:
            ambiguous += 1
            unresolved.append(
                {"mention": label, "uses": uses, "reason": "ambiguous"}
            )
        else:
            unresolved.append({"mention": label, "uses": uses, "reason": "no-match"})
    return resolved, ambiguous, unresolved


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=pathlib.Path, default=DEFAULT_GRAPH)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if not args.graph.is_file():
        print(
            f"missing {args.graph}; run node site/scripts/generate-graph.js first",
            file=sys.stderr,
        )
        return 1
    graph = json.loads(args.graph.read_text(encoding="utf-8"))
    nodes = {node["id"]: node for node in graph["nodes"]}
    targets = collections.Counter(
        edge["target"] for edge in graph["edges"] if edge.get("type") == "USES"
    )
    total = len(targets)
    linked = sum(1 for target in targets if nodes.get(target, {}).get("matched_alias"))

    report = {
        "generated_with": "python3 automation/graph_coverage.py --write",
        "graph": str(args.graph.relative_to(REPO)),
        "graph_nodes": len(graph["nodes"]),
        "graph_edges": len(graph["edges"]),
        "uses_edges": sum(1 for edge in graph["edges"] if edge.get("type") == "USES"),
        "unique_uses_targets": total,
        "baseline": {
            "definition": "targets whose graph node carries matched_alias",
            "resolved": linked,
            "pct": round(linked * 100 / total, 2) if total else 0.0,
        },
        "normalizer": {
            "definition": (
                "strips quantities/units/parentheses, folds accents, and requires a "
                "unique name/alias/slug match in the catalogue"
            ),
            "published_catalog": {},
            "full_catalog": {},
        },
        "limits": (
            "not applied: generate-graph.js is outside this change and rewriting "
            "dish mentions would need curation; unresolved mentions are listed, "
            "not guessed"
        ),
    }

    for label, include_pending in (("published_catalog", False), ("full_catalog", True)):
        catalog_count, keys = catalogue_index(PUBLISHED, include_pending)
        resolved, ambiguous, unresolved = measure(keys, targets, nodes)
        report["normalizer"][label] = {
            "catalog_ingredients": catalog_count,
            "resolved": len(resolved),
            "pct": round(len(resolved) * 100 / total, 2) if total else 0.0,
            "ambiguous": ambiguous,
            "unresolved": len(unresolved),
            "resolved_map": sorted(resolved, key=lambda item: (-item["uses"], item["mention"])),
            "unresolved_mentions": sorted(
                unresolved, key=lambda item: (-item["uses"], item["mention"])
            ),
        }

    published = report["normalizer"]["published_catalog"]
    full = report["normalizer"]["full_catalog"]
    print(
        f"graph: {len(graph['nodes'])} nodes, {report['uses_edges']} USES edges, "
        f"{total} unique targets"
    )
    print(f"baseline (matched_alias): {linked}/{total} = {report['baseline']['pct']}%")
    print(
        f"normalized, published catalogue ({published['catalog_ingredients']}): "
        f"{published['resolved']}/{total} = {published['pct']}% "
        f"(ambiguous {published['ambiguous']}, unresolved {published['unresolved']})"
    )
    print(
        f"normalized, full catalogue ({full['catalog_ingredients']}): "
        f"{full['resolved']}/{total} = {full['pct']}% "
        f"(ambiguous {full['ambiguous']}, unresolved {full['unresolved']})"
    )
    if args.write:
        REPORT.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"wrote {REPORT.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
