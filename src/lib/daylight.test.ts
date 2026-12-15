import { describe, expect, it } from "vitest";
import { sky, sunTimes } from "./daylight";

// Times are given in UTC; Denmark is UTC+1 in winter and UTC+2 in summer.
const at = (iso: string, offset: number) => sky(new Date(iso), offset);

describe("sky", () => {
  it("has the short winter days and long summer ones", () => {
    expect(at("2026-12-21T06:30:00Z", 1).day).toBe(false); // 07:30
    expect(at("2026-12-21T11:10:00Z", 1).day).toBe(true); // 12:10
    expect(at("2026-12-21T15:30:00Z", 1).day).toBe(false); // 16:30
    expect(at("2026-06-21T03:30:00Z", 2).day).toBe(true); // 05:30
    expect(at("2026-06-21T19:00:00Z", 2).day).toBe(true); // 21:00
    expect(at("2026-06-21T21:30:00Z", 2).day).toBe(false); // 23:30
  });

  it("puts the sun halfway at solar noon and the moon halfway at solar midnight", () => {
    expect(at("2026-03-21T11:10:00Z", 1).t).toBeCloseTo(0.5, 1);
    expect(at("2026-03-21T23:10:00Z", 1).t).toBeCloseTo(0.5, 1);
  });

  it("always stays between rise and set", () => {
    for (let h = 0; h < 24 * 365; h += 7) {
      const { t } = sky(new Date(Date.UTC(2026, 0, 1, h)), 1);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    }
  });
});

describe("sunTimes", () => {
  it("is close to the almanac for Copenhagen", () => {
    const winter = sunTimes("2026-12-21", 1); // 08:37 to 15:38
    expect(Math.abs(winter.rise - (8 * 60 + 37))).toBeLessThan(15);
    expect(Math.abs(winter.set - (15 * 60 + 38))).toBeLessThan(15);
    const summer = sunTimes("2026-06-21", 2); // 04:25 to 21:57
    expect(Math.abs(summer.rise - (4 * 60 + 25))).toBeLessThan(15);
    expect(Math.abs(summer.set - (21 * 60 + 57))).toBeLessThan(15);
  });

  it("agrees with sky about when it is day", () => {
    const { rise, set } = sunTimes("2026-03-21", 1);
    const atMin = (min: number) => sky(new Date(Date.UTC(2026, 2, 21, 0, min - 60)), 1).day;
    expect([atMin(rise - 5), atMin(rise + 5), atMin(set - 5), atMin(set + 5)]).toEqual([false, true, true, false]);
  });
});
