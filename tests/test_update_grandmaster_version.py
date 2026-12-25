from __future__ import annotations

from tests.conftest import load_script_module

mod = load_script_module("update_grandmaster_version")

RELEASE = {
    "tag_name": "v0.24.29",
    "name": "Grandmaster v0.24.29（16.24 数据第 29 期）",
    "published_at": "2026-12-24T20:39:27Z",  # already the 25th in Beijing
    "assets": [
        {"name": "HaidouAssistant-win-Setup.exe", "size": 68_544_429},
        {"name": "HaidouAssistant-win-Portable.zip", "size": 60_950_599},
    ],
}
PAGE = (
    '<a>安装版 · 约 10 MB</a><a>免安装版 · 约 10 MB</a>\n'
    f"{mod.START}\n"
    '<p class="hx-version" data-version="0.24.28" data-cnb="0.24.28">old</p>\n'
    f"{mod.END}"
)


def test_same_version_on_both():
    html = mod.apply(PAGE, mod.describe(RELEASE, "0.24.29"))
    assert 'data-version="0.24.29"' in html and "都是这一版" in html
    assert "16.24 数据第 29 期" in html and "2026 年 12 月 25 日" in html
    assert "安装版 · 约 65 MB" in html and "免安装版 · 约 58 MB" in html


def test_cnb_behind_is_said():
    html = mod.apply(PAGE, mod.describe(RELEASE, "0.24.28"))
    assert "暂时还是 v0.24.28" in html


def test_cnb_unreachable_keeps_last_known():
    html = mod.apply(PAGE, mod.describe(RELEASE, None))
    assert 'data-cnb="0.24.28"' in html and "暂时还是 v0.24.28" in html


def test_page_has_the_markers():
    html = mod.PAGE.read_text(encoding="utf-8")
    assert html.count(mod.START) == 1 and html.count(mod.END) == 1
    assert mod.apply(html, mod.describe(RELEASE, "0.24.29")).count('class="hx-version"') == 1
