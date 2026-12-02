// Group-photo backdrop for a projector. The branding sits in the top third, above head
// height; real product pieces frame the sides with soft depth, like the outro credits; the
// centre and bottom stay calm because people stand there. Designed on a 1080-high canvas
// whose width follows the projector's shape (16:9 or 16:10): the side columns hug the
// edges inside a 5% safe margin (overscan, keystone), and the branding scales to the room
// left between them. Renders: scripts/render-backdrops.sh.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useVideoConfig } from 'remotion';
import { BrandMark } from './BrandMark';
import { PartnerLockup } from './components/Credits';
import { BRAND, FONT, T } from './theme';

type Piece = { file: string; w: number; h: number; side: 'left' | 'right'; y: number; width: number; rot: number; depth: number; inset?: number };
// side + inset = which edge it hugs (inset: extra px in from the safe margin); y = centre;
// width = on-screen width at 16:9; depth 0 = sharp and in front, 1 = soft and far.
const PIECES: Piece[] = [
  // left column
  { file: 'pipeline-done.png', w: 280, h: 212, side: 'left', inset: 40, y: 175, width: 250, rot: -3, depth: 0.2 },
  { file: 'row-research-1.png', w: 534, h: 72, side: 'left', y: 420, width: 390, rot: -2.5, depth: 0 },
  { file: 'card-tooltime.png', w: 562, h: 456, side: 'left', inset: 20, y: 690, width: 330, rot: 2, depth: 0.15 },
  { file: 'source-2.png', w: 295, h: 81, side: 'left', inset: 30, y: 950, width: 340, rot: -1.5, depth: 0.45 },
  // right column
  { file: 'artifact-cpp-output.png', w: 518, h: 165, side: 'right', y: 175, width: 380, rot: 2.5, depth: 0.2 },
  { file: 'row-developer-1.png', w: 534, h: 72, side: 'right', y: 420, width: 390, rot: 2, depth: 0 },
  { file: 'artifact-query-table.png', w: 518, h: 224, side: 'right', y: 680, width: 370, rot: -2, depth: 0.15 },
  { file: 'tile1.png', w: 275, h: 103, side: 'right', inset: 50, y: 945, width: 300, rot: 1.5, depth: 0.45 },
];

/** The stage floor: both agents' real lanes, side by side, lying in perspective and rising
 *  out of the bottom edge. It fills the lower centre with the product's "two agents" without
 *  competing with the people standing in front of it (it fades out well below the branding). */
const StageFloor: React.FC<{ W: number }> = ({ W }) => {
  const laneW = 560;
  const gap = 18;
  const floorW = laneW * 2 + gap;
  const scale = Math.min(1.25, (W * 0.62) / floorW);
  const visibleH = 980; // the top of each lane: header, assignment and tool rows
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: -120, height: 760, perspective: 1100, perspectiveOrigin: '50% 0%', pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute', left: '50%', bottom: 0, width: floorW, height: visibleH,
          transform: `translateX(-50%) scale(${scale.toFixed(4)}) rotateX(52deg)`, transformOrigin: '50% 100%',
          display: 'flex', gap,
          WebkitMaskImage: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.55) 30%, rgba(0,0,0,0.9) 60%, #000 100%)',
          maskImage: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.55) 30%, rgba(0,0,0,0.9) 60%, #000 100%)',
          opacity: 0.46, filter: 'blur(1.1px) saturate(0.85)',
        }}
      >
        {['lane-research.png', 'lane-developer.png'].map((f) => (
          <div key={f} style={{ width: laneW, height: visibleH, overflow: 'hidden', borderRadius: 14, boxShadow: `0 0 0 1px ${T.line}`, background: T.canvas }}>
            <Img src={staticFile(`textures/${f}`)} style={{ width: laneW, display: 'block' }} />
          </div>
        ))}
      </div>
      {/* a soft light pool where the floor meets the frame */}
      <div style={{ position: 'absolute', left: '50%', bottom: 60, width: W * 0.7, height: 260, transform: 'translateX(-50%)', background: 'radial-gradient(ellipse 50% 50% at 50% 100%, rgba(29,82,222,0.12), rgba(29,82,222,0) 70%)' }} />
    </div>
  );
};

