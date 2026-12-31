from __future__ import annotations

from tests.conftest import load_script_module

mod = load_script_module("update_grandmaster_version")

RELEASE = {
    "tag_name": "v0.33.29",
    "name": "Grandmaster v0.33.29（16.24 数据第 29 期）",
    "published_at": "2026-12-26T20:39:27Z",  # already the 27th in Beijing
    "assets": [
        {"name": "releases.windows.json", "size": 1024},
        {"name": "Grandmaster-windows-Setup.exe", "size": 68_544_429},
        {"name": "Grandmaster-windows-Portable.zip", "size": 60_950_599},
    ],
}
PAGE = (
    '<a class="btn hx-btn" data-download="cnb-setup" href="https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/HaidouAssistant-win-Setup.exe">安装版 · 约 10 MB</a>\n'
    '<a class="btn hx-btn" data-download="cnb-portable" href="https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/HaidouAssistant-win-Portable.zip">免安装版 · 约 10 MB</a>\n'
    '<a class="btn hx-btn" data-download="github-setup" href="https://github.com/Luffy180910/Grandmaster/releases/latest/download/HaidouAssistant-win-Setup.exe">安装版 · 约 10 MB</a>\n'
    '<a class="btn hx-btn" data-download="github-portable" href="https://github.com/Luffy180910/Grandmaster/releases/latest/download/HaidouAssistant-win-Portable.zip">免安装版 · 约 10 MB</a>\n'
    '<li><strong>安装版</strong>（<span data-asset="setup-name">HaidouAssistant-win-Setup.exe</span>）</li>\n'
    '<li><strong>免安装版</strong>（<span data-asset="portable-name">HaidouAssistant-win-Portable.zip</span>）</li>\n'
    f"{mod.START}\n"
    '<p class="hx-version" data-version="0.32.29" data-cnb="0.32.29">old</p>\n'
    f"{mod.END}"
)


def test_same_version_on_both():
    html = mod.apply(PAGE, mod.describe(RELEASE, "0.33.29"))
    assert 'data-version="0.33.29"' in html and "都是这一版" in html
    assert "16.24 数据第 29 期" in html and "2026 年 12 月 27 日" in html
    assert "安装版 · 约 65 MB" in html and "免安装版 · 约 58 MB" in html
    assert "Grandmaster-windows-Setup.exe" in html and "Grandmaster-windows-Portable.zip" in html
    assert "HaidouAssistant" not in html


def test_release_feed_auto_detects_channel():
    assert mod.release_feed(RELEASE) == "releases.windows.json"
    future = {"assets": [{"name": "releases.win64.json"}]}
    assert mod.release_feed(future) == "releases.win64.json"


def test_renamed_assets_still_update_all_buttons():
    renamed = {
        **RELEASE,
        "tag_name": "v1.0.0",
        "assets": [
            {"name": "releases.win64.json", "size": 1024},
            {"name": "GrandmasterSetup.exe", "size": 104_857_600},
            {"name": "Grandmaster_x64.zip", "size": 94_371_840},
        ],
    }
    html = mod.apply(PAGE, mod.describe(renamed, "1.0.0"))
    assert "https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/GrandmasterSetup.exe" in html
    assert "https://github.com/Luffy180910/Grandmaster/releases/latest/download/GrandmasterSetup.exe" in html
    assert "https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/Grandmaster_x64.zip" in html
    assert "https://github.com/Luffy180910/Grandmaster/releases/latest/download/Grandmaster_x64.zip" in html
    assert '<span data-asset="setup-name">GrandmasterSetup.exe</span>' in html
    assert '<span data-asset="portable-name">Grandmaster_x64.zip</span>' in html
    assert "安装版 · 约 100 MB" in html and "免安装版 · 约 90 MB" in html


def test_cnb_404_keeps_existing_cnb_link_while_updating_github():
    html = mod.apply(
        PAGE,
        mod.describe(RELEASE, "0.32.29", cnb_setup_ready=False, cnb_portable_ready=False),
    )
    assert "暂时还是 v0.32.29" in html
    assert "https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/HaidouAssistant-win-Setup.exe" in html
    assert "https://cnb.cool/Luffy180910/Grandmaster/-/releases/latest/download/HaidouAssistant-win-Portable.zip" in html
    assert "https://github.com/Luffy180910/Grandmaster/releases/latest/download/Grandmaster-windows-Setup.exe" in html
    assert "https://github.com/Luffy180910/Grandmaster/releases/latest/download/Grandmaster-windows-Portable.zip" in html


def test_cnb_behind_is_said():
    html = mod.apply(PAGE, mod.describe(RELEASE, "0.32.29"))
    assert "暂时还是 v0.32.29" in html


def test_cnb_unreachable_keeps_last_known():
    html = mod.apply(PAGE, mod.describe(RELEASE, None))
    assert 'data-cnb="0.32.29"' in html and "暂时还是 v0.32.29" in html


def test_page_has_the_markers_and_download_anchors():
    assert mod.PAGE.relative_to(mod.ROOT).as_posix() == "projects/grandmaster/index.html"
    html = mod.PAGE.read_text(encoding="utf-8")
    assert html.count(mod.START) == 1 and html.count(mod.END) == 1
    for key in ("cnb-setup", "cnb-portable", "github-setup", "github-portable"):
        assert f'data-download="{key}"' in html
    updated = mod.apply(html, mod.describe(RELEASE, "0.33.29"))
    assert updated.count('class="hx-version"') == 1
    assert "Grandmaster-windows-Setup.exe" in updated
    assert "Grandmaster-windows-Portable.zip" in updated
