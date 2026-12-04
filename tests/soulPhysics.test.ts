import { describe, expect, it } from "vitest";
import { SOUL_R, stepSoul, type SoulBody, type SoulWorld } from "../src/logic/soulPhysics";

// 小さな見下ろしのフィールド（タイル32・30×20マス）
//   外まわり1マスは木。10〜12列・5〜14段目は岩のかべ。20〜22列・8〜10段目は池
const TS = 32;
const solid = (tx: number, ty: number) =>
  tx <= 0 || ty <= 0 || tx >= 29 || ty >= 19 || (tx >= 10 && tx <= 12 && ty >= 5 && ty <= 14) || (tx >= 20 && tx <= 22 && ty >= 8 && ty <= 10);
const world: SoulWorld = { ts: TS, solid, minX: 0, maxX: 30 * TS, minY: 0, maxY: 20 * TS };

function run(x: number, y: number, vx: number, vy: number, sec = 6) {
  const s: SoulBody = { x, y, vx, vy, landed: false };
  let stoppedAt = -1;
  for (let i = 0; i < sec * 60; i++) {
    stepSoul(s, 1 / 60, world);
    if (s.landed && stoppedAt < 0) stoppedAt = i / 60;
    // どの瞬間も、木・岩・池の中に入っていない
    expect(solid(Math.floor(s.x / TS), Math.floor(s.y / TS))).toBe(false);
  }
  return { s, stoppedAt };
}

describe("魂は はじけてすべり、止まる（見下ろし）", () => {
  it("はじけたいきおいは だんだん弱まり、2秒ほどで止まる", () => {
    const { s, stoppedAt } = run(200, 300, 400, 0);
    expect(s.landed).toBe(true);
    expect(stoppedAt).toBeGreaterThan(0.5);
    expect(stoppedAt).toBeLessThan(2.5);
    // すべる距離は 画面のはしまで飛んでいかないくらい
    expect(s.x - 200).toBeLessThan(180);
  });

  it("止まった魂は もう動かない", () => {
    const { s } = run(200, 300, 300, 200);
    const at = { x: s.x, y: s.y };
    for (let i = 0; i < 120; i++) stepSoul(s, 1 / 60, world);
    expect(s).toMatchObject(at);
  });

  it("かべに向かって飛んでも、かべの手前で止まる（中に入らない）", () => {
    const { s } = run(8 * TS, 8 * TS, 500, 0);
    expect(s.x).toBeLessThanOrEqual(10 * TS - SOUL_R);
  });

  it("どの向きに はじけても、木・岩・池の中には入らない", () => {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      run(16 * TS, 9 * TS, Math.cos(a) * 450, Math.sin(a) * 450, 3);
    }
  });

  it("池の上で生まれた魂は（ふわりを池の上で倒したとき）、近くの岸へ出る", () => {
    const { s } = run(21 * TS + 16, 9 * TS + 16, 0, 0, 1);
    expect(solid(Math.floor(s.x / TS), Math.floor(s.y / TS))).toBe(false);
    expect(Math.hypot(s.x - (21 * TS + 16), s.y - (9 * TS + 16))).toBeLessThan(TS * 2.5);
  });
});
