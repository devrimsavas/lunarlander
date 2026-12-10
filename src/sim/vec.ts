/** A 2D vector. The simulation keeps the Moon's centre at (0, 0). */
export interface Vec {
  x: number;
  y: number;
}

export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
export const length = (a: Vec): number => Math.hypot(a.x, a.y);
export const normalize = (a: Vec): Vec => {
  const l = length(a);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};

/**
 * The local frame at a point above the Moon: `up` points away from the
 * centre, `forward` is the direction of the orbit (clockwise around the Moon).
 */
export function localFrame(position: Vec): { up: Vec; forward: Vec } {
  const up = normalize(position);
  return { up, forward: { x: up.y, y: -up.x } };
}

/** Angle of a position around the Moon, measured in the direction of flight (clockwise), rad. */
export function flightAngle(position: Vec): number {
  return -Math.atan2(position.y, position.x);
}

/** Position at an angle (flight direction) and radius. */
export function polar(angle: number, radius: number): Vec {
  return { x: radius * Math.cos(-angle), y: radius * Math.sin(-angle) };
}
