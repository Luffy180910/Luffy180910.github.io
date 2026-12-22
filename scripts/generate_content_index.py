#!/usr/bin/env python3
"""Regenerate the content indexes and the blog list page.

Scope
-----
| Output                        | Generated? |
| ----------------------------- | ---------- |
| `content/index/blog.json`     | yes        |
| `content/index/video.json`    | yes        |
| `pages/blog/index.html`       | yes        |
| `pages/video/index.html`      | **no** — hand-maintained gallery |
| `assets/site/generated-list-pages.css` | only if missing |

The video page was hand-rewritten into a poster grid driven by
`pages/video/videos.js` + `assets/site/pages/video__index.css`. Rendering it from a
template here would overwrite that work, so this script deliberately only
maintains its data (`video.json`) and leaves the markup alone.

Design notes
------------
The script is **idempotent**: running it on a clean checkout rewrites the
generated files identically, so `git status` stays clean.

That property is load-bearing for the blog index: the page is hand-polished (it
carries a `cyber-hero` block, a zh-CN `lang`, and curated display titles), and an
earlier revision of this script embedded a plainer template that overwrote all of
it on every run, silently degrading the live site.

Two rules keep it safe:

1. `render_blog_index` must reproduce `pages/blog/index.html` exactly. If you
   restyle that page, edit the page *and* the template together —
   `test_rendered_blog_index_matches_committed_page` enforces this.
2. `generated-list-pages.css` is written only when missing, so the
   hand-authored stylesheet is never clobbered.

Display titles come from `extract_title` unless listed in the override maps
below. The overrides are the single source of truth for both the JSON indexes
and the rendered list page, which is what keeps the two in sync.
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
    "seu.bbq/seu.bbq.html": "SEU Love Story",
    "what-cs-majors-should-know.html": "What CS Majors Should Know（节选摘译）",
}

# The picture the listing shows beside each title: a figure from
# scripts/generate_figures.py, a cover photo, or a line of verse. A post
# missing from this map is listed by title alone, so adding one is optional.
BLOG_PLATES = {
    "floyd/floyd.html": ("figure", "dither"),
    "seu.bbq/seu.bbq.html": ("figure", "cardioid"),
    "what-cs-majors-should-know.html": ("figure", "btree"),
    "春游梅花山/春游梅花山.html": ("photo", "/assets/site/media/covers/plum.jpg"),
    "滕王阁序.html": ("verse", ("落霞与孤鹜齐飞", "秋水共长天一色")),
}

# Pages kept alive for direct links but intentionally hidden from the public blog list.
BLOG_UNLISTED = {
    "daily.html",
}

VIDEO_TITLE_OVERRIDES = {
    "yunzhong-tanhuashou.mp4": "云中探花手",
}


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def extract_title(html: str, fallback: str) -> str:
    heading = HEADING_RE.search(html)
    if heading and (text := _squash(TAG_RE.sub("", heading.group(1)))):
        return text
    match = TITLE_RE.search(html)
    if match and (title := _squash(match.group(1))):
        return title
    return fallback


def humanize_filename(stem: str) -> str:
    return re.sub(r"[-_]+", " ", stem).strip() or stem


def collect_blog_items() -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    for path in sorted(BLOG_DIR.rglob("*.html")):
        rel = path.relative_to(BLOG_DIR).as_posix()
        if rel == "index.html" or rel in BLOG_UNLISTED:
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


def render_plate(rel: str) -> str:
    kind, value = BLOG_PLATES.get(rel, ("", ""))
    if kind == "figure":
        inner = (
            '<svg viewBox="0 0 320 200" aria-hidden="true">'
            f'<use href="/assets/site/media/figures/{value}.svg#fig"></use></svg>'
        )
    elif kind == "photo":
        inner = f'<img src="{value}" alt="" loading="lazy">'
    elif kind == "verse":
        inner = f'<span class="fig-plate__verse" aria-hidden="true">{"<br>".join(value)}</span>'
    else:
        return ""
    return f'\n            <div class="fig-plate">{inner}</div>'


def render_blog_row(item: dict[str, str]) -> str:
    rel = item["href"].removeprefix("/pages/blog/")
    return (
        f'        <li><a href="{item["href"]}">{render_plate(rel)}\n'
        f'            <h2>{item["title"]}</h2>\n'
        "        </a></li>"
    )


def render_blog_index(items: list[dict[str, str]]) -> str:
    lines = "\n".join(render_blog_row(item) for item in items)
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
        <span class="eyebrow">§ 1 · Essays &amp; Archives</span>
        <h1>文章</h1>
        <p class="subtitle">技术译文 · 影像随笔 · 古文收藏</p>
    </div>

    <ul class="post-list">
{lines}
    </ul>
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
    print(
        f"Generated blog index ({len(blog_items)} items) and video index "
        f"({len(video_items)} items). The video page is hand-maintained and left untouched."
    )


if __name__ == "__main__":
    main()
