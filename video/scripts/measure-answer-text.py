"""Measure where the text actually ends in each answer block.

The captured block boxes (layout.done.answerBlocksRel) are full column width,
so a caret clamped to them runs past short lines into empty space. This scans
the 2x answer texture for the rightmost ink pixel inside each block and writes
src/answer-text.json: [{"right": <panel-relative CSS px>}, ...] in block order.

    python3 -I scripts/measure-answer-text.py
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
layout = json.loads((ROOT / "src/layout.json").read_text())
blocks = layout["done"]["answerBlocksRel"]
im = Image.open(ROOT / "public/textures/answer.png").convert("L")
SCALE = im.width / layout["done"]["answer"]["w"]
INK = 170  # luminance below this counts as text (the panel background is ~249)

out = []
for b in blocks:
    x0, y0 = int(b["x"] * SCALE), int(b["y"] * SCALE)
    x1, y1 = int((b["x"] + b["w"]) * SCALE), int((b["y"] + b["h"]) * SCALE)
    px = im.load()
    right = x0
    for x in range(x1 - 1, x0 - 1, -1):
        if any(px[x, y] < INK for y in range(y0, y1)):
            right = x + 1
            break
    out.append({"right": round(right / SCALE, 1)})

(ROOT / "src/answer-text.json").write_text(json.dumps(out, indent=1) + "\n")
print([o["right"] for o in out])
