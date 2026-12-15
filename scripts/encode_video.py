#!/usr/bin/env python3
"""Encode a source clip into the site's 480p web copy and a poster.

The grid streams these 480p files; the originals stay untouched as masters.
Measured reality behind these numbers: GitHub Pages delivers roughly
180 KB/s from mainland China, so ~800 kbps is about 55% of the pipe and
720p (1.5 Mbps) would stutter.

Usage:
    scripts/encode_video.py <video> <slug> [--out-dir DIR] [--crf N]

Example:
    scripts/encode_video.py ~/Movies/新片段.mp4 xin-pianduan

Prints the videos.js entry to paste in when it finishes.

Notes on the flags that matter:
  * scale uses ffmpeg's own iw/ih, because the display-matrix rotation of
    phone recordings makes ffprobe's reported width/height unreliable.
  * -movflags +faststart puts the moov atom first; without it the browser
    cannot start until the whole file has downloaded.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "assets" / "video" / "480p"
POSTER_DIR = ROOT / "assets" / "video" / "poster"

# short edge 480 (never upscaled), long edge free — works for both
# landscape and portrait
SCALE = "scale='if(gt(iw,ih),-2,min(480,iw))':'if(gt(iw,ih),min(480,ih),-2)'"


def need(tool: str) -> None:
    if shutil.which(tool) is None:
        sys.exit(f"找不到 {tool}，先安装 ffmpeg：brew install ffmpeg")


def probe(path: Path) -> dict:
    out = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height",
            "-show_entries", "stream_side_data=rotation",
            "-show_entries", "format=duration",
            "-of", "json", str(path),
        ],
        capture_output=True, text=True, check=True,
    ).stdout
    data = json.loads(out)
    stream = data["streams"][0]
    w, h = stream["width"], stream["height"]
    # phone recordings store the frame rotated and carry a display matrix;
    # report the orientation a viewer actually sees
    for side in stream.get("side_data_list", []):
        if abs(int(side.get("rotation", 0))) in (90, 270):
            w, h = h, w
            break
    return {"w": w, "h": h, "dur": float(data["format"]["duration"])}


def encode(src: Path, out_dir: Path, crf: int) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    dst = out_dir / src.name
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(src),
        "-vf", SCALE, "-r", "30",
        "-c:v", "libx264", "-preset", "slow", "-crf", str(crf),
        "-maxrate", "900k", "-bufsize", "1800k",
        "-profile:v", "main", "-level", "3.1", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "96k", "-ac", "2",
        "-movflags", "+faststart",
        str(dst),
    ]
    subprocess.run(cmd, check=True)
    return dst


def poster(src: Path, slug: str, duration: float) -> Path:
    POSTER_DIR.mkdir(parents=True, exist_ok=True)
    dst = POSTER_DIR / f"{slug}.jpg"
    # a quarter in (capped at 6s) usually lands on actual content, not a title card
    t = min(duration * 0.25, 6.0)
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{t:.2f}", "-i", str(src), "-frames:v", "1",
            "-vf", "scale=640:-2", "-q:v", "4",
            str(dst),
        ],
        check=True,
    )
    return dst


def main() -> None:
    ap = argparse.ArgumentParser(description="编码 480p 站点副本并生成封面")
    ap.add_argument("video", type=Path, help="源视频文件")
    ap.add_argument("slug", help="封面文件名 slug（ASCII，例如 xin-pianduan）")
    ap.add_argument("--out-dir", type=Path, default=WEB_DIR, help="480p 输出目录")
    ap.add_argument("--crf", type=int, default=24, help="画质参数，越小越好（默认 24）")
    args = ap.parse_args()

    need("ffmpeg")
    need("ffprobe")

    src = args.video.expanduser()
    if not src.is_file():
        sys.exit(f"源文件不存在：{src}")

    info = probe(src)
    dst = encode(src, args.out_dir, args.crf)
    cover = poster(src, args.slug, info["dur"])
    encoded = probe(dst)

    src_kb = src.stat().st_size // 1024
    dst_kb = dst.stat().st_size // 1024
    kbps = dst.stat().st_size * 8 // 1000 / max(info["dur"], 0.1)

    print(f"\n源 {info['w']}x{info['h']} {src_kb}KB")
    print(f"→ {encoded['w']}x{encoded['h']} {dst_kb}KB  {kbps:.0f}kbps  {info['dur']:.1f}s")
    print(f"→ 封面 {cover.relative_to(ROOT)}")
    print("\n把下面这条加进 pages/video/videos.js：\n")
    print(f"  {{")
    print(f"    title: '{src.stem}',")
    print(f"    src: '/assets/video/480p/{src.name}',")
    print(f"    poster: '/assets/video/poster/{args.slug}.jpg',")
    print(f"    dur: {info['dur']:.1f}")
    print(f"  }},")
    if kbps > 950:
        print("\n注意：码率偏高（>950kbps），国内弱网可能卡顿，可用 --crf 26 重编。")


if __name__ == "__main__":
    main()
