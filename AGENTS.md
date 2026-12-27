# AGENTS.md

Shared instructions for every coding agent working in this repository (Claude Code, Codex, Gemini, …). `CLAUDE.md` and `GEMINI.md` only import this file, so edit the rules here. `README.md` is the human-facing introduction (in Chinese).

## Overview

This is a zero-build static personal site with Chinese-language content, hosted on GitHub Pages at `luffy-d.me` (see `CNAME`). The repo root is the site root, and **pushing to `main` deploys it**. Everything is hand-written HTML/CSS/JS: there is no bundler, no SSG and no npm. The only tooling is the Python maintenance scripts in `scripts/` and the pytest suite in `tests/`. The tests encode most of the conventions below, so run them before you call anything done.

## Commands

```bash
python3 -m http.server 8080          # local preview; must run from repo root (all URLs are root-relative, file:// breaks)
pip install -r requirements-dev.txt  # pytest only
python3 -m pytest -q                 # all tests; CI runs the same on every push and PR
python3 -m pytest tests/test_site_integrity.py -q   # one file

python3 scripts/generate_content_index.py   # regenerate content/index/*.json + pages/blog/index.html
python3 scripts/generate_figures.py         # redraw the catalogue figures in assets/site/media/figures/
python3 scripts/encode_video.py <src> <slug> [--crf 24] [--out-dir DIR]   # needs ffmpeg; 480p web copy + poster
python3 scripts/normalize_filenames.py      # renames media under assets/ and rewrites references repo-wide
```

Scripts anchor to the repo root from their own location, so they work from any cwd. Tests load script modules by path via `tests/conftest.py::load_script_module`, so `scripts/` is not a package.

## Collaboration rules

- **`main` is production.** Work on a branch (`claude/<topic>`, `codex/<topic>`, `gemini/<topic>`, …) and run `python3 -m pytest -q` before committing. Merge or push to `main` only when the owner asks, and only when CI (`.github/workflows/test.yml`) is green.
- **Parallel agents use separate worktrees**, one branch each (`git worktree add ../site-<topic> -b <agent>/<topic>`). Never switch branches, reset, or delete branches in a worktree or on a remote you did not create.
- **Scratch output stays out of the tree.** Put screenshots and server logs in `.preview/` (gitignored) or outside the repo.
- **The history is heavy** (about 1 GB of media). Cloud agents should clone with `git clone --filter=blob:none` or `--depth 1`.
- Commit messages follow `type(scope): summary`, e.g. `feat(notes): …`, `fix(webgl): …`, `chore: …`.

## Architecture

**Page skeleton.** Every page follows the same pattern, so copy an existing page such as `pages/mathematics/RSA.html` when adding one. `tests/test_site_integrity.py` enforces this.
- In `<head>`: `/assets/site/base.css`, then `/assets/js/theme.js` loaded **synchronously**. theme.js swaps to `base-light.css` before first paint to avoid a flash; with no stored choice it follows `prefers-color-scheme`, the reader's choice is stored in `localStorage['dsh-theme']`, and `?theme=light|dark` overrides it. After that come the optional KaTeX CSS and the page's own CSS.
- At the end of `<body>`: `/assets/js/nav.js`, which injects the `#cyber-nav` top bar, the theme toggle and the mobile menu, and highlights the active section.
- Math pages also load `katex.min.js`, `contrib/auto-render.min.js` and `/assets/js/math.js`, in that order. Write math as `$…$` / `$$…$$`. Content that JS renders after load must call `window.DSHMath.render(el)` itself.
- Use root-relative paths (`/assets/...`) everywhere. Never hard-code `https://luffy-d.me` or `luffy180910.github.io` except in canonical and og:/twitter: meta tags.
- No `<style>` blocks. Page CSS lives in `assets/site/pages/`, named after the HTML path with the leading `pages/` dropped and `/` replaced by `__`. Examples: `pages/mathematics/RSA.html` → `mathematics__RSA.css`, `projects/music-analyzer/index.html` → `projects__music-analyzer__index.css`. Only `base.css`, `base-light.css` and the shared `generated-list-pages.css` live directly in `assets/site/`.

