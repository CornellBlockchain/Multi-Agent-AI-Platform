# Multi-Agent AI: product video design spec

Made with the [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) skill in **autonomous creation** mode (pipeline stages 0–7, with no stops for approval). Remotion 4.0.484, 1920×1080, 30 fps.

## Stage 0: product brief

| | |
| :--- | :--- |
| Product | Multi-Agent AI: a dashboard where one question goes to two AI agents that work at the same time. A research agent covers papers, course notes and Wikipedia; a developer agent covers C++/Python in a sandbox, a DuckDB GitHub snapshot and the browser. Gemini combines their findings into one answer with numbered sources. |
| Audience | Students and their reviewers (course "Meeting 4" presentation), and developers seeing the project for the first time. |
| Use | Presentation opener and repository showcase: a 45–50 s promo, 16:9, English. |
| Core message | One complex question. Two agents. One combined answer. |
| Must-show features | The question asked and typed; the question read and split by color; Gemini planning two assignments; both agents working live with tool rows; real executed results (C++ timing, Python estimate, DuckDB table); run statistics; the combined answer with cited sources. |
| Data | Only the scripted demo run (`?demo=completed`): public-source content (arXiv, Wikipedia, the pgvector README, a public GitHub snapshot) and sandbox output. No keys, no personal data, no live run. Frozen by capturing through `scripts/capture.mjs`. |

### Requirements → decisions

| Requirement | Decision |
| :--- | :--- |
| "Industrial standard" | Full skill pipeline: real 2x captures, tuned shot-card demos, Freesound SFX, an independent final review. |
| Product's look must carry over | Every color, font and radius comes from `frontend/src/index.css`, listed below. Shot cards keep their motion grammar and are re-skinned. |
| Readability | Captions use a 60 px effective height (Q11); the question and answer text are shown at the scale where they read. |
| Audio | SFX vocabulary: whoosh, impact, riser, sparkle, typing, click. BGM is chosen in stage 6, with a no-BGM version from the same timeline. |
| Duration | 1,593 frames (53.1 s), within the 30–60 s promo arc. |

## Stage 1: visual direction

The product has a strict design system, so the HTML styleframe is skipped, as the pipeline allows ("已有严格品牌规范…可记录理由后跳过 styleframe").

**Tokens** (from `frontend/src/index.css`):
- **Type:** Inter Variable with `ss01, calt, kern, liga`; JetBrains Mono for code.
- **Surfaces:** canvas `#f9fafb`, paper `#f4f5f7`, stone `#e6e8eb`, line `#d1d4d9`, line-strong `#b8bdc4`.
- **Ink:** ink `#16191c`, ink-muted `#3e444b`, ink-faint `#7b8187`.
- **Accent:** `#1d52de` (wash `#edf1fc`).
- **Status:** mint `#00bc7d`, mint-ink `#008a5e`.
- **Agent lanes:** research ink `#1c2024`, developer blue `#1d52de`.
- **Question highlights:** research `#e3e6ea`, developer `#dae4fc`, answer `#d3f0e3`.
- **Radii:** 6 / 10 / 14 / 18 px.
- **Brand mark:** two rounded bars (ink and blue) beside the wordmark "Multi-Agent AI".

**Motion personality:** the "professional and trustworthy" (B2B) preset. Main moves take about 21 frames on `bezier(0,0,0.2,1)` or the product's emphasized `bezier(0.05,0.7,0.1,1)`. There is no overshoot except where something lands (rise, reseat, flip settle). In three words: precise, calm, confident.

**Deliberate departures** (recorded per the aesthetic rules):
- The hero shot dims the page into a theater, in cool ink `rgb(22,25,28)` instead of the card's warm black, so the question can be lit.
- Beam and marker are blueprint blue instead of champagne gold.
- Depth shadows appear only on lifted or flying elements; the UI itself has none.

## Stage 2: feature → shot mapping

| Feature | Shot card (library.json name / style) | Why |
| :--- | :--- | :--- |
| Brand | `brand-ink-open` | Name first, with a full 1 s hold, quiet (R1) |
| Ask the question | `type-and-filter` (typing segment) | Real UI, typing at a speed you can follow (R3) |
| Read and split the question (hero) | `spotlight-hero-card` | One hero with a full action arc (Q5): lock, lift, the product's own color sweep, reseat |
| Section cards | `blur-slide` | The skill's default clean text reveal; quieter than the paper letterpress style for this product |
| Two agents live | `row-embed` | Tool rows descend and embed in both lanes at once, with a lane-colored seam |
| Real results | `card-flip-reveal` | Front: the real artifact. Back: the number it proves. |
| Run statistics | `crane-rise-reveal` | From one tile to the whole board ("detail → whole") |
| Combined answer | `document-typewriter-reveal` | The densest-information beat, placed second to last (energy arc) |
| Finale | `outro-group-photo-launch` | Every feature sends one representative element; the wordmark lands at the peak (Q8) |
| Seam from ask to hero | match cut on one camera framing | One continuous move from the form into the question (the original flash cut read as zoom in, out, in) |

