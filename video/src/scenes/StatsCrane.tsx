// Shot 8 — every run, measured. Adapted from video-shotcraft
// demos/opening/crane-rise-reveal/CraneRiseReveal.tsx with its camera
// mechanics intact: transform-origin top-left, translate = screen centre −
// aim × scale, aim point and scale share ONE asymmetric bezier(.2,0,.25,1)
// progress (zero-speed start, peak ~19%, long settle); a 24 f close-up hold
// with a 1.5% breath-in; focus: only the tracked row is sharp, the rest at
// 38% and back to full within 26 f of lift-off; each row/tile washes with the
// accent when the visible top edge first crosses it (trigger frames solved
// per frame, so washes stay in sync); CameraMotionBlur only on the fast
// first part (≤ BLUR_END), washes in their own layer; a dotted stage moving
// at 0.35 parallax; the window shadow grows to a floating height.
// Product adaptation: the "world" is the real captured statistics board
// (live footage of the demo run, 3x), the tracked panel is "PDF extraction · Research" in Time by
// tool, and the product blue is the accent.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { bezier, ramp, mix, EASE, softShadow } from '../shotcraft/Polish';
import { alpha } from '../shotcraft/Look';
import { Caption } from '../components/Caption';
import layout from '../layout.json';
import clip from '../../public/clips/stats.json';
import { T } from '../theme';

export const STATS_DURATION = 165;

const HOLD = 24;
const MOVE_END = 126;
const crane = bezier(0.2, 0, 0.25, 1);

const S = layout.done.stats; // page-space box of the board (CSS px)
// World: the board at 1.14× its CSS size, centred horizontally; its frame ends at y 893,
// above the caption plate (top ≈ 914), so the settled board and the caption don't overlap.
const K = 1.14;
const WW = S.w * K;
const WH = S.h * K;
const WX = (1920 - WW) / 2;
const WY = 40;
const toWorld = (b: { x: number; y: number; w: number; h: number }) => ({ x: WX + (b.x - S.x) * K, y: WY + (b.y - S.y) * K, w: b.w * K, h: b.h * K });

// Live footage of the whole board during the demo run (scripts/record.mjs at 3x, locked on
// #stats; its live height is logged per frame). 2x speed: the 5.5 s shot spans the run from
// the first tool calls to the answer, so every panel moves: tiles count, the agents table
// fills and splits its bars, Time by tool rows arrive, grow and re-sort, the Answer tile lands.
const RATE = 2;
const SOURCE_START = clip.events.answer + 15 - Math.round(STATS_DURATION * RATE);
const liveH = (frame: number) => {
  const a = clip.anchors;
  return a[Math.min(a.length - 1, Math.max(0, Math.round(SOURCE_START + frame * RATE)))]![2]!;
};
const TILES = layout.done.tiles.map(toWorld);
// The close-up holds on the live "Tool calls" tile (tiles stay put; tool rows re-sort live).
const tracked = TILES[1]!;

const S0 = 2.6; // 2.6 × K ≈ 3x on 3x footage: no upscaling (Q2)
const BREATH = 0.015;
const F0X = tracked.x + tracked.w / 2 + 120;
const F1 = { x: 960, y: 540 };
const camAt = (frame: number) => {
  const breath = ramp(frame, 0, HOLD, EASE.smooth);
  const e = crane(Math.min(1, Math.max(0, (frame - HOLD) / (MOVE_END - HOLD))));
  const s0 = S0 * (1 + BREATH * breath);
  const s = mix(s0, 1, e);
  const fy0 = tracked.y + tracked.h / 2 + 30;
  const fx = mix(F0X, F1.x, e);
  const fy = mix(fy0, F1.y, e);
  return { s, e, tx: 960 - fx * s, ty: 540 - fy * s, visTop: fy - 540 / s, visBottom: fy + 540 / s, visLeft: fx - 960 / s, visRight: fx + 960 / s };
};

type Box = { x: number; y: number; w: number; h: number };
// Each panel washes once, on the frame the rising camera first takes it in whole (solved per
// frame, so the washes stay in step with the move). Panels already in the close-up don't wash.
const inView = (f: number, b: Box) => { const c = camAt(f); return c.visTop <= b.y && c.visBottom >= b.y + b.h && c.visLeft <= b.x && c.visRight >= b.x + b.w; };
const triggerFor = (b: Box) => {
  if (inView(HOLD, b)) return -1;
  for (let f = HOLD; f <= MOVE_END; f++) if (inView(f, b)) return f;
  return -1;
};
const WASHES: { box: Box; at: number; radius: number }[] = [
  // Tiles only: the two big panels grow during the run, so a fixed-size wash would overhang them.
  ...TILES.map((b, i) => ({ box: b, at: i === 1 ? -1 : triggerFor(b), radius: 14 * K })),
];

const Cam: React.FC<{ frame: number; children: React.ReactNode }> = ({ frame, children }) => {
  const { s, tx, ty } = camAt(frame);
  return <div style={{ position: 'absolute', width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>{children}</div>;
};

const DOTS = (() => {
  const out: { x: number; y: number }[] = [];
  for (let y = -600; y <= 1700; y += 48) for (let x = -900; x <= 2800; x += 48) out.push({ x, y });
  return out;
})();
const BackDots: React.FC<{ frame: number }> = ({ frame }) => {
  const { s, tx, ty } = camAt(frame);
  const k = 0.35;
  const sp = 1 + (s - 1) * k;
  const px = 960 + (tx + 960 * s - 960) * k - 960 * sp;
  const py = 540 + (ty + 540 * s - 540) * k - 540 * sp;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
      <g transform={`translate(${px.toFixed(2)} ${py.toFixed(2)}) scale(${sp.toFixed(4)})`}>
        {DOTS.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={1.6} fill={alpha(T.ink, 0.11)} />)}
      </g>
    </svg>
  );
};