**Information architecture.** There are four sections:
- §1 文章 `pages/blog/`
- §2 笔记 `pages/notes/`, which aggregates §2.A `pages/mathematics/`, §2.B `pages/algorithm/` and §2.C `pages/hots/`
- §3 作品 `projects/`
- §4 玩乐 `pages/play/`, which aggregates `pages/video/`, `pages/genshin/` and `pages/texas/`

The `sections` array in `assets/js/nav.js` maps URL prefixes to tabs, so a new top-level directory must be added to that array's `paths`. The real home page is `/index.html`; `pages/home/` is only a legacy `noindex` redirect stub.

**Section numbers.** Each hero has an eyebrow such as `<span class="eyebrow">§ 2.A.3 · Optimal Stopping Theory</span>`.
- Numbering: `§ N` for a section, `§ N.X` for a lettered sub-index, `§ N.X.k` for a page under a sub-index, and `§ N.k` for a page directly under a section.
- Blog posts all use `§ 1`.
- A page that is deliberately hidden carries `<meta name="robots" content="noindex">` and takes no leaf number. Examples are `pages/mathematics/Nonnegative-Matrices/` and `pages/blog/daily.html`.
- Numbers must be unique (tested).

**Styling.** `assets/site/base.css` is the dark "Night Study" theme and `base-light.css` is the light "Paper & Ink" theme. A first visit follows the system setting. The design language is a classical math monograph: no border radii, hairline rules, serif headings, and `.math-env` / `.proof` blocks for theorems and proofs. Both sheets contain three blocks that must stay byte-identical (`tests/test_type_scale.py`):
- `@type-scale` holds the font sizes; see below.
- `@layout-tokens` holds spacing, `--container-*`, `--measure`, `--nav-height`, `--gutter*` and `--radius-*`. Do not redefine these tokens anywhere else in the two base sheets, so that a theme switch never moves the layout.
- `@components` holds what both themes share: headings, page hero, catalogue plates, buttons, theorem environments and focus rings. It uses colour tokens only. Change a component there, in both files, not in a theme-specific rule.

**Accent and hover.** `--accent` is for the current item, links in text and figures; eyebrows, buttons and theorem numbers are ink. In a list, pointing at one entry dims the others to `--dim` (rule in `@components`): do not add a hover colour, tint or shift to list entries, and add a new list class to that rule.

**Catalogue plates.** Every entry on an index page has a picture in a `.fig-plate`: a figure computed from the page's own subject, a screenshot or a photo. (`.plate` belongs to the music analyzer; do not reuse it.)
- Figures are drawn by `scripts/generate_figures.py` into `assets/site/media/figures/` and embedded with `<svg><use href="….svg#fig">`. They take their colours from `--fig-ink`, `--fig-soft` and `--fig-accent`, so they follow the theme. Never hard-code a colour in one.
- `.card-grid` has two columns, and an odd last card takes the full row by itself.
- Blog entries get their plate from `BLOG_PLATES` in `generate_content_index.py`.

Legacy variable names such as `--neon-*` and `--glow-*` are kept on purpose as semantic aliases, so page CSS works under both themes. Do not rename them.