Each technique is the main act once only (P4).

## Stage 3: storyboard (energy: low → hero → climb with breathing cards → peak)

Final frames, as built. `src/shots.ts` is the single source of truth; this table, the sound cues and the workbench manifest are all derived from it.

| # | Frames | Shot (card) | What happens | Caption / text |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 0–122 | Brand open (`brand-ink-open`, re-skinned) | The two bars draw, "Multi-Agent AI" presses in letter by letter with a blue glint, the tagline types in, then the credit rises in (the Cornell Blockchain emblem, "Cornell Blockchain Engineering" × the Akash logo, the sponsor), a 33 f hold, then it floats away | Multi-Agent AI · One complex question. Two agents. One combined answer. · Cornell Blockchain Engineering × Akash |
| 2 | 122–288 | Ask (cursor + typing) | The pointer clicks the example; the demo question types in at the product's pace, then fast-forwards; the pointer presses "Ask both agents" and the camera stays on the form | Ask one complex question. |
| 3 | 288–460 | Hero: reading (`scan-bracket-sweep`) | A match cut on the Ask shot's last framing (no flash), so the run starting reads as the page updating; the camera then glides down and in to the question in one move (6–46) as the page dims around it (no moving light); the question lifts a touch; four corner brackets land on it in turn (40, spring with one overshoot); a blue scan line reads it top to bottom at a constant speed (54–106) and each line of each part lights up in its colour just after the line passes, then the colour key (Research agent, Developer agent, Combined answer, Context) as it reaches the card's last line; the page behind is dimmed and softly out of focus (two layers on one camera); the annotation follows (112) | Reads your question. / *Splits* the work. |
| 4 | 460–536 | Title card (`blur-slide`) | Eyebrow, then the ink line, then the blue line | Two agents. *Same time.* |
| 5 | 536–686 | Lanes (live footage) | Real footage of the run (`scripts/record.mjs`), 1.6x: both lanes queued on Gemini's plan, then the tool rows arrive, spinners turn, each row ticks to a check with its timing, counters run and findings appear; the camera opens on the lane headers and tilts down with the rows; the caption arrives at 70 | Every tool call streams in, live. |
| 6 | 686–762 | Title card (`blur-slide`) | | Real tools. *Real numbers.* |
| 7 | 762–912 | Results (`card-flip-reveal`) | Fronts are the real C++ output, Python output and DuckDB table; each flips (12 f apart) to its number: 422 ms (extrapolated to 1M from the 40k timing, and labelled so) · 2.98 GiB · 46,654, with a comparison bar pair; 58 f hold after the bars settle | Real runs: C++, Python, DuckDB from developer agent |
| 8 | 912–1077 | Statistics (`crane-rise-reveal`, live footage) | Real footage of the board during the run (3x, 2x speed, from the first tool calls to the answer): a close-up on the live "Tool calls" tile counting up, then the crane rises to the whole board while every panel updates (tiles, the agents table and its outcome bars, Time by tool rows arriving, growing and re-sorting) and lands on the finished run; tiles wash as they enter | Every run, measured. |
| 9 | 1077–1153 | Title card (`blur-slide`) | | One answer. *Every source* cited. |
| 10 | 1153–1303 | Answer (`document-typewriter-reveal`) | Oblique close-up on the empty panel with a blinking caret; the answer writes itself in pairs while the camera pulls back to the panel's full width; the Sources rail uncovers and S1–S8 drop in | Both agents' findings, combined and cited. |
| 11 | 1303–1593 | Finale (`outro-group-photo-launch`) + credits | Nine real elements fly in from all sides (no particles) over blurred live footage of both agents working in parallel (question, pipeline, a research row, a developer row, Time by tool, the DuckDB table, a source, a statistics tile, the C++ output); the mark and wordmark press in at the music's drop; the rule grows; 53 f hold; fade to ink; at 112 the pieces glide one after another into two tidy columns that frame the credits (the question above the wordmark), stay sharp and float gently, and the credits appear straight on the canvas between them (a soft pool of light, no card), with the wordmark above: the club's leads, the three teams with what each person built, and the Cornell Blockchain Engineering × Akash lockup; ~4 s hold; fade to ink | Multi-Agent AI · TWELVE TOOLS. TWO AGENTS. ALL AT ONCE. · credits |

