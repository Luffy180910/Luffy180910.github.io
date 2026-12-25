#!/usr/bin/env python3
"""Draw the catalogue figures in assets/site/media/figures/.

Every index page shows one small figure per entry, and each figure is computed
from the subject of the page it links to: the RSA plate really is x -> x^3
(mod 33), the Radix plate really is the 2^13 Gaussian integers with a 13-digit
expansion in base -1+i, and so on.

Pages embed a figure with

    <div class="fig-plate"><svg viewBox="0 0 320 200" aria-hidden="true">
        <use href="/assets/site/media/figures/radix.svg#fig"></use>
    </svg></div>

CSS custom properties inherit through <use>, so a figure follows the theme:
--fig-ink is the main line, --fig-soft the quiet one, --fig-accent the
highlight. Nothing in a figure may hard-code a colour.

The script needs only the standard library and is deterministic, so running it
on a clean checkout changes nothing.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "site" / "media" / "figures"
BUNNY = ROOT / "projects" / "webgl-coursework" / "bunny-5000.obj"

W, H = 320, 200
CX, CY = W / 2, H / 2

INK = "var(--fig-ink,#777)"
SOFT = "var(--fig-soft,#aaa)"
ACCENT = "var(--fig-accent,#a80)"


def n(value: float) -> str:
    text = f"{value:.1f}"
    text = text[:-2] if text.endswith(".0") else text
    return "0" if text == "-0" else text


def path(d: str, colour: str, width: float = 1, fill: bool = False, extra: str = "") -> str:
    if fill:
        return f'<path d="{d}" style="fill:{colour};stroke:none{extra}"/>'
    return (
        f'<path d="{d}" style="fill:none;stroke:{colour};stroke-width:{width:g};'
        f'stroke-linecap:round;stroke-linejoin:round{extra}"/>'
    )


def polyline(points, close: bool = False) -> str:
    d = "M" + "L".join(f"{n(x)} {n(y)}" for x, y in points)
    return d + ("Z" if close else "")


def dot(x: float, y: float, r: float) -> str:
    """A filled circle as a subpath, so hundreds of dots share one element."""
    return f"M{n(x - r)} {n(y)}a{n(r)} {n(r)} 0 1 0 {n(2 * r)} 0a{n(r)} {n(r)} 0 1 0 {n(-2 * r)} 0"


def stipple(points, radius: float, colour: str) -> str:
    """Equal dots as zero-length round-capped strokes: far smaller than arcs for thousands."""
    return path("".join(f"M{n(x)} {n(y)}h0" for x, y in points), colour, 2 * radius)


# -- notes -------------------------------------------------------------------

def rsa() -> list[str]:
    """x -> x^3 (mod 33) on a circle: encryption is a permutation; fixed points are marked."""
    m, e, r = 33, 3, 84
    at = lambda k: (CX + r * math.sin(math.tau * k / m), CY - r * math.cos(math.tau * k / m))
    chords, ticks, fixed = "", "", ""
    for x in range(m):
        y = pow(x, e, m)
        (x1, y1), (x2, y2) = at(x), at(y)
        if x == y:
            fixed += dot(x1, y1, 3)
        else:
            ticks += dot(x1, y1, 1.5)
            chords += f"M{n(x1)} {n(y1)}Q{n(CX)} {n(CY)} {n(x2)} {n(y2)}"
    return [path(chords, INK, 0.9), path(ticks, INK, fill=True), path(fixed, ACCENT, fill=True)]


def stones() -> list[str]:
    """Eight piles with an odd total; the first player can always take every odd pile."""
    piles = [3, 5, 7, 2, 4, 6, 5, 3]
    assert len(piles) % 2 == 0 and sum(piles) % 2 == 1
    odd, even = "", ""
    for i, count in enumerate(piles):
        for j in range(count):
            d = dot(CX + (i - 3.5) * 31, 170 - j * 22, 8)
            if i % 2 == 0:
                odd += d
            else:
                even += d
    base = path("M26 184H294", SOFT, 1)
    return [base, path(even, INK, 1.1), path(odd, ACCENT, fill=True)]


def secretary() -> list[str]:
    """P(x) = -x ln x, the chance of picking the best ear; its peak sits at 1/e."""
    x0, y0, sx, sy = 34, 172, 252, 370
    curve = [(x0, y0)] + [
        (x0 + sx * t, y0 + sy * t * math.log(t)) for t in (i / 90 for i in range(1, 91))
    ]
    px, py = x0 + sx / math.e, y0 - sy / math.e
    # The ears themselves: heights in a random order, watched before 1/e and judged after it.
    rng = random.Random(7)
    watched, judged = "", ""
    for i in range(43):
        x = x0 + 6 * i
        stem = f"M{n(x)} {y0}V{n(y0 - rng.uniform(6, 62))}"
        if x < px:
            watched += stem
        else:
            judged += stem
    return [
        path(watched, SOFT, 1), path(judged, INK, 1),
        path(f"M{x0} {y0}H{x0 + sx}", INK, 1),
        path(f"M{n(px)} {y0}V{n(py)}", ACCENT, 1, extra=";stroke-dasharray:2 4"),
        path(polyline(curve), ACCENT, 1.8), path(dot(px, py, 4), ACCENT, fill=True),
    ]


def radix() -> list[str]:
    """All 2^13 sums of distinct powers of -1+i: the twindragon, split by its top digit."""
    digits = 13
    points = {0: 0}
    power = 1 + 0j
    for k in range(digits):
        for z in list(points):
            points[z + power] = 1 if k == digits - 1 else 0
        power *= -1 + 1j
    assert len(points) == 2 ** digits
    xs = [complex(z).real for z in points]
    ys = [complex(z).imag for z in points]
    s = min(300 / (max(xs) - min(xs) + 1), 180 / (max(ys) - min(ys) + 1))
    ox = CX - s * (max(xs) + min(xs) + 1) / 2
    oy = CY + s * (max(ys) + min(ys) - 1) / 2
    cells = {(round(complex(z).real), round(complex(z).imag)): top for z, top in points.items()}
    parts = {0: "", 1: ""}
    for (a, b), top in sorted(cells.items(), key=lambda c: (c[0][1], c[0][0])):
        if cells.get((a - 1, b)) == top:
            continue
        run = 1
        while cells.get((a + run, b)) == top:
            run += 1
        parts[top] += (
            f"M{a} {-b}h{run}v1h-{run}z"
        )
    # Integer cells under one transform keep the file small and the tiling seamless.
    grid = f'<g transform="translate({ox:.2f} {oy:.2f}) scale({s:.4f})" shape-rendering="crispEdges">'
    return [grid, path(parts[0], INK, fill=True), path(parts[1], ACCENT, fill=True), "</g>"]


def tour() -> list[str]:
    """A travelling-salesman tour through 70 cities, annealed and then untangled with 2-opt."""
    rng = random.Random(11)
    cities: list[tuple[float, float]] = []
    while len(cities) < 70:
        p = (rng.uniform(22, 298), rng.uniform(18, 182))
        if all(math.dist(p, q) > 15 for q in cities):
            cities.append(p)
    k = len(cities)
    order = list(range(k))
    d = lambda a, b: math.dist(cities[order[a % k]], cities[order[b % k]])
    temperature = 60.0
    while temperature > 0.05:
        for _ in range(400):
            i, j = sorted(rng.sample(range(k), 2))
            delta = d(i - 1, j) + d(i, j + 1) - d(i - 1, i) - d(j, j + 1)
            if j - i < k - 1 and (delta < 0 or rng.random() < math.exp(-delta / temperature)):
                order[i:j + 1] = reversed(order[i:j + 1])
        temperature *= 0.97
    improved = True
    while improved:
        improved = False
        for i in range(k):
            for j in range(i + 1, k):
                if j - i < k - 1 and d(i - 1, j) + d(i, j + 1) - d(i - 1, i) - d(j, j + 1) < -1e-9:
                    order[i:j + 1] = reversed(order[i:j + 1])
                    improved = True
    route = [cities[i] for i in order]
    dots = "".join(dot(x, y, 2.6) for x, y in route[1:])
    return [
        path(polyline(route, close=True), INK, 1.1), path(dots, INK, fill=True),
        path(dot(*route[0], 5), ACCENT, fill=True),
    ]


def boids() -> list[str]:
    """Seventy boids circling home under separation, alignment and cohesion, with their trails."""
    rng = random.Random(5)
    flock = []
    for _ in range(70):
        a, r = rng.uniform(0, math.tau), rng.uniform(0.35, 1)
        flock.append([CX + 130 * r * math.cos(a), CY + 78 * r * math.sin(a), -2 * math.sin(a), 1.3 * math.cos(a)])
    trails: list[list[tuple[float, float]]] = [[] for _ in flock]
    for step in range(120):
        nxt = []
        for i, (x, y, vx, vy) in enumerate(flock):
            ax, ay = (CX - x) * 0.0003, (CY - y) * 0.0006
            sx = sy = svx = svy = seen = 0.0
            for j, (u, v, ux, uy) in enumerate(flock):
                gap = math.hypot(u - x, v - y)
                if i == j or gap > 26:
                    continue
                if gap < 17:
                    ax += (x - u) / (gap + 0.1) * 0.12
                    ay += (y - v) / (gap + 0.1) * 0.12
                sx, sy, svx, svy, seen = sx + u, sy + v, svx + ux, svy + uy, seen + 1
            if seen:
                ax += (sx / seen - x) * 0.0008 + (svx / seen - vx) * 0.06
                ay += (sy / seen - y) * 0.0008 + (svy / seen - vy) * 0.06
            vx, vy = vx + ax, vy + ay
            speed = math.hypot(vx, vy) or 1
            pace = min(2.0, max(1.3, speed))
            vx, vy = vx / speed * pace, vy / speed * pace
            nxt.append([x + vx, y + vy, vx, vy])
        flock = nxt
        if step >= 102:
            for trail, bird in zip(trails, flock):
                trail.append((bird[0], bird[1]))
    lines = "".join(polyline(t[::2]) for t in trails)
    birds, leader = "", ""
    for i, (x, y, vx, vy) in enumerate(flock):
        a = math.atan2(vy, vx)
        shape = polyline(
            [(x + r * math.cos(a + t), y + r * math.sin(a + t)) for r, t in ((6, 0), (4.4, 2.5), (1.6, math.pi), (4.4, -2.5))],
            close=True,
        )
        if i == 0:
            leader = shape
        else:
            birds += shape
    return [path(lines, SOFT, 0.9), path(birds, INK, fill=True), path(leader, ACCENT, fill=True)]


def ants() -> list[str]:
    """Interview problem P03 in space-time: ants that bounce are just straight lines crossing."""
    rng = random.Random(3)
    left, right, top, bottom = 40, 280, 18, 182
    lines, starts = "", ""
    count = 15
    slowest = ""
    for i in range(count):
        x = left + (right - left) * (i + rng.uniform(0.2, 0.8)) / count
        heading = rng.choice((-1, 1)) if i else 1
        edge = right if heading > 0 else left
        t = top + (bottom - top) * abs(edge - x) / (right - left)
        segment = f"M{n(x)} {top}L{edge} {n(t)}"
        if i == 0:
            slowest = segment + dot(edge, t, 3.4)
        else:
            lines += segment
        starts += dot(x, top, 2.2)
    return [
        path(f"M{left} {top}V{bottom}M{right} {top}V{bottom}", SOFT, 1),
        path(lines, INK, 1), path(starts, INK, fill=True),
        path(slowest, ACCENT, 1.8),
    ]


# -- works -------------------------------------------------------------------

def lissajous() -> list[str]:
    """x = sin 5t, y = sin(4t + d): the 5:4 major third drawn as sound against sound."""
    def knot(delta: float) -> str:
        steps = 420
        return polyline(
            [(CX + 128 * math.sin(5 * math.tau * i / steps), CY + 82 * math.sin(4 * math.tau * i / steps + delta))
             for i in range(steps)],
            close=True,
        )
    return [path(knot(0.95), SOFT, 0.8), path(knot(0.78), INK, 0.9), path(knot(0.6), ACCENT, 1.4)]


def bunny() -> list[str]:
    """The coursework's own Stanford Bunny, stippled: the front-facing vertices, sized by shade."""
    verts, faces = [], []
    for line in BUNNY.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("v "):
            verts.append(tuple(map(float, line.split()[1:4])))
        elif line.startswith("f "):
            faces.append([int(tok.split("/")[0]) - 1 for tok in line.split()[1:4]])
    a = 0.35
    turn = lambda p: (p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a))
    verts = [turn(v) for v in verts]
    normals = [[0.0, 0.0, 0.0] for _ in verts]
    for f in faces:
        p, q, r = (verts[i] for i in f)
        u = [q[k] - p[k] for k in range(3)]
        v = [r[k] - p[k] for k in range(3)]
        c = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        for i in f:
            for k in range(3):
                normals[i][k] += c[k]
    xs, ys = [v[0] for v in verts], [v[1] for v in verts]
    s = 184 / (max(ys) - min(ys))
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    # A coarse depth buffer hides the vertices behind the front surface.
    depth: dict[tuple[int, int], float] = {}
    for v in verts:
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                key = (int(v[0] * s / 5) + di, int(v[1] * s / 5) + dj)
                depth[key] = max(depth.get(key, -1e9), v[2])
    shade: dict[tuple[str, float], list] = {}
    for v, m in zip(verts, normals):
        length = math.sqrt(sum(c * c for c in m)) or 1
        nx, ny, nz = (c / length for c in m)
        if nz < 0.05 or v[2] < depth[(int(v[0] * s / 5), int(v[1] * s / 5))] - 0.35:
            continue
        light = max(0.0, 0.45 * nx + 0.65 * ny + 0.6 * nz)
        size = round(0.4 + 1.1 * light, 1)
        colour = ACCENT if light > 0.9 else INK
        shade.setdefault((colour, size), []).append((CX + (v[0] - mx) * s, CY - (v[1] - my) * s))
    return [stipple(points, size, colour) for (colour, size), points in sorted(shade.items())]


