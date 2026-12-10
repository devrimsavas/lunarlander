/**
 * The lunar surface along the flight path: rolling highlands, craters and a
 * flat landing site. Height is given as a function of the distance along
 * the surface from the landing site (s, metres; negative = before the site).
 * The same seed always gives the same surface.
 */

/** Half-width of the flat landing site, m. */
export const SITE_HALF_WIDTH = 60;
/** Distance over which the surface blends into the flat site, m. */
const SITE_BLEND = 500;

function hash(n: number, seed: number): number {
  // Integer hash to [0, 1).
  let h = (Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise in [-1, 1]. */
function valueNoise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const t = f * f * (3 - 2 * f);
  const a = hash(i, seed) * 2 - 1;
  const b = hash(i + 1, seed) * 2 - 1;
  return a + (b - a) * t;
}

/** Wavelength (m) and amplitude (m) of each noise layer. */
const LAYERS: readonly [number, number][] = [
  [24_000, 700],
  [6_000, 220],
  [1_500, 60],
  [380, 14],
  [90, 3.5],
  [22, 0.8],
];

/** Crater sizes: cell length (m), chance of a crater per cell, radius range (m). */
const CRATER_FIELDS: readonly { cell: number; chance: number; minR: number; maxR: number }[] = [
  { cell: 9_000, chance: 0.5, minR: 900, maxR: 2_600 },
  { cell: 1_800, chance: 0.45, minR: 150, maxR: 600 },
  { cell: 320, chance: 0.4, minR: 25, maxR: 110 },
  { cell: 70, chance: 0.35, minR: 4, maxR: 18 },
];

function craters(s: number, seed: number): number {
  let h = 0;
  CRATER_FIELDS.forEach((field, layer) => {
    const cell = Math.floor(s / field.cell);
    // A crater can reach into the neighbouring cells.
    for (let c = cell - 1; c <= cell + 1; c++) {
      const k = seed * 31 + layer * 7919;
      if (hash(c, k) > field.chance) continue;
      const centre = (c + hash(c, k + 1)) * field.cell;
      const radius = field.minR + hash(c, k + 2) * (field.maxR - field.minR);
      const x = (s - centre) / radius;
      if (Math.abs(x) > 1.6) continue;
      const depth = radius * 0.18;
      const bowl = Math.abs(x) < 1 ? -depth * (1 - x * x) : 0;
      const rim = depth * 0.35 * Math.exp(-((Math.abs(x) - 1) ** 2) / 0.05);
      h += bowl + rim;
    }
  });
  return h;
}

export class Terrain {
  /** Height of the flat landing site above the mean radius, m. */
  readonly siteHeight: number;

  constructor(readonly seed = 1969) {
    this.siteHeight = this.rough(0);
  }

  /** Surface height without the landing site, m above the mean radius. */
  private rough(s: number): number {
    let h = 0;
    LAYERS.forEach(([wavelength, amplitude], i) => {
      h += valueNoise(s / wavelength, this.seed + i * 101) * amplitude;
    });
    return h + craters(s, this.seed);
  }

  /** Surface height at distance s from the landing site, m above the mean radius. */
  height(s: number): number {
    const d = Math.abs(s);
    if (d <= SITE_HALF_WIDTH) return this.siteHeight;
    const rough = this.rough(s);
    if (d >= SITE_HALF_WIDTH + SITE_BLEND) return rough;
    // Blend smoothly from the flat site into the rough surface.
    const t = (d - SITE_HALF_WIDTH) / SITE_BLEND;
    const k = t * t * (3 - 2 * t);
    return this.siteHeight + (rough - this.siteHeight) * k;
  }

  /** Slope of the surface at s, rad (positive = rising in the flight direction). */
  slope(s: number): number {
    const e = 0.5;
    return Math.atan2(this.height(s + e) - this.height(s - e), 2 * e);
  }
}
