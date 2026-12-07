#!/usr/bin/env python3
"""Turn unsourced numeric zeros into null instead of a fake measurement.

A ``0`` in a nutrition block is ambiguous: it can mean "measured zero" or
"unknown".  GOS only keeps a zero when a publisher source with an id and an
http(s) URL backs the record.  Everything else becomes ``null``, which reads
as "not measured" and is the honest value.

Scope:
* published ingredient JSON (``site/src/content/ingredients``, pending_review
  excluded by default);
* root ingredient Markdown, whose sources are bare names with no URL;
* dish Markdown in ``dishes/`` and its generated mirror, whose source URL
  backs the recipe, not the macros.

Usage:
    python3 automation/normalize_nutrition.py --dry-run
    python3 automation/normalize_nutrition.py --apply
    python3 automation/normalize_nutrition.py --check
    python3 automation/normalize_nutrition.py --include-pending   # stubs too
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[1]
SITE_INGREDIENTS = REPO / "site" / "src" / "content" / "ingredients"
ROOT_INGREDIENTS = REPO / "ingredients"
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
NUTRITION_BLOCKS = ("nutrition", "nutrition_per_serving", "nutrition_per_100g")
ZERO_LINE = re.compile(r"^(\s+[A-Za-z0-9_]+:\s*)0(?:\.0+)?(\s*(?:#.*)?)$")


def is_zero(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == 0


def has_publisher_source(record: dict) -> bool:
    sources = record.get("sources")
    if isinstance(sources, dict):
        sources = [sources]
    if not isinstance(sources, list):
        return False
    for item in sources:
        if not isinstance(item, dict):
            continue
        org = str(item.get("org", "")).strip()
        source_id = str(item.get("id", "")).strip()
        url = str(item.get("url", "")).strip()
        if org and source_id and url.startswith(("http://", "https://")):
            return True
    return False


def frontmatter_bounds(text: str):
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---\n", 4)
    if end == -1:
        return None
    return 4, end + 1


def block_spans(lines: list[str]):
    """Yield (start, stop) for every top-level nutrition block."""
    index = 0
    while index < len(lines):
        line = lines[index]
        name = line.rstrip("\n").split(":", 1)[0].strip()
        if line.startswith((name + ":",)) and name in NUTRITION_BLOCKS and line.startswith(name + ":"):
            stop = index + 1
            while stop < len(lines):
                candidate = lines[stop]
                if candidate.strip() and not candidate.startswith((" ", "\t")):
                    break
                stop += 1
            yield index, stop
            index = stop
        else:
            index += 1


def normalize_yaml_text(text: str) -> tuple[str, list[str]]:
    bounds = frontmatter_bounds(text)
    if bounds is None:
        return text, []
    start, end = bounds
    lines = text[start:end].splitlines(keepends=True)
    changed: list[str] = []
    for block_start, block_stop in list(block_spans(lines)):
        for index in range(block_start, block_stop):
            match = ZERO_LINE.match(lines[index].rstrip("\n"))
            if not match:
                continue
            key = match.group(1).split(":", 1)[0].strip()
            lines[index] = f"{match.group(1)}null{match.group(2)}\n"
            changed.append(key)
    if not changed:
        return text, []
    return text[:start] + "".join(lines) + text[end:], changed


def normalize_json_record(record: dict) -> list[str]:
    changed: list[str] = []
    if has_publisher_source(record):
        return changed
    for block_name in ("nutrition_per_100g", "micronutrients"):
        block = record.get(block_name)
        if isinstance(block, dict):
            for key, value in list(block.items()):
                if is_zero(value):
                    block[key] = None
                    changed.append(f"{block_name}.{key}")
    return changed


def iter_ingredient_json(include_pending: bool):
    for path in sorted(SITE_INGREDIENTS.rglob("*.json")):
        if "pending_review" in path.parts and not include_pending:
            continue
        yield path


def iter_markdown():
    for path in sorted(ROOT_INGREDIENTS.rglob("*.md")):
        yield path
    for tree in DISH_TREES:
        if tree.is_dir():
            yield from sorted(tree.rglob("*.md"))


def process(mode: str, include_pending: bool) -> int:
    files_changed = 0
    fields_changed = 0
    hits: list[str] = []
    for path in iter_ingredient_json(include_pending):
        raw = path.read_text(encoding="utf-8")
        record = json.loads(raw)
        changed = normalize_json_record(record)
        if not changed:
            continue
        fields_changed += len(changed)
        files_changed += 1
        hits.append(f"{path.relative_to(REPO)}: {', '.join(changed)}")
        if mode == "apply":
            path.write_text(
                json.dumps(record, indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
    for path in iter_markdown():
        raw = path.read_text(encoding="utf-8")
        new_text, changed = normalize_yaml_text(raw)
        if not changed:
            continue
        fields_changed += len(changed)
        files_changed += 1
        hits.append(f"{path.relative_to(REPO)}: {', '.join(sorted(set(changed)))}")
        if mode == "apply":
            path.write_text(new_text, encoding="utf-8")

    if mode == "check":
        for line in hits[:40]:
            print(line)
        if hits:
            print(f"{files_changed} files still carry {fields_changed} unsourced zero values")
            return 1
        print("nutrition: no unsourced zeros")
        return 0
    verb = "would change" if mode == "dry-run" else "changed"
    print(f"{verb} {files_changed} files, {fields_changed} zero fields -> null")
    if mode == "dry-run":
        for line in hits[:15]:
            print(line)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true")
    group.add_argument("--apply", action="store_true")
    group.add_argument("--check", action="store_true")
    parser.add_argument("--include-pending", action="store_true")
    args = parser.parse_args()
    mode = "apply" if args.apply else "check" if args.check else "dry-run"
    return process(mode, args.include_pending)


if __name__ == "__main__":
    sys.exit(main())