def dice() -> list[str]:
    """A die thrown across a floor: restitution 0.66, tumbling, one stroboscopic frame per step."""
    floor, size = 176, 24
    x, y, vx, vy, angle, spin = 26.0, 46.0, 1.5, 0.0, 0.3, 0.052
    trail, frames = [], []
    for step in range(172):
        trail.append((x, y))
        if step % 14 == 0:
            frames.append((x, y, angle))
        vy += 0.13
        x, y, angle = x + vx, y + vy, angle + spin
        if y > floor - size * 0.62 and vy > 0:
            y, vy, spin = floor - size * 0.62, -vy * 0.66, spin * 0.8

    def cube(cx: float, cy: float, t: float) -> str:
        corners = []
        for i in range(8):
            px, py, pz = ((i & 1) - 0.5, (i >> 1 & 1) - 0.5, (i >> 2 & 1) - 0.5)
            px, py = px * math.cos(t) - py * math.sin(t), px * math.sin(t) + py * math.cos(t)
            px, pz = px * math.cos(0.7) + pz * math.sin(0.7), -px * math.sin(0.7) + pz * math.cos(0.7)
            py, pz = py * math.cos(0.45) - pz * math.sin(0.45), py * math.sin(0.45) + pz * math.cos(0.45)
            corners.append((cx + px * size, cy + py * size))
        edges = [(i, i | b) for i in range(8) for b in (1, 2, 4) if not i & b]
        return "".join(polyline([corners[i], corners[j]]) for i, j in edges)

    return [
        path(f"M14 {floor}H306", SOFT, 1), path(polyline(trail[::2]), SOFT, 1, extra=";stroke-dasharray:1 4"),
        path("".join(cube(*f) for f in frames[:-1]), INK, 0.8), path(cube(*frames[-1]), ACCENT, 1.5),
    ]


