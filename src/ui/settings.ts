import type { Difficulty } from "../sim/mission";
import type { Units } from "./units";

export interface Settings {
  sound: boolean;
  units: Units;
  /** Best score per difficulty. */
  best: Record<Difficulty, number>;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, units: "imperial", best: { apollo: 0, cadet: 0 } };
const KEY = "lunarlander.settings";

/** Read stored settings; anything missing or broken falls back to the defaults. */
export function parseSettings(raw: string | null): Settings {
  const fallback = structuredClone(DEFAULT_SETTINGS);
  if (!raw) return fallback;
  try {
    const data = JSON.parse(raw) as Partial<Settings>;
    const best = data.best ?? fallback.best;
    return {
      sound: typeof data.sound === "boolean" ? data.sound : fallback.sound,
      units: data.units === "metric" || data.units === "imperial" ? data.units : fallback.units,
      best: {
        apollo: Number.isFinite(best.apollo) ? Number(best.apollo) : 0,
        cadet: Number.isFinite(best.cadet) ? Number(best.cadet) : 0,
      },
    };
  } catch {
    return fallback;
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Settings just won't be remembered.
  }
}
