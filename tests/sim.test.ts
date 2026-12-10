import { describe, expect, it } from "vitest";
import { DT, LM, MAX_FLOW, MOON_G, MOON_RADIUS } from "../src/sim/constants";
import { Guidance } from "../src/sim/guidance";
import { clampThrottle, orbitalEnergy, stepLander, stepThrottle, type LanderState } from "../src/sim/lander";
import { maxWarpAt, Mission } from "../src/sim/mission";
import { judgeLanding, outcomeMessages, score, type ContactReport } from "../src/sim/outcome";
import { SITE_HALF_WIDTH, Terrain } from "../src/sim/terrain";
import { length } from "../src/sim/vec";

function report(partial: Partial<ContactReport>): ContactReport {
  return { speed: 0.3, verticalSpeed: -0.3, horizontalSpeed: 0, tilt: 0, distanceFromSite: 10, fuel: 500, time: 700, ...partial };
}

/** Fly a mission with the guidance computer until it ends. */
function autopilot(mission: Mission): void {
  const guidance = new Guidance(mission);
  while (mission.flying && mission.lander.time < 2_000) {
    const c = guidance.command();
    mission.lander.pitch = c.pitch;
    mission.setThrottle(c.throttle);
    mission.advance(0.1);
  }
}

describe("constants", () => {
  it("uses the real lunar gravity and the LUNAR (1969) masses", () => {
    expect(MOON_G).toBeCloseTo(1.62, 2);
    expect(LM.startMass).toBeCloseTo(14_968.5, 0);
    expect(LM.fuel).toBeCloseTo(7_484, 0);
    expect(MAX_FLOW).toBeCloseTo(14.77, 1);
  });
});

describe("lander physics", () => {
  function circular(): LanderState {
    const r = MOON_RADIUS + 15_000;
    return {
      position: { x: r, y: 0 },
      velocity: { x: 0, y: -Math.sqrt(4.9048695e12 / r) },
      mass: 15_000,
      fuel: 7_000,
      pitch: 0,
      throttle: 0,
      time: 0,
    };
  }

  it("keeps a coasting orbit (energy and radius stay put for a full revolution)", () => {
    const s = circular();
    const e0 = orbitalEnergy(s);
    for (let t = 0; t < 7_000; t += DT) stepLander(s, DT);
    expect(Math.abs((orbitalEnergy(s) - e0) / e0)).toBeLessThan(1e-6);
    expect(Math.abs(length(s.position) - (MOON_RADIUS + 15_000))).toBeLessThan(50);
  });

  it("burns fuel at the engine's flow rate and loses mass", () => {
    const s = circular();
    s.throttle = 0.5;
    for (let i = 0; i < 50; i++) stepLander(s, DT); // 1 second
    expect(7_000 - s.fuel).toBeCloseTo(MAX_FLOW * 0.5, 3);
    expect(15_000 - s.mass).toBeCloseTo(MAX_FLOW * 0.5, 3);
  });

  it("stops exactly when the fuel runs out", () => {
    const s = circular();
    s.fuel = 1;
    s.throttle = 1;
    for (let i = 0; i < 50; i++) stepLander(s, DT);
    expect(s.fuel).toBe(0);
    expect(s.throttle).toBe(0);
    expect(s.mass).toBeCloseTo(14_999, 6);
  });

  it("braking (thrust backwards) slows the orbit", () => {
    const s = circular();
    s.pitch = -Math.PI / 2;
    s.throttle = 1;
    const v0 = length(s.velocity);
    for (let i = 0; i < 500; i++) stepLander(s, DT); // 10 s
    expect(length(s.velocity)).toBeLessThan(v0 - 25);
  });

  it("the engine cannot run below its minimum setting", () => {
    expect(clampThrottle(0)).toBe(0);
    expect(clampThrottle(0.03)).toBe(LM.minThrottle);
    expect(clampThrottle(0.5)).toBe(0.5);
    // No 60-100% range: requests go to the nearer edge.
    expect(clampThrottle(0.7)).toBe(LM.maxPartThrottle);
    expect(clampThrottle(0.9)).toBe(1);
    expect(clampThrottle(1.5)).toBe(1);
  });

  it("steps the throttle across the 60-100% gap", () => {
    expect(stepThrottle(0, 0.05)).toBe(LM.minThrottle);
    expect(stepThrottle(0.58, 0.05)).toBe(LM.maxPartThrottle);
    expect(stepThrottle(LM.maxPartThrottle, 0.05)).toBe(1);
    expect(stepThrottle(1, -0.05)).toBe(LM.maxPartThrottle);
    expect(stepThrottle(0.12, -0.05)).toBe(0);
    expect(clampThrottle(2)).toBe(1);
  });
});

