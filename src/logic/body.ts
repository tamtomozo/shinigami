// 取りもどした体の効き目。画面とは切り離して、テストで確かめられるようにする。
//   どの部分を どの順で取りもどしても、効き目は「持っている部分」だけで決まる。
import { TUNE, type BodyPartId } from "../config";

export type Body = readonly BodyPartId[];

const has = (b: Body, id: BodyPartId) => b.includes(id);
/** 浮動小数の誤差を消す */
const fix = (v: number) => Math.round(v * 1e6) / 1e6;

/** 鎌：右うでで とどく距離と はやさ、左うでで 強さ */
export function scytheOf(b: Body) {
  const s = TUNE.scythe;
  let range: number = s.range;
  let dmg: number = s.dmg;
  let coolSec: number = s.coolSec;
  if (has(b, "armR")) {
    range += 16;
    coolSec -= 0.06;
  }
  if (has(b, "armL")) {
    range += 16;
    dmg += 1;
    coolSec -= 0.04;
  }
  return { range, dmg, coolSec: fix(coolSec) };
}

/** 連れて歩ける魂の数：心臓 +30、せなか +40 */
export function carryCapOf(b: Body): number {
  return TUNE.carryCap + (has(b, "heart") ? 30 : 0) + (has(b, "back") ? 40 : 0);
}

/** 攻撃を受けたときに散らばる割合：あし1本ごとに 0.1 へる */
export function scatterRateOf(b: Body): number {
  const legs = (has(b, "legR") ? 1 : 0) + (has(b, "legL") ? 1 : 0);
  return fix(TUNE.scatterRate - 0.1 * legs);
}

/** 夜に 自分のまわりが見える広さの倍率 */
export function sightOf(b: Body): number {
  return has(b, "eyes") ? TUNE.eyesSight : 1;
}
