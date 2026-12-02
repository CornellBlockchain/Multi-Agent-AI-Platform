// Shot 7 — real results. Adapted from video-shotcraft
// demos/transition/card-flip-reveal/CardFlipReveal.tsx with its tuned motion:
// perspective 1600, double-sided faces (backface hidden, back pre-rotated),
// 4 f anticipation (−10°) → 16 f flip to 194° on bezier(.55,0,.3,1) → spring
// (damping 15, stiffness 190) back to 180°, lift translateZ 60·sin θ, face
// shading by |cos θ| with a narrow light band that sweeps across the face
// between 56° and 124° (peaks at 90°), 12 f stagger, number settling
// 1.08 → 1 with the label 4 f later, a comparison bar pair growing after
// landing, mirrored floor reflections, ground shadows following |cos θ|, and
// a slow 1 → 1.03 push. Hold ≥ 40 f after the last card lands (R1).
// Product adaptation: fronts are the real artifacts captured from the
// developer lane (C++ output, Python output, DuckDB result); backs are
// product-blue result cards with the number each artifact proves (the
// values are exactly the captured demo run's); light canvas stage instead
// of the dark graphite one.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, bezier, mix, ramp } from '../shotcraft/Polish';
import { springAt, type } from '../shotcraft/Look';
import layout from '../layout.json';
import { FONT, T } from '../theme';

export const RESULTS_DURATION = 150;

const CW = 540;
const CH = 600;
const GAP = 44;
const X0 = (1920 - (CW * 3 + GAP * 2)) / 2;
const Y = 270;
const FLIP0 = 22;
const STAGGER = 12;
const PRE = 4;
const FLIP = 16;
const PEAK_DEG = 194;
const flipEase = bezier(0.55, 0, 0.3, 1);

const angleAt = (f: number, i: number) => {
  const s = FLIP0 + i * STAGGER;
  if (f < s + PRE) return -10 * ramp(f, s, PRE, EASE.out);
  if (f < s + PRE + FLIP) return mix(-10, PEAK_DEG, ramp(f, s + PRE, FLIP, flipEase));
  return PEAK_DEG - (PEAK_DEG - 180) * springAt(f, s + PRE + FLIP, { damping: 15, stiffness: 190 });
};

type Card = {
  tool: string;
  artifact: 'cpp-output' | 'python-output' | 'query-table';
  name: string;
  desc: string;
  value: string;
  label: string;
  bars: [{ t: string; v: string; w: number }, { t: string; v: string; w: number }];
};

const CARDS: Card[] = [
  {
    tool: 'C++ in the sandbox', artifact: 'cpp-output', name: 'Brute-force search', desc: 'Timed at 10k, 20k and 40k vectors.',
    value: '422 ms', label: 'per query at 1M vectors, extrapolated',
    bars: [{ t: '40k, timed', v: '16.87 ms', w: 0.04 }, { t: '1M, extrapolated', v: '422 ms', w: 1 }],
  },
  {
    tool: 'Python in the sandbox', artifact: 'python-output', name: 'Memory estimate', desc: '1M embeddings, 768 dimensions.',
    value: '2.98 GiB', label: '1M embeddings plus an HNSW index',
    bars: [{ t: 'Vectors', v: '2.86 GiB', w: 0.96 }, { t: '+ HNSW graph', v: '2.98 GiB', w: 1 }],
  },
  {
    tool: 'DuckDB on GitHub data', artifact: 'query-table', name: 'Popularity check', desc: 'FAISS, pgvector, Milvus, Qdrant, Chroma.',
    value: '46,654', label: 'GitHub stars for Milvus, the leader',
    bars: [{ t: 'Milvus', v: '46,654', w: 1 }, { t: 'pgvector', v: '23,670', w: 0.507 }],
  },
];

