// The full cut. Every scene is mounted at its SHOTS start; all sound is
// timeline-level, never inside a scene. Ask → Hero is a match cut on one
// camera framing (no flash), so the move into the question is continuous.
import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { AnswerReveal } from './scenes/AnswerReveal';
import { Ask } from './scenes/Ask';
import { BrandOpen } from './scenes/BrandOpen';
import { HeroScan } from './scenes/HeroScan';
import { Lanes } from './scenes/Lanes';
import { Outro } from './scenes/Outro';
import { Results } from './scenes/Results';
import { StatsCrane } from './scenes/StatsCrane';
import { TitleCard, TITLES } from './scenes/TitleCard';
import { SHOT_LIST, type ShotId } from './shots';
import { Soundtrack } from './sound';
import { T } from './theme';

const SCENES: Record<ShotId, React.FC> = {
  brand: BrandOpen,
  ask: Ask,
  hero: HeroScan,
  titleAgents: () => <TitleCard {...TITLES.agents} />,
  lanes: Lanes,
  titleResults: () => <TitleCard {...TITLES.results} />,
  results: Results,
  stats: StatsCrane,
  titleAnswer: () => <TitleCard {...TITLES.answer} />,
  answer: AnswerReveal,
  outro: Outro,
};

export type PromoProps = { bgm: boolean };

export const Promo: React.FC<PromoProps> = ({ bgm = true }) => (
  <AbsoluteFill style={{ backgroundColor: T.canvas }}>
    {SHOT_LIST.map((s) => {
      const Scene = SCENES[s.id];
      return (
        <Sequence key={s.id} name={s.label} from={s.from} durationInFrames={s.duration}>
          <Scene />
        </Sequence>
      );
    })}
    <Soundtrack bgm={bgm} />
  </AbsoluteFill>
);
