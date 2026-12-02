// Measures the render pipeline's output audio offset (sound-design §4.6):
// two sharp sounds start at known frames; cross-correlating the source files
// against the rendered track gives the lag. Not part of the film.
import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';

export const PROBE = [
  { from: 20, src: 'audio/sfx/fs-687107.mp3' },
  { from: 60, src: 'audio/sfx/fs-879272.mp3' },
] as const;

export const AudioProbe: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    {PROBE.map((p) => (
      <Sequence key={p.from} from={p.from} durationInFrames={30} layout="none">
        <Audio src={staticFile(p.src)} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
