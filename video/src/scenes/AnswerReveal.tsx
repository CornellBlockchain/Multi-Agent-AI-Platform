// Shot 10 — the combined answer writes itself. Adapted from video-shotcraft
// demos/ui-entrance/document-typewriter-reveal/DocumentTypewriterReveal.tsx
// with its tuned values: content blocks written in pairs (cue = 8 + 4.4·g,
// 9 f wipe each, bezier .4,0,.6,1) under a surface-coloured mask anchored
// right that narrows left→right, ONE accent caret riding the reveal edge
// (only within the text width, fading 2 f after), an 8 f idle blink before
// the first block, extra cover on the right of headings (rendered width can
// exceed the measured box), a rail uncovered top→down with an inner accent
// line that grows then fades, items dropping into the rail (9 f,
// bezier .2,1.15,.3,1, mid-air shadow), a monotone cubic Hermite camera from
// an oblique close-up back to the full window (layout-level CSS zoom, Q2),
// and a floating app window with a backlight on a dark stage.
// Product adaptation: the "document" is the real answer panel capture; its
// 15 blocks are the answer's paragraphs, headings, code blocks and table;
// the rail is the Sources column and the dropping items are the real source
// entries (cutouts, not redrawn); product blue and the product's ink stage.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Dust, LOOKS, alpha } from '../shotcraft/Look';
import { Caption } from '../components/Caption';
import layout from '../layout.json';
// Where the ink actually ends in each block (scripts/measure-answer-text.py): the caret stops there.
import answerText from '../answer-text.json';
import { T } from '../theme';

export const ANSWER_DURATION = 150;

const AP = layout.done.answer; // panel box (page CSS px)
const PAGE_W = AP.w;
const PAGE_H = AP.h;
const blocks = layout.done.answerBlocksRel;
const sources = layout.done.sourcesRel;
const list = layout.done.sourcesList;
// The Sources column, measured on the texture: divider at x 791, header from y ~70, list to its end.
const DIVIDER_X = 791;
const RAIL = { x: DIVIDER_X + 2, y: 62, w: PAGE_W - DIVIDER_X - 4, h: list.y - AP.y + list.h + 8 - 62 };
// Only the blocks the final framing shows are written (the rest stay below the frame).
const VISIBLE_BOTTOM = 740;
const WRITTEN = blocks.filter((b) => b.y + b.h <= VISIBLE_BOTTOM);
const PAPER = T.canvas;
const CARET = T.accent;

type Cam = { cx: number; cy: number; zoom: number; rotX: number; rotY: number; sx: number; sy: number };
type Key = Cam & { frame: number };
const first = blocks[0]!;
const ANCHORS: Key[] = [
  // Oblique close-up on the title and the first line (window corner and stage light in frame) …
  { frame: 0, cx: first.x + 300, cy: first.y + 30, zoom: 2.2, rotX: 8, rotY: -16, sx: 0, sy: 0 },
  { frame: 26, cx: first.x + 380, cy: first.y + 130, zoom: 1.86, rotX: 6, rotY: -11, sx: 0, sy: 0 },
  // … back to the full width of the window: answer column and Sources both in frame (Q10).
  { frame: 64, cx: PAGE_W / 2, cy: 352, zoom: 1.4, rotX: 4, rotY: -5, sx: 0, sy: 0 },
  { frame: 110, cx: PAGE_W / 2, cy: 344, zoom: 1.34, rotX: 6, rotY: -3, sx: 0, sy: 0 },
  { frame: ANSWER_DURATION, cx: PAGE_W / 2, cy: 342, zoom: 1.345, rotX: 6, rotY: -3, sx: 0, sy: 0 },
];
const PARAMS: (keyof Cam)[] = ['cx', 'cy', 'zoom', 'rotX', 'rotY', 'sx', 'sy'];
const hermite = (xs: number[], ys: number[]) => {
  const n = xs.length;
  const d = xs.slice(0, -1).map((x, i) => (ys[i + 1]! - ys[i]!) / (xs[i + 1]! - x));
  const m = xs.map((_, i) => (i === 0 || i === n - 1 ? 0 : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i]! / d[i]!, b = m[i + 1]! / d[i]!, h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * d[i]!; m[i + 1] = k * b * d[i]!; }
  }
  return (x: number) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!;
    const t = (x - xs[i]!) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * ys[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
};
const CURVES = Object.fromEntries(PARAMS.map((p) => [p, hermite(ANCHORS.map((k) => k.frame), ANCHORS.map((k) => k[p]))])) as Record<keyof Cam, (x: number) => number>;
const camAt = (f: number): Cam => Object.fromEntries(PARAMS.map((p) => [p, CURVES[p](f)])) as Cam;
const PERSP = 2200;

