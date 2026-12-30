"""
Builds the screenshots of the work section.

Reads the real screenshots kept in scripts/work-sources/ and writes, for each one:

    public/work/<name>-<width>.webp   the screenshot at each width the page asks for
    public/work/shots.json            every file with its size, read by lib/work/shots.ts

Nothing is drawn, retouched or cut here. A screenshot is made smaller and saved as WebP, whole.
The page puts it in the outline of a browser window or a phone; that outline is drawn by the page,
not into the file. Never add a made-up screen to work-sources.

Where each source came from:

    fairshot-waiting-room.webp    github.com/nikhilramakrishna3005/fairshot, docs/screenshots/visa/3-waiting-room.webp
    dialguard-race-desktop.png    github.com/nikhilramakrishna3005/DialGuard, docs/screenshots/phase-4-final/desktop-scenario-race.png
                                  It is 1440px wide, the widest the repository has. A screen with two
                                  device pixels for each one shows it a little larger than that, so it
                                  is slightly soft there. A capture 2880px wide would not be.
    tapact-orbit.png              tap-act.vercel.app in a guest session, 390 x 844 at three device pixels
                                  for each one. The repository has no screenshots. Taken with Playwright
                                  on 2026-12-22: Skip on the first screen, then taps on Coding, Reading,
                                  Gym and Coding again. The time on screen comes from those taps. Only the
                                  time of day was set between them (page.clock.setFixedTime: 09:05, 10:29,
                                  11:01, 11:42, 12:00:17), so the day has something in it. Nothing on the
                                  page was changed. setFixedTime leaves the app's animations running;
                                  page.clock.install does not, and gives a half-drawn screen.

Run from the project root:

    .venv/bin/python scripts/build_work_shots.py
"""

from __future__ import annotations

import io
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "scripts" / "work-sources"
OUT = ROOT / "public" / "work"

# A lossless file keeps every pixel of the interface. It is kept unless it is this much larger than the other.
LOSSLESS_UP_TO = 1.25
QUALITY = 90

# name: the source, and the widths to write.
SHOTS = {
    "fairshot-waiting-room": {
        "source": "fairshot-waiting-room.webp",
        "widths": [640, 960, 1280, 1920, 2880],
    },
    "dialguard-race": {
        "source": "dialguard-race-desktop.png",
        "widths": [640, 960, 1440],
    },
    "tapact-orbit": {
        "source": "tapact-orbit.png",
        "widths": [480, 640, 900, 1170],
    },
}


def encode(image: Image.Image) -> bytes:
    """The smaller of a lossless and a high-quality file, with a preference for the lossless one."""
    exact, close = io.BytesIO(), io.BytesIO()
    image.save(exact, "WEBP", lossless=True, method=6)
    image.save(close, "WEBP", quality=QUALITY, method=6)
    if exact.tell() <= close.tell() * LOSSLESS_UP_TO:
        return exact.getvalue()
    return close.getvalue()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.webp"):
        old.unlink()

    manifest: dict[str, dict] = {}
    for name, shot in SHOTS.items():
        image = Image.open(SOURCES / shot["source"]).convert("RGB")
        files = []
        for width in shot["widths"]:
            if width > image.width:
                raise SystemExit(f"{name}: {width}px is wider than its source ({image.width}px)")
            height = round(image.height * width / image.width)
            sized = image if width == image.width else image.resize((width, height), Image.LANCZOS)
            data = encode(sized)
            file = f"{name}-{width}.webp"
            (OUT / file).write_bytes(data)
            files.append({"file": file, "width": width})
            print(f"{file:44} {width:5} x {height:<5} {len(data) / 1024:7.1f} KB")
        manifest[name] = {"width": image.width, "height": image.height, "files": files}

    (OUT / "shots.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
