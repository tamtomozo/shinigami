import { describe, expect, it } from "vitest";
import { TUNE } from "../src/config";
import { SOUL_R, stepSoul, type SoulBody, type SoulWorld } from "../src/logic/soulPhysics";

// 小さなステージ（タイル32）：床は15段目から下。
//   足場（=）：12段目の 3〜7列   ブロック（#）：13〜14段目の 10〜14列（5マス幅）
const TS = 32;
const GROUND_TOP = 15 * TS; // 480
const world: SoulWorld = {
  ts: TS,
  solid: (tx, ty) => ty >= 15 || (ty >= 13 && ty <= 14 && tx >= 10 && tx <= 14) || tx < 0 || tx >= 30,
  platform: (tx, ty) => ty === 12 && tx >= 3 && tx <= 7,
  minX: 0,
  maxX: 30 * TS,
};

function drop(x: number, y: number, vx: number, vy: number, sec = 15) {
  const s: SoulBody = { x, y, vx, vy, landed: false };
  let maxFall = 0;
  let landedAt = -1;
  for (let i = 0; i < sec * 60; i++) {
    stepSoul(s, 1 / 60, world);
    maxFall = Math.max(maxFall, s.vy);
    if (s.landed && landedAt < 0) landedAt = i / 60;
    // どの瞬間も、かべやブロックの中に入っていない
    expect(world.solid(Math.floor(s.x / TS), Math.floor(s.y / TS))).toBe(false);
  }
  return { s, maxFall, landedAt };
}

describe("魂はゆっくり落ちて、床や足場で止まる", () => {
  it("高いところで出ても、床まで落ちて止まる", () => {
    const { s, landedAt } = drop(600, 120, 0, -200);
    expect(s.landed).toBe(true);
    expect(s.y).toBe(GROUND_TOP - SOUL_R);
    expect(landedAt).toBeGreaterThan(3); // ゆっくり（360ピクセルを3秒以上かけて）
  });

  it("落ちる速さは上限をこえない（ゆっくり）", () => {
    const { maxFall } = drop(600, 60, 0, 0);
    expect(maxFall).toBeLessThanOrEqual(TUNE.soulFallSpeed);
  });

  it("足場の上で出た魂は、足場に乗る", () => {
    const { s } = drop(5 * TS, 12 * TS - 60, 0, 0);
    expect(s.landed).toBe(true);
    expect(s.y).toBe(12 * TS - SOUL_R);
  });

  it("足場の下から上向きに飛んでも、足場をすりぬけて上にはひっかからない", () => {
    const { s } = drop(5 * TS, 12 * TS + 20, 0, -60);
    expect(s.landed).toBe(true);
    expect(s.y).toBe(GROUND_TOP - SOUL_R);
  });

  it("ブロックへ横に飛んでも中に入らず、手前の床に落ちる", () => {
    const { s } = drop(10 * TS - 30, GROUND_TOP - 20, 400, 0);
    expect(s.landed).toBe(true);
    expect(s.x).toBeLessThan(10 * TS);
    expect(s.y).toBe(GROUND_TOP - SOUL_R);
  });

  it("ブロックの上で出た魂は、ブロックの上に乗る", () => {
    const { s } = drop(12 * TS, 13 * TS - 40, 0, 0);
    expect(s.landed).toBe(true);
    expect(s.y).toBe(13 * TS - SOUL_R);
  });

  it("ブロックの中で生まれても、上へ押し出されてブロックの上に乗る", () => {
    const { s } = drop(12 * TS, 14 * TS + 10, 0, 0);
    expect(s.landed).toBe(true);
    expect(s.y).toBe(13 * TS - SOUL_R);
  });

  it("どの向き・速さではじけても、最後は必ず床か足場かブロックの上で止まる", () => {
    for (let i = 0; i < 300; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const sp = 120 + Math.random() * 300;
      const { s } = drop(100 + Math.random() * 700, 40 + Math.random() * 420, Math.cos(a) * sp, Math.sin(a) * sp, 20);
      expect(s.landed).toBe(true);
      const below = Math.floor((s.y + SOUL_R + 1) / TS);
      const tx = Math.floor(s.x / TS);
      expect(world.solid(tx, below) || world.platform(tx, below)).toBe(true);
    }
  });
});
