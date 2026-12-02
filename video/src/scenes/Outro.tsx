// Shot 11 — outro. Adapted from video-shotcraft
// demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx with its
// tuned values: 9 page elements fly in from all sides (cue 4 + 3 f each,
// 12 f flight on bezier .34,1.4,.44,1 — a real overshoot), flying at 2× the
// settled tilt and 1.12× scale, directional speed blur (0.3 × px/f, max 22),
// a contact shadow that tightens with a 1.5% press on landing; the wordmark
// presses in letter by letter (mark first at 38, letters at 42 + 1.8·i, 8 f,
// bezier .2,.75,.3,1, rise 28 / scale 1.35 / blur 8), everyone recedes
// (opacity −12%, saturate −8%) as it lands; the rule grows 58→70 with 190 px
// extension lines; one tracking breath 62–66; crane rotateX 4°→0 with scale
// 1.06→1 in 40 f, then a +0.035 push from zero speed; a light sweep 2–14, a
// stage light behind the wordmark 42→50→58, 20 deterministic motes + 6
// bokeh; the background page blurs 0→14 in 24 f; fade to ink in the last 12.
// Product adaptation: every element is a real cutout from a feature the film
// showed (the analysed question, the pipeline, a research row, a developer
// row, the Time by tool card, the DuckDB table, a source, a statistics tile,
// the C++ output); the wordmark is the product mark + "Multi-Agent AI" in
// Inter; the warm gold atmosphere is re-lit in the product's cool blue.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import lanesClip from '../../public/clips/lanes.json';
import { EASE, Grain, SpeedBlur, ramp, velocity } from '../shotcraft/Polish';
import { BrandMark } from '../BrandMark';
import { Credits } from '../components/Credits';
import { BRAND, FONT, T } from '../theme';

// 290 f: the group-photo sign-off (0–110), then the credits (contributors and partners) hold ~4 s.
export const OUTRO_DURATION = 290;

