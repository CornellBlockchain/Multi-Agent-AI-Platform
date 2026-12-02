// Shot 3 — hero: the question is read and split. Adapted from video-shotcraft
// references/shots/.../scan-bracket-sweep.md (the machine visibly reading a
// document) with scanline-annotate-focus's causal rule ("scanned first, then
// marked"): the page stays perfectly still while the camera eases in; the
// rest of the page dims (no wandering light); the question lifts a touch;
// four L brackets land on it in turn (spring, one visible overshoot); then a
// blue scan line reads it top to bottom at a constant speed, and every line
// fragment of every part lights up in the product's own colours only once
// the line has passed it; the annotation follows.
// Departures from the card: one reading pass instead of five back-and-forth
// passes (this is reading a question, not checking a document), and the
// trigger is per text line, so a part that wraps lights line by line.
// The previous spotlight version is kept in Hero.tsx.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { PageCam2D, type CamKey2D } from '../shotcraft/PageCam2D';
import { EASE, Grain, ramp } from '../shotcraft/Polish';
import { springAt } from '../shotcraft/Look';
import layout from '../layout.json';
import { FONT, T } from '../theme';

export const HERO_SCAN_DURATION = 172;

const PAGE_H = layout.planning.pageH;
const QB = layout.done.question; // the question block, page space
const PARTS = layout.done.questionPartsRel;
const QCX = QB.x + QB.w / 2;
const QCY = QB.y + QB.h / 2;
// The card is the text block plus a margin that clears the "Question" label and the legend.
const PAD_X = 16;
const PAD_Y = 8;
// The card also carries the colour key as its last line, so the scan reads it last.
const LEGEND_H = 30;
const CARD = { x: QB.x - PAD_X, y: QB.y - PAD_Y, w: QB.w + PAD_X * 2, h: QB.h + PAD_Y * 2 + LEGEND_H };
const KEY = [
  { label: 'Research agent', fill: T.qResearch, line: T.research },
  { label: 'Developer agent', fill: T.qDeveloper, line: T.developer },
  { label: 'Combined answer', fill: T.qAnswer, line: T.mintInk },
  { label: 'Context', fill: '#eef0f2', line: T.lineStrong },
];
const RADIUS = 14;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Camera: a calm, frontal push (dense text reads best square-on), then a slow drift in.
// It opens on the Ask shot's last framing (the form, 1.2x), so the cut reads as the page
// updating under a steady camera, then glides down and in to the question in one move.
const TA = layout.typed.textarea;
const CAM: CamKey2D[] = [
  { frame: 0, cx: 1010, cy: TA.y + 102, zoom: 1.2 },
  { frame: 6, cx: 1010, cy: TA.y + 102, zoom: 1.2 },
  { frame: 46, cx: QCX, cy: QCY + 74, zoom: 1.62 },
  { frame: HERO_SCAN_DURATION, cx: QCX, cy: QCY + 70, zoom: 1.7 },
];

const DIM_AT = 4; // the page dims as the push starts
const LIFT_AT = 20;
const BRACKETS_AT = 40;
const SCAN0 = 54;
const SCAN1 = 106; // constant speed: 52 f for the question and its key
const SCAN_TOP = -16;
const SCAN_BOTTOM = CARD.h + 16;
const scanY = (frame: number) => interpolate(frame, [SCAN0, SCAN1], [SCAN_TOP, SCAN_BOTTOM], clamp);
const frameAtY = (y: number) => SCAN0 + ((y - SCAN_TOP) / (SCAN_BOTTOM - SCAN_TOP)) * (SCAN1 - SCAN0);
const LIGHT_EASE = Easing.bezier(0.05, 0.7, 0.1, 1); // the product's --ease-emphasized
const NOTE_AT = 112;
// The key's items appear as the scan line reaches the key row, one after another.
const KEY_AT = frameAtY(PAD_Y + QB.h + PAD_Y + LEGEND_H - 6);

/** The colour key, in the product's swatch style (a soft fill underlined in the lane colour). */
const ColourKey: React.FC<{ frame: number }> = ({ frame }) => (
  <div style={{ position: 'absolute', left: PAD_X, top: PAD_Y + QB.h + PAD_Y + 2, display: 'flex', gap: 26, alignItems: 'center', fontFamily: FONT.sans, fontFeatureSettings: FONT.features, fontSize: 16, fontWeight: 550, color: T.inkMuted }}>
    {KEY.map((k, i) => {
      const t = ramp(frame, KEY_AT + i * 3, 12, EASE.out);
      return (
        <span key={k.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 9, opacity: t, transform: `translateY(${((1 - t) * 6).toFixed(2)}px)` }}>
          <span style={{ width: 26, height: 13, borderRadius: 4, background: k.fill, boxShadow: `inset 0 -2.5px 0 ${k.line}` }} />
          {k.label}
        </span>
      );
    })}
  </div>
);

