// 魂の数の計算。画面とは切り離して、テストで確かめられるようにする。
import { TUNE } from "../config";

export type Tier = "odama" | "tama" | "hitodama";
export const TIER_VALUE: Record<Tier, number> = { odama: 10, tama: 5, hitodama: 1 };

/** 浮動小数の誤差（10×0.3=3.0000000000000004 など）を消す */
const fix = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * 持っている数から、列の並びを作る。大きい魂ほど死神の近く（配列の先頭）。
 * 1・5・10 のお金と同じ数え方で、なるべく大きい魂にまとめる。
 */
export function composeTrail(count: number): Tier[] {
  const n = Math.max(0, Math.floor(count));
  const odama = Math.floor(n / 10);
  const tama = Math.floor((n % 10) / 5);
  const hitodama = n % 5;
  return [
    ...Array<Tier>(odama).fill("odama"),
    ...Array<Tier>(tama).fill("tama"),
    ...Array<Tier>(hitodama).fill("hitodama"),
  ];
}

export function countTiers(count: number): Record<Tier, number> {
  const n = Math.max(0, Math.floor(count));
  return { odama: Math.floor(n / 10), tama: Math.floor((n % 10) / 5), hitodama: n % 5 };
}

/** 攻撃を受けたときに散らばる数。1個でも持っていれば最低1個（切り上げ） */
export function scatterCount(count: number, rate: number): number {
  if (count <= 0) return 0;
  return Math.min(count, Math.max(1, Math.ceil(fix(count * rate))));
}

/** まとめて流したときの倍率 */
export function bonusMultiplier(count: number): number {
  for (const s of TUNE.bonusSteps) if (count >= s.min) return s.mult;
  return 1;
}

/** 流した数 → おくりポイント（端数は切り捨て） */
export function sendPoints(count: number): number {
  return Math.floor(fix(count * bonusMultiplier(count)));
}

/** 持っている数 → 魔物が気づく範囲の倍率（＝列の光の強さ） */
export function awarenessScale(count: number): number {
  for (const s of TUNE.awareSteps) if (count >= s.min) return s.scale;
  return 1;
}