**Live footage.** `scripts/record.mjs` films the real dashboard frame by frame: the page runs on a virtual clock (timers, `requestAnimationFrame`, `performance.now` and `Date` replaced before load; Motion kept on its rAF path; CSS animations paused and seeked), so each frame advances exactly 1/30 s and is captured at 2x. The take mirrors the film (example click → product typing → Ask → the run), locked on an element as the page reflows, and logs its events in frames (`public/clips/<name>.json`) so shots line up with them. Re-record while the frontend is served: `node scripts/record.mjs lanes -44,-60,1232,900 --seconds 25 --track '#lane-research'` and `node scripts/record.mjs stats 0,0,1136,727 --seconds 26 --track '#stats' --scale 3` (the tracked element's live height is logged too).

**Holds:** the brand holds 36 f; title cards are 76 f so the accent line rests ≥ 30 f; batch entrances end with ≥ 15 f of rest; the hero arc runs 3.6 s (lock → land); the outro wordmark holds 53 f before the fade.

**Released:** the storyboard was checked against the brief, the must-show features and the mapping (every feature has one shot; no technique repeats).

## Stage 4: capture

`scripts/capture.mjs` (Puppeteer, 1920×1080 at device scale 2, reduced motion, `?demo=completed`, the demo controls hidden) captures the idle, typed, planning, agents (a stable mid-run window) and done states, plus cutouts of every element the shots use, and writes `src/layout.json` with the page-space boxes. Every texture is the real page; nothing in the product UI is redrawn.

## Stage 5: shots as built, and where they depart from their cards

Each shot was adapted from its card's demo with the tuned values kept (they are listed at the top of each scene file) and was checked with stills in `out/qa/`.

| Shot | Departure | Why |
| :--- | :--- | :--- |
| Hero | Rebuilt on `scan-bracket-sweep` (an earlier spotlight version read as staged): one reading pass instead of five back-and-forth passes, triggered per text line; previously also: one beam lap instead of two; gentler push (zoom 1.72, rotY 14°); annotation set below the block; cool ink stage and blueprint-blue beam | The question block is wide, so a deeper angle cuts it off; the colour sweep is the main act, so the beam is a single accent; product palette |
| Results | Light canvas stage instead of graphite; backs in product blue with a comparison bar pair; "46,654" labelled "GitHub stars for Milvus, the leader" instead of a ★ glyph | Product look; the star glyph pushed the number past the card edge at 112 px |
| Statistics | Live footage instead of a still; the close-up holds on the "Tool calls" tile; the board's frame follows its live height; only tiles wash | The tool rows re-sort live, so a tile is the stable thing to hold on; the panels grow during the run |
| Answer | Only the 9 blocks the final framing shows are written, in pairs every 9.5 f (the card's 4.4 f is for 20 blocks); the final framing is the top of the panel at 1.34× instead of the whole window; 8 sources; no closing tagline; ink stage instead of aurora | The whole 1,322 px panel at < 1× leaves 15 px text unreadable (Q11); the pace keeps the card's rule that writing ends before the camera settles; the title card just before already carries the line (P4) |
| Ask | The question types at the product's own pace (its typing animation, about 0.65 f per character) instead of the card's 3 f per character, then fast-forwards | Same as the product's typing behaviour |
| Lanes | Live footage of the product's own motion instead of the row-embed card's texture flyers ; no SFX | The shot should show the dashboard actually running; the product's row entrance is the motion |
| Statistics (texture) | Footage recorded at 3x for a 2.6x close-up; no CameraMotionBlur on the lift | No upscaling in the close-up (Q2); the blur's 8-bit accumulation shifted the canvas colour and popped back when it ended |
| Outro | Sign-off "Twelve tools. Two agents. All at once." (the system's real scale) instead of the tagline; motes and stage light re-lit in cool blue | The tagline already opens the film (P4 dedupe); product palette |

## Stage 6: sound

**SFX** (all CC0 from Freesound, MP3 previews; `public/audio/sfx/audio-manifest.json` and `FREESOUND-CREDITS.md`). Candidates were chosen from source match, description, downloads and ratings, plus the measured analysis. **They were not auditioned by ear;** only the measurements below were checked.

| Action | Sound |
| :--- | :--- |
| Ask: click the example, click "Ask both agents" | `fs-687107-gain` mouse click |
| Ask: the question types in | `fs-152586-gain` plastic keyboard (window-trimmed bed) |
| Outro: the wordmark lands | `fs-859482` riser into `fs-879272` low thud |

The sound is deliberately restrained, in the high-end product-film manner: the music carries the film, and only real physical actions get a sound (a person clicking and typing), plus the one impact on the wordmark. Graphics get no foley: no whooshes on camera moves, no card, paper or chime sounds, and no typing under text that animates by itself. The other downloaded sounds stay in `public/audio/sfx/` with their licences but are unused. The music ducks at most 5 dB, and only around those few sounds.

After the final review, the click, flip, keyboard, swish, sparkle and chime sources were also given gain to about −3 dBFS peak (`*-gain.mp3`, recorded in the manifest and credits), because they sat under the music.

Every cue is pinned in `src/sound.tsx` as `SHOTS.<shot>.from + offset` to the frame where the sound's **peak** should land, minus the file's measured peak lag and the output offset (§4.6).

**Output offset:** measured with the `AudioProbe` composition on this pipeline (Remotion 4.0.484, h264 + AAC 48 kHz, MP4): two probes came back 2064 and 2048 samples late (1.290 / 1.280 f, the AAC priming). `OUTPUT_AUDIO_OFFSET_F = 1.285`.

**BGM:** the team's own background track, made with Suno (`audio-src/bg-music-suno.mp3`; rights follow the Suno plan it was generated on). EDM at about 135 BPM: after a short breakdown where the bass drops out (59.75–61.4 s), the full drop's first big kick (62.393 s) lands on the wordmark stamp (frame 1345).

`scripts/make-bgm.py`.

`scripts/make-bgm.py` (`npm run bgm`) builds the WAV the film plays from frame 0 with no trim, so the workbench plays it identically. It reads the stamp, total and offset from `src/` (through `scripts/print-timeline.ts`), cuts from drop − stamp/FPS + offset/FPS (now 18.4289 s), bakes in the fades, and ducks the music under the SFX with a sidechain measured from the SFX-only render (50 ms RMS, threshold −46 dBFS, up to −7 dB, 30 ms attack, 300 ms release, nothing from 80 f before the stamp). Measured dips under the cues: −5.4 to −5.9 dB; quiet stretches and the drop: 0 dB. Rebuild order: `npm run render:nobgm && npm run bgm && npm run render`.

**Verified on the final render** (normalised cross-correlation of the source files against the rendered track):

| Probe | Residual |
| :--- | :--- |
| Ask click | −0.38 f |
| First card flip | +0.43 f |
| Wordmark thud | −0.27 f |
| BGM drop vs stamp | −0.02 f |

**Mix against the music** (SFX peak minus music peak in the same window): clicks +3.1/+3.2 dB, card flips +0.4 to +3.0 dB, question typing +1.4 dB, before ducking adds its 5–6 dB. Not auditioned by ear.

**Loudness:** with BGM −18.7 LUFS integrated, true peak −1.4 dBFS (`MASTER` 1.4, thud at 0.5 to keep the stamp under −1 dBTP). SFX-only −21.1 LUFS, true peak −1.5 dBFS (`MASTER_NOBGM` 1.8). Matching it to the BGM version would need a limiter, which isn't applied so the transients stay intact.

Deliverables: `out/promo.mp4` (with BGM) and `out/promo-nobgm.mp4` (`--props=props-nobgm.json`, SFX kept).

## Stage 7: independent final review

An independent reviewer (clean context, given the brief, the spec without production rationale, the renders and the sources) checked the first full render against `final-review.md` and `aesthetic-rules.md`. It found 14 issues. All were fixed and re-checked with frames and measurements:

| # | Finding | Fix |
| :--- | :--- | :--- |
| 1 | Light SFX buried under the music | Source gain to about −3 dBFS peak; sidechain ducking baked into the BGM (−5.4 to −5.9 dB under cues) |
| 2 | Lanes: the last row landed behind the caption; text cut at the frame edges | Zoom 1.58–1.62 so both lanes fit; the camera tilts down with the rows; the caption arrives at 70 |
| 3 | Hero card covered the "Question" label and the legend | Vertical pad 8 px (was 16), which clears both |
| 4 | Colour pop at the end of the stats motion blur | CameraMotionBlur removed |
| 5 | Text below the Q11 floors | Result cards 32–34 px, results heading 56 px, sign-off 44 px; answer text treated as texture with a caption |
| 6 | "422 ms … measured" though the product says extrapolated | Labelled "extrapolated"; heading says "computed"; title card "Real numbers." |
| 7 | Caption plate let UI show through | Opaque plate |
| 8 | Stats close-up texture magnified ~1.8x | 4x capture of the Time by tool card |
| 9 | Answer caret ran past short lines | Clamped to measured text widths (`scripts/measure-answer-text.py`) |
| 10 | Tracking dot left on the settled board | The tracking marks fade after lift-off |
| 11 | Title cards rested < 1 s | 76 f each |
| 12 | No caption in the answer; Gemini never legibly credited | Caption "Both agents' findings, combined and cited." Captions don't name the model on purpose: it is swappable, so the film credits the system, not Gemini |
| 13 | Unrecorded departures | Recorded above (Ask typing pace; lane SFX now follow the card) |
| 14 | True peak −0.7 dBTP; SFX-only version quieter | ≤ −1.4 dBTP on both; SFX-only raised 3.7 dB (see Stage 6) |