# -- play --------------------------------------------------------------------

def hand_range() -> list[str]:
    """The 13x13 starting-hand matrix, sized by Chen score (the formula the Texas lab uses)."""
    def chen(hi: int, lo: int, suited: bool) -> float:
        base = {14: 10, 13: 8, 12: 7, 11: 6}.get(hi, hi / 2)
        if hi == lo:
            return max(5, base * 2)
        gap = hi - lo - 1
        score = base + (2 if suited else 0) - (0, 1, 2, 4)[min(gap, 3)] - (1 if gap > 3 else 0)
        return score + (1 if gap <= 1 and hi < 12 else 0)

    pitch = 14
    x0, y0 = CX - 6 * pitch, CY - 6 * pitch
    cells, best = "", ""
    for row in range(13):
        for col in range(13):
            hi, lo = 14 - min(row, col), 14 - max(row, col)
            score = chen(hi, lo, col > row)
            half = 0.9 + 5.4 * max(0.0, min(1.0, (score + 1) / 15))
            d = f"M{n(x0 + col * pitch - half)} {n(y0 + row * pitch - half)}h{n(2 * half)}v{n(2 * half)}h{n(-2 * half)}z"
            if score >= 10:
                best += d
            else:
                cells += d
    return [path(cells, INK, fill=True), path(best, ACCENT, fill=True)]