// Every line fragment lights once the scan line has passed its bottom edge (card space).
const FRAGMENTS = PARTS.flatMap((part, i) => part.rects.map((r, k) => ({ key: `${i}-${k}`, r, at: frameAtY(r.y + r.h + PAD_Y) + 1 })));

const QuestionBlock: React.FC<{ frame: number }> = ({ frame }) => (
  <div style={{ position: 'absolute', left: PAD_X, top: PAD_Y, width: QB.w, height: QB.h }}>
    <Img src={staticFile('textures/question-unlit.png')} style={{ position: 'absolute', inset: 0, width: QB.w, height: QB.h }} />
    {FRAGMENTS.map(({ key, r, at }) => {
      const p = interpolate(frame, [at, at + 14], [0, 1], { ...clamp, easing: LIGHT_EASE });
      if (p <= 0) return null;
      return (
        <div key={key} style={{ position: 'absolute', left: r.x - 1, top: r.y - 2, width: (r.w + 2) * p, height: r.h + 4, overflow: 'hidden' }}>
          <Img src={staticFile('textures/question-lit.png')} style={{ position: 'absolute', left: -(r.x - 1), top: -(r.y - 2), width: QB.w, height: QB.h, maxWidth: 'none' }} />
        </div>
      );
    })}
  </div>
);

/** The scan line: a thin blue core with a soft glow and a short wash trailing above it. */
const ScanLine: React.FC<{ frame: number }> = ({ frame }) => {
  const on = interpolate(frame, [SCAN0 - 4, SCAN0, SCAN1, SCAN1 + 6], [0, 1, 1, 0], clamp);
  if (on <= 0) return null;
  const y = scanY(frame);
  const TAIL = 64;
  return (
    <div style={{ position: 'absolute', inset: 0, borderRadius: RADIUS, overflow: 'hidden', pointerEvents: 'none', opacity: on }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: y - TAIL, height: TAIL, background: `linear-gradient(180deg, rgba(29,82,222,0) 0%, rgba(29,82,222,0.10) 100%)`, mixBlendMode: 'multiply' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: y - 1, height: 2, background: T.accent, boxShadow: '0 0 10px rgba(29,82,222,0.55), 0 0 26px rgba(29,82,222,0.25)' }} />
    </div>
  );
};

