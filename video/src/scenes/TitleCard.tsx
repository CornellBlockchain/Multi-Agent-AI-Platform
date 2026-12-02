// Title cards (breathing beats between feature shots). Adapted from
// video-shotcraft demos/typography/blur-slide/BlurSlide.tsx: words enter one
// by one with opacity, rise and blur bound to ONE progress p (EASE.out),
// 4 f apart, 22 f each, dy 64 / blur 18 on the headline; the accent words
// land last with a 30 f window and tracking that tightens on the same p; the
// eyebrow enters first; the whole group pushes in 1 → 1.03 (smooth).
// Re-skinned: the product canvas and Inter instead of paper and serif, the
// product blue as the single accent, no masthead furniture.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../shotcraft/Polish';
import { FONT, T } from '../theme';

// 76 f: the accent line settles by ~56, leaving a ≥ 1 s rest (R1).
export const TITLE_DURATION = 76;

type Word = { text: string; start: number; dur: number; accent?: boolean };

const Words: React.FC<{ words: Word[]; style: React.CSSProperties }> = ({ words, style }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.24em', whiteSpace: 'nowrap', ...style }}>
      {words.map((w, i) => {
        const p = ramp(frame, w.start, w.dur, EASE.out);
        return (
          <span
            key={i}
            style={{
              display: 'inline-block', opacity: p,
              transform: `translateY(${((1 - p) * 64).toFixed(2)}px)`,
              filter: p >= 0.999 ? undefined : `blur(${((1 - p) * 18).toFixed(2)}px)`,
              letterSpacing: w.accent ? `${(0.01 + (-0.045 - 0.01) * p).toFixed(4)}em` : undefined,
              color: w.accent ? T.accent : T.ink,
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

export const TitleCard: React.FC<{ eyebrow: string; lineA: string; lineB: string }> = ({ eyebrow, lineA, lineB }) => {
  const frame = useCurrentFrame();
  const push = 1 + 0.03 * ramp(frame, 0, TITLE_DURATION - 1, EASE.smooth);
  const kick = ramp(frame, 2, 18, EASE.out);
  const a: Word[] = lineA.split(' ').map((text, i) => ({ text, start: 8 + i * 4, dur: 22 }));
  const bStart = 8 + a.length * 4 + 6; // a 6 f breath before the accent line
  const b: Word[] = lineB.split(' ').map((text, i) => ({ text, start: bStart + i * 4, dur: 30, accent: true }));
  const headline: React.CSSProperties = {
    fontFamily: FONT.sans, fontFeatureSettings: FONT.features, fontSize: 150, fontWeight: 650, lineHeight: 1.04, letterSpacing: '-0.045em',
  };
  return (
    <AbsoluteFill style={{ backgroundColor: T.canvas }}>
      {/* A soft key light from the top left, so the canvas is not dead flat. */}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 70% 80% at 28% 10%, rgba(255,255,255,0.9), rgba(255,255,255,0) 70%), radial-gradient(ellipse 50% 60% at 96% 100%, rgba(29,82,222,0.05), rgba(29,82,222,0) 70%)' }} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push.toFixed(5)})`, transformOrigin: '220px 540px' }}>
        <div
          style={{
            position: 'absolute', left: 220, top: 290, display: 'flex', alignItems: 'center', gap: 18,
            fontFamily: FONT.sans, fontSize: 32, fontWeight: 650, letterSpacing: '0.14em', color: T.accent, textTransform: 'uppercase',
            opacity: kick, transform: `translateY(${((1 - kick) * 18).toFixed(2)}px)`, filter: kick >= 0.999 ? undefined : `blur(${((1 - kick) * 6).toFixed(2)}px)`,
          }}
        >
          <span style={{ width: 16, height: 16, borderRadius: 3, background: T.accent, display: 'inline-block' }} />
          {eyebrow}
        </div>
        <Words words={a} style={{ ...headline, position: 'absolute', left: 212, top: 370 }} />
        <Words words={b} style={{ ...headline, position: 'absolute', left: 212, top: 530 }} />
      </div>
    </AbsoluteFill>
  );
};

export const TITLES = {
  agents: { eyebrow: 'The agents', lineA: 'Two agents.', lineB: 'Same time.' },
  results: { eyebrow: 'The results', lineA: 'Real tools.', lineB: 'Real numbers.' },
  answer: { eyebrow: 'The answer', lineA: 'One answer.', lineB: 'Every source cited.' },
} as const;
