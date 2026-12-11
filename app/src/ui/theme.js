// Derivator app look – simple, a little handmade. Orange = highlight.
// ALL app design decisions live in this file: colours, fonts, sizes, spacing, corners, tilt.

// ---- raw values (edit these) ----
const COLOR = {
  "black": "#000000",
  "white": "#f4f1ea",
  "grey": "#8a867e",
  "dark": "#1c1b19",
  "line": "#3a3833",
  "accent": "#ffa900",
  "red": "#e03c3c",
  "yellow": "#e8c547",
  "fog": "#000000"
};

const FONT = { display: "ui-rounded", body: "System" };

const SIZE = {
  "xs": 14,
  "sm": 17,
  "md": 19,
  "lg": 26,
  "xl": 38,
  "xxl": 50
};

const SPACE = {
  "xs": 4,
  "sm": 8,
  "md": 16,
  "lg": 24,
  "xl": 40
};

const BORDER = 3;
// corner radius of every box and button
const RADIUS = 10;
// buttons/boxes are tilted by up to this many degrees, so nothing looks machine-straight
const TILT = 0.6;

// Colour roles. accent (orange) = highlight / selected / explored / OK, red = marker / stop / error.
export const C = {
  bg: COLOR.black,
  surface: COLOR.black,
  line: COLOR.line,
  border: COLOR.white,
  text: COLOR.white,
  muted: COLOR.grey,
  faint: COLOR.dark,
  accent: COLOR.accent,
  ok: COLOR.accent, // old name, same colour
  warn: COLOR.yellow,
  danger: COLOR.red,
  fog: COLOR.fog,
};

// Type: SF Pro Rounded for headings/buttons/numbers, SF Pro (system) for text.
export const T = {
  title: { fontFamily: FONT.display, fontSize: SIZE.xl, fontWeight: '800', color: C.text, letterSpacing: -0.5 },
  heading: { fontFamily: FONT.display, fontSize: SIZE.lg, fontWeight: '700', color: C.text },
  label: { fontFamily: FONT.display, fontSize: SIZE.sm, fontWeight: '700', color: C.text },
  small: { fontFamily: FONT.body, fontSize: SIZE.xs, color: C.muted },
  body: { fontFamily: FONT.body, fontSize: SIZE.md, color: C.text, lineHeight: 27 },
};

export const S = SPACE;

// Corners: the same radius everywhere.
export const radius = { borderRadius: RADIUS };

// A tiny tilt so things look placed by hand. hand(0), hand(1)… alternate left/right.
export const hand = (i = 0) => ({ transform: [{ rotate: `${(i % 2 ? 1 : -1) * TILT}deg` }] });

// A box like on the website: dark, light ink border, wobbly corners.
export const box = { backgroundColor: C.bg, borderWidth: BORDER, borderColor: C.border, ...radius };

export const num = { fontVariant: ['tabular-nums'] };
export { COLOR, FONT, SIZE, SPACE, BORDER, RADIUS, TILT };

export function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function formatKm(meters) {
  return (meters / 1000).toFixed(2);
}

export function timeAgo(ts) {
  if (!ts) return 'never';
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
