export const C = {
  forest: '#0f3d2a',
  forestDark: '#092a1c',
  forestLight: '#1a5a3c',
  ink: '#10281b',
  cream: '#fff6e0',
  paper: '#fffbf0',
  gold: '#ffc83d',
  goldDark: '#e09f10',
  red: '#e8404a',
  redDark: '#b3262f',
  mint: '#7ee0a6',
  mintDark: '#37b56f',
  sky: '#8fd3ff',
  pink: '#ff9ec4',
  grey: '#d6d0bd',
  greyText: '#7d775f',
};

// Cartoon fonts load from Google Fonts on web (see app/_layout.tsx); the rest is fallback.
const FALLBACK = "'Trebuchet MS', 'Arial Rounded MT Bold', system-ui, sans-serif";
export const F = {
  body: `Fredoka, ${FALLBACK}`,
  bold: `Fredoka, ${FALLBACK}`,
  display: `'Lilita One', Fredoka, ${FALLBACK}`,
};
export const W = { body: '500', bold: '700', display: '400' } as const;

export const hardShadow = (px = 5, color = C.ink) => ({ boxShadow: `0px ${px}px 0px ${color}` });
