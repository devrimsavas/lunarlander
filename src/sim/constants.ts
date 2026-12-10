/**
 * Physical constants. Everything in the simulation is SI (metres, seconds,
 * kilograms); units.ts converts for display.
 */

/** Mean radius of the Moon, m. */
export const MOON_RADIUS = 1_737_400;

/** Standard gravitational parameter of the Moon, m^3/s^2. */
export const MOON_GM = 4.9048695e12;

/** Surface gravity, m/s^2 (GM / R^2, about 1.62). */
export const MOON_G = MOON_GM / (MOON_RADIUS * MOON_RADIUS);

export const POUND = 0.45359237; // kg

/**
 * The lunar module. Mass and fuel are the LUNAR (1969) figures, which match
 * the real Apollo LM at powered descent: capsule 32,500-33,000 lb with
 * 16,500 lb of fuel. The engine is the real descent engine (DPS): about
 * 45,000 N of thrust and a specific impulse of 311 s.
 */
export const LM = {
  /** Total mass at the start of the descent, kg (LUNAR: M = 33,000 lb). */
  startMass: 33_000 * POUND,
  /** Descent fuel, kg (LUNAR: 16,500 lb). */
  fuel: 16_500 * POUND,
  /** Maximum thrust of the descent engine, N. */
  maxThrust: 45_040,
  /** Exhaust velocity, m/s (Isp 311 s x g0). */
  exhaustVelocity: 311 * 9.80665,
  /**
   * The engine cannot run below this throttle setting. LUNAR had the same
   * kind of rule: "ignition occurs at 8 lbs/sec", so burn rates of 1-7 were useless.
   */
  minThrottle: 0.1,
  /**
   * Highest setting below full thrust. Between 60% and 100% the real descent
   * engine's nozzle and injector wore out too fast, so it ran either at full
   * thrust or somewhere in 10-60%.
   */
  maxPartThrottle: 0.6,
  /** Attitude change rate of the reaction control system, rad/s. */
  rotationRate: (24 * Math.PI) / 180,
} as const;

/** Maximum fuel flow at full throttle, kg/s. */
export const MAX_FLOW = LM.maxThrust / LM.exhaustVelocity;

/**
 * Start of the powered descent, like Apollo 11: the LM coasts at the low
 * point of a 15 x 110 km orbit, about 1,695 m/s, some 540 km before the
 * landing site.
 */
export const DESCENT = {
  periluneAltitude: 15_000,
  apoluneAltitude: 110_000,
  /** Arc length along the surface from the start to the landing site, m. */
  rangeToSite: 540_000,
} as const;

/** Time step of the physics, s. */
export const DT = 0.02;