describe("terrain", () => {
  it("is the same for the same seed and flat at the landing site", () => {
    const a = new Terrain(42);
    const b = new Terrain(42);
    expect(a.height(-12_345)).toBe(b.height(-12_345));
    expect(a.height(-SITE_HALF_WIDTH)).toBe(a.siteHeight);
    expect(a.height(SITE_HALF_WIDTH)).toBe(a.siteHeight);
    expect(a.slope(0)).toBe(0);
  });

  it("has hills and craters elsewhere", () => {
    const t = new Terrain(1969);
    const heights = Array.from({ length: 200 }, (_, i) => t.height(-200_000 + i * 997));
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(200);
  });
});

describe("mission", () => {
  it("starts like Apollo 11's powered descent", () => {
    const m = new Mission("apollo");
    expect(m.altitude).toBeGreaterThan(13_000);
    expect(m.altitude).toBeLessThan(17_000);
    expect(m.horizontalSpeed).toBeCloseTo(1_695, -1);
    expect(m.surfaceDistance).toBeCloseTo(-540_000, -2);
    expect(m.lander.fuel).toBeCloseTo(LM.fuel, 3);
    expect(m.log).toHaveLength(1);
  });

  it("gives the cadet 40% more fuel", () => {
    expect(new Mission("cadet").lander.fuel).toBeCloseTo(LM.fuel * 1.4, 3);
  });

  it("snaps small throttle settings to the minimum and steps down to off", () => {
    const m = new Mission();
    m.nudgeThrottle(0.05);
    expect(m.lander.throttle).toBe(LM.minThrottle);
    m.nudgeThrottle(-0.05);
    expect(m.lander.throttle).toBe(0);
    m.setThrottle(0.04);
    expect(m.lander.throttle).toBe(LM.minThrottle);
  });

  it("limits time warp near the ground", () => {
    expect(maxWarpAt(15_000)).toBe(50);
    expect(maxWarpAt(1_000)).toBe(10);
    expect(maxWarpAt(30)).toBe(1);
    const m = new Mission();
    m.setWarp(50);
    expect(m.timeWarp).toBe(50);
    m.changeWarp(-1);
    expect(m.timeWarp).toBe(25);
  });

  it("writes the mission computer log every 10 seconds", () => {
    const m = new Mission();
    m.advance(35);
    expect(m.log.map((r) => Math.round(r.time))).toEqual([0, 10, 20, 30]);
  });

  it("crashes when it falls without the engine", () => {
    const m = new Mission();
    m.lander.velocity = { x: 0, y: 0 }; // dropped from 15 km
    m.advance(300);
    expect(m.phase).toBe("crashed");
    expect(m.outcome?.kind).toBe("crater");
    expect(m.outcome?.craterDepthFt).toBeGreaterThan(100);
    const events = m.drainEvents().map((e) => e.type);
    expect(events).toContain("contact");
  });

  it("reports the fuel running out", () => {
    const m = new Mission();
    m.lander.fuel = 5;
    m.setThrottle(1);
    m.advance(2);
    const events = m.drainEvents();
    expect(events.find((e) => e.type === "fuelOut")).toBeDefined();
    expect(m.lander.throttle).toBe(0);
  });

  it("is lost in space when it climbs too high", () => {
    const m = new Mission();
    m.lander.pitch = Math.PI / 2; // thrust forward: raise the orbit
    m.setThrottle(1);
    m.advance(900);
    expect(m.phase).toBe("lost");
    expect(m.outcome?.kind).toBe("lost");
  });
});

