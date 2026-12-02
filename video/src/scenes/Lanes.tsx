// Shot 5 — two agents, live. Real footage of the dashboard running the demo
// question (scripts/record.mjs: virtual-clock, frame-exact 2x capture, locked
// on the research lane), filmed with the same camera as before: it opens on
// both lane headers and tilts down with the rows, so the product's own motion
// plays — "Waiting for the plan from Gemini", tool rows entering, spinners,
// check marks drawing, timings ticking, findings arriving.
// The clip is placed in page space exactly where the static capture has the
// lanes (anchor 524,1941 + crop offset −44,−60), over agents-full.png, so the
// framing is unchanged; the camera never sees past the footage's edges.
// The previous texture-only version (row-embed card) is kept in LanesRowEmbed.tsx.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile } from 'remotion';
import { PageCam2D, type CamKey2D } from '../shotcraft/PageCam2D';
import { Grain } from '../shotcraft/Polish';
import { Caption } from '../components/Caption';
import layout from '../layout.json';
import clip from '../../public/clips/lanes.json';
import { T } from '../theme';

export const LANES_DURATION = 150;

const A = layout.agents;
const LANE = A.lanes[0]!;
const CLIP = { x: LANE.x + clip.region.x, y: LANE.y + clip.region.y, w: clip.region.w, h: clip.region.h };
// Footage window: from just before the first tool rows appear, at 1.6x so the
// 5 s shot covers 8 s of the run (rows in, both lanes working, first findings).
const SOURCE_START = clip.events.firstRow - 12;
const RATE = 1.6;

const LANES_X = A.lanes[0]!.x + (A.lanes[1]!.x + A.lanes[1]!.w - A.lanes[0]!.x) / 2;
const CAM: CamKey2D[] = [
  { frame: 0, cx: LANES_X, cy: LANE.y + 309, zoom: 1.58 },
  { frame: LANES_DURATION, cx: LANES_X, cy: LANE.y + 459, zoom: 1.62 },
];
const CAPTION_AT = 70;

export const Lanes: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: T.canvas }}>
    <PageCam2D src="textures/agents-full.png" pageH={A.pageH} keys={CAM} bg={T.canvas}>
      <OffthreadVideo
        src={staticFile('clips/lanes.mp4')}
        trimBefore={SOURCE_START}
        playbackRate={RATE}
        muted
        style={{ position: 'absolute', left: CLIP.x, top: CLIP.y, width: CLIP.w, height: CLIP.h }}
      />
    </PageCam2D>
    <Grain opacity={0.03} />
    <Sequence from={CAPTION_AT} durationInFrames={LANES_DURATION - CAPTION_AT} layout="none">
      <Caption text="Every tool call streams in, live." duration={LANES_DURATION - CAPTION_AT} />
    </Sequence>
  </AbsoluteFill>
);