const SAFE_X = 96; // 5% of 1920
const PieceCard: React.FC<{ p: Piece; W: number; k: number }> = ({ p, W, k }) => {
  const width = p.width * k;
  const h = (p.h / p.w) * width;
  const left = p.side === 'left' ? SAFE_X + (p.inset ?? 0) * k : W - SAFE_X - (p.inset ?? 0) * k - width;
  return (
    <div
      style={{
        position: 'absolute', left, top: p.y - h / 2, width, height: h,
        transform: `rotate(${p.rot}deg)`, borderRadius: 12, overflow: 'hidden', background: T.canvas,
        boxShadow: `0 0 0 1px ${T.line}, 0 ${18 - 8 * p.depth}px ${44 - 14 * p.depth}px -12px rgba(22,25,28,${0.28 - 0.1 * p.depth}), 0 3px 10px rgba(22,25,28,0.06)`,
        filter: p.depth > 0.05 ? `blur(${(p.depth * 2.4).toFixed(2)}px)` : undefined, opacity: 1 - 0.25 * p.depth,
      }}
    >
      <Img src={staticFile(`textures/${p.file}`)} style={{ width, height: h, display: 'block' }} />
    </div>
  );
};

export const Poster: React.FC = () => {
  const { width: W } = useVideoConfig();
  // Side pieces shrink on narrower screens; the branding scales to the space between them.
  const k = Math.min(1, Math.max(0.62, (W - 1100) / 820));
  const between = W - 2 * (SAFE_X + 390 * k) - 60;
  const b = Math.min(1, between / 1000);
  return (
  <AbsoluteFill style={{ backgroundColor: T.canvas, overflow: 'hidden', fontFamily: FONT.sans, fontFeatureSettings: FONT.features }}>
    {/* Light: a soft key from the top centre, a faint blue pool low, and a fine dot grid. */}
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 60% 55% at 50% 18%, rgba(255,255,255,1) 0%, rgba(255,255,255,0) 70%), radial-gradient(ellipse 70% 45% at 50% 105%, rgba(29,82,222,0.10) 0%, rgba(29,82,222,0) 70%)' }} />
    <svg width={W} height={1080} style={{ position: 'absolute', inset: 0, opacity: 0.5 }}>
      <defs>
        <pattern id="dots" width={32} height={32} patternUnits="userSpaceOnUse">
          <circle cx={16} cy={16} r={1.2} fill="rgba(22,25,28,0.16)" />
        </pattern>
        <radialGradient id="fade" cx="50%" cy="40%" r="70%">
          <stop offset="0%" stopColor="white" stopOpacity={0.15} />
          <stop offset="100%" stopColor="white" stopOpacity={1} />
        </radialGradient>
        <mask id="dotmask"><rect width={W} height={1080} fill="url(#fade)" /></mask>
      </defs>
      <rect width={W} height={1080} fill="url(#dots)" mask="url(#dotmask)" />
    </svg>

    <StageFloor W={W} />
    {PIECES.map((p) => <PieceCard key={p.file} p={p} W={W} k={k} />)}

    {/* Branding, top third (above head height). */}
    <div style={{ position: 'absolute', top: 108, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${b.toFixed(4)})`, transformOrigin: '50% 0' }}>
      <div style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 30 }}>
        <span style={{ paddingBottom: 13 }}>
          <BrandMark height={96} />
        </span>
        <span style={{ fontSize: 124, fontWeight: 700, color: T.ink, letterSpacing: '-0.035em', lineHeight: 1 }}>{BRAND.name}</span>
      </div>
      <div style={{ marginTop: 28, fontSize: 38, fontWeight: 500, color: T.inkMuted, letterSpacing: '-0.01em' }}>{BRAND.tagline}</div>
      <div style={{ marginTop: 22, display: 'flex', alignItems: 'center', gap: 14, fontFamily: FONT.mono, fontSize: 22, letterSpacing: '0.16em', color: T.accent, textTransform: 'uppercase' }}>
        <span style={{ width: 9, height: 9, borderRadius: 2, background: T.accent }} />
        Twelve tools · Two agents · All at once
        <span style={{ width: 9, height: 9, borderRadius: 2, background: T.accent }} />
      </div>
      <div style={{ marginTop: 40 }}>
        <PartnerLockup scale={0.9} />
      </div>
    </div>
  </AbsoluteFill>
  );
};
