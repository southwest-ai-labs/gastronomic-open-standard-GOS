#!/usr/bin/env python3
"""Restore biological zeros and record whether nutrition has a verified source.

The previous pass turned unsourced zeros into null. That was wrong: a zero is
a datum (salt has no protein, oil has no fiber), and null made
``nutritionFor`` drop fields and report incomplete totals. This script puts
back exactly the zeros that exist in ``origin/develop`` and leaves null only
where the original record had null or no key.

It also adds ``nutrition_source_status`` to every ingredient JSON:
``verified`` only when a source URL is recorded as ``ok`` in
``automation/source-validation.json``, ``missing`` otherwise.

Usage:
    python3 automation/restore_nutrition.py --dry-run
    python3 automation/restore_nutrition.py --apply
    python3 automation/restore_nutrition.py --check
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import subprocess
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
SITE_INGREDIENTS = REPO / "site" / "src" / "content" / "ingredients"
ROOT_INGREDIENTS = REPO / "ingredients"
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
VALIDATION = REPO / "automation" / "source-validation.json"
BLOCKS = ("nutrition", "nutrition_per_serving", "nutrition_per_100g", "micronutrients")
ZERO_LINE = re.compile(r"^(\s+)([A-Za-z0-9_]+):\s*null(\s*(?:#.*)?)$")


def develop_text(relative: pathlib.Path) -> str | None:
    result = subprocess.run(
        ["git", "show", f"origin/develop:{relative.as_posix()}"],
        cwd=REPO,
        text=True,
        capture_output=True,
    )
    return result.stdout if result.returncode == 0 else None


def frontmatter(text: str):
    if not text.startswith("---\n"):
        return None, None, text
    end = text.find("\n---\n", 4)
    if end == -1:
        return None, None, text
    try:
        data = yaml.safe_load(text[4:end])
    except yaml.YAMLError:
        return None, None, text
    return (data if isinstance(data, dict) else {}), (4, end + 1), text


def nested_get(block, path):
    value = block
    for key in path:
        if not isinstance(value, dict) or key not in value:
            return None
        value = value[key]
    return value


def block_spans(lines):
    for index, line in enumerate(lines):
        name = line.rstrip("\n").split(":", 1)[0]
        if line.startswith(name + ":") and name in BLOCKS:
            stop = index + 1
            while stop < len(lines):
                candidate = lines[stop]
                if candidate.strip() and not candidate.startswith((" ", "\t")):
                    break
                stop += 1
            yield name, index, stop


def restore_yaml(text: str, original: dict) -> tuple[str, int]:
    front, bounds, _tail = frontmatter(text)
    if front is None or bounds is None:
        return text, 0
    start, end = bounds
    lines = text[start:end].splitlines(keepends=True)
    restored = 0
    for name, first, last in list(block_spans(lines)):
        block = original.get(name)
        if not isinstance(block, dict):
            continue
        stack: list[tuple[int, str]] = []
        for index in range(first + 1, last):
            line = lines[index]
            match = ZERO_LINE.match(line.rstrip("\n"))
            indent = len(line) - len(line.lstrip(" "))
            key_match = re.match(r"^(\s+)([A-Za-z0-9_]+):", line)
            if not key_match:
                continue
            key = key_match.group(2)
            while stack and stack[-1][0] >= indent:
                stack.pop()
            path = [item[1] for item in stack] + [key]
            if match:
                old = nested_get(block, path)
                if isinstance(old, (int, float)) and not isinstance(old, bool) and old == 0:
                    lines[index] = f"{match.group(1)}{key}: 0{match.group(3)}\n"
                    restored += 1
            stack.append((indent, key))
    return text[:start] + "".join(lines) + text[end:], restored


def restore_json(record: dict, original: dict) -> int:
    restored = 0
    for name in ("nutrition_per_100g", "micronutrients"):
        block = record.get(name)
        source = original.get(name)
        if not isinstance(block, dict) or not isinstance(source, dict):
            continue
        for key, value in list(block.items()):
            if value is None:
                old = source.get(key)
                if isinstance(old, (int, float)) and not isinstance(old, bool) and old == 0:
                    block[key] = 0
                    restored += 1
    return restored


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
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true")
    group.add_argument("--apply", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    mode = "apply" if args.apply else "check" if args.check else "dry-run"

    artifact = json.loads(VALIDATION.read_text(encoding="utf-8"))
    verdicts = {url: item["verdict"] for url, item in artifact["urls"].items()}
    files = 0
    restored = 0
    metadata_changed = 0
    pending: list[str] = []

    for path in sorted(SITE_INGREDIENTS.rglob("*.json")):
        relative = path.relative_to(REPO)
        original_text = develop_text(relative)
        if original_text is None:
            continue
        try:
            original = json.loads(original_text)
        except json.JSONDecodeError:
            continue
        record = json.loads(path.read_text(encoding="utf-8"))
        count = restore_json(record, original)
        status = "verified" if has_verified_source(record, verdicts) else "missing"
        metadata = record.get("nutrition_source_status") != status
        if count or metadata:
            files += 1
            restored += count
            metadata_changed += 1 if metadata else 0
            pending.append(str(relative))
            if mode == "apply":
                record["nutrition_source_status"] = status
                path.write_text(
                    json.dumps(record, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8",
                )

    markdown_paths = list(ROOT_INGREDIENTS.rglob("*.md"))
    for tree in DISH_TREES:
        markdown_paths.extend(tree.rglob("*.md"))
    for path in sorted(markdown_paths):
        relative = path.relative_to(REPO)
        original_text = develop_text(relative)
        if original_text is None:
            continue
        original_front, _, _ = frontmatter(original_text)
        if not isinstance(original_front, dict):
            continue
        text = path.read_text(encoding="utf-8")
        new_text, count = restore_yaml(text, original_front)
        if count:
            files += 1
            restored += count
            pending.append(str(relative))
            if mode == "apply":
                path.write_text(new_text, encoding="utf-8")

    if mode == "check":
        for line in pending[:30]:
            print(line)
        if pending:
            print(f"{len(pending)} files still differ from origin/develop zeros")
            return 1
        print("nutrition: develop zeros restored; metadata present")
        return 0
    verb = "would change" if mode == "dry-run" else "changed"
    print(
        f"{verb} {files} files, restored {restored} zeros, "
        f"metadata updates {metadata_changed}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
