#!/bin/sh
# Group-photo backdrops for projectors: 16:9 and 16:10, each at its highest resolution.
# The Poster composition is laid out on a 1080-high canvas whose width follows the shape;
# --scale maps it to the projector's pixels exactly (no cropping, no letterboxing).
set -e
cd "$(dirname "$0")/.."
OUT=../docs/assets/backdrop
mkdir -p "$OUT"
still() { npx remotion still src/index.ts "$1" "$OUT/$2" --scale="$3" --log=error; }
still Poster      backdrop-16x9-3840x2160.png 2
still Poster1610  backdrop-16x10-2560x1600.png 1.4814815
ls -la "$OUT"
