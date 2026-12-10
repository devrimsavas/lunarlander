import type { Camera } from "./camera";
import { add, scale, type Vec } from "../sim/vec";

interface Particle {
  /** World position, m. */
  p: Vec;
  /** World velocity, m/s. */
  v: Vec;
  life: number;
  maxLife: number;
  size: number; // m
  color: [number, number, number];
  /** Gravity direction (unit, world) and strength. */
  g: Vec;
}

/** Dust kicked up by the engine, and the debris of a crash. */
export class Particles {
  private list: Particle[] = [];

  update(dt: number): void {
    for (const q of this.list) {
      q.v = add(q.v, scale(q.g, dt));
      q.p = add(q.p, scale(q.v, dt));
      q.life -= dt;
    }
    this.list = this.list.filter((q) => q.life > 0);
  }

  clear(): void {
    this.list = [];
  }

  /**
   * Dust where the exhaust hits the ground. `up` and `forward` are the
   * local frame at that point.
   */
  dust(at: Vec, up: Vec, forward: Vec, strength: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      const speed = (6 + Math.random() * 22) * strength;
      this.list.push({
        p: add(at, scale(forward, (Math.random() - 0.5) * 3)),
        v: add(scale(forward, dir * speed), scale(up, Math.random() * 2.5)),
        life: 0.8 + Math.random() * 1.2,
        maxLife: 2,
        size: 0.25 + Math.random() * 0.6,
        color: [150, 142, 128],
        g: scale(up, -1.62),
      });
    }
  }

  /** Fire and debris of a crash. */
  explosion(at: Vec, up: Vec, sizeMeters: number): void {
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI;
      const speed = (5 + Math.random() * 35) * sizeMeters * 0.1;
      const forward = { x: up.y, y: -up.x };
      const hot = Math.random() < 0.6;
      this.list.push({
        p: { ...at },
        v: add(scale(forward, Math.cos(a) * speed), scale(up, Math.sin(a) * speed)),
        life: 0.6 + Math.random() * (hot ? 1.2 : 3),
        maxLife: hot ? 1.8 : 3.6,
        size: (hot ? 0.6 : 0.3) * sizeMeters * 0.1 + Math.random() * 0.4,
        color: hot ? [255, 150 + Math.floor(Math.random() * 90), 60] : [200, 196, 188],
        g: scale(up, -1.62),
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D, cam: Camera): void {
    for (const q of this.list) {
      const s = cam.toScreen(q.p);
      const r = Math.max(0.8, q.size / cam.scale);
      const alpha = Math.max(0, Math.min(1, q.life / q.maxLife));
      ctx.fillStyle = `rgba(${q.color[0]},${q.color[1]},${q.color[2]},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
