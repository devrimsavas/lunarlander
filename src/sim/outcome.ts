/** How a landing ended, judged like LUNAR (1969) and LEM. */

export const MPH_PER_MS = 2.236936;
export const FT_PER_M = 3.280839895;

export type OutcomeKind = "perfect" | "good" | "damaged" | "crater" | "lost";

export interface ContactReport {
  /** Speed at contact relative to the ground, m/s. */
  speed: number;
  /** Vertical speed at contact, m/s (negative = down). */
  verticalSpeed: number;
  /** Horizontal speed at contact, m/s. */
  horizontalSpeed: number;
  /** Angle between the LM's axis and the ground's normal, rad. */
  tilt: number;
  /** Distance from the centre of the landing site, m. */
  distanceFromSite: number;
  /** Fuel left, kg. */
  fuel: number;
  /** Mission time at contact, s. */
  time: number;
}

export interface Outcome {
  kind: OutcomeKind;
  /** True when the LM landed upright but tipped over (too much tilt or sideways speed). */
  tippedOver: boolean;
  /** Crater depth in feet, for "crater" (LUNAR: impact velocity in mph x 0.277). */
  craterDepthFt: number;
  /** True when it came down close enough to call it the landing site. */
  atSite: boolean;
  report: ContactReport | null;
}

/** Steady enough to stand: tilt up to 12 degrees, sideways speed up to 2 m/s. */
const MAX_TILT = (12 * Math.PI) / 180;
const MAX_SIDEWAYS = 2;
/** Closer than this counts as landing at the site, m. */
export const SITE_RADIUS = 200;

/**
 * LUNAR's limits, in mph: up to 1.2 is a perfect landing, up to 10 a good
 * one, up to 60 damages the craft, anything faster makes a crater.
 */
export function judgeLanding(report: ContactReport): Outcome {
  const mph = report.speed * MPH_PER_MS;
  const stable = Math.abs(report.tilt) <= MAX_TILT && Math.abs(report.horizontalSpeed) <= MAX_SIDEWAYS;
  const atSite = report.distanceFromSite <= SITE_RADIUS;
  let kind: OutcomeKind;
  if (mph > 60) kind = "crater";
  else if (mph > 10 || !stable) kind = "damaged";
  else if (mph <= 1.2) kind = "perfect";
  else kind = "good";
  return {
    kind,
    tippedOver: kind === "damaged" && mph <= 10 && !stable,
    craterDepthFt: kind === "crater" ? mph * 0.277 : 0,
    atSite,
    report,
  };
}

export function lostInSpace(): Outcome {
  return { kind: "lost", tippedOver: false, craterDepthFt: 0, atSite: false, report: null };
}

/**
 * Score 0-1000: a good touchdown is worth most, then accuracy, then fuel
 * left. Crashes and losses score 0.
 */
export function score(outcome: Outcome, startFuel: number): number {
  const r = outcome.report;
  if (!r || outcome.kind === "crater" || outcome.kind === "lost") return 0;
  if (outcome.kind === "damaged") return 50;
  const touchdown = outcome.kind === "perfect" ? 500 : 500 - Math.min(250, (r.speed * MPH_PER_MS - 1.2) * 30);
  const accuracy = 300 * Math.max(0, 1 - r.distanceFromSite / 2000);
  const fuel = 200 * Math.min(1, r.fuel / (startFuel * 0.1));
  return Math.round(touchdown + accuracy + fuel);
}

/**
 * The messages of the original programs for an outcome. Distances are
 * passed already formatted in the player's units.
 */
export function outcomeMessages(outcome: Outcome, missedBy: string): string[] {
  const lines: string[] = [];
  switch (outcome.kind) {
    case "perfect":
      if (outcome.atSite) lines.push("TRANQUILITY BASE HERE -- THE EAGLE HAS LANDED");
      lines.push("PERFECT LANDING!");
      lines.push("CONGRATULATIONS -- THERE WAS NO SPACECRAFT DAMAGE.");
      lines.push("YOU MAY NOW PROCEED WITH SURFACE EXPLORATION.");
      break;
    case "good":
      if (outcome.atSite) lines.push("TRANQUILITY BASE HERE -- THE EAGLE HAS LANDED");
      lines.push("GOOD LANDING (COULD BE BETTER)");
      break;
    case "damaged":
      if (outcome.tippedOver) lines.push("THE LM TIPPED OVER ON CONTACT.");
      lines.push("CRAFT DAMAGE... YOU'RE STRANDED HERE UNTIL A RESCUE");
      lines.push("PARTY ARRIVES. HOPE YOU HAVE ENOUGH OXYGEN!");
      break;
    case "crater":
      lines.push("SORRY THERE WERE NO SURVIVORS. YOU BLEW IT!");
      lines.push(`IN FACT, YOU BLASTED A NEW LUNAR CRATER ${outcome.craterDepthFt.toFixed(2)} FEET DEEP!`);
      break;
    case "lost":
      lines.push("YOU HAVE BEEN LOST IN SPACE WITH NO HOPE OF RECOVERY.");
      break;
  }
  if ((outcome.kind === "perfect" || outcome.kind === "good") && !outcome.atSite) {
    lines.push(`YOU ARE DOWN SAFELY - BUT MISSED THE LANDING SITE BY ${missedBy}`);
  }
  return lines;
}
