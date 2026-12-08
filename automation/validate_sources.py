#!/usr/bin/env python3
"""Validate the external URLs GOS points at; do not trust the label.

Every dish with ``source_status: url_only`` and every ingredient source object
with a URL is checked once and recorded in ``automation/source-validation.json``.
The gate reads that artifact, so CI stays offline and deterministic.

Verdicts:
* ``ok``       HTTP 200 and the readable page matches the card (title keyword
               for Ajinomoto, sane title for Wikipedia);
* ``blocked``  HTTP 403: a bot wall, the content cannot be read;
* ``gone``     HTTP 404 or another 4xx/5xx;
* ``mismatch`` HTTP 200 but the page is another recipe.

Usage:
    python3 automation/validate_sources.py --write
    python3 automation/validate_sources.py --write --status-file /tmp/urlstatus.txt
"""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime
import html
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

import yaml

REPO = pathlib.Path(__file__).resolve().parents[1]
DISH_TREES = (REPO / "dishes", REPO / "site" / "src" / "content" / "dishes")
INGREDIENTS = REPO / "site" / "src" / "content" / "ingredients"
EXPECTATIONS = REPO / "automation" / "source-expectations.json"
OUTPUT = REPO / "automation" / "source-validation.json"
UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)
TITLE = re.compile(r"<title[^>]*>(.*?)</title>", re.S | re.I)
BAD_TITLE = re.compile(r"[\u2013\u2014\ufffd]")


def collect_urls() -> dict[str, list[str]]:
    urls: dict[str, list[str]] = {}
    for tree in DISH_TREES:
        for path in sorted(tree.rglob("*.md")):
            text = path.read_text(encoding="utf-8")
            if not text.startswith("---\n"):
                continue
            end = text.find("\n---\n", 4)
            if end == -1:
                continue
            try:
                front = yaml.safe_load(text[4:end]) or {}
            except yaml.YAMLError:
                continue
            if front.get("source_status") not in {"url_only", "unverifiable"}:
                continue
            source = front.get("source")
            if isinstance(source, dict):
                url = str(source.get("url", "")).strip()
                if url.startswith(("http://", "https://")):
                    urls.setdefault(url, []).append(str(path.relative_to(REPO)))
    for path in sorted(INGREDIENTS.rglob("*.json")):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        sources = record.get("sources")
        if not isinstance(sources, list):
            continue
        for item in sources:
            if isinstance(item, dict):
                url = str(item.get("url", "")).strip()
                if url.startswith(("http://", "https://")):
                    urls.setdefault(url, []).append(
                        str(path.relative_to(REPO))
                    )
    return urls


def fetch(url: str, timeout: float = 25.0) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read(400_000).decode("utf-8", errors="replace")
            return response.status, body
    except urllib.error.HTTPError as exc:
        return exc.code, ""
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        return 0, f"__ERROR__:{exc}"


def page_title(body: str) -> str:
    match = TITLE.search(body)
    return html.unescape(match.group(1)).strip() if match else ""


def classify(url: str, status: int, body: str, expectations: dict) -> dict:
    result = {"url": url, "status": status, "page_title": None, "verdict": None}
    if status == 0:
        result["verdict"] = "gone"
        result["error"] = body[:200]
        return result
    if status == 403:
        result["verdict"] = "blocked"
        return result
    if status != 200:
        result["verdict"] = "gone"
        return result
    title = page_title(body)
    result["page_title"] = title
    if "park.ajinomoto.co.jp" in url:
        expected = expectations.get(url, {}).get("must_include")
        if not expected or expected not in title:
            result["verdict"] = "mismatch"
            result["expected"] = expected
        else:
            result["verdict"] = "ok"
        return result
    if "wikipedia.org" in url:
        if not title or BAD_TITLE.search(title):
            result["verdict"] = "mismatch"
            result["reason"] = "corrupt or missing page title"
        else:
            result["verdict"] = "ok"
        return result
    if "fdc.nal.usda.gov" in url:
        result["verdict"] = "ok" if title else "gone"
        return result
    result["verdict"] = "ok"
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--status-file", type=pathlib.Path)
    parser.add_argument("--jobs", type=int, default=8)
    args = parser.parse_args()

    expectations = json.loads(EXPECTATIONS.read_text(encoding="utf-8"))
    urls = collect_urls()
    overrides = {}
    if args.status_file:
        for line in args.status_file.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            code, url = line.split(None, 1)
            overrides[url.strip()] = int(code)

    def check(url: str) -> dict:
        if url in overrides:
            status, body = overrides[url], ""
            if status == 200:
                live, body = fetch(url)
                if live == 200:
                    status = live
        else:
            status, body = fetch(url)
        return classify(url, status, body, expectations)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        rows = list(pool.map(check, sorted(urls)))

    counts = {}
    for row in rows:
        counts[row["verdict"]] = counts.get(row["verdict"], 0) + 1
    artifact = {
        "checked_at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "method": (
            "HTTP GET with browser UA; Ajinomoto pages must contain the recipe "
            "keyword in source-expectations.json; Wikipedia pages must return 200 "
            "with a non-corrupt title"
        ),
        "counts": counts,
        "urls": {row["url"]: row for row in rows},
        "used_by": {
            url: paths for url, paths in urls.items()
        },
    }
    print(json.dumps(counts, sort_keys=True))
    for row in rows:
        print(f"{row['status']:>3} {row['verdict']:<8} {row['url']}")
    if args.write:
        OUTPUT.write_text(
            json.dumps(artifact, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"wrote {OUTPUT.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
