#!/usr/bin/env python3
"""Generate padded legacy and adaptive Android launcher icons from the official Mandal logo."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/assets/branding/shri-ram-darbar-logo.png"
RES = ROOT / "android/app/src/main/res"
BACKGROUND = (251, 246, 233, 255)  # ivory #FBF6E9
DENSITIES = {
    "mdpi": 1,
    "hdpi": 1.5,
    "xhdpi": 2,
    "xxhdpi": 3,
    "xxxhdpi": 4,
}

if not SOURCE.is_file():
    raise SystemExit(f"Official Mandal logo not found: {SOURCE}")

logo = Image.open(SOURCE).convert("RGBA")

def centered_logo(canvas_size: int, logo_fraction: float, background=None) -> Image.Image:
    canvas = Image.new("RGBA", (canvas_size, canvas_size), background or (0, 0, 0, 0))
    side = round(canvas_size * logo_fraction)
    resized = logo.resize((side, side), Image.Resampling.LANCZOS)
    canvas.alpha_composite(resized, ((canvas_size - side) // 2, (canvas_size - side) // 2))
    return canvas

for density, scale in DENSITIES.items():
    folder = RES / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)

    # Legacy launcher icon: retain the circular artwork with breathing room.
    legacy_size = round(48 * scale)
    legacy = centered_logo(legacy_size, 0.84, BACKGROUND)
    legacy.save(folder / "ic_launcher.png", optimize=True)
    legacy.save(folder / "ic_launcher_round.png", optimize=True)

    # Adaptive foreground: Android's safe zone is the central 66dp of a 108dp canvas.
    foreground_size = round(108 * scale)
    foreground = centered_logo(foreground_size, 0.58)
    foreground.save(folder / "ic_launcher_foreground.png", optimize=True)

adaptive_dir = RES / "mipmap-anydpi-v26"
adaptive_dir.mkdir(parents=True, exist_ok=True)
adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
"""
(adaptive_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
(adaptive_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

values = RES / "values"
values.mkdir(parents=True, exist_ok=True)
(values / "ic_launcher_background.xml").write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FBF6E9</color>
</resources>
""",
    encoding="utf-8",
)
print("Generated padded Mandal launcher icons for all Android densities.")
