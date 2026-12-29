"""
Builds the charm that hangs on the pull cord of the theme switch.

Reads the one artwork in public/keychain, source.webp or source.png, and writes beside it:

    public/keychain/<name>-<width>.avif   the charm at each width the page draws it, and at two
    public/keychain/<name>-<width>.webp   and three device pixels for each of those
    public/keychain/charm.json            the artwork's own size and the widths, read by lib/nav/charm.ts

Nothing is drawn, retouched or made larger here. The artwork is made smaller, with its transparency
kept, and saved. The widths come from content/site.ts, where the charm's sizes are set: its art
size for each shape of the bar, times its scale. So do the files' name and where they go.

To change the artwork: replace public/keychain/source.*, run this, and move the pivot in
content/site.ts if the ring the charm hangs from is somewhere else.

Run from the project root:

    npm run keychain          (which is .venv/bin/python scripts/build_keychain.py)
"""

from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
FOLDER = PUBLIC / "keychain"

# A screen has this many device pixels for each pixel of the page.
DENSITIES = (1, 2, 3)

# After it is made smaller the charm is sharpened a little, so its lines stay crisp: an unsharp
# mask this many pixels wide, at this strength in percent.
SHARPEN_RADIUS = 0.6
SHARPEN_PERCENT = 55

# AVIF keeps full colour detail (no chroma subsampling), which a picture this small needs. WebP is
# for browsers without AVIF, and is lossless: every pixel as it was made here.
AVIF_QUALITY = 90
AVIF_SPEED = 0


def config() -> dict:
    """The charm as content/site.ts has it. Node reads the TypeScript; it is there for npm anyway."""
    read = "import('./content/site.ts').then((m) => console.log(JSON.stringify(m.site.nav.charm)))"
    done = subprocess.run(
        ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", read],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if done.returncode != 0:
        raise SystemExit(f"Could not read the charm from content/site.ts:\n{done.stderr}")
    return json.loads(done.stdout)


def source() -> Path:
    """The artwork: the one file named source in public/keychain."""
    found = sorted(FOLDER.glob("source.*"))
    if len(found) != 1:
        names = ", ".join(each.name for each in found) or "none"
        raise SystemExit(f"public/keychain needs exactly one source.* file, and has: {names}")
    return found[0]


def widths(charm: dict) -> list[int]:
    """Every width a file is needed in: each width the page draws the charm at, at each density."""
    drawn = {art * charm["scale"] for pair in charm["art"].values() for art in pair}
    return sorted({math.ceil(width * density - 1e-6) for width in drawn for density in DENSITIES})


def sized(image: Image.Image, width: int) -> Image.Image:
    """
    The artwork at this width. Colour is weighted by how solid it is while the picture is made
    smaller and while it is sharpened, so nothing from the clear pixels around the charm gets into
    its edge: no pale or dark line around it.
    """
    height = round(image.height * width / image.width)
    # "RGBa" is colour already multiplied by alpha.
    small = image.convert("RGBa").resize((width, height), Image.Resampling.LANCZOS)
    crisp = small.filter(ImageFilter.UnsharpMask(radius=SHARPEN_RADIUS, percent=SHARPEN_PERCENT, threshold=0))
    # Sharpening can leave a colour brighter than its own alpha allows. Bring it back.
    pixels = np.asarray(crisp).copy()
    pixels[..., :3] = np.minimum(pixels[..., :3], pixels[..., 3:4])
    return Image.frombytes("RGBa", crisp.size, pixels.tobytes()).convert("RGBA")


def main() -> None:
    charm = config()
    art = source()
    image = Image.open(art).convert("RGBA")
    base = PUBLIC / charm["src"].lstrip("/")
    if base.parent != FOLDER:
        raise SystemExit(f"content/site.ts puts the charm at {charm['src']}, which is not in public/keychain")

    for old in [*FOLDER.glob(f"{base.name}-*.avif"), *FOLDER.glob(f"{base.name}-*.webp")]:
        old.unlink()

    wanted = widths(charm)
    if wanted[-1] > image.width:
        raise SystemExit(f"{art.name} is {image.width}px wide, and the page needs {wanted[-1]}px: it would have to be made larger")

    print(f"{art.name}: {image.width} x {image.height}")
    for width in wanted:
        small = sized(image, width)
        for kind, options in (
            ("avif", {"quality": AVIF_QUALITY, "subsampling": "4:4:4", "speed": AVIF_SPEED}),
            ("webp", {"lossless": True, "method": 6, "exact": True}),
        ):
            file = FOLDER / f"{base.name}-{width}.{kind}"
            small.save(file, kind.upper(), **options)
            print(f"  {file.name:20} {small.width:4} x {small.height:<4} {file.stat().st_size / 1024:6.1f} KB")

    manifest = {"source": art.name, "width": image.width, "height": image.height, "widths": wanted}
    (FOLDER / "charm.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
