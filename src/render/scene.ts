import { MOON_RADIUS } from "../sim/constants";
import { SITE_HALF_WIDTH, type Terrain } from "../sim/terrain";
import { polar, type Vec } from "../sim/vec";
import type { Camera } from "./camera";

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  tint: string;
}

/** Direction of the Earth in the sky, as an angle from "up" at the landing site, rad. */
const EARTH_ANGLE = 0.55;
/** Direction the sunlight comes from (screen left, a little above the horizon). */
const SUN_FROM_LEFT = true;

/** Vertical squash of the plain in front of the path: the low angle we see it at. */
const VIEW_SQUASH = 0.3;
/** Crater layers whose grid cells are smaller than this on screen are skipped, px. */
const MIN_CELL_PX = 26;

/** Sizes of the decorative craters on the plain: cell length, chance per cell, radius range (m). */
const PLAIN_LAYERS: readonly { cell: number; chance: number; minR: number; maxR: number; mare?: boolean }[] = [
  { cell: 70_000, chance: 0.4, minR: 9_000, maxR: 26_000, mare: true },
  { cell: 18_000, chance: 0.35, minR: 2_200, maxR: 6_500 },
  { cell: 5_500, chance: 0.4, minR: 600, maxR: 2_000 },
  { cell: 1_500, chance: 0.4, minR: 150, maxR: 550 },
  { cell: 420, chance: 0.32, minR: 40, maxR: 150 },
  { cell: 120, chance: 0.32, minR: 11, maxR: 42 },
  { cell: 34, chance: 0.3, minR: 3, maxR: 12 },
  { cell: 10, chance: 0.3, minR: 0.8, maxR: 3.2 },
];

interface PlainCrater {
  x: number;
  y: number;
  rx: number;
  ry: number;
  mare: boolean;
  /** 0..1: fades small craters in with the zoom, and makes old, worn craters softer than fresh ones. */
  fade: number;
  tilt: number;
}

