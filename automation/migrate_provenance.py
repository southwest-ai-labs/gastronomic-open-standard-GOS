#!/usr/bin/env python3
"""Replace circular/pending dish provenance with an explicit status.

Rules (T3.1, docs/audit/PLAN-EJECUCION-2026-12-07.md):

* a dish whose only source is ``url: pending`` loses the fake source block and
  gains ``source_status: missing``;
* a dish that names the GOS database as its source but carries a real external
  URL keeps the URL, gains ``source_status: url_only`` and gets the publisher
  name derived from that URL's host.  The old name is not repeated because it
  was circular, not because the URL is wrong;
* a dish pointing at gastrostandard.org is circular even with a URL: it is
  migrated to ``source_status: missing``.

Nothing is invented: no URL is added or rewritten, and a host with no known
publisher name is recorded verbatim as the publisher.

Usage:
    python3 automation/migrate_provenance.py --dry-run
    python3 automation/migrate_provenance.py --apply
    python3 automation/migrate_provenance.py --check
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
CIRCULAR_HOSTS = ("gastrostandard.org", "gos.swal.network")
PUBLISHERS = {
    "hi.wikipedia.org": "Wikipedia (Hindi)",
    "ja.wikipedia.org": "Wikipedia (Japanese)",
    "en.wikipedia.org": "Wikipedia (English)",
    "es.wikipedia.org": "Wikipedia (Spanish)",
    "food.ndtv.com": "NDTV Food",
    "park.ajinomoto.co.jp": "Ajinomoto Park",
    "www.dhakatribune.com": "Dhaka Tribune",
    "thehindu.com": "The Hindu",
    "www.nhk.or.jp": "NHK",
    "www.prothomalo.com": "Prothom Alo",
}
GOS_NAME = re.compile(r"GOS\b|Gastronomic Open Standard", re.I)
PENDING = "pending"


def host_of(url: str) -> str:
    match = re.match(r"https?://([^/]+)", url)
    return match.group(1).lower() if match else ""


def publisher_for(url: str) -> str:
    host = host_of(url)
    return PUBLISHERS.get(host, host or "external source")


def frontmatter_bounds(text: str):
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---\n", 4)
    if end == -1:
        return None
    return 4, end + 1  # body start of the opening line, end of frontmatter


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


def parse_source(lines: list[str]):
    span = source_span(lines)
    if span is None:
        return None, None
    start, stop = span
    block = "".join(lines[start:stop])
    try:
        parsed = yaml.safe_load(block) or {}
    except yaml.YAMLError:
        parsed = {}
    source = parsed.get("source") if isinstance(parsed, dict) else None
    return (span, source if isinstance(source, dict) else {})


def dump_scalar(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def strip_gos_notes(lines: list[str], span):
    """Remove a ``notes:`` line that only repeats the circular GOS origin."""
    start, stop = span
    for index in range(start, stop):
        line = lines[index]
        if "GOS" in line and re.match(r"^\s+notes:", line):
            return lines[:index] + lines[index + 1 :]
    return None


def migrate_text(text: str):
    """Return (new_text, action) where action is missing/url_only/notes/None."""
    bounds = frontmatter_bounds(text)
    if bounds is None:
        return text, None
    start, end = bounds
    head = text[:start]
    front = text[start:end]
    tail = text[end:]
    lines = front.splitlines(keepends=True)

    span, source = parse_source(lines)
    if span is None or not isinstance(source, dict):
        return text, None
    name = str(source.get("name", ""))
    url = str(source.get("url", "")).strip()
    if PENDING in url:
        replacement = ["source_status: missing\n"]
        action = "missing"
    elif GOS_NAME.search(name):
        if host_of(url) and any(host_of(url).endswith(h) for h in CIRCULAR_HOSTS):
            replacement = ["source_status: missing\n"]
            action = "missing"
        elif url.startswith(("http://", "https://")):
            rebuilt = ["source:\n", f"  name: {dump_scalar(publisher_for(url))}\n", f"  url: {dump_scalar(url)}\n"]
            if source.get("date_retrieved"):
                rebuilt.append(f"  date_retrieved: {dump_scalar(str(source['date_retrieved']))}\n")
            notes = str(source.get("notes", "")).strip()
            if notes and not GOS_NAME.search(notes):
                rebuilt.append(f"  notes: {dump_scalar(notes)}\n")
            rebuilt.append("source_status: url_only\n")
            replacement = rebuilt
            action = "url_only"
        else:
            cleaned = strip_gos_notes(lines, span)
            if cleaned is not None:
                return head + "".join(cleaned) + tail, "notes"
            return text, None
    else:
        cleaned = strip_gos_notes(lines, span)
        if cleaned is not None:
            return head + "".join(cleaned) + tail, "notes"
        return text, None

    first, last = span
    new_lines = lines[:first] + replacement + lines[last:]
    return head + "".join(new_lines) + tail, action


def iter_files():
    for tree in TREES:
        if tree.is_dir():
            yield from sorted(tree.rglob("*.md"))


def run(mode: str) -> int:
    counts = {"missing": 0, "url_only": 0, "notes": 0}
    changed_files = 0
    problems = []
    for path in iter_files():
        text = path.read_text(encoding="utf-8")
        new_text, action = migrate_text(text)
        if action is None:
            continue
        counts[action] += 1
        if new_text != text:
            changed_files += 1
            if mode == "apply":
                path.write_text(new_text, encoding="utf-8")
        if mode == "check":
            problems.append(f"{path.relative_to(REPO)} still has {action} migration pending")
    if mode == "check":
        for line in problems[:20]:
            print(line)
        if problems:
            print(f"{len(problems)} files still need the provenance migration")
            return 1
        print("provenance: no pending migration")
        return 0
    verb = "would change" if mode == "dry-run" else "changed"
    print(
        f"{verb} {changed_files} files "
        f"(source_status missing={counts['missing']}, url_only={counts['url_only']}, "
        f"circular notes removed={counts['notes']})"
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", help="report without writing")
    group.add_argument("--apply", action="store_true", help="write the migration")
    group.add_argument("--check", action="store_true", help="fail if any file still needs it")
    args = parser.parse_args()
    if args.apply:
        return run("apply")
    if args.check:
        return run("check")
    return run("dry-run")


if __name__ == "__main__":
    sys.exit(main())
