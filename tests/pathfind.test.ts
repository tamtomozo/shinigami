import { describe, expect, it } from "vitest";
import { FIELDS, generateField, isBlocked, tileOf, TS } from "../src/logic/fields";
import { moveBody, type Body } from "../src/logic/move";
import { buildFlow, lineClear, nextStep, waypoint, type BlockedFn } from "../src/logic/pathfind";

/** 文字の地図（# が通れない）から、通れないマスの関数を作る */
function grid(rows: string[]) {
  const blocked: BlockedFn = (tx, ty) => ty < 0 || tx < 0 || ty >= rows.length || tx >= rows[0].length || rows[ty][tx] === "#";
  return { w: rows[0].length, h: rows.length, blocked };
}

/**
 * 魔物（半径 r の四角）を、道すじにそって歩かせる（ゲームの walkToward と同じ考え方）。
 * goal に 24ピクセルまで近づいたら着いたとする。着いた秒数を返す（着かなければ -1）
 */
function chase(w: number, h: number, blocked: BlockedFn, from: { x: number; y: number }, goal: { x: number; y: number }, sec = 40, r = 12) {
  const flow = buildFlow(w, h, blocked, Math.floor(goal.x / TS), Math.floor(goal.y / TS));
  const b: Body = { x: from.x - r, y: from.y - r, w: r * 2, h: r * 2, vx: 0, vy: 0 };
  for (let i = 0; i < sec * 60; i++) {
    const c = { x: b.x + r, y: b.y + r };
    if (Math.hypot(goal.x - c.x, goal.y - c.y) < 24) return i / 60;
    const tg = waypoint(flow, blocked, TS, c, goal, r) ?? goal;
    const dx = tg.x - c.x;
    const dy = tg.y - c.y;
    const d = Math.hypot(dx, dy) || 1;
    b.vx = (dx / d) * 105;
    b.vy = (dy / d) * 105;
    moveBody(b, 1 / 60, blocked);
  }
  return -1;
}

const center = (tx: number, ty: number) => ({ x: (tx + 0.5) * TS, y: (ty + 0.5) * TS });

describe("道さがし", () => {
  it("まっすぐ見通せるときは、死神へ まっすぐ向かう", () => {
    const g = grid(["..........", "..........", ".........."]);
    const flow = buildFlow(g.w, g.h, g.blocked, 8, 1);
    expect(waypoint(flow, g.blocked, TS, center(1, 1), center(8, 1), 12)).toEqual(center(8, 1));
  });

  it("かべの向こうの死神へは、かべを回りこんで着く", () => {
    const g = grid([
      "............",
      ".....#......",
      ".....#......",
      ".....#......",
      ".....#......",
      ".....#......",
      "............",
    ]);
    const flow = buildFlow(g.w, g.h, g.blocked, 9, 3);
    // かべがさえぎるので、まっすぐではなく かべのはしのほうへ向かう
    const wp = waypoint(flow, g.blocked, TS, center(2, 3), center(9, 3), 12)!;
    expect(wp).not.toEqual(center(9, 3));
    expect(chase(g.w, g.h, g.blocked, center(2, 3), center(9, 3))).toBeGreaterThan(0);
  });

  it("コの字のくぼみの奥からでも、外の死神へ着く（まっすぐ進むと出られない形）", () => {
    const g = grid([
      "..............",
      "..#######.....",
      "........#.....",
      "........#.....",
      "........#.....",
      "..#######.....",
      "..............",
    ]);
    expect(chase(g.w, g.h, g.blocked, center(6, 3), center(12, 3))).toBeGreaterThan(0);
  });

  it("ななめのすきま（角と角）は すりぬけない", () => {
    const g = grid([
      "....",
      ".#..",
      "..#.",
      "....",
    ]);
    const flow = buildFlow(g.w, g.h, g.blocked, 2, 1);
    // (1,2) から (2,1) は ななめ1歩だが、両どなりが かべなので進めない
    expect(nextStep(flow, g.blocked, 1, 2)).not.toEqual({ tx: 2, ty: 1 });
  });

  it("からだの はばのぶん、かべのきわは 見通せないことにする", () => {
    const g = grid(["......", "..#...", "......"]);
    // 線の真ん中は かべにかからないが、からだの はしが かかる
    expect(lineClear(g.blocked, TS, 1 * TS, 1.5 * TS - 20, 5 * TS, 1.5 * TS - 20, 12)).toBe(false);
    expect(lineClear(g.blocked, TS, 1 * TS, 0.4 * TS, 5 * TS, 0.4 * TS, 12)).toBe(true);
  });
});

describe("本物のフィールドで、魔物が死神のところまで歩いて行ける", () => {
  for (const def of FIELDS)
    for (const seed of [1, 2, 3, 4, 5]) {
    it(`${def.name}（種 ${seed}）`, () => {
      const f = generateField(def, seed);
      const blocked: BlockedFn = (tx, ty) => isBlocked(tileOf(f, tx, ty));
      // どの裂け目から出た魔物も、いちばん遠い裂け目にいる死神のところまで行ける
      for (const from of f.rifts) {
        const goal = f.rifts.reduce((a, b) => (Math.hypot(b.x - from.x, b.y - from.y) > Math.hypot(a.x - from.x, a.y - from.y) ? b : a));
        expect(chase(f.w, f.h, blocked, from, goal, 60), `${def.id} (${from.x},${from.y})→(${goal.x},${goal.y})`).toBeGreaterThan(0);
      }
    });
    }
});
