#!/usr/bin/env python3
"""Regenerate the content indexes and the two list pages.

Design notes
------------
This script is **idempotent**: running it on a clean checkout rewrites the
generated files identically, so `git status` stays clean.

That property is deliberate and load-bearing. The blog/video list pages are
hand-polished (they carry a `cyber-hero` block, a zh-CN `lang`, and curated
display titles), and `assets/site/generated-list-pages.css` is hand-authored.
An earlier revision of this script embedded plainer templates and overwrote all
of that on every run, silently degrading the live site.

Two rules keep it safe:

1. The HTML templates below must reproduce the committed pages exactly. If you
   restyle a list page, edit the page *and* the template together.
2. `generated-list-pages.css` is written only when missing (the same convention
   `extract_inline_css.py` uses for `base.css`), so the hand-authored
   stylesheet is never clobbered.

Display titles come from `extract_title` unless listed in the override maps
below. The overrides are the single source of truth for both the JSON indexes
and the rendered list pages, which is what keeps the two in sync.
"""
from __future__ import annotations

import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = ROOT / "content" / "index"
BLOG_DIR = ROOT / "pages" / "blog"
VIDEO_ASSETS_DIR = ROOT / "assets" / "video"


TITLE_RE = re.compile(r"<title>(.*?)</title>", re.IGNORECASE | re.DOTALL)
HEADING_RE = re.compile(r"<h[1-3][^>]*>(.*?)</h[1-3]>", re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")


# Curated display titles, keyed by path relative to the collection root.
# Use these when the on-page heading is not the wording you want in a listing.
BLOG_TITLE_OVERRIDES = {
    "Hanoi/index.html": "Tower of Hanoi Solver",
    "golden-ratio/index.html": "Luffy danbulao",
    "radix/radix.html": "Radix",
    "seu.bbq/seu.bbq.html": "SEU Love Story",
    "simpsons-paradox/simpsons-paradox.html": "Simpson's Paradox",
    "what-cs-majors-should-know.html": "What CS Majors Should Know",
}

VIDEO_TITLE_OVERRIDES = {
    "yunzhong-tanhuashou.mp4": "云中探花手",
}


def extract_title(html: str, fallback: str) -> str:
    heading = HEADING_RE.search(html)
    if heading:
        text = TAG_RE.sub("", heading.group(1))
        text = re.sub(r"\s+", " ", text).strip()
        if text:
            return text

    match = TITLE_RE.search(html)
    if match:
        title = re.sub(r"\s+", " ", match.group(1)).strip()
        if title:
            return title
    return fallback


def humanize_filename(stem: str) -> str:
    return re.sub(r"[-_]+", " ", stem).strip() or stem


def collect_blog_items() -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    for path in sorted(BLOG_DIR.rglob("*.html")):
        rel = path.relative_to(BLOG_DIR).as_posix()
        if rel == "index.html":
            continue
        html = path.read_text(encoding="utf-8")
        title = BLOG_TITLE_OVERRIDES.get(rel) or extract_title(html, path.stem)
        items.append({"title": title, "href": f"/pages/blog/{rel}"})
    return items


def collect_video_items() -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    if not VIDEO_ASSETS_DIR.exists():
        return items
    for path in sorted(VIDEO_ASSETS_DIR.glob("*.mp4")):
        rel = path.relative_to(ROOT).as_posix()
        title = VIDEO_TITLE_OVERRIDES.get(path.name) or humanize_filename(path.stem)
        items.append({"title": title, "src": f"/{rel}"})
    return items


def write_json(name: str, payload: list[dict[str, str]]) -> None:
    CONTENT_DIR.mkdir(parents=True, exist_ok=True)
    (CONTENT_DIR / f"{name}.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def render_blog_index(items: list[dict[str, str]]) -> str:
    lines = "\n".join(
        f'        <li><a href="{item["href"]}">{item["title"]}</a></li>'
        for item in items
    )
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Blog · Luffy's Space</title>
    <link rel="shortcut icon" href="/favicon.ico">
    <link rel="stylesheet" href="/assets/site/base.css">
    <script src="/assets/js/theme.js"></script>
    <link rel="stylesheet" href="/assets/site/generated-list-pages.css">
</head>
<body class="list-page blog-page">

<div class="wrap">
    <div class="cyber-hero">
        <h1>Blog Articles</h1>
        <p class="subtitle">随笔 · 技术 · 生活</p>
    </div>

    <ul>
{lines}
    </ul>
</div>

<script src="/assets/js/nav.js"></script>
</body>
</html>
"""


def render_video_index(items: list[dict[str, str]]) -> str:
    cards = "\n".join(
        f"""    <section class="video-card">
        <h2>{item["title"]}</h2>
        <video controls preload="metadata">
            <source src="{item["src"]}" type="video/mp4">
        </video>
    </section>"""
        for item in items
    )
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Video · Luffy's Space</title>
    <link rel="shortcut icon" href="/favicon.ico">
    <link rel="stylesheet" href="/assets/site/base.css">
    <script src="/assets/js/theme.js"></script>
    <link rel="stylesheet" href="/assets/site/generated-list-pages.css">
</head>
<body class="list-page video-page">

<div class="wrap">
    <div class="cyber-hero">
        <h1>Video Gallery</h1>
        <p class="subtitle">League of Legends · 精彩集锦</p>
    </div>

{cards}
</div>

<script src="/assets/js/nav.js"></script>
</body>
</html>
"""


def ensure_generated_css() -> None:
    """Create the list-page stylesheet only if it is missing.

    The committed stylesheet is hand-authored and must never be overwritten;
    the fallback below only exists so a fresh checkout can still render.
    """
    css_path = ROOT / "assets" / "site" / "generated-list-pages.css"
    if css_path.exists():
        return
    css_path.parent.mkdir(parents=True, exist_ok=True)
    css_path.write_text(
        """.list-page {
  min-height: 100vh;
  padding: 40px 16px;
}
.list-page .wrap {
  max-width: 1080px;
  margin: 0 auto;
  padding: 24px;
}
.list-page h1 { margin: 0 0 16px; }
.blog-page ul { margin: 0; padding-left: 20px; }
.blog-page li { margin: 8px 0; }
.video-card { margin-bottom: 24px; }
.video-card h2 { margin: 0 0 8px; font-size: 22px; }
.video-card video { width: 100%; border-radius: 8px; background: #000; }
""",
        encoding="utf-8",
    )


def main() -> None:
    blog_items = collect_blog_items()
    video_items = collect_video_items()

    write_json("blog", blog_items)
    write_json("video", video_items)
    ensure_generated_css()

    (BLOG_DIR / "index.html").write_text(render_blog_index(blog_items), encoding="utf-8")
    (ROOT / "pages" / "video" / "index.html").write_text(
        render_video_index(video_items), encoding="utf-8"
    )
    print(f"Generated blog index ({len(blog_items)} items) and video index ({len(video_items)} items).")


if __name__ == "__main__":
    main()
