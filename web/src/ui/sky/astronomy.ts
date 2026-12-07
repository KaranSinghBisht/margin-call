/** Low-precision astronomy, good to about a tenth of a degree. That is far finer than a pixel of sky. */

export interface Observer {
  latitude: number;
  longitude: number;
}

export interface Horizontal {
  altitude: number;
  azimuth: number;
}

export const NEW_YORK: Observer = { latitude: 40.7128, longitude: -74.006 };

const J2000_MS = Date.UTC(2000, 0, 1, 12);
const DAY_MS = 86_400_000;
const RAD = Math.PI / 180;

function daysSinceJ2000(ms: number): number {
  return (ms - J2000_MS) / DAY_MS;
}

function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

/** Local sidereal time, as an angle. */
export function siderealDegrees(ms: number, longitude: number): number {
  return normalizeDegrees(280.46061837 + 360.98564736629 * daysSinceJ2000(ms) + longitude);
}

/** Converts a fixed position among the stars to a place in the observer's sky. */
export function toHorizontal(rightAscension: number, declination: number, sidereal: number, latitude: number): Horizontal {
  const hourAngle = (sidereal - rightAscension) * RAD;
  const dec = declination * RAD;
  const lat = latitude * RAD;
  const sinAltitude = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hourAngle);
  const y = -Math.cos(dec) * Math.sin(hourAngle);
  const x = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(hourAngle);
  return {
    altitude: Math.asin(Math.max(-1, Math.min(1, sinAltitude))) / RAD,
    azimuth: normalizeDegrees(Math.atan2(y, x) / RAD),
  };
}

export function sunPosition(ms: number, observer: Observer): Horizontal {
  const days = daysSinceJ2000(ms);
  const meanLongitude = normalizeDegrees(280.46 + 0.9856474 * days);
  const anomaly = normalizeDegrees(357.528 + 0.9856003 * days) * RAD;
  const ecliptic = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const obliquity = (23.439 - 0.0000004 * days) * RAD;
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(ecliptic), Math.cos(ecliptic)) / RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(ecliptic)) / RAD;
  return toHorizontal(rightAscension, declination, siderealDegrees(ms, observer.longitude), observer.latitude);
}
