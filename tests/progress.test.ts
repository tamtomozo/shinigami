import { describe, expect, it } from "vitest";
import { addPoints, buy, checkBuy, newSave, pointsToNextRank, rankFor } from "../src/logic/progress";

describe("ランク", () => {
  it("ためたポイントの合計で上がる（0・300・1000）", () => {
    expect(rankFor(0)).toBe(0);
    expect(rankFor(299)).toBe(0);
    expect(rankFor(300)).toBe(1);
    expect(rankFor(1000)).toBe(2);
  });
  it("買い物で使っても ランクは下がらない", () => {
    let s = addPoints(newSave(), 300);
    s = buy(s, "lantern");
    expect(s.points).toBe(220);
    expect(rankFor(s.total)).toBe(1);
  });
  it("次のランクまでの残り。最高ランクなら null", () => {
    expect(pointsToNextRank(100)).toBe(200);
    expect(pointsToNextRank(1500)).toBeNull();
  });
});

describe("お店", () => {
  it("見習いのうちは 2段目を買えない（ポイントが足りていても）", () => {
    const s = { ...newSave(), points: 500, total: 299 };
    expect(checkBuy(s, "scythe")).toMatchObject({ ok: false, reason: "rank" });
  });
  it("一人前になると 2段目が買える", () => {
    const s = addPoints(newSave(), 300);
    expect(checkBuy(s, "cloak")).toEqual({ ok: true, cost: 80 });
    expect(buy(s, "cloak").levels.cloak).toBe(1);
  });
  it("ポイントが足りないと買えない。買えないときは何も変わらない", () => {
    const s = { ...newSave(), points: 10, total: 300 };
    expect(checkBuy(s, "lantern")).toMatchObject({ ok: false, reason: "points" });
    expect(buy(s, "lantern")).toBe(s);
  });
  it("3段目は大死神から。最後まで買うと max", () => {
    let s = addPoints(newSave(), 1000);
    s = buy(s, "lantern");
    s = buy(s, "lantern");
    expect(s.levels.lantern).toBe(2);
    expect(checkBuy(s, "lantern")).toMatchObject({ ok: false, reason: "max" });
  });
});