const FaceLight: React.FC<{ angle: number; dark: boolean }> = ({ angle, dark }) => {
  const c = Math.abs(Math.cos((angle * Math.PI) / 180));
  const shade = (1 - c) * (dark ? 0.55 : 0.4);
  const band = Math.max(0, 1 - Math.abs(angle - 90) / 34);
  const pos = mix(-20, 120, Math.min(1, Math.max(0, (angle - 56) / 68)));
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, background: '#0b0d10', opacity: shade }} />
      {band > 0.01 && (
        <div
          style={{
            position: 'absolute', inset: 0, opacity: band * (dark ? 0.5 : 0.35),
            background: `linear-gradient(100deg, rgba(255,255,255,0) ${pos - 12}%, rgba(255,255,255,0.9) ${pos}%, rgba(255,255,255,0) ${pos + 12}%)`,
          }}
        />
      )}
    </>
  );
};

const FlipCard: React.FC<{ i: number; frame: number }> = ({ i, frame }) => {
  const angle = angleAt(frame, i);
  const c = CARDS[i]!;
  const s = FLIP0 + i * STAGGER;
  const lift = Math.max(0, Math.sin((Math.min(180, Math.max(0, angle)) * Math.PI) / 180));
  const land = s + PRE + FLIP;
  const num = springAt(frame, land - 2, { damping: 18, stiffness: 160 });
  const lab = ramp(frame, land + 2, 14, EASE.snappy);
  const art = layout.artifacts[c.artifact];
  const imgW = CW - 64;
  const imgH = (art.h / art.w) * imgW;
  return (
    <div style={{ position: 'absolute', inset: 0, perspective: 1600 }}>
      <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `translateZ(${(lift * 60).toFixed(2)}px) rotateY(${angle.toFixed(3)}deg)` }}>
        {/* Front: the real artifact from the developer lane */}
        <div
          style={{
            position: 'absolute', inset: 0, backfaceVisibility: 'hidden', borderRadius: 18, overflow: 'hidden', background: T.canvas,
            boxShadow: `inset 0 0 0 1px ${T.line}, 0 30px 60px -30px rgba(22,25,28,0.25)`, fontFamily: FONT.sans, fontFeatureSettings: FONT.features,
          }}
        >
          <div style={{ position: 'absolute', left: 32, top: 30, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: T.developer }} />
            <div style={{ ...type(30, 650, { caps: true }), color: T.inkFaint, letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>{c.tool}</div>
          </div>
          <div style={{ position: 'absolute', left: 32, top: 86, width: imgW, height: imgH, borderRadius: 10, overflow: 'hidden' }}>
            <Img src={staticFile(`textures/artifact-${c.artifact}.png`)} style={{ width: imgW, height: imgH, display: 'block' }} />
          </div>
          <div style={{ position: 'absolute', left: 32, right: 32, bottom: 34 }}>
            <div style={{ ...type(48, 700), color: T.ink }}>{c.name}</div>
            <div style={{ ...type(32, 450), color: T.inkMuted, marginTop: 8 }}>{c.desc}</div>
          </div>
          <FaceLight angle={angle} dark={false} />
        </div>
        {/* Back: the number it proves, in the product blue */}
        <div
          style={{
            position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: 18, overflow: 'hidden',
            background: `linear-gradient(180deg, ${T.accent} 0%, #1847c4 100%)`, boxShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.18)',
            fontFamily: FONT.sans, fontFeatureSettings: FONT.features, color: '#ffffff',
          }}
        >
          <div style={{ position: 'absolute', left: 36, top: 30, ...type(32, 650, { caps: true }), color: 'rgba(255,255,255,0.78)', letterSpacing: '0.08em' }}>{c.name}</div>
          <div style={{ position: 'absolute', left: 36, right: 36, top: 96 }}>
            {c.bars.map((b, k) => {
              const g = ramp(frame, land + 4 + k * 4, 18, EASE.snappy);
              return (
                <div key={b.t} style={{ marginTop: k ? 26 : 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline' }}>
                    <div style={{ ...type(32, 600), color: k ? '#ffffff' : 'rgba(255,255,255,0.8)' }}>{b.t}</div>
                    <div style={{ marginLeft: 'auto', fontFamily: FONT.mono, fontSize: 32, fontWeight: 600, color: '#ffffff', opacity: 0.4 + 0.6 * lab }}>{b.v}</div>
                  </div>
                  <div style={{ height: 14, borderRadius: 7, marginTop: 10, background: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
                    <div style={{ width: `${(b.w * g * 100).toFixed(2)}%`, height: '100%', borderRadius: 7, background: k ? '#ffffff' : 'rgba(255,255,255,0.55)' }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ position: 'absolute', left: 32, right: 24, bottom: 136 }}>
            <div
              style={{
                ...type(112, 800), letterSpacing: '-0.05em', lineHeight: 0.9, whiteSpace: 'nowrap',
                transform: `scale(${mix(1.08, 1, num).toFixed(4)})`, transformOrigin: 'left bottom',
              }}
            >
              {c.value}
            </div>
          </div>
          <div style={{ position: 'absolute', left: 36, right: 36, bottom: 36, ...type(34, 550), lineHeight: 1.15, color: 'rgba(255,255,255,0.92)', opacity: lab, transform: `translateY(${((1 - lab) * 14).toFixed(2)}px)` }}>
            {c.label}
          </div>
          <FaceLight angle={180 - angle} dark={false} />
        </div>
      </div>
    </div>
  );
};

export const Results: React.FC = () => {
  const frame = useCurrentFrame();
  const push = 1 + 0.03 * ramp(frame, 0, RESULTS_DURATION, EASE.smooth);
  const kick = ramp(frame, 0, 16, EASE.out);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: T.canvas }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 60% 70% at 50% -5%, rgba(255,255,255,1), rgba(255,255,255,0) 70%), radial-gradient(ellipse 80% 40% at 50% 110%, rgba(29,82,222,0.06), rgba(29,82,222,0) 70%)' }} />
      {/* The floor: a faintly darker band below the cards' base line */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: Y + CH, bottom: 0, background: 'linear-gradient(180deg, rgba(22,25,28,0.035) 0%, rgba(22,25,28,0) 60%)', borderTop: `1px solid rgba(22,25,28,0.06)` }} />
      <AbsoluteFill style={{ transform: `scale(${push.toFixed(4)})`, transformOrigin: '50% 60%' }}>
        <div
          style={{
            position: 'absolute', left: X0, top: 140, display: 'flex', alignItems: 'center', gap: 16,
            fontFamily: FONT.sans, fontSize: 56, fontWeight: 650, color: T.ink, letterSpacing: '-0.02em',
            opacity: kick, transform: `translateY(${((1 - kick) * 14).toFixed(2)}px)`, filter: kick >= 0.999 ? undefined : `blur(${((1 - kick) * 6).toFixed(2)}px)`,
          }}
        >
          <span style={{ width: 14, height: 14, borderRadius: 3, background: T.developer }} />
          Real runs: C++, Python, DuckDB from developer agent
        </div>
        {[0, 1, 2].map((i) => (
          <React.Fragment key={i}>
            <div
              style={{
                position: 'absolute', left: X0 + i * (CW + GAP), top: Y + CH + 6, width: CW, height: CH, transform: 'scaleY(-1)', transformOrigin: 'center', opacity: 0.14,
                WebkitMaskImage: 'linear-gradient(0deg, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0) 26%)', maskImage: 'linear-gradient(0deg, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0) 26%)',
              }}
            >
              <FlipCard i={i} frame={frame} />
            </div>
            <div
              style={{
                position: 'absolute', left: X0 + i * (CW + GAP) + 30, width: CW - 60, top: Y + CH - 18, height: 36, borderRadius: '50%',
                background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(22,25,28,0.35), rgba(22,25,28,0) 70%)',
                transform: `scaleX(${Math.max(0.12, Math.abs(Math.cos((angleAt(frame, i) * Math.PI) / 180))).toFixed(3)})`,
              }}
            />
            <div style={{ position: 'absolute', left: X0 + i * (CW + GAP), top: Y, width: CW, height: CH }}>
              <FlipCard i={i} frame={frame} />
            </div>
          </React.Fragment>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
