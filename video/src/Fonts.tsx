import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import React, { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';

/** Holds rendering until Inter and JetBrains Mono are loaded, so no frame renders in a fallback font. */
export const Fonts: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [handle] = useState(() => delayRender('fonts'));
  useEffect(() => {
    Promise.all([
      document.fonts.load('400 20px "Inter Variable"'),
      document.fonts.load('600 20px "Inter Variable"'),
      document.fonts.load('700 20px "Inter Variable"'),
      document.fonts.load('400 20px "JetBrains Mono Variable"'),
    ]).then(() => continueRender(handle));
  }, [handle]);
  return <>{children}</>;
};
