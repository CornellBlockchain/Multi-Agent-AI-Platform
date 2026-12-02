// The macOS pointer and two-ring click ripple from video-shotcraft
// demos/interaction/type-and-filter (ring radii 14→54/78, 3 f apart, 10 f each),
// in the product blue. Drawn in page space; `zoom` keeps it a constant on-screen size.
import { interpolate, Easing } from 'remotion';
import { T } from '../theme';

export const Pointer: React.FC<{ x: number; y: number; zoom: number; opacity: number; press?: number }> = ({ x, y, zoom, opacity, press = 1 }) =>
  opacity > 0.001 ? (
    <svg
      width={28} height={28} viewBox="0 0 28 28"
      style={{
        position: 'absolute', left: x - 2, top: y - 1, zIndex: 20, opacity, overflow: 'visible',
        transformOrigin: '2px 1px', transform: `scale(${((1 / zoom) * press * 1.6).toFixed(4)})`,
        filter: 'drop-shadow(0 0.6px 0.6px rgba(16,18,26,0.35)) drop-shadow(0 3px 5px rgba(16,18,26,0.25))',
      }}
    >
      <path d="M2 1 L2 23 L8 17.5 L11.5 25 L15.5 23.2 L12 15.8 L20 15 Z" fill="#16191c" stroke="#ffffff" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  ) : null;

export const Ripple: React.FC<{ x: number; y: number; frame: number; at: number; zoom: number }> = ({ x, y, frame, at, zoom }) => (
  <>
    {[0, 1].map((r) => {
      const start = at + r * 3;
      if (frame < start || frame > start + 10) return null;
      const t = interpolate(frame, [start, start + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
      const rad = interpolate(t, [0, 1], [14, r === 0 ? 54 : 78]) / zoom;
      return (
        <div
          key={r}
          style={{
            position: 'absolute', left: x - rad, top: y - rad, width: rad * 2, height: rad * 2, borderRadius: '50%',
            boxSizing: 'border-box', border: `${(r === 0 ? 2 : 1.5) / zoom}px solid ${T.accent}`,
            background: r === 0 ? 'radial-gradient(circle, rgba(29,82,222,0) 55%, rgba(29,82,222,0.12) 100%)' : undefined,
            opacity: 1 - t, pointerEvents: 'none', zIndex: 19,
          }}
        />
      );
    })}
  </>
);
