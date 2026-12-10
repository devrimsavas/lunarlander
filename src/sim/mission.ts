import { DESCENT, DT, LM, MOON_GM, MOON_RADIUS } from "./constants";
import { clampThrottle, stepLander, type LanderState } from "./lander";
import { judgeLanding, lostInSpace, type Outcome } from "./outcome";
import { Terrain } from "./terrain";
import { dot, flightAngle, length, localFrame, polar, scale } from "./vec";

export type Difficulty = "apollo" | "cadet";

export const DIFFICULTY = {
  /** Real fuel load. */
  apollo: { fuelFactor: 1, guidance: false },
  /** 40% more fuel and the flight director cue. */
  cadet: { fuelFactor: 1.4, guidance: true },
} as const;

export type Phase = "flying" | "landed" | "crashed" | "lost";

export type MissionEvent =
  | { type: "fuelLow" }
  | { type: "fuelOut"; time: number }
  | { type: "engineMinimum" }
  | { type: "warpLimited"; warp: number }
  | { type: "contact"; outcome: Outcome };

/** One line of the mission computer printout, every 10 seconds like LUNAR. */
export interface LogRow {
  time: number;
  altitude: number;
  speed: number;
  fuel: number;
  flow: number;
}

/** Time warp steps offered to the player. */
export const WARP_STEPS = [1, 2, 5, 10, 25, 50] as const;

/** Highest warp allowed at an altitude above the ground. */
export function maxWarpAt(altitude: number): number {
  if (altitude > 5_000) return 50;
  if (altitude > 2_000) return 25;
  if (altitude > 800) return 10;
  if (altitude > 250) return 5;
  if (altitude > 60) return 2;
  return 1;
}

/** Above this height and still climbing, the LM is lost. */
const LOST_ALTITUDE = 250_000;

/**
 * One landing attempt: the lander, the surface, and the rules around them
 * (fuel warnings, contact, time warp limits, the 10-second log).
 */
export class Mission {
  readonly terrain: Terrain;
  readonly lander: LanderState;
  readonly startFuel: number;
  phase: Phase = "flying";
  outcome: Outcome | null = null;
  readonly log: LogRow[] = [];
  /** Attitude command held by the player: -1, 0 or 1. */
  rotate = 0;
  private warp = 1;
  private events: MissionEvent[] = [];
  private fuelLowSent = false;
  private nextLog = 0;
  private accumulator = 0;

  constructor(
    readonly difficulty: Difficulty = "apollo",
    seed = 1969,
  ) {
    this.terrain = new Terrain(seed);
    this.startFuel = LM.fuel * DIFFICULTY[difficulty].fuelFactor;
    const dryMass = LM.startMass - LM.fuel;

    // Perilune of a 15 x 110 km orbit, the given distance before the site.
    const rp = MOON_RADIUS + DESCENT.periluneAltitude;
    const ra = MOON_RADIUS + DESCENT.apoluneAltitude;
    const a = (rp + ra) / 2;
    const speed = Math.sqrt(MOON_GM * (2 / rp - 1 / a));
    const position = polar(-DESCENT.rangeToSite / MOON_RADIUS, rp);
    const { forward } = localFrame(position);
    this.lander = {
      position,
      velocity: scale(forward, speed),
      mass: dryMass + this.startFuel,
      fuel: this.startFuel,
      pitch: -Math.PI / 2, // thrust backwards, ready to brake
      throttle: 0,
      time: 0,
    };
    this.writeLog();
  }

  // ---------------------------------------------------------- readouts

  /** Distance along the surface from the landing site, m (negative = before it). */
  get surfaceDistance(): number {
    return flightAngle(this.lander.position) * MOON_RADIUS;
  }

  /** Height above the ground below the LM, m. */
  get altitude(): number {
    return length(this.lander.position) - MOON_RADIUS - this.terrain.height(this.surfaceDistance);
  }

  get verticalSpeed(): number {
    return dot(this.lander.velocity, localFrame(this.lander.position).up);
  }

  get horizontalSpeed(): number {
    return dot(this.lander.velocity, localFrame(this.lander.position).forward);
  }

  get speed(): number {
    return length(this.lander.velocity);
  }

  /** Fuel flow at the current throttle, kg/s. */
  get flow(): number {
    return this.lander.fuel > 0 ? (this.lander.throttle * LM.maxThrust) / LM.exhaustVelocity : 0;
  }

  get timeWarp(): number {
    return this.warp;
  }

