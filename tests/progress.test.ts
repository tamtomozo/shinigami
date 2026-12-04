import { describe, expect, it } from "vitest";
import { addPoints, checkReclaim, migrateLevels, newSave, nextBodyCost, pointsToNextRank, rankFor, reclaim } from "../src/logic/progress";

describe("ランク", () => {
  it("ためたポイントの合計で上がる（0・300・1000）", () => {
    expect(rankFor(0)).toBe(0);
    expect(rankFor(299)).toBe(0);
    expect(rankFor(300)).toBe(1);
    expect(rankFor(1000)).toBe(2);
  });
  it("買い物で使っても ランクは下がらない", () => {
    let s = addPoints(newSave(), 300);
    s = reclaim(s, "heart");
    expect(s.points).toBe(240);
    expect(rankFor(s.total)).toBe(1);
  });
  it("次のランクまでの残り。最高ランクなら null", () => {
    expect(pointsToNextRank(100)).toBe(200);
    expect(pointsToNextRank(1500)).toBeNull();
  });
});

describe("体を取りもどす", () => {
  it("見習いでも 1か所は取りもどせる。どこから取りもどしてもよい", () => {
    const s = addPoints(newSave(), 60);
    expect(checkReclaim(s, "eyes")).toEqual({ ok: true, cost: 60 });
    expect(checkReclaim(s, "legL")).toEqual({ ok: true, cost: 60 });
    expect(reclaim(s, "legL").body).toEqual(["legL"]);
  });
  it("見習いのうちは 2か所目を取りもどせない（ポイントが足りていても）", () => {
    const s = reclaim({ ...newSave(), points: 500, total: 299 }, "armR");
    expect(checkReclaim(s, "armL")).toMatchObject({ ok: false, reason: "rank" });
  });
  it("値段は 何か所目かで決まる。同じ所は 2回 取りもどせない", () => {
    let s = addPoints(newSave(), 1000);
    expect(nextBodyCost(s)).toBe(60);
    s = reclaim(s, "back");
    expect(nextBodyCost(s)).toBe(100);
    expect(checkReclaim(s, "back")).toMatchObject({ ok: false, reason: "have" });
    expect(checkReclaim(s, "heart")).toEqual({ ok: true, cost: 100 });
  });
  it("ポイントが足りないと取りもどせない。そのときは何も変わらない", () => {
    const s = { ...newSave(), points: 10, total: 300 };
    expect(checkReclaim(s, "heart")).toMatchObject({ ok: false, reason: "points" });
    expect(reclaim(s, "heart")).toBe(s);
  });
  it("一人前で 4か所、大死神で 7か所 ぜんぶ", () => {
    let s = { ...newSave(), points: 99999, total: 300 };
    for (const id of ["armR", "armL", "heart", "back"] as const) s = reclaim(s, id);
    expect(s.body.length).toBe(4);
    expect(checkReclaim(s, "eyes")).toMatchObject({ ok: false, reason: "rank" });
    s = { ...s, total: 1000 };
    for (const id of ["legR", "legL", "eyes"] as const) s = reclaim(s, id);
    expect(s.body.length).toBe(7);
  });
  it("鎌・ランタン・マントを買っていた保存は、同じ強さの体になる", () => {
    expect(migrateLevels({ scythe: 2, lantern: 1, cloak: 0 })).toEqual(["armR", "armL", "heart"]);
    expect(migrateLevels({})).toEqual([]);
  });
});