# -- essays ------------------------------------------------------------------

def dither() -> list[str]:
    """A lit sphere in one-bit dots, by Floyd-Steinberg error diffusion."""
    pitch, cols, rows, radius = 4.4, 44, 44, 20.5
    tone = [[0.0] * cols for _ in range(rows)]
    for j in range(rows):
        for i in range(cols):
            x, y = (i - 21.5) / radius, (j - 21.5) / radius
            if x * x + y * y < 1:
                z = math.sqrt(1 - x * x - y * y)
                tone[j][i] = 0.06 + 0.9 * max(0.0, -0.5 * x - 0.55 * y + 0.62 * z) ** 1.3
    marks = []
    for j in range(rows):
        for i in range(cols):
            old = tone[j][i]
            new = 1 if old >= 0.5 else 0
            err = old - new
            for di, dj, w in ((1, 0, 7), (-1, 1, 3), (0, 1, 5), (1, 1, 1)):
                if 0 <= i + di < cols and j + dj < rows:
                    tone[j + dj][i + di] += err * w / 16
            if new:
                marks.append((CX + (i - 21.5) * pitch, CY + (j - 21.5) * pitch))
    return [stipple(marks, 1.7, INK)]


def cardioid() -> list[str]:
    """A cardioid as the envelope of circles through one point of a base circle."""
    r = 41
    cx, cy = CX, CY - 24
    circles = ""
    for k in range(36):
        t = math.tau * k / 36
        px, py = cx + r * math.sin(t), cy - r * math.cos(t)
        q = math.dist((px, py), (cx, cy - r))
        if q > 0.5:
            circles += dot(px, py, q)
    heart = [
        (cx + 2 * r * (1 - math.cos(t)) * math.sin(t), cy - r + 2 * r * (1 - math.cos(t)) * -math.cos(t))
        for t in (math.tau * i / 160 for i in range(160))
    ]
    return [path(circles, INK, 0.6), path(polyline(heart, close=True), ACCENT, 1.8)]


