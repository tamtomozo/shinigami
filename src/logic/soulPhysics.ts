// 散らばった魂・魔物から出た魂の動き。画面とは切り離して、テストで確かめられるようにする。
//   はじけ出たいきおいはすぐ弱まり、そのあと ゆっくり落ちて、床や足場の上で止まる。
//   かべやブロックの中には入らない（どこで倒しても取りに行ける）。
import { TUNE } from "../config";

export interface SoulBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 床や足場の上に止まっている */
  landed: boolean;
}

export interface SoulWorld {
  /** タイルの大きさ（ピクセル） */
  ts: number;
  /** 通りぬけられないタイルか */
  solid(tx: number, ty: number): boolean;
  /** 上に乗れる足場か（下からは通りぬける） */
  platform(tx: number, ty: number): boolean;
  /** 魂が動ける左右のはし */
  minX: number;
  maxX: number;
}

/** 魂の半径（床に乗ったとき、中心が床からこれだけ上になる） */
export const SOUL_R = 6;

export function stepSoul(s: SoulBody, dt: number, w: SoulWorld) {
  const r = SOUL_R;
  const tile = (v: number) => Math.floor(v / w.ts);
  const solidAt = (x: number, y: number) => w.solid(tile(x), tile(y));

  // ブロックの中にいるとき（中で生まれたときなど）は、まず上へ押し出す
  while (solidAt(s.x, s.y) && s.y > 0) s.y = tile(s.y) * w.ts - r;

  if (s.landed) {
    s.vx = 0;
    s.vy = 0;
    // 足元がなくなっていたら、また落ちる
    const tx = tile(s.x);
    const ty = tile(s.y + r + 1);
    if (!w.solid(tx, ty) && !w.platform(tx, ty)) s.landed = false;
    return;
  }

  // はじけたいきおいを弱める（横と上向き）。下向きは重さで ゆっくり落ちる
  const damp = Math.pow(0.04, dt);
  s.vx *= damp;
  if (s.vy < 0) s.vy *= damp;
  s.vy = Math.min(s.vy + TUNE.soulGravity * dt, TUNE.soulFallSpeed);

  // 横：かべに当たったら止まる
  const nx = s.x + s.vx * dt;
  if (s.vx !== 0 && solidAt(nx + Math.sign(s.vx) * r, s.y)) s.vx = 0;
  else s.x = nx;
  s.x = Math.max(w.minX + r, Math.min(w.maxX - r, s.x));

  // 縦
  const prevBottom = s.y + r;
  const ny = s.y + s.vy * dt;
  if (s.vy > 0) {
    const ty = tile(ny + r);
    const tx = tile(s.x);
    if (w.solid(tx, ty) || (w.platform(tx, ty) && prevBottom <= ty * w.ts + 1)) {
      s.y = ty * w.ts - r;
      s.vy = 0;
      s.vx = 0;
      s.landed = true;
      return;
    }
  } else if (s.vy < 0 && solidAt(s.x, ny - r)) {
    s.vy = 0;
    return;
  }
  s.y = Math.max(30, ny);
}
