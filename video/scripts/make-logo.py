"""Cut the Cornell Blockchain emblem out of its white-background JPEG.

Keeps only the emblem (rows above the gap before the wordmark), turns the
white background into transparency with a colour-to-alpha pass (so the
anti-aliased edges stay clean on the film's off-white canvas), trims to the
ink, and writes public/brand/cbe-emblem.png at the source resolution.

    python3 -I scripts/make-logo.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = np.asarray(Image.open(ROOT / "public/brand/cbe-logo.jpg").convert("RGB")).astype(np.float64)

ink = (255 - src.min(axis=2)) > 40
rows = np.where(ink.any(axis=1))[0]
gap = next(y for y in range(rows.min(), rows.max()) if not ink[y].any())  # first empty row under the emblem
em = src[:gap]

# Colour to alpha against white: alpha = the strongest channel's distance from white.
a = (255 - em).max(axis=2) / 255.0
safe = np.where(a > 0, a, 1)
rgb = 255 - (255 - em) / safe[..., None]
a[a < 0.02] = 0
out = np.dstack([np.clip(rgb, 0, 255), a * 255]).round().astype(np.uint8)

ys, xs = np.where(a > 0.02)
pad = 2
out = out[max(0, ys.min() - pad): ys.max() + pad + 1, max(0, xs.min() - pad): xs.max() + pad + 1]
Image.fromarray(out, "RGBA").save(ROOT / "public/brand/cbe-emblem.png")
print("public/brand/cbe-emblem.png", out.shape[1], "x", out.shape[0])
