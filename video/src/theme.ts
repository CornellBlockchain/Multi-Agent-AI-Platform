// The product's own design tokens (frontend/src/index.css). Every colour, font
// and radius in the video comes from here, so the film looks like the product.
export const T = {
  canvas: '#f9fafb',
  paper: '#f4f5f7',
  stone: '#e6e8eb',
  line: '#d1d4d9',
  lineStrong: '#b8bdc4',
  ink: '#16191c',
  inkMuted: '#3e444b',
  inkFaint: '#7b8187',
  accent: '#1d52de',
  accentHover: '#1741b0',
  accentWash: '#edf1fc',
  mint: '#00bc7d',
  mintInk: '#008a5e',
  research: '#1c2024',
  developer: '#1d52de',
  qResearch: '#e3e6ea',
  qDeveloper: '#dae4fc',
  qAnswer: '#d3f0e3',
  dark: 'rgb(22,25,28)', // the product ink, used for the hero's dimmed stage
} as const;

export const FONT = {
  sans: '"Inter Variable", Inter, -apple-system, "Helvetica Neue", Arial, sans-serif',
  mono: '"JetBrains Mono Variable", "SF Mono", Menlo, monospace',
  features: '"ss01", "calt", "kern", "liga"',
} as const;

export const RADIUS = { sm: 6, md: 10, card: 14, hero: 18 } as const;

export const BRAND = {
  name: 'Multi-Agent AI',
  tagline: 'One complex question. Two agents. One combined answer.',
} as const;
