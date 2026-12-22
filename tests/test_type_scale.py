from __future__ import annotations

import re
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "assets" / "site"
THEMES = ("base.css", "base-light.css")


def _block_re(name: str) -> re.Pattern[str]:
    return re.compile(rf"/\* @{name}:begin.*?@{name}:end -+ \*/", re.DOTALL)


BLOCKS = {name: _block_re(name) for name in ("type-scale", "layout-tokens", "components")}
SIZE_RE = re.compile(r"font-size:\s*([^;}\n]+)")
TOKEN_RE = re.compile(r"(--[\w-]+)\s*:")


def _block(sheet: str, name: str) -> str:
    match = BLOCKS[name].search((SITE / sheet).read_text(encoding="utf-8"))
    assert match, f"{sheet} is missing the @{name} block"
    return match.group(0)


@pytest.mark.parametrize("name", BLOCKS)
def test_shared_block_is_identical_in_both_themes(name):
    # theme.js swaps one stylesheet for the other, so the font sizes and the
    # layout geometry must not drift between them.
    assert _block("base.css", name) == _block("base-light.css", name)


def test_layout_tokens_are_defined_only_in_their_block():
    # A redefinition elsewhere (e.g. inside a media query) would quietly make
    # the themes differ again.
    tokens = set(TOKEN_RE.findall(_block("base.css", "layout-tokens")))
    offenders = []
    for sheet in THEMES:
        rest = BLOCKS["layout-tokens"].sub("", (SITE / sheet).read_text(encoding="utf-8"))
        offenders += [f"{sheet}: {t}" for t in TOKEN_RE.findall(rest) if t in tokens]
    assert not offenders, "\n".join(offenders)


def test_site_css_uses_only_partials_for_absolute_sizes():
    # Absolute sizes (px / rem) must come from the harmonic scale; relative
    # sizes (em, %, inherit) and the scale's own definitions are fine.
    offenders = []
    for path in sorted(SITE.rglob("*.css")):
        text = BLOCKS["type-scale"].sub("", path.read_text(encoding="utf-8"))
        for value in SIZE_RE.findall(text):
            if re.search(r"\d(px|rem)\b", value):
                offenders.append(f"{path.relative_to(ROOT)}: {value.strip()}")
    assert not offenders, "\n".join(offenders)