def btree() -> list[str]:
    """A B-tree of order 4, with the search path to one key."""
    def node(cx: float, y: float, keys: int) -> str:
        w, h = 15, 20
        x = cx - keys * w / 2
        return f"M{n(x)} {n(y)}h{keys * w}v{h}h{-keys * w}z" + "".join(
            f"M{n(x + w * k)} {n(y)}v{h}" for k in range(1, keys)
        )

    leaves = [(34, 3), (90, 2), (142, 3), (194, 2), (242, 2), (290, 3)]
    mids = [(90, 2), (242, 2)]
    boxes = node(CX, 22, 1) + "".join(node(x, 88, k) for x, k in mids) + "".join(node(x, 154, k) for x, k in leaves)
    links, hot = "", ""
    for i, (x, _) in enumerate(mids):
        d = f"M{n(CX + (i * 2 - 1) * 7.5)} 42L{x} 88"
        hot, links = (hot + d, links) if i else (hot, links + d)
        for j in range(3):
            leaf = leaves[i * 3 + j][0]
            d = f"M{n(x + (j - 1) * 15)} 108L{leaf} 154"
            hot, links = (hot + d, links) if (i, j) == (1, 0) else (hot, links + d)
    key = "M194 154h15v20h-15z"
    return [path(links, SOFT, 1), path(boxes, INK, 1), path(hot, ACCENT, 1.6), path(key, ACCENT, fill=True)]


