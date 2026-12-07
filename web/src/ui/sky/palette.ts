/** The colour of the sky for a given height of the sun, mixed in OKLab so dawn never goes muddy. */

export type Rgb = readonly [number, number, number];

export interface SkyColors {
  zenith: Rgb;
  upper: Rgb;
  lower: Rgb;
  horizon: Rgb;
  ground: Rgb;
  line: Rgb;
  casing: Rgb;
}

type Stop = { sun: number } & Record<keyof SkyColors, string>;

const STOPS: readonly Stop[] = [
  { sun: -18, zenith: "#071033", upper: "#0b1845", lower: "#14265f", horizon: "#22397c", ground: "#050a22", line: "#ffffff", casing: "#071033" },
  { sun: -12, zenith: "#0b1740", upper: "#15295f", lower: "#2a4585", horizon: "#4d68a6", ground: "#060c27", line: "#ffffff", casing: "#0b1740" },
  { sun: -7, zenith: "#16306b", upper: "#335796", lower: "#7b8fc4", horizon: "#e3ab9f", ground: "#080f2e", line: "#ffffff", casing: "#142050" },
  { sun: -3, zenith: "#27509a", upper: "#5f86c2", lower: "#c9b2cc", horizon: "#ffbd85", ground: "#0b1336", line: "#f4f6ff", casing: "#142050" },
  { sun: 0, zenith: "#3167b5", upper: "#79a3d8", lower: "#ecc9bf", horizon: "#ffcf8c", ground: "#0e173f", line: "#142050", casing: "#ffffff" },
  { sun: 6, zenith: "#3a80cf", upper: "#80b5e6", lower: "#c6def0", horizon: "#fbe8c8", ground: "#111b47", line: "#142050", casing: "#ffffff" },
  { sun: 16, zenith: "#3f8ddb", upper: "#7cb8ec", lower: "#b9daf4", horizon: "#e6f1f8", ground: "#142050", line: "#142050", casing: "#ffffff" },
];

type Lab = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const toLinear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const fromLinear = (channel: number) => {
  const c = channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(1, c)) * 255);
};

function rgbToLab(rgb: Rgb): Lab {
  const [r, g, b] = [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function labToRgb([lightness, a, b]: Lab): Rgb {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const KEYS = ["zenith", "upper", "lower", "horizon", "ground", "line", "casing"] as const;

const LAB_STOPS = STOPS.map((stop) => ({
  sun: stop.sun,
  colors: Object.fromEntries(KEYS.map((key) => [key, rgbToLab(hexToRgb(stop[key]))])) as Record<keyof SkyColors, Lab>,
}));

export function skyColors(sunAltitude: number): SkyColors {
  const last = LAB_STOPS.length - 1;
  const altitude = Math.max(LAB_STOPS[0].sun, Math.min(LAB_STOPS[last].sun, sunAltitude));
  const next = Math.max(1, LAB_STOPS.findIndex((stop) => stop.sun >= altitude));
  const [from, to] = [LAB_STOPS[next - 1], LAB_STOPS[next]];
  const t = (altitude - from.sun) / (to.sun - from.sun);
  const mix = (a: Lab, b: Lab): Lab => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return Object.fromEntries(KEYS.map((key) => [key, labToRgb(mix(from.colors[key], to.colors[key]))])) as unknown as SkyColors;
}

export function css(rgb: Rgb, alpha = 1): string {
  return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]} / ${alpha})`;
}
