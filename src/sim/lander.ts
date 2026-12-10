import { LM, MAX_FLOW, MOON_GM } from "./constants";
import { add, length, localFrame, scale, type Vec } from "./vec";

/** The state of the lunar module. */
export interface LanderState {
  /** Position relative to the Moon's centre, m. */
  position: Vec;
  /** Velocity, m/s. */
  velocity: Vec;
  /** Total mass including fuel, kg. */
  mass: number;
  /** Fuel left, kg. */
  fuel: number;
  /**
   * Attitude: angle of the engine's thrust direction from local vertical,
   * rad. 0 = thrust straight up; positive = tilted toward the flight
   * direction; -pi/2 = thrust backwards (braking).
   */
  pitch: number;
  /** Engine setting, 0 (off) or LM.minThrottle..1. */
  throttle: number;
  /** Mission elapsed time, s. */
  time: number;
}

/**
 * Keep a throttle request inside what the engine can do: off, 10-60%, or full.
 * A request inside the 60-100% gap goes to the nearer edge.
 */
export function clampThrottle(value: number): number {
  if (!(value > 0)) return 0;
  if (value < LM.minThrottle) return LM.minThrottle;
  if (value >= 1) return 1;
  if (value > LM.maxPartThrottle) return value - LM.maxPartThrottle < 1 - value ? LM.maxPartThrottle : 1;
  return value;
}

/**
 * Move the throttle by delta, the way a held key does: from off it starts at the
 * minimum, below the minimum it shuts off, and it jumps across the 60-100% gap.
 */
export function stepThrottle(current: number, delta: number): number {
  if (delta > 0) {
    if (current === 0) return LM.minThrottle;
    if (current >= LM.maxPartThrottle - 1e-9) return 1;
    return Math.min(LM.maxPartThrottle, current + delta);
  }
  if (delta < 0) {
    if (current >= 1) return LM.maxPartThrottle;
    const next = current + delta;
    return next < LM.minThrottle - 1e-9 ? 0 : next;
  }
  return current;
}

/** Wrap an angle to -pi..pi. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Direction of thrust in world coordinates for a position and pitch. */
export function thrustDirection(position: Vec, pitch: number): Vec {
  const { up, forward } = localFrame(position);
  return add(scale(up, Math.cos(pitch)), scale(forward, Math.sin(pitch)));
}

function gravity(position: Vec): Vec {
  const r = length(position);
  return scale(position, -MOON_GM / (r * r * r));
}

/**
 * Advance the lander by dt seconds. `rotate` is the attitude command
 * (-1, 0 or 1 for left, hold, right). Uses velocity Verlet for gravity, so
 * long coasts keep their orbit. Fuel runs out exactly, mid-step if needed.
 */
export function stepLander(s: LanderState, dt: number, rotate = 0): void {
  s.pitch = wrapAngle(s.pitch + rotate * LM.rotationRate * dt);

  let burn = s.throttle > 0 && s.fuel > 0 ? s.throttle : 0;
  let thrustTime = dt;
  if (burn > 0) {
    const needed = burn * MAX_FLOW * dt;
    if (needed > s.fuel) thrustTime = s.fuel / (burn * MAX_FLOW);
  }

  // Thrust acceleration (constant over the step, applied for thrustTime).
  let thrustAcc: Vec = { x: 0, y: 0 };
  if (burn > 0) {
    const used = burn * MAX_FLOW * thrustTime;
    const meanMass = s.mass - used / 2;
    const dir = thrustDirection(s.position, s.pitch);
    thrustAcc = scale(dir, ((burn * LM.maxThrust) / meanMass) * (thrustTime / dt));
    s.mass -= used;
    s.fuel = Math.max(0, s.fuel - used);
    if (s.fuel <= 1e-9) {
      s.fuel = 0;
      burn = 0;
      s.throttle = 0;
    }
  }

  const a0 = add(gravity(s.position), thrustAcc);
  s.position = add(s.position, add(scale(s.velocity, dt), scale(a0, 0.5 * dt * dt)));
  const a1 = add(gravity(s.position), thrustAcc);
  s.velocity = add(s.velocity, scale(add(a0, a1), 0.5 * dt));
  s.time += dt;
}

/** Specific orbital energy, J/kg (constant when the engine is off). */
export function orbitalEnergy(s: LanderState): number {
  const v = length(s.velocity);
  return (v * v) / 2 - MOON_GM / length(s.position);
}
