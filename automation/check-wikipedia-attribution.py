#!/usr/bin/env python3
"""Attribute Wikipedia only when the cited page was actually verified.

A card is covered when ``source.url`` is a Wikipedia URL whose entry in
``automation/source-validation.json`` has verdict ``ok`` (HTTP 200 and a sane
page title). Cards whose Wikipedia URL returned 403/404 or a different recipe
carry no CC BY-SA claim: the licence cannot be attributed to a page nobody
could read.

Usage:
    python3 automation/check-wikipedia-attribution.py            # gate
    python3 automation/check-wikipedia-attribution.py --list     # verified cards
    python3 automation/check-wikipedia-attribution.py --sync     # set the field
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
VALIDATION = REPO / "automation" / "source-validation.json"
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
    return (data if isinstance(data, dict) else {}), raw, text[end:]


def verified_wikipedia_url(front: dict, verdicts: dict) -> str | None:
    source = front.get("source")
    if not isinstance(source, dict):
        return None
    url = str(source.get("url", "")).strip()
    if "wikipedia.org" not in url:
        return None
    return url if verdicts.get(url) == "ok" else None


def set_tag(text: str, wanted: bool) -> tuple[str, bool]:
    lines = text.splitlines(keepends=True)
    has = any(line.startswith("source_license:") for line in lines)
    if wanted and not has:
        for index, line in enumerate(lines):
            if line.rstrip("\n") == "license: AGPL-3.0-or-later":
                lines.insert(index + 1, f"source_license: {LICENSE_ID}\n")
                return "".join(lines), True
        return text, False
    if not wanted and has:
        lines = [line for line in lines if not line.startswith("source_license:")]
        return "".join(lines), True
    return text, False


def notice_ok() -> list[str]:
    errors = []
    if not NOTICE.is_file():
        return ["NOTICE.md is missing"]
    text = NOTICE.read_text(encoding="utf-8")
    for needle in ("CC BY-SA 4.0", LICENSE_URL, "Wikipedia", "source_license"):
        if needle not in text:
            errors.append(f"NOTICE.md is missing {needle!r}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--sync", action="store_true")
    args = parser.parse_args()

    artifact = json.loads(VALIDATION.read_text(encoding="utf-8"))
    verdicts = {
        url: item["verdict"] for url, item in artifact["urls"].items()
    }
    verified: list[pathlib.Path] = []
    stale: list[pathlib.Path] = []
    unverified_mentions = 0
    synced = 0
    for tree in DISH_TREES:
        if not tree.is_dir():
            continue
        for path in sorted(tree.rglob("*.md")):
            text = path.read_text(encoding="utf-8")
            front, raw, body = split_frontmatter(text)
            if front is None:
                continue
            url = verified_wikipedia_url(front, verdicts)
            has_tag = "source_license:" in raw
            if url:
                verified.append(path)
                if not has_tag:
                    if args.sync:
                        new_text, changed = set_tag(text, True)
                        if changed:
                            path.write_text(new_text, encoding="utf-8")
                            synced += 1
            else:
                if has_tag:
                    stale.append(path)
                    if args.sync:
                        new_text, changed = set_tag(text, False)
                        if changed:
                            path.write_text(new_text, encoding="utf-8")
                            synced += 1
                if WIKI.search(raw) or WIKI.search(body):
                    unverified_mentions += 1

    if args.list:
        for path in verified:
            print(path.relative_to(REPO))
        print(f"{len(verified)} cards cite a verified Wikipedia page")
        return 0
    if args.sync:
        print(f"synced {synced} cards; verified={len(verified)} stale_tags={len(stale)}")
        return 0

    errors = notice_ok()
    if stale:
        errors.append(
            f"{len(stale)} cards claim {LICENSE_ID} without a verified Wikipedia URL"
        )
    print(
        f"verified wikipedia cards={len(verified)} "
        f"stale claims={len(stale)} "
        f"unverified mentions={unverified_mentions}"
    )
    if errors:
        print("WIKIPEDIA ATTRIBUTION VIOLATIONS")
        for line in errors:
            print(line)
        return 1
    print("WIKIPEDIA ATTRIBUTION OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
