// One dark theme for the whole app.
export const C = {
  bg: '#0A0A0B',
  surface: '#151517',
  line: '#232327',
  text: '#F4F4F5',
  muted: '#8B8B92',
  faint: '#55555C',
  ok: '#4ADE80',
  warn: '#FBBF24',
  danger: '#FF5A52',
};

export const num = { fontVariant: ['tabular-nums'] };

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
