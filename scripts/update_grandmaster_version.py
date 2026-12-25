"""Keep the Grandmaster download page's version line in step with the real releases.

The app (github.com/Luffy180910/Grandmaster) publishes a new version to
GitHub Releases on its own, several times a week, and its release workflow then
copies the same files to the mainland mirror on CNB (cnb.cool). This script
reads both places and rewrites the block between the ``grandmaster-version`` markers
in projects/hex-aram-assistant/index.html, plus the file sizes on the buttons.

    python3 scripts/update_grandmaster_version.py            # rewrite the page if needed
    python3 scripts/update_grandmaster_version.py --check    # only print what it would write

The page stays plain HTML (no request from the reader's browser): api.github.com
is often unreachable from mainland China, so the numbers are baked in here and
`.github/workflows/grandmaster-version.yml` runs this every hour and commits a change.
If GitHub cannot be read nothing is written; if only CNB cannot be read, the CNB
part of the line keeps what the page said before.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "projects" / "hex-aram-assistant" / "index.html"
REPO = "Luffy180910/Grandmaster"
GITHUB_LATEST = f"https://api.github.com/repos/{REPO}/releases/latest"
# the same list the installed app reads when it updates from CNB; public, no login
CNB_FEED = f"https://cnb.cool/{REPO}/-/releases/latest/download/releases.win.json"
SETUP = "HaidouAssistant-win-Setup.exe"
PORTABLE = "HaidouAssistant-win-Portable.zip"
BEIJING = timezone(timedelta(hours=8))
START, END = "<!-- grandmaster-version:start -->", "<!-- grandmaster-version:end -->"
BLOCK = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
CNB_SAID = re.compile(r'data-cnb="([^"]*)"')
VERSION = re.compile(r"\d+\.\d+\.\d+")


def fetch(url: str, headers: dict | None = None) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "luffy-d.me version check", **(headers or {})})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def github_release() -> dict:
    token = os.environ.get("GH_TOKEN", "")
    headers = {"Accept": "application/vnd.github+json", **({"Authorization": f"Bearer {token}"} if token else {})}
    return json.loads(fetch(GITHUB_LATEST, headers))


def cnb_version() -> str | None:
    """The version of the full package CNB serves as latest, or None if CNB cannot be read."""
    try:
        feed = json.loads(fetch(CNB_FEED).decode("utf-8-sig"))
    except (OSError, ValueError) as exc:
        print(f"CNB 读不到：{exc}", file=sys.stderr)
        return None
    full = [a["Version"] for a in feed.get("Assets", []) if a.get("Type") == "Full"]
    return full[0] if full else None


def describe(release: dict, cnb: str | None) -> dict:
    """What the page needs from a GitHub release (and the CNB version)."""
    tag = release["tag_name"]
    version = tag.removeprefix("v")
    if not VERSION.fullmatch(version):
        raise ValueError(f"最新版本的标签不是版本号：{tag}")
    period = re.search(r"（(.+?)）", release.get("name") or "")
    published = datetime.fromisoformat(release["published_at"].replace("Z", "+00:00")).astimezone(BEIJING)
    sizes = {a["name"]: a["size"] for a in release.get("assets", [])}
    return {
        "version": version,
        "period": period.group(1) if period else "",
        "date": f"{published.year} 年 {published.month} 月 {published.day} 日",
        "cnb": cnb or "",
        "setup_mb": round(sizes[SETUP] / 2**20) if SETUP in sizes else None,
        "portable_mb": round(sizes[PORTABLE] / 2**20) if PORTABLE in sizes else None,
    }


def render(info: dict) -> str:
    """The version block. Plain sentences: it is read by people, often on a phone."""
    v, cnb = info["version"], info["cnb"]
    period = f"（{info['period']}）" if info["period"] else ""
    head = f"当前版本 <strong>v{v}</strong>{period}，{info['date']}发布（北京时间）。"
    if cnb == v:
        sync = "国内（CNB）和 GitHub 上都是这一版。"
    elif cnb:
        sync = (f"国内（CNB）上暂时还是 v{cnb}，新版通常几分钟内就会同步过去；"
                "想马上用新版可以先从 GitHub 下载，装好以后两边都会自动更新。")
    else:
        sync = "国内（CNB）的版本这次没查到，两边的文件通常是同一版。"
    return (f'{START}\n        <p class="hx-version" data-version="{v}" data-cnb="{cnb}">{head}{sync}</p>\n'
            f"        {END}")


def apply(html: str, info: dict) -> str:
    if not BLOCK.search(html):
        raise ValueError(f"页面里没有 {START} … {END}")
    if not info["cnb"]:  # CNB could not be read this time: keep what the page said
        said = CNB_SAID.search(BLOCK.search(html).group(0))
        info = {**info, "cnb": said.group(1) if said else ""}
    html = BLOCK.sub(lambda _: render(info), html, count=1)
    for label, key in (("安装版", "setup_mb"), ("免安装版", "portable_mb")):
        if info[key]:
            html = re.sub(rf"(>{label} · 约 )\d+( MB<)", rf"\g<1>{info[key]}\g<2>", html)
    return html


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="print the new block, change nothing")
    args = parser.parse_args()
    info = describe(github_release(), cnb_version())
    old = PAGE.read_text(encoding="utf-8")
    new = apply(old, info)
    if args.check:
        print(BLOCK.search(new).group(0))
        return 0
    if new == old:
        print(f"v{info['version']}：页面已经是最新的")
        return 0
    PAGE.write_text(new, encoding="utf-8")
    print(f"页面已更新到 v{info['version']}（CNB：{info['cnb'] or '没查到'}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
