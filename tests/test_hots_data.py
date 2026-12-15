from __future__ import annotations

import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HOTS = ROOT / "pages" / "hots"
TEXT_FIELDS = ("t", "tpn", "q", "a", "w", "cm", "note")


def _data() -> dict:
    return json.loads((HOTS / "data.json").read_text(encoding="utf-8"))


def _texts(item: dict):
    for field in TEXT_FIELDS:
        yield field, item[field]
    for i, hint in enumerate(item["h"]):
        yield f"h[{i}]", hint


def test_hots_items_match_the_schema_hots_js_reads():
    data = _data()
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", data["updated"])
    items = data["items"]
    assert items, "data.json has no problems"

    topic_names: dict[str, str] = {}
    for item in items:
        n = item.get("n")
        # hots.js routes #/p/<n> and #/tp/<tp> with these exact patterns.
        assert isinstance(n, str) and re.fullmatch(r"P\d+", n), n
        assert re.fullmatch(r"\w+", item["tp"]), (n, item["tp"])
        assert item["d"] in (1, 2, 3), (n, item["d"])
        assert isinstance(item["pin"], bool), n
        for field in ("t", "tpn", "q", "a", "w"):
            assert isinstance(item[field], str) and item[field].strip(), (n, field)
        for field in ("cm", "note"):
            assert isinstance(item[field], str), (n, field)
        assert isinstance(item["h"], list) and item["h"], (n, "h")
        assert all(isinstance(h, str) and h.strip() for h in item["h"]), (n, "h")
        # One display name per topic key, or the contents page splits a topic.
        assert topic_names.setdefault(item["tp"], item["tpn"]) == item["tpn"], n

    ids = [item["n"] for item in items]
    assert len(ids) == len(set(ids)), "duplicate problem ids"


def test_hots_math_is_well_formed_for_katex():
    offenders = []
    for item in _data()["items"]:
        for field, text in _texts(item):
            dollars = re.findall(r"(?<!\\)\$", text)
            if len(dollars) % 2:
                offenders.append(f"{item['n']}.{field}: unbalanced $")
                continue
            # Inside $…$, a bare % starts a TeX comment and eats the rest.
            for segment in re.findall(r"(?<!\\)\$(.+?)(?<!\\)\$", text):
                if re.search(r"(?<!\\)%", segment):
                    offenders.append(f"{item['n']}.{field}: unescaped % in ${segment}$")
    assert not offenders, "\n".join(offenders)


def test_hots_page_follows_the_site_skeleton():
    html = (HOTS / "index.html").read_text(encoding="utf-8")
    base = html.index('href="/assets/site/base.css"')
    theme = html.index('src="/assets/js/theme.js"')
    assert base < theme < html.index("</head>"), "theme.js must load right after base.css"
    for ref in (
        "/assets/site/pages/hots__index.css",
        "/assets/js/nav.js",
        "/assets/js/math.js",
        "/pages/hots/hots.js",
    ):
        assert ref in html, ref
        assert (ROOT / ref.lstrip("/")).is_file(), ref

    script = (HOTS / "hots.js").read_text(encoding="utf-8")
    assert "'/pages/hots/data.json'" in script

    nav = (ROOT / "assets" / "js" / "nav.js").read_text(encoding="utf-8")
    assert "'/pages/hots/'" in nav, "the 笔记 tab should stay active on /pages/hots/"
