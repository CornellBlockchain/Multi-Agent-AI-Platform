"""Build public/audio/bgm-cut.wav from the selected source track (TRACK below).

1. Cut: start = drop − stamp/FPS + offset/FPS, so the track's drop lands on the
   wordmark stamp after the render's output offset; length = the film.
2. Fades: 18 f in; 38 f out ending 2 f before the end.
3. Duck (sidechain): where the SFX-only render (out/promo-nobgm.mp4) has sound
   above THRESH_DB, the music dips by up to DUCK_DB with ATTACK_S / RELEASE_S
   smoothing. The outro (from the riser on) is left alone so the drop hits.
4. Write 16-bit PCM WAV, so the cut is sample-exact and needs no trim.

The timeline numbers come from src/ (scripts/print-timeline.ts), never typed here.

    npm run render:nobgm && npm run bgm && npm run render
"""
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
# The music. Each entry: source file and the drop (seconds into the track) that lands on the wordmark.
TRACKS = {
    # Supplied by the team, made with Suno (rights follow the Suno plan it was made on). EDM at
    # ~135 BPM: the bass drops out 59.75-61.4 s and the full drop's first big kick is at 62.393 s.
    "suno-bg": ("audio-src/bg-music-suno.mp3", 62.393),
}
TRACK = "suno-bg"
SOURCE = ROOT / TRACKS[TRACK][0]
NOBGM = ROOT / "out/promo-nobgm.mp4"
OUT = ROOT / "public/audio/bgm-cut.wav"
DROP_S = TRACKS[TRACK][1]
SR = 44100
THRESH_DB = -46.0  # SFX level (50 ms RMS, dBFS) where ducking starts
DUCK_DB = -5.0  # deepest dip (gentle: the music should breathe, not pump)
RANGE_DB = 8.0  # SFX level above the threshold that reaches the deepest dip
ATTACK_S, RELEASE_S = 0.03, 0.3
FREE_BEFORE_STAMP_F = 80  # no ducking from here to the end (the riser → drop)


def timeline():
    bundle = ROOT / "node_modules/.cache/print-timeline.mjs"
    subprocess.run(
        [str(ROOT / "node_modules/.bin/esbuild"), str(ROOT / "scripts/print-timeline.ts"), "--bundle", "--platform=node",
         "--format=esm", "--log-level=error", "--external:react", "--external:react-dom", "--external:remotion",
         "--external:@remotion/*", f"--outfile={bundle}"],
        check=True,
    )
    return json.loads(subprocess.run(["node", str(bundle)], check=True, capture_output=True, text=True).stdout)


def decode(path, start=None, dur=None, channels=2):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None:
        cmd += ["-ss", f"{start:.5f}"]
    cmd += ["-i", str(path)]
    if dur is not None:
        cmd += ["-t", f"{dur:.5f}"]
    cmd += ["-vn", "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, channels).astype(np.float64)


def main():
    t = timeline()
    fps, total, stamp, offset = t["fps"], t["total"], t["stamp"], t["offset"]
    start = DROP_S - stamp / fps + offset / fps
    dur = total / fps
    x = decode(SOURCE, start, dur)
    n = int(round(dur * SR))
    x = np.vstack([x, np.zeros((max(0, n - len(x)), 2))])[:n]
    tt = np.arange(n) / SR

    gain_db = np.zeros(n)
    fade = np.clip(tt / (18 / fps), 0, 1) * np.clip(((total - 2) / fps - tt) / (38 / fps), 0, 1)

    if NOBGM.exists():
        sfx = decode(NOBGM, channels=1)[:, 0]
        # The SFX in the render sit `offset` frames late, exactly like this WAV will: align sample for sample.
        lag = int(round(offset / fps * SR))
        sfx = sfx[lag:lag + n] if len(sfx) > lag else np.zeros(n)
        sfx = np.concatenate([sfx, np.zeros(max(0, n - len(sfx)))])[:n]
        win = int(0.05 * SR)  # 50 ms: steady across keystrokes, so the bed does not pump
        rms = np.sqrt(np.convolve(sfx ** 2, np.ones(win) / win, mode="same") + 1e-12)
        # Measure the SFX at the with-BGM mix's master gain, whatever the SFX-only version uses.
        level = 20 * np.log10(rms) - 20 * np.log10(t["masterNoBgm"] / t["master"])
        target = np.clip((level - THRESH_DB) / RANGE_DB, 0, 1) * DUCK_DB
        target[tt >= (stamp - FREE_BEFORE_STAMP_F) / fps] = 0
        a = np.exp(-1 / (ATTACK_S * SR))
        r = np.exp(-1 / (RELEASE_S * SR))
        g = 0.0
        for i in range(n):  # one-pole smoother: fast into a dip, slow out of it
            k = a if target[i] < g else r
            g = k * g + (1 - k) * target[i]
            gain_db[i] = g
        print(f"ducking: deepest {gain_db.min():.1f} dB; {np.mean(gain_db < -1) * 100:.0f}% of the film is ducked by > 1 dB")
    else:
        print("no out/promo-nobgm.mp4 yet: cut and fades only (render the SFX-only version, then run this again)")

    y = x * (10 ** (gain_db / 20) * fade)[:, None]
    pcm = (np.clip(y, -1, 1) * 32767).round().astype("<i2")
    with wave.open(str(OUT), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(f"{OUT.relative_to(ROOT)}: source {start:.5f} s + {dur:.4f} s (drop at film frame {stamp}, offset {offset} f)")


if __name__ == "__main__":
    sys.exit(main())
