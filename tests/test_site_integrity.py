"""Site-wide integrity checks.

These turn the conventions in AGENTS.md into failing tests, so an agent (or a
person) who forgets one finds out before pushing rather than after:

* every internal reference (href/src, CSS url(), JS and JSON paths) resolves
  to a committed file, with the exact case GitHub Pages will look for;
* no file hard-codes the site's own origin outside canonical / social meta;
* every page uses the shared skeleton (base.css -> theme.js -> page CSS, and
  nav.js at the end of <body>), and math pages load KaTeX in the right order;
* page stylesheets follow the path__name rule and belong to exactly one page;
* every page is reachable from another page unless it is deliberately noindex;
* the hand-written counts on index pages match the content they count.
"""
from __future__ import annotations

import json
import os
import re
import unicodedata
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT / "assets" / "vendor"
PAGE_CSS = ROOT / "assets" / "site" / "pages"

# Top-level directories that are not part of the served site, and build
# droppings to ignore at any depth.
SKIP_TOP = {"scripts", "tests"}
SKIP_ANY = {"node_modules", "__pycache__"}
# Third-party bundles committed beside the coursework that loads them.
VENDOR_FILES = {"three.js", "three-r134.js", "OBJloader.js", "OBJLoader.js", "dat.gui.min.js"}
# Drop-in files the code probes for and falls back from when absent
# (fourier-audio.js / music-analyzer.js synthesise the tracks instead).
OPTIONAL_PREFIXES = ("assets/audio/",)
# Stylesheets in assets/site/ that are shared rather than page-specific.
SHARED_SHEETS = {"base.css", "base-light.css", "generated-list-pages.css"}

