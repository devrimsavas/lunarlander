import { describe, expect, it } from "vitest";
import { Input, KEYMAP } from "../src/ui/input";
import { DEFAULT_SETTINGS, parseSettings } from "../src/ui/settings";
import * as U from "../src/ui/units";

describe("units", () => {
  it("formats altitude", () => {
    expect(U.altitude(1000, "imperial")).toBe("3,281 ft");
    expect(U.altitude(500, "metric")).toBe("500 m");
    expect(U.altitude(15_000, "metric")).toBe("15.0 km");
  });
  it("formats distance and fuel", () => {
    expect(U.distance(10_000, "imperial")).toBe("6.2 mi");
    expect(U.distance(-300, "metric")).toBe("300 m");
    expect(U.fuel(1000, "metric")).toBe("1,000 kg");
    expect(U.fuel(453.59237, "imperial")).toBe("1,000 lb");
  });
  it("formats the clock and message distances", () => {
    expect(U.clock(705.9)).toBe("11:45");
    expect(U.clock(-3)).toBe("00:00");
    expect(U.distanceWords(100, "imperial")).toBe("328 FEET");
    expect(U.distanceWords(100, "metric")).toBe("100 METERS");
  });
});

describe("settings", () => {
  it("falls back to defaults on bad data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"units":"furlongs","sound":"yes"}')).toEqual(DEFAULT_SETTINGS);
  });
  it("keeps valid values", () => {
    const s = parseSettings('{"units":"metric","sound":false,"best":{"apollo":812,"cadet":640}}');
    expect(s).toEqual({ units: "metric", sound: false, best: { apollo: 812, cadet: 640 } });
  });
});

describe("input", () => {
  it("maps the main keys", () => {
    expect(KEYMAP.ArrowUp).toBe("throttleUp");
    expect(KEYMAP.KeyX).toBe("cutEngine");
    expect(KEYMAP.Escape).toBe("pause");
  });
  it("tracks held keys and one-shot presses", () => {
    const input = new Input();
    input.press("throttleUp");
    input.press("throttleUp");
    expect(input.isHeld("throttleUp")).toBe(true);
    expect(input.takePressed()).toEqual(["throttleUp"]);
    expect(input.takePressed()).toEqual([]);
    input.release("throttleUp");
    expect(input.isHeld("throttleUp")).toBe(false);
    input.press("pause");
    input.press("pause");
    expect(input.takePressed()).toEqual(["pause", "pause"]);
  });
});
