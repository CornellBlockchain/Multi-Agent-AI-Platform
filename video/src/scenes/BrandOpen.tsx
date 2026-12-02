// Shot 1 — brand open. Adapted from video-shotcraft
// demos/typography/brand-ink-open/BrandInkOpen.tsx: same beats and timings
// (mark draw → glyph-by-glyph press with blur → typewriter kicker → full 1 s
// hold → 7 f lift/shrink/fade). Re-skinned to the product: the crosshair is
// the product's two-bar mark (it stays as part of the lockup instead of
// fading), the wordmark is Inter on the canvas colour, the glint and cursor
// are the product blue, and the kicker is the product tagline at a readable
// 34 px (Q11). Under the lockup, the credit: the Cornell Blockchain emblem
// (public/brand/cbe-emblem.png, cut by scripts/make-logo.py) and "Cornell
// Blockchain Engineering" × Akash Network (the sponsor), rising in once the
// tagline has typed.
import { AbsoluteFill, interpolate, useCurrentFrame, Easing } from 'remotion';
import { PartnerLockup } from '../components/Credits';
import { BrandMark } from '../BrandMark';
import { BRAND, FONT, T } from '../theme';

// 122 f: the tagline types until ~67, the credit lands at ~82 and holds 33 f before the lift-out (R1).
export const BRAND_OPEN_DURATION = 122;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const BrandOpen: React.FC = () => {
  const frame = useCurrentFrame();

  // The mark draws like the card's crosshair strokes: ink bar 0→9f, blue bar 8→18f.
  const bar1 = interpolate(frame, [0, 9], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const bar2 = interpolate(frame, [8, 18], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });

  // Kicker typewriter: 0.7 f/char (decorative kicker speed from the card), starts at 28.
  const perChar = 0.7;
  const kickStart = 28;
  const kicker = BRAND.tagline;
  const kickChars = Math.floor(Math.max(0, frame - kickStart) / perChar);
  const kickDone = kickStart + kicker.length * perChar;
  const cursorOn = frame >= kickStart && (frame < kickDone || (frame <= 113 && Math.floor((frame - kickDone) / 2) % 2 === 0));

  // The credit rises in after the tagline (typed by ~61): rule first, then emblem and name.
  const rule = interpolate(frame, [64, 76], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const credit = interpolate(frame, [68, 82], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0.7, 0.25, 1) });

  // Hold the complete lockup until 115, then lift out.
  const out = interpolate(frame, [115, 122], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.5, 1) });

  return (
    <AbsoluteFill style={{ backgroundColor: T.canvas, justifyContent: 'center', alignItems: 'center' }}>
      <div
        style={{
          textAlign: 'center', opacity: 1 - out,
          transform: `translateY(${-out * 40}px) scale(${1 - out * 0.12})`,
          fontFamily: FONT.sans, fontFeatureSettings: FONT.features,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 34 }}>
          <span style={{ paddingBottom: 14 }}>
            <BrandMark height={104} draw={[bar1, bar2]} />
          </span>
          <div
            style={{
              fontSize: 132, fontWeight: 700, color: T.ink, letterSpacing: '-0.035em', lineHeight: 1,
              whiteSpace: 'pre', display: 'inline-flex', alignItems: 'flex-end',
            }}
          >
            {BRAND.name.split('').map((ch, i) => {
              const delay = 10 + i * 3;
              const t = interpolate(frame, [delay, delay + 12], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0.7, 0.25, 1) });
              const glintAt = delay + 12;
              const glint = interpolate(frame, [glintAt - 4, glintAt, glintAt + 4], [0, 1, 0], clamp);
              return (
                <span
                  key={i}
                  style={{
                    position: 'relative', display: 'inline-block', opacity: t,
                    transform: `scale(${1.6 - 0.6 * t})`, transformOrigin: 'center bottom',
                    filter: `blur(${(1 - t) * 6}px)`,
                  }}
                >
                  {ch}
                  <span
                    style={{
                      position: 'absolute', left: '50%', bottom: -8, transform: 'translateX(-50%)',
                      width: `${glint * 100}%`, height: 3, background: T.accent, opacity: glint, borderRadius: 2,
                    }}
                  />
                </span>
              );
            })}
          </div>
        </div>

        <div
          style={{
            fontSize: 34, fontWeight: 500, letterSpacing: '-0.005em', color: T.inkMuted,
            marginTop: 38, height: 42, display: 'flex', justifyContent: 'center', alignItems: 'center',
          }}
        >
          <span style={{ whiteSpace: 'pre' }}>{kicker.slice(0, kickChars)}</span>
          <span style={{ display: 'inline-block', width: 3, height: 34, marginLeft: 3, borderRadius: 1, background: T.accent, opacity: cursorOn ? 0.9 : 0 }} />
        </div>

        <div style={{ width: 120, height: 1.5, margin: '52px auto 0', background: T.line, transform: `scaleX(${rule})` }} />
        <div
          style={{
            marginTop: 34, display: 'inline-flex', alignItems: 'center', gap: 22,
            opacity: credit, transform: `translateY(${((1 - credit) * 16).toFixed(2)}px)`,
            filter: credit < 0.999 ? `blur(${((1 - credit) * 5).toFixed(2)}px)` : undefined,
          }}
        >
          <PartnerLockup style={{ transform: `scale(${(0.95 + 0.05 * credit).toFixed(4)})` }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
