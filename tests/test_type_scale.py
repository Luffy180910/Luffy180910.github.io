from __future__ import annotations

import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "assets" / "site"
BLOCK_RE = re.compile(r"/\* @type-scale:begin.*?@type-scale:end -+ \*/", re.DOTALL)
SIZE_RE = re.compile(r"font-size:\s*([^;}\n]+)")


def _block(name: str) -> str:
    match = BLOCK_RE.search((SITE / name).read_text(encoding="utf-8"))
    assert match, f"{name} is missing the @type-scale block"
    return match.group(0)


def test_type_scale_block_is_identical_in_both_themes():
    # theme.js swaps one stylesheet for the other, so the scale must not drift.
    assert _block("base.css") == _block("base-light.css")


def test_site_css_uses_only_partials_for_absolute_sizes():
    # Absolute sizes (px / rem) must come from the harmonic scale; relative
    # sizes (em, %, inherit) and the scale's own definitions are fine.
    offenders = []
    for path in sorted(SITE.rglob("*.css")):
        text = BLOCK_RE.sub("", path.read_text(encoding="utf-8"))
        for value in SIZE_RE.findall(text):
            if re.search(r"\d(px|rem)\b", value):
                offenders.append(f"{path.relative_to(ROOT)}: {value.strip()}")
    assert not offenders, "\n".join(offenders)
