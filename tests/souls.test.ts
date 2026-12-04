import { describe, expect, it } from "vitest";
import { awarenessScale, bonusMultiplier, composeTrail, scatterCount, sendPoints } from "../src/logic/souls";

describe("列の合体（1・5・10）", () => {
  it("27個は おおだま2・たま1・ひとだま2（企画書の画面イメージどおり）", () => {
    expect(composeTrail(27)).toEqual(["odama", "odama", "tama", "hitodama", "hitodama"]);
  });
  it("大きい魂ほど死神の近く（先頭）に並ぶ", () => {
    expect(composeTrail(16)[0]).toBe("odama");
    expect(composeTrail(16).at(-1)).toBe("hitodama");
  });
  it("満杯のランタン（30・60・100）は おおだまだけになる", () => {
    expect(composeTrail(30)).toEqual(Array(3).fill("odama"));
    expect(composeTrail(100)).toEqual(Array(10).fill("odama"));
  });
  it("どの数でも列は十数個に収まる（上限100まで）", () => {
    for (let n = 0; n <= 100; n++) expect(composeTrail(n).length).toBeLessThanOrEqual(14);
  });
  it("0個は空の列", () => {
    expect(composeTrail(0)).toEqual([]);
  });
});

describe("散らばる数", () => {
  it("3割。浮動小数の誤差で1個多くならない（10×0.3）", () => {
    expect(scatterCount(10, 0.3)).toBe(3);
    expect(scatterCount(20, 0.3)).toBe(6);
    expect(scatterCount(30, 0.1)).toBe(3);
  });
  it("端数は切り上げ。1個でも持っていれば最低1個", () => {
    expect(scatterCount(1, 0.3)).toBe(1);
    expect(scatterCount(4, 0.3)).toBe(2);
    expect(scatterCount(2, 0.1)).toBe(1);
  });
  it("持っていなければ 0", () => {
    expect(scatterCount(0, 0.3)).toBe(0);
  });
});

describe("まとめボーナスと気づく範囲（区切りをそろえる）", () => {
  it("9個まで×1.0、10〜29個×1.2、30個以上×1.5", () => {
    expect(bonusMultiplier(9)).toBe(1);
    expect(bonusMultiplier(10)).toBe(1.2);
    expect(bonusMultiplier(29)).toBe(1.2);
    expect(bonusMultiplier(30)).toBe(1.5);
  });
  it("ポイントは端数切り捨て。誤差で1少なくならない", () => {
    expect(sendPoints(9)).toBe(9);
    expect(sendPoints(10)).toBe(12);
    expect(sendPoints(25)).toBe(30);
    expect(sendPoints(30)).toBe(45);
    expect(sendPoints(11)).toBe(13);
  });
  it("まとめて流すほど得になる（30個を1回 ＞ 10個を3回 ＞ 3個を10回）", () => {
    expect(sendPoints(30)).toBeGreaterThan(sendPoints(10) * 3);
    expect(sendPoints(10) * 3).toBeGreaterThan(sendPoints(3) * 10);
  });
  it("気づく範囲は ボーナスと同じ区切りで広がる", () => {
    for (const n of [0, 9, 10, 29, 30, 100]) {
      expect(awarenessScale(n) > 1).toBe(bonusMultiplier(n) > 1);
    }
    expect(awarenessScale(10)).toBe(1.5);
    expect(awarenessScale(30)).toBe(2);
  });
});
