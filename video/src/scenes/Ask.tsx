// Shot 2 — ask. Adapted from video-shotcraft demos/interaction/type-and-filter
// (typing segment): camera close on the real input, characters appear over a
// patch that hides the baked-in placeholder, a focus ring while typing, the
// macOS pointer + two-ring ripple for the click, then a push that hands over
// to the next shot under a flash-cut. Product adaptation: the pointer first
// clicks "Use an example" (the real feature), and the question types at the
// product's own pace (18 ms/char, lib/typing.ts) for two lines; the rest is
// fast-forwarded while the camera pulls back, then "Ask both agents" is
// clicked. The base texture is the real typed-state capture (box at its final
// height), with a patch over its text that the typed overlay replaces — the
// overlay wraps exactly like the captured text, so the hand-off is seamless.
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { PageCam2D, type CamKey2D } from '../shotcraft/PageCam2D';
import { SpeedBlur } from '../shotcraft/Polish';
import { camAt, typingSchedule } from '../cam';
import { Pointer, Ripple } from '../components/Pointer';
import { Caption } from '../components/Caption';
import layout from '../layout.json';
import { FONT, T } from '../theme';

export const ASK_DURATION = 166;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const Q = layout.question;
const TA = layout.typed.textarea; // the box at its final height
const SHIFT = layout.typed.askButton.y - layout.idle.askButton.y; // how far the box grew
const EX = { ...layout.idle.example, y: layout.idle.example.y + SHIFT }; // "Use an example" link
const ASK = layout.typed.askButton;
const SCHEDULE = typingSchedule(Q);

const CLICK_EXAMPLE = 14;
const TYPE_START = 22;
const RAMP0 = 104; // real-speed typing ends (two lines), fast-forward begins
const RAMP1 = 114;
const SWAP0 = RAMP1; // typed overlay hands off to the identical captured text
const SWAP1 = RAMP1 + 4;
const CLICK_ASK = 142;

const ASK_C = { x: ASK.x + ASK.w / 2, y: ASK.y + ASK.h / 2 };
const EX_C = { x: EX.x + 150, y: EX.y + 11 };

const KEYS: CamKey2D[] = [
  // Wide framings sit relative to the textarea, so they follow the page if the hero reflows.
  { frame: 0, cx: 1010, cy: TA.y + 92, zoom: 1.22 },
  { frame: CLICK_EXAMPLE + 2, cx: 1010, cy: TA.y + 92, zoom: 1.22 },
  { frame: TYPE_START + 6, cx: TA.x + TA.w / 2, cy: TA.y + 34, zoom: 2.0 },
  { frame: RAMP0, cx: TA.x + TA.w / 2, cy: TA.y + 34, zoom: 2.0 },
  { frame: RAMP1 + 8, cx: 1010, cy: TA.y + 102, zoom: 1.18 },
  { frame: CLICK_ASK + 2, cx: 1010, cy: TA.y + 102, zoom: 1.18 },
  // After the click the camera stays on the form (a slight drift in), and the next shot
  // starts from this exact framing: one continuous move into the question, no in-out-in.
  { frame: ASK_DURATION, cx: 1010, cy: TA.y + 102, zoom: 1.2 },
];

