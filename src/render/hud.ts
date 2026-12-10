import { LM } from "../sim/constants";
import type { GuidanceCommand } from "../sim/guidance";
import type { Mission } from "../sim/mission";
import type { Prediction } from "../sim/predict";
import { MOON_RADIUS } from "../sim/constants";
import { polar } from "../sim/vec";
import * as U from "../ui/units";
import type { Units } from "../ui/units";
import type { Camera } from "./camera";

const FONT = "ui-monospace, 'Cascadia Mono', 'SF Mono', Consolas, monospace";
const PANEL_BG = "rgba(8,12,22,0.62)";
const PANEL_EDGE = "rgba(130,180,255,0.22)";
const LABEL = "#8fa3bf";
const VALUE = "#e8eef7";
const ACCENT = "#7cc4ff";
const WARN = "#ffb347";
const DANGER = "#ff6b5a";
const GUIDE = "#55e0c6";

export interface HudInput {
  mission: Mission;
  units: Units;
  guidance: GuidanceCommand | null;
  prediction: Prediction | null;
  messages: { text: string; color: string }[];
  demo: boolean;
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = PANEL_BG;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, value: number, color: string, marker?: number, markerColor?: string): void {
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x, y, w, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, value)), 6);
  if (marker !== undefined) {
    ctx.fillStyle = markerColor ?? "#fff";
    ctx.fillRect(x + w * Math.max(0, Math.min(1, marker)) - 1, y - 3, 2, 12);
  }
}

/** Dotted path ahead and the predicted touchdown point. */
export function drawPrediction(ctx: CanvasRenderingContext2D, cam: Camera, prediction: Prediction): void {
  ctx.fillStyle = "rgba(124,196,255,0.6)";
  for (const p of prediction.path) {
    const s = cam.toScreen(p);
    ctx.fillRect(s.x - 1, s.y - 1, 2, 2);
  }
  if (prediction.impact) {
    const s = cam.toScreen(prediction.impact);
    ctx.strokeStyle = WARN;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(s.x - 6, s.y - 6);
    ctx.lineTo(s.x + 6, s.y + 6);
    ctx.moveTo(s.x + 6, s.y - 6);
    ctx.lineTo(s.x - 6, s.y + 6);
    ctx.stroke();
  }
}