EXTERNAL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//|#)", re.I)
DYNAMIC = ("${", "{{", "' +", '" +', "+ '", '+ "')
HAS_EXT = re.compile(r"\.[A-Za-z0-9]{1,5}$")
JS_ROOT_LITERAL = re.compile(r"""(['"`])(/(?:assets|pages|projects|content)/[^'"`\s]*)\1""")
JS_REL_MEDIA = re.compile(
    r"""(['"`])([^'"`\s:]+\.(?:png|jpe?g|gif|webp|svg|obj|mp4|webm|mp3|wav|glb|gltf))\1""", re.I
)
CSS_URL = re.compile(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""")
SELF_ORIGIN = re.compile(r"luffy180910\.github\.io|https?://(?:www\.)?luffy-d\.me(?![\w.-])", re.I)
ALLOWED_ORIGIN_TAGS = re.compile(
    r"""<link\b[^>]*\brel=["']canonical["'][^>]*>"""
    r"""|<meta\b[^>]*\b(?:property|name)=["'](?:og|twitter):[^"']*["'][^>]*>""",
    re.I,
)


def _nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _rel(path: Path) -> str:
    return _nfc(path.relative_to(ROOT).as_posix())


@lru_cache(maxsize=None)
def _tree() -> tuple[str, ...]:
    """Every served file, as repo-relative POSIX paths with on-disk casing."""
    found = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        top = Path(dirpath) == ROOT
        dirnames[:] = sorted(
            d for d in dirnames
            if not d.startswith(".") and d not in SKIP_ANY and not (top and d in SKIP_TOP)
        )
        for name in sorted(filenames):
            if not name.startswith("."):
                found.append(_nfc(Path(dirpath, name).relative_to(ROOT).as_posix()))
    return tuple(found)


@lru_cache(maxsize=None)
def _tree_set() -> frozenset[str]:
    return frozenset(_tree())


def _exists(rel: str) -> bool:
    # Compare against the listing, not the filesystem: macOS is
    # case-insensitive, GitHub Pages is not.
    return rel in _tree_set()


def _files(*suffixes: str, vendor: bool = False) -> list[Path]:
    out = []
    for rel in _tree():
        path = ROOT / rel
        if not rel.endswith(suffixes) or path.name in VENDOR_FILES:
            continue
        if not vendor and VENDOR in path.parents:
            continue
        out.append(path)
    return out


def _pages() -> list[Path]:
    return _files(".html")


def _is_stub(text: str) -> bool:
    return 'http-equiv="refresh"' in text


def _resolve(ref: str, base_dir: Path) -> str | None:
    """Repo-relative path a site-internal reference points at; None if external or dynamic."""
    ref = ref.strip()
    if not ref or EXTERNAL.match(ref) or any(token in ref for token in DYNAMIC):
        return None
    path = unquote(urlsplit(ref).path)
    if not path:
        return None
    target = ROOT / path.lstrip("/") if path.startswith("/") else base_dir / path
    rel = os.path.relpath(os.path.normpath(target), ROOT)
    if path.endswith("/") or rel == ".":
        rel = os.path.join(rel, "index.html") if rel != "." else "index.html"
    return _nfc(Path(rel).as_posix())


class _Page(HTMLParser):
    URL_ATTRS = ("href", "src", "poster", "data-src")

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.refs: list[str] = []
        self.scripts: list[str] = []
        self.robots = ""
        self._script: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        attrs = {k: (v or "") for k, v in attrs}
        self.refs.extend(attrs[k] for k in self.URL_ATTRS if attrs.get(k))
        if attrs.get("srcset"):
            self.refs.extend(c.split()[0] for c in attrs["srcset"].split(",") if c.strip())
        if tag == "meta" and attrs.get("name", "").lower() == "robots":
            self.robots = attrs.get("content", "").lower()
        if tag == "script" and not attrs.get("src"):
            self._script = []

    def handle_endtag(self, tag):
        if tag == "script" and self._script is not None:
            self.scripts.append("".join(self._script))
            self._script = None

    def handle_data(self, data):
        if self._script is not None:
            self._script.append(data)


@lru_cache(maxsize=None)
def _parse(path: Path) -> _Page:
    parser = _Page()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser


def _js_refs(text: str, base_dir: Path | None) -> list[str]:
    """Path literals in script text. Relative ones only when the page is known."""
    refs = [m.group(2) for m in JS_ROOT_LITERAL.finditer(text)]
    refs = [r for r in refs if r.endswith("/") or HAS_EXT.search(r)]
    if base_dir is not None:
        refs += [m.group(2) for m in JS_REL_MEDIA.finditer(text) if not m.group(2).startswith("/")]
    return refs


def _json_refs(value) -> list[str]:
    if isinstance(value, str):
        return [value] if value.startswith("/") and (value.endswith("/") or HAS_EXT.search(value)) else []
    if isinstance(value, list):
        return [r for v in value for r in _json_refs(v)]
    if isinstance(value, dict):
        return [r for v in value.values() for r in _json_refs(v)]
    return []


@lru_cache(maxsize=None)
def _references() -> tuple[tuple[str, str], ...]:
    """(source file, target path) for every internal reference on the site."""
    edges: list[tuple[str, str]] = []

    def add(source: Path, refs, base_dir: Path) -> None:
        for ref in refs:
            target = _resolve(ref, base_dir)
            if target is not None:
                edges.append((_rel(source), target))

    for page in _pages():
        parsed = _parse(page)
        add(page, parsed.refs, page.parent)
        for script in parsed.scripts:
            add(page, _js_refs(script, page.parent), page.parent)
    for script in _files(".js"):
        add(script, _js_refs(script.read_text(encoding="utf-8"), None), ROOT)
    for sheet in _files(".css"):
        add(sheet, [m.group(2) for m in CSS_URL.finditer(sheet.read_text(encoding="utf-8"))], sheet.parent)
    for data in (ROOT / "content" / "index").glob("*.json"):
        add(data, _json_refs(json.loads(data.read_text(encoding="utf-8"))), ROOT)
    return tuple(edges)


# --------------------------------------------------------------------------
# References
# --------------------------------------------------------------------------

def test_internal_references_resolve():
    broken = sorted(
        {f"{src} -> {dst}" for src, dst in _references() if not _exists(dst) and not dst.startswith(OPTIONAL_PREFIXES)}
    )
    assert not broken, "missing files (check spelling, extension and case):\n" + "\n".join(broken)


def test_no_hard_coded_site_origin():
    # Root-relative paths keep the site working on luffy-d.me, on
    # luffy180910.github.io and on a local http.server alike. The origin may
    # appear only in canonical / og: / twitter: meta, which must be absolute.
    offenders = []
    for path in _files(".html", ".css", ".js", ".json"):
        text = path.read_text(encoding="utf-8")
        if path.suffix == ".html":
            text = ALLOWED_ORIGIN_TAGS.sub("", text)
        for match in SELF_ORIGIN.finditer(text):
            line = text.count("\n", 0, match.start()) + 1
            offenders.append(f"{_rel(path)}:{line}: {match.group(0)}")
    assert not offenders, "use a root-relative path instead:\n" + "\n".join(offenders)


# --------------------------------------------------------------------------
# Page skeleton and stylesheets
# --------------------------------------------------------------------------

def _head_and_body(text: str) -> tuple[str, str]:
    head, sep, body = text.partition("</head>")
    assert sep, "no </head>"
    return head, body


def test_every_page_uses_the_shared_skeleton():
    problems = []
    for page in _pages():
        text = page.read_text(encoding="utf-8")
        if _is_stub(text):
            continue
        head, body = _head_and_body(text)
        name = _rel(page)
        base = head.find('href="/assets/site/base.css"')
        theme = re.search(r'<script\b[^>]*src="/assets/js/theme\.js"[^>]*>', head)
        if base < 0 or not theme or theme.start() < base:
            problems.append(f"{name}: <head> must load /assets/site/base.css, then /assets/js/theme.js")
            continue
        if re.search(r"\b(defer|async)\b", theme.group(0)):
            problems.append(f"{name}: theme.js must load synchronously (no defer/async)")
        for sheet in re.finditer(r'<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"', head):
            if sheet.group(1) != "/assets/site/base.css" and sheet.start() < theme.start():
                problems.append(f"{name}: {sheet.group(1)} must come after theme.js")
        if 'src="/assets/js/nav.js"' not in body:
            problems.append(f"{name}: <body> must end by loading /assets/js/nav.js")
        if 'src="/assets/js/math.js"' in text:
            order = [
                text.find('href="/assets/vendor/katex/katex.min.css"'),
                text.find('src="/assets/vendor/katex/katex.min.js"'),
                text.find('src="/assets/vendor/katex/contrib/auto-render.min.js"'),
                text.find('src="/assets/js/math.js"'),
            ]
            if min(order) < 0 or order != sorted(order):
                problems.append(f"{name}: math pages load katex.min.css, katex.min.js, auto-render, math.js in that order")
    assert not problems, "\n".join(problems)


def test_no_inline_style_blocks():
    # Page CSS lives in assets/site/pages/<path>.css, never in <style>.
    offenders = [_rel(p) for p in _pages() if re.search(r"<style\b", p.read_text(encoding="utf-8"), re.I)]
    assert not offenders, "move these <style> blocks into assets/site/pages/:\n" + "\n".join(offenders)


def _expected_sheet(page: Path) -> str:
    parts = page.relative_to(ROOT).with_suffix("").parts
    if parts[0] == "pages":
        parts = parts[1:]
    return "__".join(parts) + ".css"


def test_page_stylesheets_follow_the_path_naming_rule():
    # pages/mathematics/RSA.html -> assets/site/pages/mathematics__RSA.css
    # projects/x/index.html      -> assets/site/pages/projects__x__index.css
    problems, claimed = [], set()
    for page in _pages():
        head, _ = _head_and_body(page.read_text(encoding="utf-8"))
        linked = re.findall(r'href="/assets/site/pages/([^"]+\.css)"', head)
        expected = _expected_sheet(page)
        for sheet in linked:
            if sheet != expected:
                problems.append(f"{_rel(page)} links pages/{sheet}; its own sheet must be named {expected}")
        claimed.update(linked)
        for sheet in re.findall(r'href="/assets/site/([^/"]+\.css)"', head):
            if sheet not in SHARED_SHEETS:
                problems.append(f"{_rel(page)} links assets/site/{sheet}; page CSS belongs in assets/site/pages/")
    for sheet in sorted(PAGE_CSS.glob("*.css")):
        if _nfc(sheet.name) not in {_nfc(s) for s in claimed}:
            problems.append(f"assets/site/pages/{sheet.name} is not linked by the page it is named after")
    stray = sorted(p.name for p in PAGE_CSS.parent.glob("*.css") if p.name not in SHARED_SHEETS)
    problems += [f"assets/site/{name}: page CSS belongs in assets/site/pages/" for name in stray]
    assert not problems, "\n".join(problems)


def test_every_page_is_linked_or_noindex():
    # A page nobody links to is either forgotten or meant to be hidden; make
    # the second case explicit with <meta name="robots" content="noindex">.
    linked = {dst for src, dst in _references() if src != dst}
    orphans = []
    for page in _pages():
        rel = _rel(page)
        if rel == "index.html" or "noindex" in _parse(page).robots:
            continue
        if rel not in linked:
            orphans.append(rel)
    assert not orphans, "link these from an index page, or mark them noindex:\n" + "\n".join(orphans)


EYEBROW = re.compile(r'class="eyebrow">(§ [^<·]*?)\s*·')
SECTION_NUMBER = re.compile(r"^§ [1-4](?:\.[A-Z](?:\.\d+)?|\.\d+)?$")


def test_section_numbers_are_well_formed_and_unique():
    # § 2 section · § 2.A sub-index · § 2.A.1 page under it · § 4.1 page
    # directly under a section. Blog posts all share § 1, and noindex pages
    # do not take a catalogue number.
    seen: dict[str, str] = {}
    problems = []
    for page in _pages():
        rel = _rel(page)
        for number in EYEBROW.findall(page.read_text(encoding="utf-8")):
            if not SECTION_NUMBER.match(number):
                problems.append(f"{rel}: malformed section number {number!r}")
            post = rel.startswith("pages/blog/") and rel != "pages/blog/index.html"
            if post or "noindex" in _parse(page).robots:
                continue
            if number in seen and seen[number] != rel:
                problems.append(f"{rel}: {number} is already used by {seen[number]}")
            seen.setdefault(number, rel)
    assert not problems, "\n".join(problems)


# --------------------------------------------------------------------------
# Hand-written counts and duplicated card lists
# --------------------------------------------------------------------------

def _read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def _cards(html: str, base: str) -> list[str]:
    """Resolved targets of the .card links in a card grid, in order."""
    base_dir = (ROOT / base).parent
    return [_resolve(h, base_dir) for h in re.findall(r'<a href="([^"]+)" class="card"', html)]


def _notes_groups() -> dict[str, list[str]]:
    text = _read("pages/notes/index.html")
    groups = {}
    for title, chunk in re.findall(r"<h2>.*?>([^<]+)</a></h2>(.*?)</ul>", text, re.S):
        groups[title] = _cards(chunk, "pages/notes/index.html")
    return groups


def _count(pattern: str, rel: str) -> int:
    match = re.search(pattern, _read(rel))
    assert match, f"{rel}: no text matching {pattern!r}"
    return int(match.group(1))


def test_notes_index_mirrors_the_mathematics_index():
    groups = _notes_groups()
    assert groups.get("数学") == _cards(_read("pages/mathematics/index.html"), "pages/mathematics/index.html"), (
        "pages/notes/index.html (数学) and pages/mathematics/index.html must list the same pages in the same order"
    )


def test_hand_written_counts_match_content():
    blog = [e for e in json.loads(_read("content/index/blog.json"))]
    videos = re.findall(r"^\s*src:\s*'", _read("pages/video/videos.js"), re.M)
    plates = re.findall(r'<img src="/assets/genshin/', _read("pages/genshin/index.html"))
    problems = json.loads(_read("pages/hots/data.json"))["items"]
    groups = _notes_groups()

    actual = {
        ("index.html", r"(\d+) 篇"): len(blog),
        ("index.html", r"数学 (\d+)"): len(groups["数学"]),
        ("index.html", r"算法 (\d+)"): len(groups["算法"]),
        ("index.html", r"面试 (\d+)"): len(problems),
        ("index.html", r"(\d+) 视频"): len(videos),
        ("index.html", r"(\d+) 立绘"): len(plates),
        ("pages/notes/index.html", r"(\d+) 道题"): len(problems),
        ("pages/play/index.html", r"(\d+) 条精彩集锦"): len(videos),
        ("pages/play/index.html", r"(\d+) 张角色立绘"): len(plates),
    }
    stale = [
        f"{rel}: '{pattern}' says {_count(pattern, rel)}, content has {n}"
        for (rel, pattern), n in actual.items()
        if _count(pattern, rel) != n
    ]
    assert not stale, "update the hand-written count:\n" + "\n".join(stale)
