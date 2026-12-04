// 見下ろし画面で歩くときの当たり判定。画面とは切り離して、テストで確かめられるようにする。
import { TS } from "./fields";

/** 足もとの箱（左上と大きさ）。上から見て、地面にふれている部分 */
export interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
}

export type SolidFn = (tx: number, ty: number) => boolean;

/** 横→縦の順に動かして、通れないタイルにめりこまないようにする。当たった向きを返す */
export function moveBody(b: Body, dt: number, solid: SolidFn): { hitX: boolean; hitY: boolean } {
  let hitX = false;
  let hitY = false;
  b.x += b.vx * dt;
  {
    const y0 = Math.floor(b.y / TS);
    const y1 = Math.floor((b.y + b.h - 1) / TS);
    if (b.vx > 0) {
      const tx = Math.floor((b.x + b.w) / TS);
      for (let ty = y0; ty <= y1; ty++)
        if (solid(tx, ty)) {
          b.x = tx * TS - b.w;
          hitX = true;
          break;
        }
    } else if (b.vx < 0) {
      const tx = Math.floor(b.x / TS);
      for (let ty = y0; ty <= y1; ty++)
        if (solid(tx, ty)) {
          b.x = (tx + 1) * TS;
          hitX = true;
          break;
        }
    }
  }
  b.y += b.vy * dt;
  {
    const x0 = Math.floor(b.x / TS);
    const x1 = Math.floor((b.x + b.w - 1) / TS);
    if (b.vy > 0) {
      const ty = Math.floor((b.y + b.h) / TS);
      for (let tx = x0; tx <= x1; tx++)
        if (solid(tx, ty)) {
          b.y = ty * TS - b.h;
          hitY = true;
          break;
        }
    } else if (b.vy < 0) {
      const ty = Math.floor(b.y / TS);
      for (let tx = x0; tx <= x1; tx++)
        if (solid(tx, ty)) {
          b.y = (ty + 1) * TS;
          hitY = true;
          break;
        }
    }
  }
  return { hitX, hitY };
}