/** Everything drawn over the scene: readouts, the 10-second log, messages and the site marker. */
export function drawHud(ctx: CanvasRenderingContext2D, cam: Camera, input: HudInput): void {
  const { mission: m, units } = input;
  const s = m.lander;
  const small = cam.width < 720;

  // ---------------------------------------------------------- telemetry
  const x = 14;
  const y = 14;
  const w = small ? 214 : 250;
  const rowH = 21;
  const rows = 9;
  /** Fuel (4) and throttle (5) carry a bar under them, so the rows after them move down. */
  const BAR_GAP = 10;
  const rowY = (i: number) => y + 22 + i * rowH + (i > 4 ? BAR_GAP : 0) + (i > 5 ? BAR_GAP : 0);
  const panelH = rows * rowH + 26 + 2 * BAR_GAP;
  panel(ctx, x, y, w, panelH);
  ctx.font = `600 12px ${FONT}`;
  const line = (i: number, label: string, value: string, color = VALUE) => {
    const yy = rowY(i);
    ctx.fillStyle = LABEL;
    ctx.fillText(label, x + 12, yy);
    ctx.fillStyle = color;
    ctx.textAlign = "right";
    ctx.fillText(value, x + w - 12, yy);
    ctx.textAlign = "left";
  };

  const alt = Math.max(0, m.altitude);
  const vs = m.verticalSpeed;
  const hs = m.horizontalSpeed;
  const descendingFast = vs < -Math.max(3, alt / 6) && alt < 2_000;
  line(0, "ALTITUDE", U.altitude(alt, units));
  line(1, "VERT SPEED", Math.abs(vs) < 0.05 ? U.speed(0, units) : `${vs < 0 ? "▼" : "▲"} ${U.speed(Math.abs(vs), units)}`, descendingFast ? DANGER : VALUE);
  line(2, "HORIZ SPEED", U.speed(Math.abs(hs) < 0.05 ? 0 : hs, units));
  line(3, "TO SITE", `${m.surfaceDistance > 0 ? "PAST " : ""}${U.distance(m.surfaceDistance, units)}`);

  const fuelShare = s.fuel / m.startFuel;
  line(4, "FUEL", U.fuel(s.fuel, units), fuelShare < 0.1 ? (fuelShare < 0.03 ? DANGER : WARN) : VALUE);
  bar(ctx, x + 12, rowY(4) + 6, w - 24, fuelShare, fuelShare < 0.1 ? WARN : ACCENT);

  line(5, "THROTTLE", s.throttle > 0 ? `${Math.round(s.throttle * 100)}%` : "OFF");
  bar(ctx, x + 12, rowY(5) + 6, w - 24, s.throttle, "#ffd27a", input.guidance?.throttle, GUIDE);
  // Minimum throttle notch.
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(x + 12 + (w - 24) * LM.minThrottle, rowY(5) + 6, 1, 6);
  // The 60-100% range the engine cannot use.
  const gapX = x + 12 + (w - 24) * LM.maxPartThrottle;
  const gapW = (w - 24) * (1 - LM.maxPartThrottle);
  ctx.save();
  ctx.beginPath();
  ctx.rect(gapX, rowY(5) + 6, gapW, 6);
  ctx.clip();
  ctx.strokeStyle = s.throttle >= 1 ? "rgba(120,60,0,0.45)" : "rgba(255,107,90,0.6)";
  ctx.lineWidth = 1.5;
  for (let i = -8; i < gapW; i += 5) {
    ctx.beginPath();
    ctx.moveTo(gapX + i, rowY(5) + 12);
    ctx.lineTo(gapX + i + 6, rowY(5) + 6);
    ctx.stroke();
  }
  ctx.restore();

  const pitchDeg = (s.pitch * 180) / Math.PI;
  line(6, "PITCH", `${pitchDeg > 0 ? "+" : ""}${pitchDeg.toFixed(0)}°`);
  line(7, "TIME", `${U.clock(s.time)}`);
  const warpColor = m.timeWarp > 1 ? WARN : VALUE;
  line(8, "TIME WARP", `${m.timeWarp}x  (max ${m.maxWarp}x)`, warpColor);

  // --------------------------------------------------------- attitude
  drawAttitude(ctx, x + w / 2, y + panelH + 64, 48, s.pitch, input.guidance?.pitch ?? null);
  if (input.guidance) {
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = GUIDE;
    ctx.textAlign = "center";
    ctx.fillText(input.demo ? `AUTOPILOT  ${input.guidance.program}` : `GUIDANCE  ${input.guidance.program}`, x + w / 2, y + panelH + 158);
    ctx.textAlign = "left";
  }

  // ---------------------------------------------------- mission computer log
  if (!small) drawLog(ctx, cam, m, units);

  // ------------------------------------------------------ site off screen
  drawSiteArrow(ctx, cam, m, units);

  // ------------------------------------------------------------- messages
  ctx.textAlign = "center";
  input.messages.forEach((msg, i) => {
    ctx.font = `700 ${small ? 13 : 15}px ${FONT}`;
    const yy = 34 + i * 26 + (small ? panelH + 200 : 0);
    const wText = ctx.measureText(msg.text).width + 28;
    ctx.fillStyle = "rgba(6,9,16,0.7)";
    ctx.beginPath();
    ctx.roundRect(cam.width / 2 - wText / 2, yy - 17, wText, 25, 6);
    ctx.fill();
    ctx.fillStyle = msg.color;
    ctx.fillText(msg.text, cam.width / 2, yy);
  });
  ctx.textAlign = "left";
}

