// End credits for the outro: the club's leads, the three teams with what each
// person built (the same list as the repository README's Contributors
// section), and the partner lockup, Cornell Blockchain Engineering × Akash
// Network (the sponsor; the logo says it). Everything enters on one stagger, rising with a
// short blur, and stays put; `start` is the outro frame where it begins.
import React from 'react';
import { Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../shotcraft/Polish';
import { FONT, T } from '../theme';

export const LEADS = [
  { role: 'President', name: 'Hrishabh Ayush' },
  { role: 'Head of Engineering', name: 'Weitao Su' },
];

export const TEAMS = [
  {
    team: 'AI-research team',
    people: [
      { name: 'Zahin Tasnin', built: 'Brave, course notes' },
      { name: 'Yala Huang Feng', built: 'Wikipedia, PDFs' },
      { name: 'Saanvi Movva', built: 'arXiv, weather' },
    ],
  },
  {
    team: 'AI-developer team',
    people: [
      { name: 'Santino Pasquale', built: 'GitHub, repository analysis' },
      { name: 'Michael Tommaso', built: 'C++ code execution (sandboxed benchmarks), DuckDB' },
      { name: 'Harini Dave', built: 'Browsing, Python code execution (calculations and estimates)' },
    ],
  },
  {
    team: 'Full Stack team',
    people: [
      { name: 'Marc Jeric Teo Ong', built: 'Backend API, run store' },
      { name: 'Danny McCance', built: 'Docker Compose setup' },
      { name: 'David Sun', built: 'Dashboard, UI/UX' },
    ],
  },
];

const enter = (frame: number, at: number): React.CSSProperties => {
  const t = ramp(frame, at, 16, EASE.out);
  return {
    opacity: t,
    transform: `translateY(${((1 - t) * 18).toFixed(2)}px)`,
    filter: t < 0.999 ? `blur(${((1 - t) * 6).toFixed(2)}px)` : undefined,
  };
};

/** Cornell Blockchain emblem + name × the Akash logo. */
export const PartnerLockup: React.FC<{ scale?: number; style?: React.CSSProperties }> = ({ scale = 1, style }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 22 * scale, fontFamily: FONT.sans, fontFeatureSettings: FONT.features, ...style }}>
    <Img src={staticFile('brand/cbe-emblem.png')} style={{ height: 70 * scale, width: 'auto', display: 'block' }} />
    <span style={{ fontSize: 36 * scale, fontWeight: 650, color: T.ink, letterSpacing: '-0.015em', whiteSpace: 'nowrap' }}>Cornell Blockchain Engineering</span>
    <span style={{ fontSize: 34 * scale, fontWeight: 400, color: T.inkFaint, margin: `0 ${10 * scale}px` }}>×</span>
    <Img src={staticFile('brand/akash-logo.png')} style={{ height: 44 * scale, width: 'auto', display: 'block' }} />
  </div>
);

// The credits sit straight on the canvas in the middle of the group photo (no card): a soft,
// feathered pool of canvas light keeps them readable over the pieces gathered around them.
export const Credits: React.FC<{ start: number }> = ({ start }) => {
  const frame = useCurrentFrame() - start;
  if (frame < 0) return null;
  const colW = 350;
  const gap = 36;
  const glow = ramp(frame, 0, 26, EASE.smooth);
  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT.sans, fontFeatureSettings: FONT.features, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: glow, background: 'radial-gradient(ellipse 600px 460px at 960px 590px, rgba(249,250,251,0.9) 0%, rgba(249,250,251,0.7) 60%, rgba(249,250,251,0) 100%)' }} />
      {/* Leads */}
      <div style={{ position: 'absolute', top: 290, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 30, fontSize: 28, color: T.inkMuted, ...enter(frame, 14) }}>
        {LEADS.map((l, i) => (
          <span key={l.role} style={{ whiteSpace: 'nowrap' }}>
            {i > 0 ? <span style={{ color: T.lineStrong, marginRight: 30 }}>·</span> : null}
            {l.role} <span style={{ color: T.ink, fontWeight: 650 }}>{l.name}</span>
          </span>
        ))}
      </div>
      {/* Teams */}
      <div style={{ position: 'absolute', top: 360, left: (1920 - (colW * 3 + gap * 2)) / 2, display: 'flex', gap }}>
        {TEAMS.map((team, c) => (
          <div key={team.team} style={{ width: colW }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 21, fontWeight: 650, letterSpacing: '0.1em', textTransform: 'uppercase', color: T.accent, ...enter(frame, 20 + c * 6) }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: T.accent }} />
              {team.team}
            </div>
            <div style={{ height: 1, background: T.line, margin: '12px 0 16px', transformOrigin: 'left', transform: `scaleX(${interpolate(frame, [22 + c * 6, 40 + c * 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }).toFixed(4)})` }} />
            {team.people.map((p, r) => (
              <div key={p.name} style={{ marginBottom: 16, ...enter(frame, 26 + c * 6 + r * 4) }}>
                <div style={{ fontSize: 31, fontWeight: 650, color: T.ink, letterSpacing: '-0.02em', lineHeight: 1.15 }}>{p.name}</div>
                <div style={{ fontSize: 24, fontWeight: 450, color: T.inkMuted, lineHeight: 1.3, marginTop: 2 }}>{p.built}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* Partners */}
      <div style={{ position: 'absolute', top: 878, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, ...enter(frame, 54) }}>
        <PartnerLockup scale={0.74} />
      </div>
    </div>
  );
};