/** The board, with everything but the tracked row dimmed during the close-up. */
const World: React.FC<{ frame: number }> = ({ frame }) => {
  const elev = mix(6, 34, ramp(frame, HOLD + 30, MOVE_END - HOLD - 20, EASE.swift));
  const focus = mix(0.38, 1, ramp(frame, HOLD - 2, 28, EASE.out));
  const beat = 0.5 + 0.5 * Math.sin(frame / 5.5);
  const ty = tracked.y + tracked.h / 2;
  // The tracking marks belong to the close-up: they fade once the crane is up and away.
  const marks = 1 - ramp(frame, HOLD + 24, 20, EASE.out);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: WX - 24, top: WY - 24, width: WW + 48, height: liveH(frame) * K + 48, borderRadius: 24, background: T.canvas, boxShadow: `inset 0 0 0 1px ${T.line}, ${softShadow(elev, { color: '#16191c', strength: 1.1 })}` }} />
      {/* The footage, cut to the board's live height (the crop below it shows the next section). */}
      <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: liveH(frame) * K, overflow: 'hidden' }}>
        <OffthreadVideo src={staticFile('clips/stats.mp4')} trimBefore={SOURCE_START} playbackRate={RATE} muted style={{ position: 'absolute', left: 0, top: 0, width: WW, height: WH }} />
      </div>
      {/* Dim everything except the tracked row (a canvas veil with a row-shaped window). */}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: 1 - focus === 0 ? 0 : 1 }}>
        <defs>
          <mask id="crane-focus">
            <rect x={0} y={0} width={1920} height={1080} fill="white" />
            <rect x={tracked.x - 12} y={tracked.y - 4} width={tracked.w + 24} height={tracked.h + 8} rx={12} fill="black" />
          </mask>
        </defs>
        <rect x={WX - 24} y={WY - 24} width={WW + 48} height={liveH(frame) * K + 48} fill={T.canvas} fillOpacity={1 - focus} mask="url(#crane-focus)" />
      </svg>
      {/* The tracked row: an accent wash and a breathing tracking dot. */}
      <div style={{ position: 'absolute', opacity: marks, left: tracked.x - 12, top: tracked.y - 4, width: tracked.w + 24, height: tracked.h + 8, borderRadius: 12, background: `linear-gradient(90deg, ${alpha(T.accent, 0.1)} 0%, ${alpha(T.accent, 0.04)} 60%, ${alpha(T.accent, 0.02)} 100%)`, boxShadow: `inset 0 0 0 1px ${alpha(T.accent, 0.22)}` }} />
      <div style={{ position: 'absolute', opacity: marks, left: tracked.x - 30, top: ty - 5, width: 10, height: 10, borderRadius: 5, background: T.accent }} />
      <div style={{ position: 'absolute', opacity: marks, left: tracked.x - 30 - 6 * beat, top: ty - 5 - 6 * beat, width: 10 + 12 * beat, height: 10 + 12 * beat, borderRadius: 20, border: `1.5px solid ${alpha(T.accent, 0.5 * (1 - beat))}` }} />
    </div>
  );
};

const Page: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: T.canvas }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 70% 70% at 50% 0%, rgba(255,255,255,1), rgba(255,255,255,0) 70%)' }} />
      <BackDots frame={frame} />
      <Cam frame={frame}>
        <World frame={frame} />
      </Cam>
    </AbsoluteFill>
  );
};

const Washes: React.FC<{ frame: number }> = ({ frame }) => (
  <AbsoluteFill style={{ overflow: 'hidden', pointerEvents: 'none' }}>
    <Cam frame={frame}>
      {WASHES.map(({ box, at, radius }, i) => {
        if (at < 0) return null;
        const p = ramp(frame, at, 20, EASE.out);
        const op = Math.min(1, ramp(frame, at, 3, EASE.linear)) * (1 - ramp(frame, at + 6, 18, EASE.out));
        if (op <= 0.002) return null;
        const head = mix(-0.2, 1.1, p);
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: box.x - 6, top: box.y - 2, width: box.w + 12, height: box.h + 4, borderRadius: radius, opacity: op,
              background: `linear-gradient(90deg, ${alpha(T.accent, 0.03)} 0%, ${alpha(T.accent, 0.14)} ${(head * 100).toFixed(1)}%, ${alpha(T.accent, 0)} ${((head + 0.22) * 100).toFixed(1)}%)`,
              boxShadow: `inset 0 0 0 1px ${alpha(T.accent, 0.18)}`,
            }}
          />
        );
      })}
    </Cam>
  </AbsoluteFill>
);

export const StatsCrane: React.FC = () => {
  const frame = useCurrentFrame();
  const vig = 1 - ramp(frame, HOLD, 60, EASE.swift);
  return (
    <AbsoluteFill style={{ background: T.canvas, overflow: 'hidden' }}>
      {/* No CameraMotionBlur: its 8-bit sample accumulation greyed the cool canvas and popped back at BLUR_END. */}
      <Page />
      <Washes frame={frame} />
      <AbsoluteFill style={{ pointerEvents: 'none', opacity: vig, background: 'radial-gradient(ellipse 75% 70% at 45% 58%, rgba(22,25,28,0) 55%, rgba(22,25,28,0.14) 100%)' }} />
      <Sequence from={96} durationInFrames={STATS_DURATION - 96} layout="none">
        <Caption text="Every run, measured." duration={STATS_DURATION - 96} />
      </Sequence>
    </AbsoluteFill>
  );
};
