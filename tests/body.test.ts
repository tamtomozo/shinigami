import { describe, expect, it } from "vitest";
import { carryCapOf, scatterRateOf, scytheOf, sightOf } from "../src/logic/body";

describe("取りもどした体の効き目", () => {
  it("体がないときは 鎌54・魂30こ・散らばる3割", () => {
    expect(scytheOf([])).toEqual({ range: 54, dmg: 1, coolSec: 0.34 });
    expect(carryCapOf([])).toBe(30);
    expect(scatterRateOf([])).toBe(0.3);
    expect(sightOf([])).toBe(1);
  });
  it("右うでで とどく距離と はやさ、両うでで 一撃が強い", () => {
    expect(scytheOf(["armR"])).toEqual({ range: 70, dmg: 1, coolSec: 0.28 });
    expect(scytheOf(["armL"]).dmg).toBe(2);
    expect(scytheOf(["armL", "armR"])).toEqual({ range: 86, dmg: 2, coolSec: 0.24 });
  });
  it("心臓とせなかで 60・70・100こ", () => {
    expect(carryCapOf(["heart"])).toBe(60);
    expect(carryCapOf(["back"])).toBe(70);
    expect(carryCapOf(["back", "heart"])).toBe(100);
  });
  it("あし1本ごとに 散らばる割合が 1割へる", () => {
    expect(scatterRateOf(["legR"])).toBe(0.2);
    expect(scatterRateOf(["legL", "legR"])).toBe(0.1);
  });
});