describe("guidance computer", () => {
  it("never asks for a throttle setting the engine does not have", () => {
    const m = new Mission("apollo");
    const guidance = new Guidance(m);
    let fullThenDown = false;
    let wasFull = false;
    while (m.flying && m.lander.time < 2_000) {
      const c = guidance.command();
      expect(c.throttle > LM.maxPartThrottle + 1e-9 && c.throttle < 1).toBe(false);
      if (c.throttle === 1) wasFull = true;
      else if (wasFull && c.program === "P63 BRAKING" && c.throttle <= LM.maxPartThrottle) fullThenDown = true;
      m.lander.pitch = c.pitch;
      m.setThrottle(c.throttle);
      m.advance(0.1);
    }
    // Braking at full thrust, then the throttle-down, as on Apollo.
    expect(fullThenDown).toBe(true);
  });

  it("lands at the site with the real Apollo fuel load", () => {
    const m = new Mission("apollo");
    autopilot(m);
    expect(m.phase).toBe("landed");
    expect(["perfect", "good"]).toContain(m.outcome?.kind);
    expect(m.outcome?.atSite).toBe(true);
    // A tight margin, like the real descents.
    expect(m.lander.fuel).toBeLessThan(m.startFuel * 0.1);
    expect(m.lander.time).toBeGreaterThan(600);
    expect(m.lander.time).toBeLessThan(900);
  });

  it("lands with fuel to spare in cadet mode", () => {
    const m = new Mission("cadet");
    autopilot(m);
    expect(m.phase).toBe("landed");
    expect(m.lander.fuel).toBeGreaterThan(1_000);
  });

  it("works on other surfaces too", () => {
    for (const seed of [1, 7, 2024]) {
      const m = new Mission("cadet", seed);
      autopilot(m);
      expect(m.phase, `seed ${seed}`).toBe("landed");
    }
  });
});

describe("landing judgement (LUNAR's limits)", () => {
  it("grades by impact speed in mph", () => {
    expect(judgeLanding(report({ speed: 0.5 })).kind).toBe("perfect"); // 1.1 mph
    expect(judgeLanding(report({ speed: 3 })).kind).toBe("good"); // 6.7 mph
    expect(judgeLanding(report({ speed: 10 })).kind).toBe("damaged"); // 22 mph
    expect(judgeLanding(report({ speed: 40 })).kind).toBe("crater"); // 89 mph
  });

  it("digs a crater 0.277 ft deep per mph", () => {
    expect(judgeLanding(report({ speed: 100 })).craterDepthFt).toBeCloseTo(100 * 2.236936 * 0.277, 3);
  });

  it("tips over when tilted or sliding", () => {
    const tilted = judgeLanding(report({ tilt: 0.4 }));
    expect(tilted.kind).toBe("damaged");
    expect(tilted.tippedOver).toBe(true);
    expect(judgeLanding(report({ horizontalSpeed: 3, speed: 3 })).tippedOver).toBe(true);
  });

  it("uses the original messages", () => {
    const eagle = outcomeMessages(judgeLanding(report({})), "");
    expect(eagle[0]).toBe("TRANQUILITY BASE HERE -- THE EAGLE HAS LANDED");
    const missed = outcomeMessages(judgeLanding(report({ distanceFromSite: 900 })), "2953 FEET");
    expect(missed.at(-1)).toBe("YOU ARE DOWN SAFELY - BUT MISSED THE LANDING SITE BY 2953 FEET");
    const crash = outcomeMessages(judgeLanding(report({ speed: 50 })), "");
    expect(crash[0]).toBe("SORRY THERE WERE NO SURVIVORS. YOU BLEW IT!");
  });

  it("scores touchdown, accuracy and fuel", () => {
    const best = score(judgeLanding(report({ speed: 0.3, distanceFromSite: 0, fuel: 1_000 })), 7_484);
    const worse = score(judgeLanding(report({ speed: 3, distanceFromSite: 1_500, fuel: 100 })), 7_484);
    expect(best).toBe(1_000);
    expect(worse).toBeLessThan(best);
    expect(score(judgeLanding(report({ speed: 50 })), 7_484)).toBe(0);
  });
});
