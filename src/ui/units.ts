import { POUND } from "../sim/constants";
import type { LogRow } from "../sim/mission";
import { FT_PER_M, MPH_PER_MS } from "../sim/outcome";

export type Units = "imperial" | "metric";

const FEET_PER_MILE = 5280;

function grouped(value: number, decimals = 0): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Altitude: feet (as on Apollo) or metres/kilometres. */
export function altitude(m: number, units: Units): string {
  if (units === "imperial") return `${grouped(m * FT_PER_M)} ft`;
  return Math.abs(m) >= 10_000 ? `${grouped(m / 1000, 1)} km` : `${grouped(m)} m`;
}

/** Speed: ft/s or m/s. */
export function speed(ms: number, units: Units, decimals = 1): string {
  if (units === "imperial") return `${grouped(ms * FT_PER_M, decimals)} ft/s`;
  return `${grouped(ms, decimals)} m/s`;
}

/** Distance along the ground: miles/feet or km/m. */
export function distance(m: number, units: Units): string {
  const d = Math.abs(m);
  if (units === "imperial") {
    const ft = d * FT_PER_M;
    return ft >= FEET_PER_MILE ? `${grouped(ft / FEET_PER_MILE, 1)} mi` : `${grouped(ft)} ft`;
  }
  return d >= 1000 ? `${grouped(d / 1000, 1)} km` : `${grouped(d)} m`;
}

/** Fuel mass: lb or kg. */
export function fuel(kg: number, units: Units): string {
  return units === "imperial" ? `${grouped(kg / POUND)} lb` : `${grouped(kg)} kg`;
}

/** "2953 FEET" / "900 METERS", for the original messages. */
export function distanceWords(m: number, units: Units): string {
  return units === "imperial" ? `${Math.round(m * FT_PER_M)} FEET` : `${Math.round(m)} METERS`;
}

/** Mission elapsed time as MM:SS. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Column titles of the mission computer log, like LUNAR's printout. */
export function logHeader(units: Units): string[] {
  return units === "imperial" ? ["SEC", "MI + FT", "MPH", "LB FUEL", "BURN RATE"] : ["SEC", "KM + M", "KM/H", "KG FUEL", "BURN RATE"];
}

/** One row of the log, formatted like LUNAR (altitude as whole miles plus feet). */
export function logRow(row: LogRow, units: Units): string[] {
  const t = String(Math.round(row.time));
  if (units === "imperial") {
    const ft = row.altitude * FT_PER_M;
    const mi = Math.floor(ft / FEET_PER_MILE);
    return [t, `${mi} ${Math.round(ft - mi * FEET_PER_MILE)}`, (row.speed * MPH_PER_MS).toFixed(0), (row.fuel / POUND).toFixed(0), (row.flow / POUND).toFixed(0)];
  }
  const km = Math.floor(row.altitude / 1000);
  return [t, `${km} ${Math.round(row.altitude - km * 1000)}`, (row.speed * 3.6).toFixed(0), row.fuel.toFixed(0), row.flow.toFixed(1)];
}
