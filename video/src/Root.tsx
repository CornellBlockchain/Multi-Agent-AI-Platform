import React from 'react';
import { Composition } from 'remotion';
import { Fonts } from './Fonts';
import { BrandOpen, BRAND_OPEN_DURATION } from './scenes/BrandOpen';
import { Ask, ASK_DURATION } from './scenes/Ask';
import { HeroScan, HERO_SCAN_DURATION } from './scenes/HeroScan';
import { TitleCard, TITLE_DURATION, TITLES } from './scenes/TitleCard';
import { Lanes, LANES_DURATION } from './scenes/Lanes';
import { Results, RESULTS_DURATION } from './scenes/Results';
import { StatsCrane, STATS_DURATION } from './scenes/StatsCrane';
import { AnswerReveal, ANSWER_DURATION } from './scenes/AnswerReveal';
import { Outro, OUTRO_DURATION } from './scenes/Outro';
import { Promo, type PromoProps } from './Promo';
import { AudioProbe } from './AudioProbe';
import { Poster } from './Poster';
import { TOTAL_FRAMES } from './shots';

const withFonts = (C: React.FC) => () => (
  <Fonts>
    <C />
  </Fonts>
);

export const Root: React.FC = () => (
  <>
    <Composition
      id="Promo"
      component={(props: PromoProps) => (
        <Fonts>
          <Promo {...props} />
        </Fonts>
      )}
      durationInFrames={TOTAL_FRAMES}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ bgm: true } satisfies PromoProps}
    />
    <Composition id="Poster" component={withFonts(Poster)} durationInFrames={1} fps={30} width={1920} height={1080} />
    <Composition id="Poster1610" component={withFonts(Poster)} durationInFrames={1} fps={30} width={1728} height={1080} />
    <Composition id="AudioProbe" component={AudioProbe} durationInFrames={100} fps={30} width={320} height={180} />
    <Composition id="BrandOpen" component={withFonts(BrandOpen)} durationInFrames={BRAND_OPEN_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Ask" component={withFonts(Ask)} durationInFrames={ASK_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Hero" component={withFonts(HeroScan)} durationInFrames={HERO_SCAN_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="TitleAnswer" component={withFonts(() => <TitleCard {...TITLES.answer} />)} durationInFrames={TITLE_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Lanes" component={withFonts(Lanes)} durationInFrames={LANES_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Results" component={withFonts(Results)} durationInFrames={RESULTS_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Stats" component={withFonts(StatsCrane)} durationInFrames={STATS_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Answer" component={withFonts(AnswerReveal)} durationInFrames={ANSWER_DURATION} fps={30} width={1920} height={1080} />
    <Composition id="Outro" component={withFonts(Outro)} durationInFrames={OUTRO_DURATION} fps={30} width={1920} height={1080} />
  </>
);
