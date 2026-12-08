#!/usr/bin/env python3
"""Apply the recorded URL verdicts to dish provenance.

* ``gone`` / ``mismatch``: the source cannot support the card. Remove the
  source block (name, URL, notes) and set ``source_status: missing``. No
  replacement URL is invented.
* ``blocked`` (HTTP 403): the page exists but cannot be read. Keep the URL,
  set ``source_status: unverifiable`` and remove any CC BY-SA claim, because
  the licence cannot be attributed to a page that was never read.
* ``ok``: keep ``url_only``.

Runs on ``dishes/`` and its generated mirror. ``--check`` fails while a file
still needs the change.

Usage:
    python3 automation/apply_source_validation.py --dry-run
    python3 automation/apply_source_validation.py --apply
    python3 automation/apply_source_validation.py --check
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
VALIDATION = REPO / "automation" / "source-validation.json"
TARGET_STATUSES = {"url_only", "unverifiable"}


def split_frontmatter(text: str):
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---\n", 4)
    if end == -1:
        return None
    try:
        data = yaml.safe_load(text[4:end])
    except yaml.YAMLError:
        return None
    return data if isinstance(data, dict) else None


def source_span(lines: list[str]):
    for index, line in enumerate(lines):
        if line.rstrip("\n") == "source:":
            stop = index + 1
            while stop < len(lines):
                candidate = lines[stop]
                if candidate.strip() and not candidate.startswith((" ", "\t")):
                    break
                stop += 1
            return index, stop
    return None


def migrate_text(text: str, verdict: str):
    front = split_frontmatter(text)
    if not front or front.get("source_status") not in TARGET_STATUSES:
        return text, None
    start = 4
    end = text.find("\n---\n", 4) + 1
    lines = text[start:end].splitlines(keepends=True)
    span = source_span(lines)
    if span is None:
        return text, None

    if verdict in {"gone", "mismatch"}:
        first, last = span
        kept = [
            line
            for line in lines[:first] + lines[last:]
            if not line.startswith("source_status:")
            and not line.startswith("source_license:")
        ]
        if kept and not kept[-1].endswith("\n"):
            kept[-1] += "\n"
        kept.append("source_status: missing\n")
        lines = kept
        action = "missing"
    elif verdict == "blocked":
        if front.get("source_status") == "unverifiable" and not any(
            line.startswith("source_license:") for line in lines
        ):
            return text, None
        for index, line in enumerate(lines):
            if line.startswith("source_status:"):
                lines[index] = "source_status: unverifiable\n"
                break
        action = "unverifiable"
    else:
        return text, None

    lines = [line for line in lines if not line.startswith("source_license:")]
    return text[:start] + "".join(lines) + text[end:], action


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true")
    group.add_argument("--apply", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    mode = "apply" if args.apply else "check" if args.check else "dry-run"

    artifact = json.loads(VALIDATION.read_text(encoding="utf-8"))
    verdicts = {
        url: item["verdict"] for url, item in artifact["urls"].items()
    }
    counts = {"missing": 0, "unverifiable": 0}
    changed = 0
    pending: list[str] = []
    for tree in TREES:
        for path in sorted(tree.rglob("*.md")):
            text = path.read_text(encoding="utf-8")
            front = split_frontmatter(text)
            if not front or front.get("source_status") not in TARGET_STATUSES:
                continue
            source = front.get("source")
            url = str(source.get("url", "")).strip() if isinstance(source, dict) else ""
            verdict = verdicts.get(url)
            if verdict is None:
                print(f"no validation for {path.relative_to(REPO)}: {url}", file=sys.stderr)
                return 1
            new_text, action = migrate_text(text, verdict)
            if action is None:
                continue
            counts[action] += 1
            changed += 1
            pending.append(f"{path.relative_to(REPO)}: {action}")
            if mode == "apply":
                path.write_text(new_text, encoding="utf-8")
    if mode == "check":
        for line in pending[:30]:
            print(line)
        if pending:
            print(f"{len(pending)} files still need the source validation applied")
            return 1
        print("source validation: applied")
        return 0
    verb = "would change" if mode == "dry-run" else "changed"
    print(
        f"{verb} {changed} files "
        f"(missing={counts['missing']}, unverifiable={counts['unverifiable']})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
