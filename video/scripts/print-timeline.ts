// Prints the numbers scripts/make-bgm.py needs, straight from the timeline
// sources (no second copy): bundled with esbuild and run by make-bgm.py.
import { FPS, TOTAL_FRAMES } from '../src/shots';
import { BGM_STAMP_F, MASTER, MASTER_NOBGM, OUTPUT_AUDIO_OFFSET_F } from '../src/sound';

console.log(JSON.stringify({ fps: FPS, total: TOTAL_FRAMES, stamp: BGM_STAMP_F, offset: OUTPUT_AUDIO_OFFSET_F, master: MASTER, masterNoBgm: MASTER_NOBGM }));
