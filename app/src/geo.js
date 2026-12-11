// Small geo helpers. Points are { lat, lon } in degrees, distances in meters.

const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Closest point on segment a→b to p, using a local flat projection
 * (accurate enough for the short segments of a walking/cycling route).
 * Returns { dist, t } where t ∈ [0,1] is the position along the segment.
 */
export function projectOnSegment(p, a, b) {
  const kx = Math.cos(toRad(p.lat)) * (Math.PI / 180) * R;
  const ky = (Math.PI / 180) * R;
  const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky;
  const bx = (b.lon - p.lon) * kx, by = (b.lat - p.lat) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return { dist: Math.sqrt(cx * cx + cy * cy), t };
}

/** Compass bearing from a to b in degrees (0 = north, 90 = east). Flat approximation – fine for short distances. */
export function bearing(a, b) {
  const dy = b.lat - a.lat;
  const dx = (b.lon - a.lon) * Math.cos(toRad(a.lat));
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Cumulative distance along a polyline: cum[i] = meters from start to coords[i]. */
export function cumulative(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  return cum;
}
