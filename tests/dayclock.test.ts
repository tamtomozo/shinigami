import { describe, expect, it } from "vitest";
import { TUNE } from "../src/config";
import { awareByTime, clockAt, darkness, maxEnemiesByTime, timeOfDay } from "../src/logic/dayclock";

describe("昼と夜", () => {
  it("昼 → 夕方 → 夜 → 明け方 → また昼", () => {
    expect(timeOfDay(0.1)).toBe("day");
    expect(timeOfDay(0.45)).toBe("dusk");
    expect(timeOfDay(0.7)).toBe("night");
    expect(timeOfDay(0.95)).toBe("dawn");
    expect(timeOfDay(1.1)).toBe("day");
  });
  it("暗さは 昼0・夜1。夕方と明け方は だんだん変わる", () => {
    expect(darkness(0.2)).toBe(0);
    expect(darkness(0.7)).toBe(1);
    expect(darkness(0.45)).toBeGreaterThan(0);
    expect(darkness(0.45)).toBeLessThan(1);
    let prev = 0;
    for (let p = 0.4; p <= 0.5; p += 0.01) {
      expect(darkness(p)).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = darkness(p);
    }
  });
  it("夜は 魔物に気づかれやすく、魔物が多い", () => {
    expect(awareByTime(0.7)).toBe(TUNE.awareNightScale);
    expect(awareByTime(0.2)).toBe(TUNE.awareDayScale);
    expect(maxEnemiesByTime(0.7)).toBe(TUNE.maxEnemiesNight);
    expect(maxEnemiesByTime(0.2)).toBe(TUNE.maxEnemiesDay);
  });
  it("ふつうのミッションは 1日 dayLengthSec 秒で まわる", () => {
    expect(clockAt(0, 0.3)).toBeCloseTo(0.3);
    expect(clockAt(TUNE.dayLengthSec, 0.3)).toBeCloseTo(0.3);
    expect(clockAt(TUNE.dayLengthSec / 2, 0.8)).toBeCloseTo(0.3);
  });
  it("夜明けまでに は 夕方にはじまり、時間切れで 明け方になる", () => {
    expect(timeOfDay(clockAt(0, 0.1, 150))).toBe("dusk");
    expect(timeOfDay(clockAt(75, 0.1, 150))).toBe("night");
    expect(timeOfDay(clockAt(150, 0.1, 150))).toBe("dawn");
  });
});
