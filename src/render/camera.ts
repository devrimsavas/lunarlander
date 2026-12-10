import { localFrame, sub, dot, type Vec } from "../sim/vec";

/** LM height in metres, used to keep the craft visible when zoomed in. */
const CRAFT_HEIGHT = 7;

/**
 * Follows the lander. The view is turned so that "up" on screen is away
 * from the Moon's centre at the lander, and zooms with the altitude so the
 * ground stays in view.
 */
export class Camera {
  /** Screen size in CSS pixels. */
  width = 800;
  height = 600;
  /** Metres per pixel. */
  scale = 50;
  private center: Vec = { x: 0, y: 0 };
  private up: Vec = { x: 0, y: 1 };
  private forward: Vec = { x: 1, y: 0 };

  /** Zoom out far enough for the ground, but not so far in that the LM fills the screen. */
  targetScale(altitude: number): number {
    const fit = (Math.max(altitude, 0) * 2.6) / this.height;
    const closest = CRAFT_HEIGHT / (0.13 * this.height);
    return Math.max(fit, closest);
  }

  /**
   * Move toward the lander. `smooth` is 0..1 per frame; 1 jumps there.
   */
  follow(position: Vec, altitude: number, smooth: number): void {
    const target = this.targetScale(altitude);
    // Zoom in log space so big changes feel even.
    this.scale = Math.exp(Math.log(this.scale) + (Math.log(target) - Math.log(this.scale)) * smooth);
    const frame = localFrame(position);
    this.up = frame.up;
    this.forward = frame.forward;
    // Look a little below the lander so the ground shows near the bottom.
    const drop = Math.min(Math.max(altitude, 0) * 0.4, this.height * this.scale * 0.32);
    this.center = { x: position.x - this.up.x * drop, y: position.y - this.up.y * drop };
  }

  /** World position to screen pixels. */
  toScreen(p: Vec): Vec {
    const d = sub(p, this.center);
    return {
      x: this.width / 2 + dot(d, this.forward) / this.scale,
      y: this.height / 2 - dot(d, this.up) / this.scale,
    };
  }

  /** How far the view is turned (the flight angle around the Moon), rad. */
  roll(position: Vec): number {
    return -Math.atan2(position.y, position.x);
  }
}