const REVEAL_EASE = Easing.bezier(0.4, 0, 0.6, 1);
// Pairs, as in the card; the pace is re-solved for 9 blocks so the last pair lands ~55 f (before the 64 f settle).
const cueFor = (i: number) => 8 + Math.floor(i / 2) * 9.5;
const WIPE = 9;
const RAIL_CUE = 50;
const CAPTION_AT = 64;
const SRC_CUE = (i: number) => 58 + i * 4;
const DROP = Easing.bezier(0.2, 1.15, 0.3, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const AnswerReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const cam = camAt(frame);
  const L = LOOKS.graphite;

  let caretIdx = -1;
  WRITTEN.forEach((_, i) => {
    if (frame >= cueFor(i) && frame <= cueFor(i) + WIPE + 2) caretIdx = i;
  });
  const idleBlink = frame < cueFor(0) ? (Math.floor(frame / 4) % 2 === 0 ? 1 : 0.25) : 0;
  const breathe = 1 + 0.02 * Math.sin(frame / 18);

  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: T.dark }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 70% 60% at 50% 0%, rgba(80,110,190,${(0.22 * breathe).toFixed(3)}), rgba(22,25,28,0) 70%)` }} />
      <Dust look={L} count={22} seed={9} drift={0.16} opacity={0.32} color="#dfe6ff" />
      <AbsoluteFill style={{ transform: `translate(${cam.sx.toFixed(2)}px, ${cam.sy.toFixed(2)}px)` }}>
        <div style={{ position: 'absolute', inset: 0, perspective: `${(PERSP * cam.zoom).toFixed(2)}px`, perspectiveOrigin: '960px 540px' }}>
          <div
            style={{
              position: 'absolute', width: PAGE_W, height: PAGE_H, zoom: cam.zoom, transformStyle: 'preserve-3d',
              transform: `translate(${(960 / cam.zoom - cam.cx).toFixed(3)}px, ${(540 / cam.zoom - cam.cy).toFixed(3)}px) rotateY(${cam.rotY.toFixed(3)}deg) rotateX(${cam.rotX.toFixed(3)}deg)`,
              transformOrigin: `${cam.cx.toFixed(2)}px ${cam.cy.toFixed(2)}px`,
            }}
          >
            {/* Backlight behind the window (page space, follows the perspective) */}
            <div
              style={{
                position: 'absolute', left: -220, top: -180, width: PAGE_W + 440, height: PAGE_H + 400, pointerEvents: 'none',
                background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${alpha(T.accent, 0.34)} 0%, ${alpha(T.accent, 0.08)} 55%, transparent 72%)`,
                transform: 'translateZ(-40px)',
              }}
            />
            <div
              style={{
                position: 'absolute', left: 0, top: 0, width: PAGE_W, height: PAGE_H, borderRadius: 14, overflow: 'hidden', background: PAPER,
                boxShadow: `0 0 0 1.5px ${alpha('#ffffff', 0.35)}, 0 70px 160px -20px rgba(0,0,0,0.85), 0 20px 60px rgba(0,0,0,0.5)`,
              }}
            >
              <Img src={staticFile('textures/answer.png')} style={{ position: 'absolute', width: PAGE_W, height: PAGE_H }} />

              {WRITTEN.map((p, i) => {
                const cue = cueFor(i);
                const coverT = interpolate(frame, [cue, cue + WIPE], [1, 0], { ...clamp, easing: REVEAL_EASE });
                const bx = p.x - 4;
                const by = p.y - 3;
                const bw = p.w + 10 + 24;
                const bh = p.h + 6;
                const caretX = bx + bw * (1 - coverT);
                const caretH = Math.min(22, p.h - 2);
                const textRight = (answerText[blocks.indexOf(p)]?.right ?? p.x + p.w) + 3;
                return (
                  <React.Fragment key={i}>
                    {coverT > 0 ? (
                      <div style={{ position: 'absolute', left: bx, top: by, width: bw, height: bh, overflow: 'hidden' }}>
                        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${coverT * 100}%`, background: PAPER }} />
                      </div>
                    ) : null}
                    {i === caretIdx ? (
                      <div
                        style={{
                          position: 'absolute', left: Math.min(caretX, textRight), top: p.y + Math.min(4, (p.h - caretH) / 2), width: 3, height: caretH, background: CARET, borderRadius: 2,
                          boxShadow: `0 0 8px ${alpha(CARET, 0.6)}, 0 0 20px ${alpha(CARET, 0.35)}`,
                          opacity: coverT > 0 ? 1 : interpolate(frame, [cue + WIPE, cue + WIPE + 2], [1, 0], clamp),
                        }}
                      />
                    ) : null}
                  </React.Fragment>
                );
              })}
              {idleBlink > 0 ? (
                <div style={{ position: 'absolute', left: first.x - 4, top: first.y + 3, width: 3, height: 22, background: CARET, borderRadius: 2, opacity: idleBlink, boxShadow: `0 0 8px ${alpha(CARET, 0.6)}` }} />
              ) : null}

              {/* The Sources rail: covered until the answer is written, then uncovered top → down with a growing inner line. */}
              {(() => {
                const t = interpolate(frame, [RAIL_CUE, RAIL_CUE + 10], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
                const lineFade = interpolate(frame, [RAIL_CUE + 10, RAIL_CUE + 24], [1, 0], clamp);
                return (
                  <>
                    {/* the source entries stay covered until they drop in */}
                    <div style={{ position: 'absolute', left: RAIL.x, top: RAIL.y + RAIL.h * t, width: RAIL.w, height: RAIL.h * (1 - t), background: PAPER }} />
                    {sources.map((s, i) => (frame < SRC_CUE(i) ? <div key={i} style={{ position: 'absolute', left: s.x - 2, top: s.y, width: s.w + 4, height: s.h, background: PAPER }} /> : null))}
                    {frame >= RAIL_CUE && lineFade > 0 ? (
                      <div style={{ position: 'absolute', left: DIVIDER_X - 0.5, top: RAIL.y, width: 2, height: RAIL.h * t, background: CARET, opacity: lineFade, boxShadow: `0 0 10px ${alpha(CARET, 0.6)}` }} />
                    ) : null}
                  </>
                );
              })()}

              {/* Source entries drop into the rail, one by one (the real entries, cut from the capture). */}
              {sources.map((s, i) => {
                const cue = SRC_CUE(i);
                if (frame < cue) return null;
                const t = interpolate(frame, [cue, cue + 9], [0, 1], { ...clamp, easing: DROP });
                const appear = interpolate(frame, [cue, cue + 3], [0, 1], clamp);
                const air = Math.max(0, 1 - t);
                return (
                  <div
                    key={i}
                    style={{
                      position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, transform: `translateY(${-48 * air}px)`, opacity: appear,
                      boxShadow: air > 0.02 ? `0 ${12 * air}px ${24 * air}px rgba(22,25,28,${0.2 * air})` : 'none', background: PAPER,
                    }}
                  >
                    <Img src={staticFile(`textures/source-${i + 1}.png`)} style={{ width: s.w, height: s.h, display: 'block' }} />
                  </div>
                );
              })}
              <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 3, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.9), transparent)' }} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <Sequence from={CAPTION_AT} durationInFrames={ANSWER_DURATION - CAPTION_AT} layout="none">
        <Caption text="Both agents' findings, combined and cited." duration={ANSWER_DURATION - CAPTION_AT} />
      </Sequence>
    </AbsoluteFill>
  );
};
