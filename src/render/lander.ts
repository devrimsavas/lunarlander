import type { Vec } from "../sim/vec";

/** Smallest size the LM is drawn at, in pixels of height (so it stays visible from far away). */
const MIN_HEIGHT_PX = 26;
/** LM height in metres (foot pads to docking port). */
const HEIGHT_M = 6.6;

type Point = [number, number];

/**
 * Draw the Apollo lunar module. Coordinates are metres with the origin at
 * the foot pads, y up. `tilt` is the pitch (rad, clockwise on screen).
 */
export function drawLander(
  ctx: CanvasRenderingContext2D,
  at: Vec,
  metersPerPixel: number,
  tilt: number,
  throttle: number,
  time: number,
  landed: boolean,
): void {
  const pxPerM = Math.max(1 / metersPerPixel, MIN_HEIGHT_PX / HEIGHT_M);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(tilt);
  ctx.scale(pxPerM, -pxPerM); // metres, y up
  const line = 1 / pxPerM;

  if (throttle > 0) drawFlame(ctx, throttle, time);

  // Landing legs: main struts and braces.
  ctx.strokeStyle = "#c7c9cc";
  ctx.lineWidth = line * 2.2;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    segment(ctx, [side * 1.9, 1.55], [side * 4.1, 0.3]);
    segment(ctx, [side * 2.0, 2.7], [side * 3.6, 1.05]);
    segment(ctx, [side * 1.2, 1.3], [side * 3.55, 0.95]);
    // Second pair, seen from the side, shorter.
    ctx.strokeStyle = "#8f9296";
    segment(ctx, [side * 0.9, 1.5], [side * 2.2, 0.35]);
    ctx.strokeStyle = "#c7c9cc";
  }
  // Foot pads.
  ctx.fillStyle = "#b7b9bc";
  for (const x of [-4.1, 4.1, -2.2, 2.2]) {
    ctx.beginPath();
    ctx.ellipse(x, 0.13, Math.abs(x) > 3 ? 0.55 : 0.4, 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Descent engine bell.
  ctx.fillStyle = "#3c3f44";
  polygon(ctx, [[-0.5, 1.35], [0.5, 1.35], [0.8, 0.75], [-0.8, 0.75]]);
  ctx.strokeStyle = "#6a6e74";
  ctx.lineWidth = line;
  segment(ctx, [-0.8, 0.75], [0.8, 0.75]);

  // Descent stage, wrapped in gold foil.
  const foil = ctx.createLinearGradient(-2.2, 0, 2.2, 0);
  foil.addColorStop(0, "#f2cf6a");
  foil.addColorStop(0.35, "#d1a03a");
  foil.addColorStop(0.7, "#9c7224");
  foil.addColorStop(1, "#c8963a");
  ctx.fillStyle = foil;
  polygon(ctx, [[-1.6, 1.3], [1.6, 1.3], [2.15, 1.75], [2.15, 2.65], [1.6, 3.05], [-1.6, 3.05], [-2.15, 2.65], [-2.15, 1.75]]);
  ctx.strokeStyle = "rgba(90,60,10,0.55)";
  ctx.lineWidth = line;
  for (const x of [-1.1, -0.2, 0.7, 1.5]) segment(ctx, [x, 1.35], [x + 0.15, 3.0]);
  segment(ctx, [-2.1, 2.2], [2.1, 2.15]);

  // Ascent stage.
  const hull = ctx.createLinearGradient(-2, 0, 2, 0);
  hull.addColorStop(0, "#f0f2f4");
  hull.addColorStop(0.6, "#b9bec4");
  hull.addColorStop(1, "#7f858c");
  ctx.fillStyle = hull;
  polygon(ctx, [[-1.9, 3.05], [-2.15, 3.6], [-2.0, 4.9], [-1.25, 5.6], [0.6, 5.8], [1.6, 5.3], [2.0, 4.4], [1.9, 3.05]]);
  ctx.strokeStyle = "#6c7279";
  ctx.lineWidth = line;
  segment(ctx, [-2.05, 4.1], [1.95, 4.0]);
  // Window.
  ctx.fillStyle = "#1a1f2a";
  polygon(ctx, [[-1.45, 4.55], [-0.45, 5.25], [-0.45, 4.45]]);
  ctx.fillStyle = "rgba(120,160,220,0.35)";
  polygon(ctx, [[-1.25, 4.6], [-0.6, 5.05], [-0.6, 4.6]]);
  // Docking port and antennas.
  ctx.fillStyle = "#9aa0a7";
  polygon(ctx, [[-0.45, 5.75], [0.45, 5.78], [0.45, 6.3], [-0.45, 6.3]]);
  ctx.strokeStyle = "#cfd3d8";
  ctx.lineWidth = line * 1.5;
  segment(ctx, [1.0, 5.55], [1.7, 6.5]);
  ctx.fillStyle = "#e6e8ea";
  ctx.beginPath();
  ctx.ellipse(1.75, 6.55, 0.45, 0.18, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // Thruster quads.
  ctx.fillStyle = "#5e646b";
  for (const side of [-1, 1]) {
    polygon(ctx, [[side * 2.05, 4.45], [side * 2.55, 4.45], [side * 2.55, 4.75], [side * 2.05, 4.75]]);
  }

  if (landed) {
    // Contact light: a small glow on the hull.
    ctx.fillStyle = "rgba(120,200,255,0.9)";
    ctx.beginPath();
    ctx.arc(-0.9, 3.8, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFlame(ctx: CanvasRenderingContext2D, throttle: number, time: number): void {
  const flicker = 0.85 + 0.3 * Math.sin(time * 61) * Math.sin(time * 23);
  const length = (3 + 9 * throttle) * flicker;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(0, 0.75, 0, 0.75 - length);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.15, "rgba(170,205,255,0.8)");
  g.addColorStop(0.55, "rgba(255,170,90,0.35)");
  g.addColorStop(1, "rgba(255,120,60,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-0.75, 0.75);
  ctx.quadraticCurveTo(-1.6 - throttle, 0.75 - length * 0.5, 0, 0.75 - length);
  ctx.quadraticCurveTo(1.6 + throttle, 0.75 - length * 0.5, 0.75, 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function segment(ctx: CanvasRenderingContext2D, a: Point, b: Point): void {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, points: Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}
