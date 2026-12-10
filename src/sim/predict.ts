import { MOON_RADIUS } from "./constants";
import { stepLander, type LanderState } from "./lander";
import type { Terrain } from "./terrain";
import { flightAngle, length, type Vec } from "./vec";

export interface Prediction {
  /** Positions every `interval` seconds. */
  path: Vec[];
  /** Where it reaches the ground, if it does within the time looked ahead. */
  impact: Vec | null;
  /** Seconds until that. */
  impactTime: number | null;
}

/**
 * Where the LM goes if the engine and attitude stay as they are now, up to
 * `horizon` seconds ahead. Uses a copy of the state; the real one is not touched.
 */
export function predict(state: LanderState, terrain: Terrain, horizon: number, interval = 1, dt = 0.2): Prediction {
  const s: LanderState = { ...state, position: { ...state.position }, velocity: { ...state.velocity } };
  const path: Vec[] = [{ ...s.position }];
  let next = interval;
  for (let t = 0; t < horizon; t += dt) {
    stepLander(s, dt);
    const surface = MOON_RADIUS + terrain.height(flightAngle(s.position) * MOON_RADIUS);
    if (length(s.position) <= surface) return { path, impact: { ...s.position }, impactTime: t };
    if (t >= next) {
      path.push({ ...s.position });
      next += interval;
    }
  }
  return { path, impact: null, impactTime: null };
}
