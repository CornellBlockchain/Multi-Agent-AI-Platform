import { Easing, interpolate } from 'remotion';
import type { CamKey2D } from './shotcraft/PageCam2D';

export const PAGECAM_EASE = Easing.bezier(0.33, 0, 0.15, 1); // PageCam2D's default

/** The PageCam2D camera at a frame (same interpolation), for overlays that need its zoom. */
export function camAt(keys: CamKey2D[], frame: number, ease: (t: number) => number = PAGECAM_EASE) {
  let a = keys[0];
  let b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (frame >= keys[i].frame && frame <= keys[i + 1].frame) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  const t = a.frame === b.frame ? 1 : interpolate(frame, [a.frame, b.frame], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
  const m = (x = 0, y = 0) => x + (y - x) * t;
  return { cx: m(a.cx, b.cx), cy: m(a.cy, b.cy), zoom: m(a.zoom, b.zoom) };
}

/** The product's example typing pace (frontend/src/lib/typing.ts): 18 ms/char, pauses after punctuation. Returns ms per char. */
export function typingSchedule(text: string, perChar = 18, sentencePause = 150, commaPause = 60): number[] {
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    t += perChar;
    const prev = text[i - 1];
    if (prev === '.' || prev === '?' || prev === '!') t += sentencePause;
    else if (prev === ',' || prev === ';' || prev === ':') t += commaPause;
    times.push(t);
  }
  return times;
}
