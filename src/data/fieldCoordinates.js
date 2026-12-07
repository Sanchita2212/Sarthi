import { FIELD_MAP } from '../config/constants.js';

const hash = (value) => [...String(value)].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Stable illustrative point near a synthetic community coordinate; never a person's location. */
export function syntheticActivityCoordinate(communities, communityId, recordId) {
  const center = communities[communityId]?.mapLocation;
  if (!center) return null;
  const seed = hash(`${communityId}:${recordId}`);
  const angle = (seed % 360) * Math.PI / 180;
  const radius = FIELD_MAP.ACTIVITY_SPREAD * (0.25 + ((seed >>> 8) % 1000) / 1000);
  return { lat: center.lat + Math.cos(angle) * radius, lng: center.lng + Math.sin(angle) * radius };
}
