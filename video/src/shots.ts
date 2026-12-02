// The single source of truth for the cut: order, durations and start frames.
// Sound cues, the workbench and DESIGN-SPEC all derive from this table.
import { ANSWER_DURATION } from './scenes/AnswerReveal';
import { ASK_DURATION } from './scenes/Ask';
import { BRAND_OPEN_DURATION } from './scenes/BrandOpen';
import { HERO_SCAN_DURATION } from './scenes/HeroScan';
import { LANES_DURATION } from './scenes/Lanes';
import { OUTRO_DURATION } from './scenes/Outro';
import { RESULTS_DURATION } from './scenes/Results';
import { STATS_DURATION } from './scenes/StatsCrane';
import { TITLE_DURATION } from './scenes/TitleCard';

export const FPS = 30;

const ORDER = [
  ['brand', BRAND_OPEN_DURATION, 'Brand open', 'brand-ink-open (re-skinned)'],
  ['ask', ASK_DURATION, 'Ask', 'cursor-flyover + type-and-filter'],
  ['hero', HERO_SCAN_DURATION, 'Hero: the question is read', 'scan-bracket-sweep'],
  ['titleAgents', TITLE_DURATION, 'Title: Two agents. Same time.', 'blur-slide'],
  ['lanes', LANES_DURATION, 'Lanes: live footage of the run', 'recorded run (scripts/record.mjs)'],
  ['titleResults', TITLE_DURATION, 'Title: Real tools. Real numbers.', 'blur-slide'],
  ['results', RESULTS_DURATION, 'Results: three computed numbers', 'card-flip-reveal'],
  ['stats', STATS_DURATION, 'Statistics: every run, measured', 'crane-rise-reveal'],
  ['titleAnswer', TITLE_DURATION, 'Title: One answer. Every source cited.', 'blur-slide'],
  ['answer', ANSWER_DURATION, 'Answer writes itself', 'document-typewriter-reveal'],
  ['outro', OUTRO_DURATION, 'Outro: group photo + wordmark', 'outro-group-photo-launch'],
] as const;

export type ShotId = (typeof ORDER)[number][0];
export type Shot = { id: ShotId; from: number; duration: number; label: string; card: string };

export const SHOT_LIST: Shot[] = (() => {
  let from = 0;
  return ORDER.map(([id, duration, label, card]) => {
    const s = { id, from, duration, label, card };
    from += duration;
    return s;
  });
})();

export const SHOTS = Object.fromEntries(SHOT_LIST.map((s) => [s.id, s])) as Record<ShotId, Shot>;
export const TOTAL_FRAMES = SHOT_LIST.reduce((n, s) => n + s.duration, 0);