const LETTERS = BRAND.name.split('');
const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const PRESS = Easing.bezier(0.2, 0.75, 0.3, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
// The sign-off line: not used anywhere else in the film (P4).
// The system's scale, true to the README: 6 research + 6 developer tools, both agents in parallel.
const SIGN_OFF = 'Twelve tools. Two agents. All at once.';
// Behind everything: real footage of both agents working in parallel (rows arriving, spinners,
// checks), large, blurred and drifting, so the sign-off lands over live activity.
const BG_START = lanesClip.events.firstRow - 12;
const BG_RATE = 1.2;

// t = where the piece settles while the credits are up: centre (tx, ty), width tw (screen px), tilt tr.
type FlyEl = { key: string; file: string; w: number; h: number; cx: number; cy: number; scale: number; rot: number; dx: number; dy: number; radius: number; cue: number; t: { tx: number; ty: number; tw: number; tr: number } };

// Render order = cue order, so later arrivals stack on top. Sizes are CSS px of the 2x cutouts.
const ELS: FlyEl[] = [
  { key: 'question', file: 'question-lit.png', w: 950, h: 192, cx: 960, cy: 150, scale: 0.62, rot: 0, dx: 0, dy: -220, radius: 12, cue: 4, t: { tx: 960, ty: 78, tw: 560, tr: 0 } },
  { key: 'research', file: 'row-research-1.png', w: 534, h: 72, cx: 330, cy: 340, scale: 0.9, rot: -4, dx: -500, dy: 0, radius: 10, cue: 7, t: { tx: 212, ty: 330, tw: 336, tr: -2 } },
  { key: 'developer', file: 'row-developer-1.png', w: 534, h: 72, cx: 1590, cy: 330, scale: 0.9, rot: 3.5, dx: 500, dy: 0, radius: 10, cue: 10, t: { tx: 1708, ty: 330, tw: 336, tr: 2 } },
  { key: 'table', file: 'artifact-query-table.png', w: 518, h: 224, cx: 1565, cy: 770, scale: 0.82, rot: -3, dx: 450, dy: 260, radius: 12, cue: 13, t: { tx: 1708, ty: 585, tw: 336, tr: -1.5 } },
  { key: 'tooltime', file: 'card-tooltime.png', w: 562, h: 456, cx: 300, cy: 790, scale: 0.56, rot: 3, dx: -400, dy: 300, radius: 16, cue: 16, t: { tx: 212, ty: 618, tw: 300, tr: 1.5 } },
  { key: 'source', file: 'source-2.png', w: 295, h: 81, cx: 735, cy: 952, scale: 1.2, rot: 2, dx: 0, dy: 320, radius: 10, cue: 19, t: { tx: 212, ty: 900, tw: 320, tr: -1 } },
  { key: 'pipeline', file: 'pipeline-done.png', w: 280, h: 212, cx: 445, cy: 150, scale: 0.72, rot: -1.5, dx: 0, dy: -240, radius: 14, cue: 22, t: { tx: 212, ty: 150, tw: 210, tr: -1.5 } },
  { key: 'tile', file: 'tile1.png', w: 275, h: 103, cx: 1215, cy: 955, scale: 1.1, rot: -2, dx: 380, dy: 0, radius: 12, cue: 25, t: { tx: 1708, ty: 885, tw: 290, tr: 1 } },
  { key: 'cpp', file: 'artifact-cpp-output.png', w: 518, h: 165, cx: 1540, cy: 150, scale: 0.7, rot: 2.5, dx: 360, dy: -200, radius: 10, cue: 28, t: { tx: 1708, ty: 150, tw: 336, tr: 1.5 } },
];


export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const duration = OUTRO_DURATION;

  const blur = interpolate(frame, [0, 24], [0, 14], { ...clamp, easing: Easing.bezier(0.4, 0, 0.4, 1) });
  const rule = interpolate(frame, [58, 70], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const tag = ramp(frame, 68, 12, EASE.out);
  const fadeOut = 1 - ramp(frame, duration - 12, 11, EASE.exit);
  const recede = interpolate(frame, [42, 50], [0, 1], clamp);

  const craneT = interpolate(frame, [0, 40], [0, 1], { ...clamp, easing: CRANE_EASE });
  const pushT = ramp(frame, 36, duration - 36, EASE.smooth);
  const camScale = 1.06 - 0.06 * craneT + 0.035 * pushT;
  const camTilt = 4 * (1 - craneT);

  const sweepX = interpolate(frame, [2, 14], [-700, 2020], { ...clamp, easing: Easing.bezier(0.4, 0, 0.6, 1) });
  const sweepOpacity = interpolate(frame, [2, 5, 11, 14], [0, 0.12, 0.12, 0], clamp);
  const stageLight = interpolate(frame, [42, 50, 58], [0, 0.55, 0.32], clamp);
  const vignette = interpolate(frame, [42, 54], [0, 0.1], clamp);
  const ruleExt = interpolate(frame, [58, 66], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const ruleExtFade = interpolate(frame, [66, 72], [1, 0], clamp);
  const wordSpacing = interpolate(frame, [62, 66], [-0.01, 0.005], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const markT = interpolate(frame, [38, 46], [0, 1], { ...clamp, easing: PRESS });
  // Credits phase: the pieces glide outward a little and keep floating around the credits; the wordmark rises above them.
  const CREDITS_AT = 112;
  const phase = ramp(frame, CREDITS_AT, 26, EASE.swift);

  return (
    <AbsoluteFill style={{ background: T.dark }}>
      <AbsoluteFill style={{ opacity: fadeOut, background: T.canvas }}>
        <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
          {/* The finished run page, blurred into depth of field. */}
          <AbsoluteFill style={{ backgroundColor: T.canvas, overflow: 'hidden' }}>
            <OffthreadVideo
              src={staticFile('clips/lanes.mp4')}
              trimBefore={BG_START}
              playbackRate={BG_RATE}
              muted
              style={{
                position: 'absolute', left: (1920 - 1232 * 1.7) / 2, top: -130, width: 1232 * 1.7, height: 900 * 1.7,
                transform: `translateY(${(-60 * ramp(frame, 0, OUTRO_DURATION, EASE.linear)).toFixed(2)}px) scale(${(1.06 - 0.04 * ramp(frame, 0, OUTRO_DURATION, EASE.smooth)).toFixed(4)})`,
                filter: `blur(${(3 + blur * 0.45).toFixed(2)}px)`, opacity: 0.9,
              }}
            />
          </AbsoluteFill>
          <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(249,250,251,0.86), rgba(249,250,251,0.6) 60%, rgba(249,250,251,0.4))', pointerEvents: 'none' }} />

          <AbsoluteFill style={{ pointerEvents: 'none' }}>
            {ELS.map((el, idx) => {
              if (frame < el.cue) return null;
              const posAt = (fr: number) => {
                const tt = interpolate(fr, [el.cue, el.cue + 12], [0, 1], { ...clamp, easing: FLY_EASE });
                return [el.dx * (1 - tt), el.dy * (1 - tt)] as const;
              };
              const t = interpolate(frame, [el.cue, el.cue + 12], [0, 1], { ...clamp, easing: FLY_EASE });
              const opacity = interpolate(frame, [el.cue, el.cue + 3], [0, 1], clamp);
              const [fx, fy] = posAt(frame);
              // Credits: every piece glides a little outward and shrinks, so the credits sit in the
              // middle of the group photo with the pieces still in view around them, gently floating.
              // Credits: one after another, each piece glides into its place in the two columns
              // that frame the credits (and the question above the wordmark), then floats gently.
              const pe = ramp(frame, CREDITS_AT + idx * 2, 30, EASE.swift);
              const x = fx + (el.t.tx - el.cx) * pe + Math.cos(frame / 38 + idx * 1.7) * 3 * pe;
              const y = fy + (el.t.ty - el.cy) * pe + Math.sin(frame / 34 + idx * 1.3) * 4 * pe;
              const settledScale = el.t.tw / el.w;
              const rot = el.rot * (2 - t);
              const scale = el.scale * (1.12 - 0.12 * t);
              const air = Math.max(0, 1 - t);
              const shadow =
                air > 0.01
                  ? `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(22,25,28,${0.14 + 0.1 * air}), 0 2px 6px rgba(22,25,28,.08)`
                  : '0 10px 24px rgba(22,25,28,.14), 0 2px 6px rgba(22,25,28,.08)';
              const vx = velocity((fr) => posAt(fr)[0], frame);
              const vy = velocity((fr) => posAt(fr)[1], frame);
              const land = interpolate(frame, [el.cue + 9, el.cue + 12, el.cue + 16], [0, 1, 0], clamp);
              return (
                <SpeedBlur key={el.key} vx={vx} vy={vy} amount={0.3} max={22}>
                  <div
                    style={{
                      position: 'absolute', left: el.cx - el.w / 2, top: el.cy - el.h / 2, width: el.w, height: el.h,
                      transform: `translate(${x}px, ${y}px) rotate(${rot + (el.t.tr - el.rot) * pe}deg) scale(${(scale + (settledScale - el.scale) * pe) * (1 - 0.015 * land)})`,
                      transformOrigin: 'center center', borderRadius: el.radius, overflow: 'hidden', background: T.canvas,
                      boxShadow: `${land > 0.01 ? `0 ${10 - 5 * land}px ${24 - 12 * land}px rgba(22,25,28,${0.14 + 0.06 * land}), 0 2px 6px rgba(22,25,28,${0.08 + 0.06 * land})` : shadow}, 0 0 0 1px ${T.line}`,
                      opacity: opacity * (1 - 0.12 * recede + 0.12 * phase), filter: `saturate(${1 - 0.08 * recede + 0.08 * phase})`,
                    }}
                  >
                    <Img src={staticFile(`textures/${el.file}`)} style={{ position: 'absolute', inset: 0, width: el.w, height: el.h, display: 'block' }} />
                  </div>
                </SpeedBlur>
              );
            })}
          </AbsoluteFill>
        </AbsoluteFill>


        {sweepOpacity > 0 ? (
          <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay' }}>
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(225,234,255,0), rgba(225,234,255,1) 50%, rgba(225,234,255,0))', opacity: sweepOpacity }} />
          </AbsoluteFill>
        ) : null}

        {/* Stage light behind the wordmark: a tinted pool, since brightening is invisible on a light ground. */}
        {stageLight > 0 ? (
          <AbsoluteFill style={{ pointerEvents: 'none', opacity: stageLight, background: 'radial-gradient(700px 360px at 960px 520px, rgba(255,255,255,1), rgba(226,234,253,0.6) 55%, rgba(226,234,253,0) 75%)' }} />
        ) : null}
        {vignette > 0 ? (
          <AbsoluteFill style={{ pointerEvents: 'none', opacity: vignette, background: 'radial-gradient(1400px 900px at 50% 50%, rgba(22,25,28,0) 55%, rgba(22,25,28,0.7) 100%)' }} />
        ) : null}

        {/* The credits card (under the wordmark, which becomes its header). */}
        <Credits start={CREDITS_AT} />

        {/* Wordmark sign-off */}
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
          <div style={{ textAlign: 'center', marginTop: 40, transform: `translateY(${(-315 * phase).toFixed(2)}px) scale(${(1 - 0.5 * phase).toFixed(4)})` }}>
            <div
              style={{
                fontFamily: FONT.sans, fontFeatureSettings: FONT.features, fontSize: 118, fontWeight: 700, lineHeight: 1.18, color: T.ink,
                letterSpacing: `${-0.035 + wordSpacing}em`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                textShadow: '0 1px 0 rgba(255,255,255,0.8), 0 14px 36px rgba(22,25,28,0.12)',
              }}
            >
              <div style={{ marginRight: 34, opacity: markT, transform: `translateY(${(1 - markT) * 28}px) scale(${1.35 - 0.35 * markT})`, filter: markT < 0.995 ? `blur(${(1 - markT) * 8}px)` : undefined, display: 'flex' }}>
                <BrandMark height={96} />
              </div>
              {LETTERS.map((ch, i) => {
                const delay = Math.round(42 + i * 1.8);
                const t = interpolate(frame, [delay, delay + 8], [0, 1], { ...clamp, easing: PRESS });
                return (
                  <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: t < 0.995 ? `blur(${(1 - t) * 8}px)` : undefined, display: 'inline-block', whiteSpace: 'pre' }}>
                    {ch}
                  </span>
                );
              })}
            </div>
            <div style={{ position: 'relative', height: 6, width: 260, margin: '34px auto 0', opacity: 1 - phase }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: T.accent, transform: `scaleX(${rule})` }} />
              {ruleExt > 0 && ruleExtFade > 0 ? (
                <>
                  <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ruleExt, background: T.accent, opacity: ruleExtFade }} />
                  <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ruleExt, background: T.accent, opacity: ruleExtFade }} />
                </>
              ) : null}
            </div>
            <div style={{ fontFamily: FONT.mono, fontSize: 44, letterSpacing: '0.1em', color: T.inkMuted, marginTop: 30, textTransform: 'uppercase', opacity: tag * (1 - phase), transform: `translateY(${(1 - tag) * 6}px)` }}>
              {SIGN_OFF}
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.035} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
