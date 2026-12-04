// 散らばった魂・魔物から出た魂の動き（見下ろし）。画面とは切り離して、テストで確かめられるようにする。
//   はじけ出たいきおいで地面の上をすべり、だんだん遅くなって止まる。
//   木・岩・池・泉の中には入らない（中で生まれたら、いちばん近いあいた所へ出す）。
import { TUNE } from "../config";

export interface SoulBody {
  /** 地面の上の場所 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 止まっている */
  landed: boolean;
}

export interface SoulWorld {
  /** タイルの大きさ（ピクセル） */
  ts: number;
  /** 通りぬけられないタイルか */
  solid(tx: number, ty: number): boolean;
  /** 魂が動ける範囲 */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** 魂の半径（かべの手前で、これだけ離れて止まる） */
export const SOUL_R = 6;

export function stepSoul(s: SoulBody, dt: number, w: SoulWorld) {
  const r = SOUL_R;
  const tile = (v: number) => Math.floor(v / w.ts);
  const solidAt = (x: number, y: number) => w.solid(tile(x), tile(y));

  if (solidAt(s.x, s.y)) pushOut(s, w);
  if (s.landed) {
    s.vx = 0;
    s.vy = 0;
    return;
  }

  const damp = Math.pow(TUNE.soulFriction, dt);
  s.vx *= damp;
  s.vy *= damp;

  // 横、縦の順に動かす。かべに当たったら、少しはね返る
  const nx = s.x + s.vx * dt;
  if (s.vx !== 0 && solidAt(nx + Math.sign(s.vx) * r, s.y)) s.vx *= -0.4;
  else s.x = nx;
  const ny = s.y + s.vy * dt;
  if (s.vy !== 0 && solidAt(s.x, ny + Math.sign(s.vy) * r)) s.vy *= -0.4;
  else s.y = ny;
  s.x = Math.max(w.minX + r, Math.min(w.maxX - r, s.x));
  s.y = Math.max(w.minY + r, Math.min(w.maxY - r, s.y));

  if (Math.hypot(s.vx, s.vy) < TUNE.soulStopSpeed) {
    s.vx = 0;
    s.vy = 0;
    s.landed = true;
  }
}

/** かべの中にいるとき、いちばん近いあいたタイルの真ん中へ出す */
function pushOut(s: SoulBody, w: SoulWorld) {
  const tx0 = Math.floor(s.x / w.ts);
  const ty0 = Math.floor(s.y / w.ts);
  for (let rad = 1; rad < 16; rad++) {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad || w.solid(tx0 + dx, ty0 + dy)) continue;
        const x = (tx0 + dx + 0.5) * w.ts;
        const y = (ty0 + dy + 0.5) * w.ts;
        const d = Math.hypot(x - s.x, y - s.y);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
    if (best) {
      s.x = best.x;
      s.y = best.y;
      return;
    }
  }
}
