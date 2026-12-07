#!/usr/bin/env python3
"""Gate Wikipedia attribution, and optionally tag the affected dish cards.

A dish "cites Wikipedia" when any of these is true:

* its front matter has a ``*.wikipedia.org`` URL;
* its source name or notes mention Wikipedia;
* its body text mentions Wikipedia.

Every such card must declare ``source_license: CC-BY-SA-4.0`` and
``NOTICE.md`` must carry the licence URL and the attribution criterion.  The
licence of the repository is unchanged: the field describes the licence of the
adapted Wikipedia material, not of the GOS card.

Usage:
    python3 automation/check-wikipedia-attribution.py            # gate
    python3 automation/check-wikipedia-attribution.py --list     # affected cards
    python3 automation/check-wikipedia-attribution.py --tag      # add the field
"""
from __future__ import annotations

import argparse
import pathlib
import re
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
NOTICE = REPO / "NOTICE.md"
LICENSE_ID = "CC-BY-SA-4.0"
LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/"
WIKI = re.compile(r"wikipedia", re.I)


def split_frontmatter(text: str):
    if not text.startswith("---\n"):
        return None, "", text
    end = text.find("\n---\n", 4)
    if end == -1:
        return None, "", text
    raw = text[4:end]
    try:
        data = yaml.safe_load(raw)
    except yaml.YAMLError:
        return None, "", text
    return (data if isinstance(data, dict) else {}, raw, text[end:])


def cites_wikipedia(data: dict, body: str) -> bool:
    source = data.get("source")
    if isinstance(source, dict):
        for key in ("name", "url", "notes"):
            if WIKI.search(str(source.get(key, ""))):
                return True
    return bool(WIKI.search(body))


def tag_text(text: str) -> tuple[str, bool]:
    parsed = split_frontmatter(text)
    if parsed[0] is None:
        return text, False
    data, raw, tail = parsed
    if "source_license" in raw:
        return text, False
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        if line.rstrip("\n") == "license: AGPL-3.0-or-later":
            lines.insert(index + 1, f"source_license: {LICENSE_ID}\n")
            return "".join(lines), True
    return text, False


def notice_ok() -> list[str]:
    errors = []
    if not NOTICE.is_file():
        return ["NOTICE.md is missing"]
    text = NOTICE.read_text(encoding="utf-8")
    for needle in (
        "CC BY-SA 4.0",
        LICENSE_URL,
        "Wikipedia",
        "source_license",
    ):
        if needle not in text:
            errors.append(f"NOTICE.md is missing {needle!r}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--tag", action="store_true")
    args = parser.parse_args()

    affected: list[pathlib.Path] = []
    missing: list[pathlib.Path] = []
    tagged = 0
    for tree in DISH_TREES:
        if not tree.is_dir():
            continue
        for path in sorted(tree.rglob("*.md")):
            text = path.read_text(encoding="utf-8")
            parsed = split_frontmatter(text)
            if parsed[0] is None:
                continue
            data, _raw, tail = parsed
            if not cites_wikipedia(data, tail):
                continue
            affected.append(path)
            if str(data.get("source_license", "")) != LICENSE_ID:
                missing.append(path)
                if args.tag:
                    new_text, changed = tag_text(text)
                    if changed:
                        path.write_text(new_text, encoding="utf-8")
                        tagged += 1

    if args.list:
        for path in affected:
            print(path.relative_to(REPO))
        print(f"{len(affected)} cards cite Wikipedia")
        return 0
    if args.tag:
        print(f"tagged {tagged} cards with source_license: {LICENSE_ID}")
        return 0

    errors = notice_ok()
    if missing:
        errors.append(f"{len(missing)} Wikipedia-citing cards lack {LICENSE_ID}")
    print(f"wikipedia-citing cards={len(affected)} missing={len(missing)}")
    if errors:
        print("WIKIPEDIA ATTRIBUTION VIOLATIONS")
        for line in errors:
            print(line)
        return 1
    print("WIKIPEDIA ATTRIBUTION OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