**Type scale.** Every px/rem font size must be one of the `--partial-N` variables. N runs 4–10, 12, 16, 24 and 32, and body text is `--partial-8`. `--partial-32` is for the home title only, and labels should not go below `--partial-6`. They are integer multiples of one fundamental, `--f`, so the sizes follow the harmonic series. Small screens change only `--f`, so never add per-breakpoint body sizes. `em` sizes are allowed for relative tweaks. Latin text is Computer Modern ("CM Serif", built from KaTeX's `KaTeX_Main` woff2 files) and Chinese falls back to Song. Its `size-adjust` must stay equal to the `:root .katex` font size.

**Generated vs hand-maintained.**
- `pages/blog/index.html`, `content/index/blog.json` and `content/index/video.json` are generated by `generate_content_index.py`. Edit the template in `render_blog_index()`, not the output; a regression test compares the two. Listing titles come from `BLOG_TITLE_OVERRIDES`, and `BLOG_UNLISTED` hides pages from the list.
- `pages/hots/` (quant interview notes) is a hash-routed single page: `hots.js` renders `data.json`. The item schema is documented in the `hots.js` header and checked by `tests/test_hots_data.py`. Math there is `$…$` with JSON-escaped backslashes, and `%` must be written `\\%`.
- `pages/video/index.html` is hand-maintained and must never be generated (tested). Entries live in `pages/video/videos.js`. The page streams the 480p copies from `assets/video/480p/` with `preload="none"`. The 1080p masters in `assets/video/` are read only by the generator and are not linked.
- Everything else, including all index pages and their card lists and counts, is hand-written. The tests below catch drift.

**Home page FIG. 1.** `assets/js/fourier-bg.js` lazy-loads `assets/data/fourier-yeshen.json` and draws epicycles over a faint copy of the finished glyphs, with N = 12/60/600 switchable. `assets/js/fourier-audio.js` plays `assets/audio/fourier-{1,2,3}.mp3` if present and otherwise falls back to a Web Audio synth. Those mp3s are optional drop-ins.

**Vendored dependencies.** KaTeX (`assets/vendor/katex/`), Three.js, OBJLoader and dat.gui are committed locally (no CDN) because of bandwidth limits when the site is accessed from mainland China. The only exception is `cannon-es`, which `projects/webgl-coursework/CM-WebGL/` loads from a CDN as an ES module. Both copies of `bunny-5000.obj` are referenced independently and must be kept.

**Large files.** Git LFS is intentionally **not** used, because GitHub Pages cannot resolve LFS pointers (see `.gitattributes`). Media files are plain git objects, so every byte committed stays in the history forever.
- Gallery videos: put the master in `assets/video/` and run `scripts/encode_video.py`.
- Blog videos: encode with `--out-dir assets/blog/videos` and commit only the web copy.
- Images: resize photos to at most about 2000 px on the long edge before committing.

## Adding content: what to touch

The tests fail with a message naming the file to fix if you miss a step.

| Adding | Touch |
| --- | --- |
| Any card below | a `.fig-plate` figure: add a function to `scripts/generate_figures.py` and run it, or use an image |
| Math note | new page + `assets/site/pages/mathematics__….css`; a card in **both** `pages/mathematics/index.html` and the 数学 group of `pages/notes/index.html` (same order); eyebrow `§ 2.A.<n>`; `数学 N` on `/index.html` |
| Algorithm page | page + CSS; a card in the 算法 group of `pages/notes/index.html`; eyebrow `§ 2.B.<n>`; `算法 N` on `/index.html` |
| Interview problem | `pages/hots/data.json` only; then `面试 N` on `/index.html` and `N 道题` on `pages/notes/index.html` |
| Blog post | page under `pages/blog/` (eyebrow `§ 1 · …`); add its picture to `BLOG_PLATES`; run `generate_content_index.py`; `N 篇` on `/index.html` |
| Gallery video | `encode_video.py`; entry in `pages/video/videos.js`; run `generate_content_index.py`; `N 视频` on `/index.html`, `N 条精彩集锦` on `pages/play/index.html` |
| Genshin plate | `<img>` in `pages/genshin/index.html`; `N 立绘` on `/index.html`, `N 张角色立绘` on `pages/play/index.html` |
| Project | page + `assets/site/pages/projects__….css`; a card in `projects/index.html`; eyebrow `§ 3.<n>` |
| New top-level directory | add its prefix to `sections[].paths` in `assets/js/nav.js` |

## What the tests check

- `test_site_integrity.py` covers:
  - Every internal href/src, CSS `url()`, JS path literal and `content/index` JSON path resolves to a committed file, with exact case, because Pages is case-sensitive and macOS is not.
  - No hard-coded site origin.
  - The page skeleton and KaTeX load order.
  - Page CSS naming.
  - No `<style>` blocks.
  - Every page is linked from somewhere or is `noindex`.
  - Section numbers are well formed and unique.
  - Hand-written counts match their content.
  - The notes 数学 group mirrors `pages/mathematics/index.html`.
- `test_type_scale.py`: the shared theme blocks, and the rule that font sizes come only from the partials.
- `test_generate_content_index.py`, `test_hots_data.py`, `test_normalize_filenames.py`: the generator, the interview data and the media renamer.