/** Four L brackets that land on the card one after another, each with one visible overshoot. */
const Brackets: React.FC<{ frame: number }> = ({ frame }) => {
  const ARM = 40;
  const STROKE = 3;
  const OUT = 7; // sits just outside the card
  const corners = [
    { x: CARD.x - OUT, y: CARD.y - OUT, sx: 1, sy: 1 },
    { x: CARD.x + CARD.w + OUT, y: CARD.y - OUT, sx: -1, sy: 1 },
    { x: CARD.x + CARD.w + OUT, y: CARD.y + CARD.h + OUT, sx: -1, sy: -1 },
    { x: CARD.x - OUT, y: CARD.y + CARD.h + OUT, sx: 1, sy: -1 },
  ];
  return (
    <>
      {corners.map((c, i) => {
        const at = BRACKETS_AT + i * 2;
        if (frame < at) return null;
        const t = springAt(frame, at, { damping: 15, stiffness: 210 });
        const appear = ramp(frame, at, 3, EASE.linear);
        const off = 56 * (1 - t);
        const arm = ARM + 14 * (1 - ramp(frame, at + 3, 10, EASE.out));
        const x = c.x - c.sx * off;
        const y = c.y - c.sy * off;
        return (
          <svg key={i} width={1} height={1} style={{ position: 'absolute', left: x, top: y, overflow: 'visible', opacity: appear }}>
            <path d={`M ${c.sx * arm} 0 L 0 0 L 0 ${c.sy * arm}`} fill="none" stroke={T.accent} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      })}
    </>
  );
};

export const HeroScan: React.FC = () => {
  const frame = useCurrentFrame();
  const dim = ramp(frame, DIM_AT, 26, EASE.smooth);
  const lift = ramp(frame, LIFT_AT, 22, EASE.swift);
  const lit = interpolate(frame, [SCAN1 + 2, SCAN1 + 8, SCAN1 + 24], [0, 1, 0], clamp); // a soft blink once fully read
  const note = ramp(frame, NOTE_AT, 18, EASE.out);
  const hl = ramp(frame, NOTE_AT + 12, 14, EASE.swift);
  return (
    <AbsoluteFill style={{ backgroundColor: T.canvas }}>
      {/* Layer 1: the page, dimmed and softly out of focus (depth of field). */}
      <PageCam2D src="textures/planning-full.png" pageH={PAGE_H} keys={CAM} bg={T.canvas} blur={Number((5 * dim).toFixed(2))}>
        {/* The rest of the page dims (cool product ink), like a room light going down. */}
        <div style={{ position: 'absolute', left: -400, top: -400, width: 1920 + 800, height: PAGE_H + 800, background: 'rgb(22,25,28)', opacity: 0.74 * dim }} />
      </PageCam2D>
      {/* Layer 2: the same camera, sharp: the question card, its brackets and the annotation. */}
      <PageCam2D src="textures/blank.png" pageH={PAGE_H} keys={CAM} bg="transparent">
        {/* The question card: lifted a touch, lit, and read. */}
        <div
          style={{
            position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: RADIUS, background: T.canvas,
            transform: `translateY(${(-6 * lift).toFixed(2)}px) scale(${(1 + 0.025 * lift).toFixed(4)})`, transformOrigin: 'center',
            boxShadow: `0 0 0 1px rgba(255,255,255,${(0.5 * dim).toFixed(3)}), 0 ${(10 + 26 * lift).toFixed(1)}px ${(30 + 50 * lift).toFixed(1)}px rgba(0,0,0,${(0.35 * lift).toFixed(3)}), 0 0 ${(60 * dim).toFixed(0)}px rgba(232,238,255,${(0.18 * dim).toFixed(3)}), 0 0 0 ${(2 * lit).toFixed(2)}px rgba(29,82,222,${(0.5 * lit).toFixed(3)})`,
          }}
        >
          <QuestionBlock frame={frame} />
          <ColourKey frame={frame} />
          <ScanLine frame={frame} />
        </div>
        <div style={{ position: 'absolute', inset: 0, transform: `translateY(${(-6 * lift).toFixed(2)}px)` }}>
          <Brackets frame={frame} />
        </div>
        {/* Annotation, below the card on the dimmed page, over a soft dark pool so it reads cleanly. */}
        {note > 0 ? (
          <div style={{ position: 'absolute', left: CARD.x - 80, top: CARD.y + CARD.h + 10, width: 820, height: 150, opacity: note, filter: 'blur(14px)', background: 'radial-gradient(ellipse 50% 50% at 40% 50%, rgba(22,25,28,0.92) 0%, rgba(22,25,28,0.8) 55%, rgba(22,25,28,0) 100%)' }} />
        ) : null}
        {note > 0 ? (
          <div
            style={{
              position: 'absolute', left: CARD.x + 4, top: CARD.y + CARD.h + 34, whiteSpace: 'nowrap',
              opacity: note, transform: `translateY(${((1 - note) * 16).toFixed(2)}px)`, filter: note < 0.999 ? `blur(${((1 - note) * 4).toFixed(2)}px)` : undefined,
              fontFamily: FONT.sans, fontFeatureSettings: FONT.features, letterSpacing: '-0.03em', lineHeight: 1.12, fontWeight: 700, fontSize: 36,
            }}
          >
            <div style={{ color: '#f4f6fa' }}>Reads your question.</div>
            <div style={{ position: 'relative', display: 'inline-flex', gap: 10, marginTop: 4 }}>
              <span style={{ position: 'relative', display: 'inline-block' }}>
                <span style={{ position: 'absolute', left: -6, top: '8%', bottom: '2%', width: `calc(${hl.toFixed(4)} * (100% + 12px))`, background: T.accent, borderRadius: 4 }} />
                <span style={{ position: 'relative', color: '#ffffff' }}>Splits</span>
              </span>
              <span style={{ color: '#f4f6fa' }}>the work.</span>
            </div>
          </div>
        ) : null}
      </PageCam2D>
      <Grain opacity={0.04} blend="soft-light" />
    </AbsoluteFill>
  );
};
