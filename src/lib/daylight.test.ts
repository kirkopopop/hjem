import { describe, expect, it } from "vitest";
import { sky } from "./daylight";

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