function drawAttitude(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, pitch: number, target: number | null): void {
  ctx.fillStyle = PANEL_BG;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Horizon line and ticks every 30 degrees.
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.stroke();
  for (let a = -180; a < 180; a += 30) {
    const t = (a * Math.PI) / 180;
    const inner = a % 90 === 0 ? r - 9 : r - 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(t) * inner, cy - Math.cos(t) * inner);
    ctx.lineTo(cx + Math.sin(t) * r, cy - Math.cos(t) * r);
    ctx.stroke();
  }
  const needle = (angle: number, color: string, dashed: boolean, len: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash(dashed ? [4, 3] : []);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(angle) * len, cy - Math.cos(angle) * len);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (target !== null) needle(target, GUIDE, true, r - 2);
  needle(pitch, "#ffd27a", false, r - 6);
  ctx.fillStyle = "#ffd27a";
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 10px ${FONT}`;
  ctx.fillStyle = LABEL;
  ctx.textAlign = "center";
  ctx.fillText("THRUST", cx, cy + r + 24);
  ctx.textAlign = "left";
}

function drawLog(ctx: CanvasRenderingContext2D, cam: Camera, m: Mission, units: Units): void {
  const rows = m.log.slice(-12);
  const cols = [44, 84, 58, 76, 70];
  const w = cols.reduce((a, b) => a + b, 0) + 24;
  const x = cam.width - w - 14;
  const y = 14;
  const h = 46 + rows.length * 17;
  panel(ctx, x, y, w, h);
  ctx.font = `700 11px ${FONT}`;
  ctx.fillStyle = ACCENT;
  ctx.fillText("MISSION COMPUTER", x + 12, y + 18);
  const drawRow = (cells: string[], yy: number, color: string) => {
    let xx = x + 12;
    cells.forEach((cell, i) => {
      ctx.fillStyle = color;
      ctx.textAlign = "right";
      ctx.fillText(cell, xx + (cols[i] ?? 60) - 6, yy);
      xx += cols[i] ?? 60;
    });
    ctx.textAlign = "left";
  };
  ctx.font = `600 10px ${FONT}`;
  drawRow(U.logHeader(units), y + 36, LABEL);
  ctx.font = `500 11px ${FONT}`;
  rows.forEach((row, i) => drawRow(U.logRow(row, units), y + 54 + i * 17, i === rows.length - 1 ? VALUE : "#aab6c8"));
}

function drawSiteArrow(ctx: CanvasRenderingContext2D, cam: Camera, m: Mission, units: Units): void {
  const site = cam.toScreen(polar(0, MOON_RADIUS + m.terrain.siteHeight));
  const margin = 40;
  if (site.x >= margin && site.x <= cam.width - margin && site.y >= margin && site.y <= cam.height - margin) return;
  const cx = cam.width / 2;
  const cy = cam.height / 2;
  const angle = Math.atan2(site.y - cy, site.x - cx);
  // Put the arrow where the line to the site leaves the screen.
  const tx = Math.cos(angle) !== 0 ? (cam.width / 2 - margin) / Math.abs(Math.cos(angle)) : Infinity;
  const ty = Math.sin(angle) !== 0 ? (cam.height / 2 - margin) / Math.abs(Math.sin(angle)) : Infinity;
  const d = Math.min(tx, ty);
  const ax = cx + Math.cos(angle) * d;
  const ay = cy + Math.sin(angle) * d;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = "#ff8a74";
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-6, -8);
  ctx.lineTo(-6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = "#ff8a74";
  ctx.textAlign = ax > cam.width / 2 ? "right" : "left";
  ctx.fillText(`SITE ${U.distance(m.surfaceDistance, units)}`, ax + (ax > cam.width / 2 ? -18 : 18), ay + 4);
  ctx.textAlign = "left";
}
