#!/usr/bin/env python3
"""Fail when fabricated or circular provenance reappears in GOS content.

The gate is deliberately narrow: it does not demand a source for every card
(most of the corpus has none, and inventing one is forbidden).  It fails when
a card *claims* a source that cannot be true:

* ``url: pending`` / ``source_url: pending``;
* the GOS database naming itself as its own source;
* a URL that is not http(s);
* a dish with no source and no explicit ``source_status: missing``;
* a dish that says ``source_status: missing`` and still carries a source.

Run: ``python3 automation/check-provenance.py`` (exit 0 = clean).
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
INGREDIENT_TREES = (REPO / "ingredients", REPO / "site" / "src" / "content" / "ingredients")
VALIDATION = REPO / "automation" / "source-validation.json"
PENDING_LINE = re.compile(r"(?m)^\s*(?:source_)?url:\s*['\"]?pending\b", re.I)
GOS_SOURCE = re.compile(r"GOS\s+Database|Gastronomic Open Standard.*Database", re.I)
STATUSES = {"missing", "url_only", "unverifiable"}


def host_ok(url: str) -> bool:
    return bool(re.match(r"https?://[^\s/]+", url))


def read_frontmatter(text: str):
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---\n", 4)
    if end == -1:
        return None
    try:
        data = yaml.safe_load(text[4:end])
    except yaml.YAMLError as exc:
        return {"__yaml_error__": str(exc)}
    return data if isinstance(data, dict) else {}


def check_dishes() -> tuple[int, int, list[str]]:
    errors: list[str] = []
    artifact = json.loads(VALIDATION.read_text(encoding="utf-8"))
    verdicts = {
        url: item["verdict"] for url, item in artifact["urls"].items()
    }
    counts = {"missing": 0, "url_only": 0, "with_url": 0}
    total = 0
    for tree in DISH_TREES:
        if not tree.is_dir():
            errors.append(f"missing dish tree: {tree.relative_to(REPO)}")
            continue
        for path in sorted(tree.rglob("*.md")):
            total += 1
            rel = path.relative_to(REPO)
            text = path.read_text(encoding="utf-8")
            if PENDING_LINE.search(text):
                errors.append(f"{rel}: still says url: pending")
            front = read_frontmatter(text)
            if front is None:
                continue
            if "__yaml_error__" in front:
                errors.append(f"{rel}: unreadable front matter: {front['__yaml_error__']}")
                continue
            source = front.get("source")
            status = front.get("source_status")
            if status is not None and status not in STATUSES:
                errors.append(f"{rel}: unknown source_status {status!r}")
            if not isinstance(source, dict):
                if status != "missing":
                    errors.append(f"{rel}: no source and source_status is not 'missing'")
                continue
            name = str(source.get("name", ""))
            url = str(source.get("url", "")).strip()
            notes = str(source.get("notes", ""))
            if GOS_SOURCE.search(name) or GOS_SOURCE.search(notes):
                errors.append(f"{rel}: names the GOS database as a source")
            if url and not host_ok(url):
                errors.append(f"{rel}: source URL is not http(s): {url!r}")
            if status == "missing":
                errors.append(f"{rel}: source_status missing but a source block is present")
            if status == "url_only":
                counts["url_only"] += 1
                if verdicts.get(url) != "ok":
                    errors.append(
                        f"{rel}: url_only source is not validated as ok: {url!r}"
                    )
            if status == "unverifiable":
                if verdicts.get(url) != "blocked":
                    errors.append(
                        f"{rel}: unverifiable source is not validated as blocked: {url!r}"
                    )
            if host_ok(url):
                counts["with_url"] += 1
            if status == "missing":
                counts["missing"] += 1
    return total, counts["missing"] + counts["url_only"], errors


def check_ingredients() -> tuple[int, list[str]]:
    errors: list[str] = []
    total = 0
    for tree in INGREDIENT_TREES:
        if not tree.is_dir():
            errors.append(f"missing ingredient tree: {tree.relative_to(REPO)}")
            continue
        for path in sorted(tree.rglob("*")):
            if path.suffix not in {".json", ".md"} or not path.is_file():
                continue
            total += 1
            rel = path.relative_to(REPO)
            if path.suffix == ".json":
                try:
                    record = json.loads(path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    errors.append(f"{rel}: invalid JSON: {exc}")
                    continue
            else:
                front = read_frontmatter(path.read_text(encoding="utf-8"))
                record = front if isinstance(front, dict) else {}
            sources = record.get("sources")
            if isinstance(sources, str):
                sources = [sources]
            if not isinstance(sources, list):
                continue
            for item in sources:
                if isinstance(item, dict):
                    url = str(item.get("url", "")).strip()
                    if url and not host_ok(url):
                        errors.append(f"{rel}: source URL is not http(s): {url!r}")
                elif isinstance(item, str) and GOS_SOURCE.search(item):
                    errors.append(f"{rel}: names the GOS database as a source")
    return total, errors


def main() -> int:
    dish_total, migrated, errors = check_dishes()
    ingredient_total, ingredient_errors = check_ingredients()
    errors.extend(ingredient_errors)
    print(
        f"scanned dishes={dish_total} (migrated {migrated}) "
        f"ingredients={ingredient_total}"
    )
    if errors:
        print("PROVENANCE VIOLATIONS")
        for line in errors:
            print(line)
        return 1
    print("PROVENANCE OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
