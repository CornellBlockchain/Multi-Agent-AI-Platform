// Narration caption, from video-shotcraft assets/lib/Caption.tsx (same 8 f
// rise-in / 8 f fade-out), raised to the Q11 caption size: 58 px Inter on a
// opaque light plate so no UI shows through it, led by the product's blue square.
import { interpolate, useCurrentFrame } from 'remotion';
import { FONT, T } from '../theme';

export const Caption: React.FC<{ text: string; duration: number; bottom?: number }> = ({ text, duration, bottom = 64 }) => {
  const frame = useCurrentFrame();
  const inT = interpolate(frame, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const outT = interpolate(frame, [duration - 8, duration], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div
      style={{
        position: 'absolute', left: 0, right: 0, bottom, display: 'flex', justifyContent: 'center',
        opacity: inT * outT, transform: `translateY(${(1 - inT) * 10}px)`, pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 22, padding: '18px 36px 20px',
          background: T.canvas, border: `1px solid ${T.line}`, borderRadius: 18,
          boxShadow: '0 18px 48px -18px rgba(22,25,28,0.28)',
          fontFamily: FONT.sans, fontFeatureSettings: FONT.features, fontSize: 58, fontWeight: 600,
          letterSpacing: '-0.02em', color: T.ink, lineHeight: 1.1,
        }}
      >
        <span style={{ width: 14, height: 14, borderRadius: 3, background: T.accent, flexShrink: 0 }} />
        {text}
      </div>
    </div>
  );
};