/** Pointer path (page space): from the right edge to the example link, later to the Ask button. */
function pointerAt(f: number) {
  if (f < 40) {
    const t = interpolate(f, [0, CLICK_EXAMPLE - 1], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
    return { x: 1290 + (EX_C.x - 1290) * t, y: 470 + (EX_C.y - 470) * t + Math.sin(t * Math.PI) * 30 };
  }
  const from = { x: 1420, y: 560 };
  const t = interpolate(f, [126, CLICK_ASK - 1], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  return { x: from.x + (ASK_C.x - from.x) * t, y: from.y + (ASK_C.y - from.y) * t + Math.sin(t * Math.PI) * 24 };
}

export const Ask: React.FC = () => {
  const frame = useCurrentFrame();
  const cam = camAt(KEYS, frame);

  const elapsedMs = ((frame - TYPE_START) * 1000) / 30;
  let typed = 0;
  while (typed < SCHEDULE.length && SCHEDULE[typed]! <= elapsedMs) typed++;
  const realChars = typed;
  if (frame >= RAMP0) {
    const n0 = SCHEDULE.findIndex((t) => t > ((RAMP0 - TYPE_START) * 1000) / 30);
    typed = Math.round(n0 + (Q.length - n0) * interpolate(frame, [RAMP0, RAMP1], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) }));
  } else typed = realChars;
  const caret = frame >= TYPE_START - 2 && frame < SWAP1 && (frame < RAMP0 || Math.floor(frame / 8) % 2 === 0);
  const focus = interpolate(frame, [TYPE_START - 8, TYPE_START - 3, SWAP0, SWAP1], [0, 1, 1, 0], clamp);
  const swap = interpolate(frame, [SWAP0, SWAP1], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });

  const pointerOpacity = interpolate(frame, [0, 4, CLICK_EXAMPLE + 6, CLICK_EXAMPLE + 12, 122, 128, CLICK_ASK + 8, CLICK_ASK + 14], [0, 1, 1, 0, 0, 1, 1, 0], clamp);
  const pressAt = frame < 60 ? CLICK_EXAMPLE : CLICK_ASK;
  const press = interpolate(frame, [pressAt - 1, pressAt + 1, pressAt + 5], [1, 0.86, 1], clamp);
  const btnDown = interpolate(frame, [CLICK_ASK, CLICK_ASK + 2, CLICK_ASK + 8], [0, 1, 0.6], clamp);
  const ptr = pointerAt(frame);

  // Pull-back speed (for directional blur during the fast-forward)
  const vZoom = camAt(KEYS, frame + 0.5).zoom - camAt(KEYS, frame - 0.5).zoom;

  return (
    <AbsoluteFill style={{ backgroundColor: T.canvas }}>
      <SpeedBlur vx={0} vy={vZoom * 260} amount={0.25} max={3}>
        <PageCam2D src="textures/typed-full.png" pageH={layout.typed.pageH} keys={KEYS} bg={T.canvas}>

          {/* Patch over the baked-in placeholder, then the typed text and caret (same type as the textarea). */}
          {swap < 1 ? (
            <>
              <div style={{ position: 'absolute', left: TA.x + 2, top: TA.y + 2, width: TA.w - 4, height: TA.h - 4, background: T.paper, opacity: 1 - swap }} />
              <div
                style={{
                  position: 'absolute', left: TA.x + 16, top: TA.y + 12, width: TA.w - 32,
                  fontFamily: FONT.sans, fontFeatureSettings: FONT.features, fontSize: 18, lineHeight: '24.75px', color: T.ink,
                  whiteSpace: 'pre-wrap', overflowWrap: 'break-word', opacity: 1 - swap,
                }}
              >
                {Q.slice(0, typed)}
                {caret ? <span style={{ display: 'inline-block', width: 1.5, height: 21, marginLeft: 1, verticalAlign: '-4px', borderRadius: 1, background: T.accent }} /> : null}
              </div>
              <div
                style={{
                  position: 'absolute', left: TA.x - 1, top: TA.y - 1, width: TA.w + 2, height: TA.h + 61, borderRadius: 10,
                  border: `1px solid ${T.accent}`, opacity: focus * (1 - swap), pointerEvents: 'none',
                }}
              />
            </>
          ) : null}

          {/* The Ask button darkens on press (accent → accent-hover, as in the product). */}
          <div style={{ position: 'absolute', left: ASK.x, top: ASK.y, width: ASK.w, height: ASK.h, borderRadius: 10, background: T.accentHover, opacity: btnDown * 0.55, mixBlendMode: 'multiply' }} />

          <Ripple x={EX_C.x} y={EX_C.y} frame={frame} at={CLICK_EXAMPLE} zoom={cam.zoom} />
          <Ripple x={ASK_C.x} y={ASK_C.y} frame={frame} at={CLICK_ASK} zoom={cam.zoom} />
          <Pointer x={ptr.x} y={ptr.y} zoom={cam.zoom} opacity={pointerOpacity} press={press} />
        </PageCam2D>
      </SpeedBlur>
      <Sequence from={30} durationInFrames={120} layout="none">
        <Caption text="Ask one complex question." duration={120} />
      </Sequence>
    </AbsoluteFill>
  );
};
