import React from 'react';
import { T } from './theme';

/** The product's mark: two rounded bars, research ink and developer blue. `draw` 0→1 grows each bar upward. */
export const BrandMark: React.FC<{ height: number; draw?: [number, number] }> = ({ height, draw = [1, 1] }) => {
  const w = height * 0.35;
  const gap = height * 0.15;
  return (
    <span style={{ display: 'inline-flex', gap, alignItems: 'flex-end', height }}>
      {[T.research, T.developer].map((c, i) => (
        <span
          key={i}
          style={{
            width: w, height, borderRadius: w * 0.43, background: c,
            transform: `scaleY(${draw[i]})`, transformOrigin: 'bottom', display: 'block',
          }}
        />
      ))}
    </span>
  );
};