function hash(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One crater on the plain, lit from the left like the rest of the surface. */
function drawPlainCrater(ctx: CanvasRenderingContext2D, c: PlainCrater): void {
  const { x, y, rx, ry, fade, tilt } = c;
  if (c.mare) {
    // A dark lava plain: two soft overlapping patches.
    ctx.fillStyle = `rgba(28,28,32,${0.16 * fade})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + rx * 0.45, y + ry * 0.2, rx * 0.6, ry * 0.7, -tilt, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Bright ejecta around the rim.
  ctx.fillStyle = `rgba(205,200,190,${0.1 * fade})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 1.5, ry * 1.5, tilt, 0, Math.PI * 2);
  ctx.fill();
  // The bowl: its left inner wall is in shadow, the right one faces the sun.
  if (rx < 3) {
    ctx.fillStyle = `rgba(30,30,32,${0.45 * fade})`;
  } else {
    const g = ctx.createLinearGradient(x - rx, y, x + rx, y);
    g.addColorStop(0, `rgba(18,18,20,${0.62 * fade})`);
    g.addColorStop(0.5, `rgba(55,54,52,${0.4 * fade})`);
    g.addColorStop(1, `rgba(220,215,205,${0.42 * fade})`);
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fill();
  // Sunlit outer rim on the left.
  if (rx >= 3) {
    ctx.strokeStyle = `rgba(235,231,222,${0.4 * fade})`;
    ctx.lineWidth = Math.max(1, Math.min(3, rx * 0.05));
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, Math.PI * 0.55, Math.PI * 1.45);
    ctx.stroke();
  }
}

/** The background (stars, Earth) and the lunar surface. */
export class Scene {
  private readonly stars: Star[] = [];

  constructor() {
    // Stars on a disc big enough to cover any screen at any rotation.
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const tints = ["#ffffff", "#dfe8ff", "#fff1d6", "#cfe0ff"];
    for (let i = 0; i < 700; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand());
      this.stars.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r: rand() < 0.08 ? 1.4 : rand() < 0.4 ? 0.9 : 0.6,
        phase: rand() * Math.PI * 2,
        tint: tints[Math.floor(rand() * tints.length)] ?? "#fff",
      });
    }
  }

  drawSky(ctx: CanvasRenderingContext2D, cam: Camera, roll: number, time: number): void {
    const { width: w, height: h } = cam;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#02030a");
    sky.addColorStop(1, "#070b16");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // The sky turns as the LM travels around the Moon.
    const radius = Math.hypot(w, h) * 0.75;
    const cos = Math.cos(-roll);
    const sin = Math.sin(-roll);
    for (const s of this.stars) {
      const x = w / 2 + (s.x * cos - s.y * sin) * radius;
      const y = h / 2 + (s.x * sin + s.y * cos) * radius;
      if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(time * 1.7 + s.phase);
      ctx.fillStyle = s.tint;
      ctx.fillRect(x, y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    this.drawEarth(ctx, cam, roll);
  }

  private drawEarth(ctx: CanvasRenderingContext2D, cam: Camera, roll: number): void {
    const a = EARTH_ANGLE - roll;
    const d = Math.min(cam.width, cam.height) * 0.36;
    const x = cam.width / 2 + Math.sin(a) * d;
    const y = cam.height * 0.42 - Math.cos(a) * d;
    const r = Math.max(16, Math.min(cam.width, cam.height) * 0.035);

    const glow = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.7);
    glow.addColorStop(0, "rgba(110,170,255,0.25)");
    glow.addColorStop(1, "rgba(110,170,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    const ocean = ctx.createRadialGradient(x - r * 0.4, y - r * 0.3, r * 0.1, x, y, r);
    ocean.addColorStop(0, "#5f9cf0");
    ocean.addColorStop(0.7, "#2456a8");
    ocean.addColorStop(1, "#102a5c");
    ctx.fillStyle = ocean;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // Continents and clouds.
    ctx.fillStyle = "rgba(96,140,72,0.85)";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.25, y + r * 0.1, r * 0.35, r * 0.5, 0.4, 0, Math.PI * 2);
    ctx.ellipse(x + r * 0.35, y - r * 0.35, r * 0.25, r * 0.18, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Soft cloud bands.
    ctx.fillStyle = "rgba(255,255,255,0.32)";
    for (const [dx, dy, rx, ry, rot] of [
      [-0.45, -0.55, 0.5, 0.12, 0.2],
      [0.15, 0.5, 0.6, 0.1, -0.15],
      [0.5, 0.05, 0.3, 0.09, 0.5],
      [-0.55, 0.35, 0.3, 0.08, -0.4],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(x + dx * r, y + dy * r, rx * r, ry * r, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    // Night side (sunlight from the left).
    const shade = ctx.createLinearGradient(x - r, y, x + r, y);
    shade.addColorStop(SUN_FROM_LEFT ? 0.45 : 0.55, "rgba(0,0,8,0)");
    shade.addColorStop(SUN_FROM_LEFT ? 0.75 : 0.25, "rgba(0,0,8,0.85)");
    ctx.fillStyle = shade;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  /**
   * The surface between the screen edges, filled down past the bottom, with
   * slopes facing the sun drawn brighter.
   */
  drawSurface(ctx: CanvasRenderingContext2D, cam: Camera, terrain: Terrain, centerS: number): void {
    const halfWidth = cam.width * cam.scale * 0.75 + 50;
    const samples = Math.min(1400, Math.max(200, Math.floor(cam.width / 1.5)));
    const step = (halfWidth * 2) / samples;
    const points: Vec[] = [];
    const heights: number[] = [];
    for (let i = 0; i <= samples; i++) {
      const s = centerS - halfWidth + i * step;
      const h = terrain.height(s);
      heights.push(h);
      points.push(cam.toScreen(polar(s / MOON_RADIUS, MOON_RADIUS + h)));
    }
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last) return;

    // Fill: the surface line, then deep below the screen.
    const depth = cam.height * cam.scale * 3;
    const deepEnd = cam.toScreen(polar((centerS + halfWidth) / MOON_RADIUS, MOON_RADIUS - depth));
    const deepStart = cam.toScreen(polar((centerS - halfWidth) / MOON_RADIUS, MOON_RADIUS - depth));
    let top = Infinity;
    for (const p of points) top = Math.min(top, p.y);
    const fill = ctx.createLinearGradient(0, Math.max(0, top), 0, cam.height);
    fill.addColorStop(0, "#8f8c86");
    fill.addColorStop(0.35, "#5d5b57");
    fill.addColorStop(1, "#2b2a28");
    const ground = new Path2D();
    ground.moveTo(first.x, first.y);
    for (const p of points) ground.lineTo(p.x, p.y);
    ground.lineTo(deepEnd.x, deepEnd.y);
    ground.lineTo(deepStart.x, deepStart.y);
    ground.closePath();
    ctx.fillStyle = fill;
    ctx.fill(ground);

    // The plain in front of the flight path, with its craters and darker maria.
    ctx.save();
    ctx.clip(ground);
    this.drawPlain(ctx, cam, terrain, centerS - halfWidth, centerS + halfWidth, Math.max(0, top));
    ctx.restore();

    // Sunlit edge: brighter where the slope faces the sun (left).
    ctx.lineWidth = 2;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const rise = (heights[i]! - heights[i - 1]!) / step; // rising in the flight direction = facing back toward the sun
      const light = Math.max(0, Math.min(1, 0.55 + rise * 2.5));
      const c = Math.round(120 + light * 120);
      ctx.strokeStyle = `rgb(${c},${c - 3},${c - 10})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Boulders when close enough to see them.
    if (cam.scale < 0.6) this.drawBoulders(ctx, cam, terrain, centerS - halfWidth, centerS + halfWidth);
  }

  /**
   * Decoration only: the ground between the flight path (the horizon line) and
   * the viewer, seen at a low angle. Craters sit on a grid of cells in (s, d),
   * where s runs along the path like the terrain and d is the distance toward
   * the viewer; a hash of the cell decides if it has a crater and where. Only
   * the sizes that show at the current zoom are drawn, so the plain stays
   * detailed from orbit down to touchdown.
   */
  private drawPlain(ctx: CanvasRenderingContext2D, cam: Camera, terrain: Terrain, from: number, to: number, top: number): void {
    const below = cam.height - top;
    if (below <= 0) return;
    const craters: PlainCrater[] = [];
    PLAIN_LAYERS.forEach((layer, index) => {
      const cellPx = layer.cell / cam.scale;
      if (cellPx < MIN_CELL_PX || layer.minR / cam.scale > cam.height * 2) return;
      const dMax = (below / VIEW_SQUASH) * cam.scale + layer.maxR;
      const key = terrain.seed * 977 + index * 7919;
      for (let cs = Math.floor((from - layer.maxR) / layer.cell); cs <= Math.floor((to + layer.maxR) / layer.cell); cs++) {
        for (let cd = 0; cd <= Math.floor(dMax / layer.cell); cd++) {
          const cellKey = cs * 92821 + cd;
          if (hash(cellKey, key) > layer.chance) continue;
          const s = (cs + hash(cellKey, key + 1)) * layer.cell;
          const d = (cd + hash(cellKey, key + 2)) * layer.cell;
          const radius = layer.minR + hash(cellKey, key + 3) * (layer.maxR - layer.minR);
          // Keep the landing site and the ground just in front of it clear.
          if (Math.abs(s) < SITE_HALF_WIDTH + radius && d < radius * 4) continue;
          const base = cam.toScreen(polar(s / MOON_RADIUS, MOON_RADIUS + terrain.height(s)));
          const y = base.y + (d * VIEW_SQUASH) / cam.scale;
          const rx = radius / cam.scale;
          // Farther away (near the horizon) the view is flatter.
          const squash = 0.2 + 0.32 * Math.min(1, Math.max(0, (y - top) / below));
          const ry = rx * squash;
          if (base.x + rx * 1.5 < 0 || base.x - rx * 1.5 > cam.width || y + ry * 1.5 < top || y - ry * 1.5 > cam.height) continue;
          craters.push({ x: base.x, y, rx, ry, mare: layer.mare === true, fade: Math.min(1, Math.max(0, (cellPx - MIN_CELL_PX) / MIN_CELL_PX)) * (0.45 + 0.55 * hash(cellKey, key + 5)), tilt: (hash(cellKey, key + 4) - 0.5) * 0.3 });
        }
      }
    });
    // Far ones first, so nearer craters overlap them.
    craters.sort((a, b) => (a.mare === b.mare ? a.y - b.y : a.mare ? -1 : 1));
    for (const c of craters) drawPlainCrater(ctx, c);
  }

  private drawBoulders(ctx: CanvasRenderingContext2D, cam: Camera, terrain: Terrain, from: number, to: number): void {
    const cell = 3;
    for (let c = Math.floor(from / cell); c <= Math.ceil(to / cell); c++) {
      const h = Math.abs(Math.sin(c * 12.9898) * 43758.5453) % 1;
      if (h > 0.18) continue;
      const s = c * cell + h * cell * 5;
      if (Math.abs(s) < SITE_HALF_WIDTH) continue; // the site was picked for being clear
      const size = (0.15 + h * 2.2) / cam.scale;
      if (size < 0.8) continue;
      const p = cam.toScreen(polar(s / MOON_RADIUS, MOON_RADIUS + terrain.height(s)));
      ctx.fillStyle = "#4a4844";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - size * 0.3, size, size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b9b5ad";
      ctx.beginPath();
      ctx.ellipse(p.x - size * 0.3, p.y - size * 0.5, size * 0.45, size * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Blinking beacons at both ends of the landing site, and its name. */
  drawSite(ctx: CanvasRenderingContext2D, cam: Camera, terrain: Terrain, time: number): void {
    const blink = Math.floor(time * 2) % 2 === 0;
    for (const side of [-1, 1]) {
      const s = side * SITE_HALF_WIDTH;
      const base = cam.toScreen(polar(s / MOON_RADIUS, MOON_RADIUS + terrain.siteHeight));
      const tip = cam.toScreen(polar(s / MOON_RADIUS, MOON_RADIUS + terrain.siteHeight + 4));
      const mast = Math.hypot(tip.x - base.x, tip.y - base.y);
      if (mast > 2) {
        ctx.strokeStyle = "#9aa3ad";
        ctx.lineWidth = Math.max(1, mast * 0.06);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
      }
      const r = Math.max(3, mast * 0.18);
      if (blink) {
        const g = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, r * 4);
        g.addColorStop(0, "rgba(255,90,70,0.9)");
        g.addColorStop(1, "rgba(255,90,70,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, r * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = blink ? "#ff5a46" : "#6b2a24";
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const label = cam.toScreen(polar(0, MOON_RADIUS + terrain.siteHeight));
    if (label.x > -50 && label.x < cam.width + 50 && cam.scale < 30) {
      ctx.fillStyle = "rgba(255,140,120,0.85)";
      ctx.font = "600 11px ui-monospace, 'Cascadia Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("LANDING SITE", label.x, label.y + 18);
      ctx.textAlign = "left";
    }
  }
}