def snow() -> list[str]:
    """Snow as a height field: a slow mound and a quick thin layer per column, with the groove a rolling ball left."""
    cols, pitch, base = 74, 3.4, 164
    x0 = CX - (cols - 1) * pitch / 2
    mound_cap = [
        44 * (0.62 + 0.24 * math.sin(i / 8.5 + 0.6) + 0.14 * math.sin(i / 3.7))
        * math.sqrt(max(0.0, 1 - (1 - min(1, min(i, cols - 1 - i) / 7)) ** 2))
        for i in range(cols)
    ]
    thin = [9.0 if 1 < i < cols - 2 else 3.0 for i in range(cols)]
    mound = [0.8 * cap for cap in mound_cap]
    # The ball rolls from column 12 to 48 and keeps what it lifts: m = 1.6 pi r^2.
    start, stop, mass = 12, 48, 330.0
    for i in range(start, stop):
        lift = 9 + 0.35 * math.sqrt(mass / (1.6 * math.pi))
        top = min(thin[i], lift)
        rest = min(mound[i], lift - top)
        thin[i] -= top
        mound[i] -= rest
        mass += (top + rest) * pitch
    # It has snowed for a moment since: the thin layer comes back first where the ball passed first.
    for i in range(start, stop):
        thin[i] += (7.5 - thin[i]) * (1 - math.exp(-(stop - i) / 16))
    r = math.sqrt(mass / (1.6 * math.pi))
    bx = x0 + stop * pitch
    by = base - (thin[stop - 1] + mound[stop - 1] + thin[stop + 1] + mound[stop + 1]) / 2 - 0.9 * r
    bars = "".join(f"M{n(x0 + i * pitch)} {base}V{n(base - mound[i])}" for i in range(cols) if mound[i] > 0.4)
    caps = "".join(
        f"M{n(x0 + i * pitch)} {n(base - mound[i])}V{n(base - mound[i] - thin[i])}"
        for i in range(cols) if thin[i] > 0.4
    )
    spokes = "".join(
        f"M{n(bx + 0.45 * r * math.cos(a))} {n(by + 0.45 * r * math.sin(a))}"
        f"A{n(0.45 * r)} {n(0.45 * r)} 0 0 1 {n(bx + 0.45 * r * math.cos(a + 1.1))} {n(by + 0.45 * r * math.sin(a + 1.1))}"
        for a in (0.4, 2.5, 4.6)
    )
    rng = random.Random(24)
    flakes = [(rng.uniform(22, 298), rng.uniform(14, 112)) for _ in range(46)]
    flakes = [(x, y) for x, y in flakes if math.hypot(x - bx, y - by) > r + 7]
    butt = ";stroke-linecap:butt"
    return [
        stipple(flakes, 1.1, SOFT),
        path(bars, INK, 1.5, extra=butt), path(caps, ACCENT, 1.5, extra=butt),
        path(dot(bx, by, r), INK, 1.2), path(spokes, INK, 0.9),
        path(f"M{n(x0 - 10)} {base + 0.5}H{n(x0 + (cols - 1) * pitch + 10)}", INK, 1),
    ]


FIGURES = {
    "rsa": rsa, "stones": stones, "secretary": secretary, "radix": radix,
    "tour": tour, "boids": boids, "ants": ants,
    "lissajous": lissajous, "bunny": bunny, "dice": dice, "snow": snow,
    "hand-range": hand_range,
    "dither": dither, "cardioid": cardioid, "btree": btree,
}


def render(name: str) -> str:
    body = "\n".join(FIGURES[name]())
    summary = (FIGURES[name].__doc__ or "").strip().replace("&", "&amp;").replace("<", "&lt;").replace("->", "to")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">\n'
        f"<!-- scripts/generate_figures.py · {summary.replace('--', '-')} -->\n"
        f'<g id="fig">\n{body}\n</g>\n</svg>\n'
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name in FIGURES:
        (OUT_DIR / f"{name}.svg").write_text(render(name), encoding="utf-8")
    print(f"Drew {len(FIGURES)} figures into {OUT_DIR.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
