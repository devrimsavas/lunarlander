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
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.lineTo(deepEnd.x, deepEnd.y);
    ctx.lineTo(deepStart.x, deepStart.y);
    ctx.closePath();
    ctx.fill();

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