  get maxWarp(): number {
    return maxWarpAt(this.altitude);
  }

  get flying(): boolean {
    return this.phase === "flying";
  }

  // ----------------------------------------------------------- controls

  /** Set the engine. Values between 0 and the minimum snap to the minimum (the engine cannot run lower). */
  setThrottle(value: number): void {
    if (!this.flying) return;
    if (this.lander.fuel <= 0) {
      this.lander.throttle = 0;
      return;
    }
    const next = clampThrottle(value);
    if (value > 0 && value < LM.minThrottle && this.lander.throttle === 0) this.events.push({ type: "engineMinimum" });
    this.lander.throttle = next;
  }

  /** Change the throttle by a step; stepping down past the minimum shuts the engine off. */
  nudgeThrottle(delta: number): void {
    const t = this.lander.throttle;
    if (delta < 0 && t <= LM.minThrottle + 1e-9) this.setThrottle(0);
    else if (delta > 0 && t === 0) this.setThrottle(LM.minThrottle);
    else this.setThrottle(Math.round((t + delta) * 100) / 100);
  }

  setWarp(warp: number): void {
    const allowed = Math.min(warp, this.maxWarp);
    if (allowed < warp) this.events.push({ type: "warpLimited", warp: allowed });
    this.warp = Math.max(1, allowed);
  }

  /** Step the time warp up or down through WARP_STEPS. */
  changeWarp(direction: 1 | -1): void {
    const i = WARP_STEPS.findIndex((w) => w >= this.warp);
    const next = WARP_STEPS[Math.max(0, Math.min(WARP_STEPS.length - 1, (i < 0 ? 0 : i) + direction))] ?? 1;
    this.setWarp(next);
  }

  // ------------------------------------------------------------- update

  /** Advance by real time (seconds); the time warp multiplies it. */
  update(realSeconds: number): void {
    if (!this.flying) return;
    this.advance(Math.min(realSeconds, 0.1) * this.warp);
  }

  /** Advance by simulated time, in fixed physics steps. */
  advance(seconds: number): void {
    this.accumulator += seconds;
    while (this.accumulator >= DT && this.flying) {
      this.accumulator -= DT;
      this.tick();
    }
  }

  private tick(): void {
    const s = this.lander;
    const hadFuel = s.fuel > 0;
    stepLander(s, DT, this.rotate);

    if (hadFuel && s.fuel <= 0) this.events.push({ type: "fuelOut", time: s.time });
    if (!this.fuelLowSent && s.fuel < this.startFuel * 0.1) {
      this.fuelLowSent = true;
      this.events.push({ type: "fuelLow" });
    }
    if (s.time >= this.nextLog) this.writeLog();

    // Lower the time warp as the ground comes closer.
    if (this.warp > this.maxWarp) {
      this.warp = this.maxWarp;
      this.events.push({ type: "warpLimited", warp: this.warp });
    }

    if (this.altitude <= 0) this.touchdown();
    else if (this.altitude > LOST_ALTITUDE && this.verticalSpeed > 0) this.end("lost", lostInSpace());
  }

  private touchdown(): void {
    const s = this.lander;
    const d = this.surfaceDistance;
    // Put the LM on the surface exactly.
    const groundRadius = MOON_RADIUS + this.terrain.height(d);
    s.position = polar(d / MOON_RADIUS, groundRadius);
    const outcome = judgeLanding({
      speed: this.speed,
      verticalSpeed: this.verticalSpeed,
      horizontalSpeed: this.horizontalSpeed,
      tilt: s.pitch + this.terrain.slope(d),
      distanceFromSite: Math.abs(d),
      fuel: s.fuel,
      time: s.time,
    });
    s.velocity = { x: 0, y: 0 };
    s.throttle = 0;
    this.writeLog();
    this.end(outcome.kind === "crater" || outcome.kind === "damaged" ? "crashed" : "landed", outcome);
  }

  private end(phase: Phase, outcome: Outcome): void {
    this.phase = phase;
    this.outcome = outcome;
    this.warp = 1;
    this.events.push({ type: "contact", outcome });
  }

  private writeLog(): void {
    this.log.push({
      time: this.lander.time,
      altitude: Math.max(0, this.altitude),
      speed: this.speed,
      fuel: this.lander.fuel,
      flow: this.flow,
    });
    this.nextLog = Math.floor(this.lander.time / 10) * 10 + 10;
  }

  /** Events since the last call. */
  drainEvents(): MissionEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}
