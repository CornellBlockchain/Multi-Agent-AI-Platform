// Workbench manifest (video-shotcraft references/workbench.md §2). Every table
// is imported from the same sources the render uses (SHOTS, SFX, BGM), so an
// imported project renders the original cut.
import React from 'react';
import { Fonts } from './Fonts';
import { Promo } from './Promo';
import { AnswerReveal } from './scenes/AnswerReveal';
import { Ask } from './scenes/Ask';
import { BrandOpen } from './scenes/BrandOpen';
import { HeroScan } from './scenes/HeroScan';
import { Lanes } from './scenes/Lanes';
import { Outro } from './scenes/Outro';
import { Results } from './scenes/Results';
import { StatsCrane } from './scenes/StatsCrane';
import { TitleCard, TITLES } from './scenes/TitleCard';
import { SHOT_LIST, SHOTS, TOTAL_FRAMES, type ShotId } from './shots';
import { BGM, MASTER, SFX, SFX_WINDOW } from './sound';
import { T } from './theme';

type AnyProps = Record<string, unknown>;
const withFonts = <P extends object>(C: React.ComponentType<P>, name: string) => {
  const W: React.FC<AnyProps> = (props) => React.createElement(Fonts, null, React.createElement(C, props as P));
  W.displayName = name;
  return W;
};

const Title = withFonts(TitleCard as React.ComponentType<AnyProps>, 'TitleCard');
const titleSchema = [
  { type: 'text', key: 'eyebrow', label: 'Eyebrow', default: '' },
  { type: 'text', key: 'lineA', label: 'Line 1', default: '' },
  { type: 'text', key: 'lineB', label: 'Line 2 (accent)', default: '' },
];

const UNITS: Record<ShotId, { component: React.ComponentType<AnyProps>; props?: AnyProps; title?: boolean }> = {
  brand: { component: withFonts(BrandOpen, 'BrandOpen') },
  ask: { component: withFonts(Ask, 'Ask') },
  hero: { component: withFonts(HeroScan, 'HeroScan') },
  titleAgents: { component: Title, props: { ...TITLES.agents }, title: true },
  lanes: { component: withFonts(Lanes, 'Lanes') },
  titleResults: { component: Title, props: { ...TITLES.results }, title: true },
  results: { component: withFonts(Results, 'Results') },
  stats: { component: withFonts(StatsCrane, 'StatsCrane') },
  titleAnswer: { component: Title, props: { ...TITLES.answer }, title: true },
  answer: { component: withFonts(AnswerReveal, 'AnswerReveal') },
  outro: { component: withFonts(Outro, 'Outro') },
};

export const WORKBENCH = {
  name: 'Multi-Agent AI · product promo',
  fps: 30,
  width: 1920,
  height: 1080,
  total: TOTAL_FRAMES,
  background: T.canvas,
  shots: SHOT_LIST.map((s) => {
    const u = UNITS[s.id];
    return {
      id: s.id,
      label: s.label,
      from: s.from,
      duration: s.duration,
      component: u.component,
      ...(u.props ? { props: u.props } : {}),
      ...(u.title ? { schema: titleSchema, cardId: 'title-card', cardName: 'Title card (blur-slide)' } : {}),
    };
  }),
  transitions: [],
  captions: [],
  overlays: [],
  sfx: SFX.map((c) => ({ from: c.from, duration: c.durationInFrames ?? SFX_WINDOW, src: c.src, volume: c.volume * MASTER, label: c.name })),
  bgm: [{ from: 0, duration: TOTAL_FRAMES, src: BGM.src, volume: BGM.volume, label: 'Music (cut to the drop)' }],
  order: ['transitions', 'captions', 'overlays'] as ('transitions' | 'captions' | 'overlays')[],
  original: withFonts(Promo as unknown as React.ComponentType<AnyProps>, 'Promo'),
};
