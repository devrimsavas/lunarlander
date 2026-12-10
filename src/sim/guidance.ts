import { clampThrottle } from "./lander";
import { LM, MOON_GM } from "./constants";
import type { Mission } from "./mission";
import { length } from "./vec";

/** What the guidance computer recommends: engine setting and attitude. */
export interface GuidanceCommand {
  throttle: number;
  pitch: number;
  /** Which part of the descent the computer is flying (named after the Apollo programs). */
  program: "P63 BRAKING" | "P64 APPROACH" | "P66 LANDING";
}

interface Target {
  /** Distance along the surface relative to the site, m. */
  x: number;
  /** Altitude above the ground, m. */
  z: number;
  vx: number;
  vz: number;
}

/** Aim points of each phase, roughly like Apollo's high gate and low gate. */
const HIGH_GATE: Target = { x: -2_400, z: 1_600, vx: 45, vz: -18 };
const LOW_GATE: Target = { x: 0, z: 25, vx: 0, vz: -1.2 };

/**
 * Descent guidance in the spirit of Apollo's: for each phase, fly toward a
 * target position and velocity at a time-to-go, with the acceleration that
 * changes linearly over the remaining time. Distances are along the curved
 * surface; gravity is reduced by the centrifugal effect of horizontal speed.
 *
 * Used for the flight director cue (cadet mode), the demo, and tests.
 */
export class Guidance {
  private program: GuidanceCommand["program"] = "P63 BRAKING";
  private ignited = false;

  constructor(private readonly mission: Mission) {}

  command(): GuidanceCommand {
    const m = this.mission;
    const s = m.lander;
    const x = m.surfaceDistance;
    const z = m.altitude;
    const vx = m.horizontalSpeed;
    const vz = m.verticalSpeed;
    const r = length(s.position);
    const gEff = MOON_GM / (r * r) - (vx * vx) / r;
    const maxAcc = LM.maxThrust / s.mass;

    if (this.program === "P63 BRAKING" && x > HIGH_GATE.x - 300) this.program = "P64 APPROACH";
    if (this.program === "P64 APPROACH" && Math.abs(x) < 30 && z < 60) this.program = "P66 LANDING";

    let ax: number;
    let az: number;
    if (this.program === "P63 BRAKING") {
      // Braking: the horizontal deceleration that stops at the high gate,
      // and a vertical rate that reaches the gate's altitude at the same time.
      const dx = HIGH_GATE.x - x;
      const need = dx > 1 ? (vx * vx - HIGH_GATE.vx * HIGH_GATE.vx) / (2 * dx) : maxAcc;
      // Ignite (PDI) a little late, when the plan asks for 106% of the engine. As on
      // Apollo, full thrust then falls just short; the module gets lighter, catches up
      // with the plan, and the throttle comes down to 60% some six minutes in.
      if (!this.ignited && need < 1.06 * maxAcc) return { throttle: 0, pitch: -Math.PI / 2, program: this.program };
      this.ignited = true;
      const tGo = Math.max(5, (2 * dx) / Math.max(1, vx + HIGH_GATE.vx));
      const vzWanted = (HIGH_GATE.z - z) / tGo;
      ax = -need;
      az = (vzWanted - vz) / 8;
    } else if (this.program === "P66 LANDING") {
      // Hover down: kill sideways drift, descend at a rate that shrinks near the ground.
      ax = -0.6 * vx - 0.05 * x;
      const targetVz = -Math.max(0.4, Math.min(3, z / 8));
      az = 1.5 * (targetVz - vz);
    } else {
      const t = this.timeToGo(LOW_GATE, x, z, vx, vz, gEff, maxAcc * 0.6);
      ax = accel(LOW_GATE.x - x, vx, LOW_GATE.vx, t);
      az = accel(LOW_GATE.z - z, vz, LOW_GATE.vz, t);
    }

    let tx = ax;
    let tz = az + gEff;
    // Out of engine: keep the vertical part and give up some braking.
    if (Math.hypot(tx, tz) > maxAcc) {
      tz = Math.max(-maxAcc, Math.min(maxAcc, tz));
      tx = Math.sign(tx) * Math.sqrt(Math.max(0, maxAcc * maxAcc - tz * tz));
    }
    const needed = Math.hypot(tx, tz) / maxAcc;
    let throttle = needed < LM.minThrottle * 0.5 ? 0 : Math.min(1, Math.max(LM.minThrottle, needed));
    // The engine has no 60-100% range. Like Apollo's P63, brake at full thrust
    // until the demand falls into the throttleable range; elsewhere take the nearer edge.
    if (throttle > LM.maxPartThrottle && throttle < 1) {
      throttle = this.program === "P66 LANDING" ? clampThrottle(throttle) : 1;
    }
    return { throttle, pitch: Math.atan2(tx, tz), program: this.program };
  }

  /** Time-to-go whose commanded thrust is about `budget` (m/s^2), found by bisection. */
  private timeToGo(target: Target, x: number, z: number, vx: number, vz: number, gEff: number, budget: number): number {
    const need = (t: number) => Math.hypot(accel(target.x - x, vx, target.vx, t), accel(target.z - z, vz, target.vz, t) + gEff);
    let lo = 2;
    let hi = 2_000;
    if (need(hi) > budget) return hi;
    if (need(lo) < budget) return lo;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (need(mid) > budget) lo = mid;
      else hi = mid;
    }
    return hi;
  }
}

/**
 * Starting acceleration that brings position error `dr` and velocity v to
 * the target velocity vT in t seconds, with acceleration changing linearly
 * (a = 6 dr / t^2 - 2 (2v + vT) / t).
 */
export function accel(dr: number, v: number, vT: number, t: number): number {
  return (6 * dr) / (t * t) - (2 * (2 * v + vT)) / t;
}
