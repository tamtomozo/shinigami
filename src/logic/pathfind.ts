// 魔物の道さがし。画面とは切り離して、テストで確かめられるようにする。
//   死神のいるマスから「そこまで何歩か」をフィールドぜんたいに数えておき（流れの表）、
//   歩く魔物は 歩数が少なくなるほうへ進む。木や池があっても回りこめる。
//   まっすぐ見通せるときは、まっすぐ向かう（遠回りしない）。

export type BlockedFn = (tx: number, ty: number) => boolean;

export interface Flow {
  w: number;
  h: number;
  /** 目的のマス */
  gx: number;
  gy: number;
  /** マスごとの歩数（行けないマスは -1） */
  dist: Int32Array;
}

/** 8方向（ななめは 角をけずらないときだけ） */
const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

/** ななめに進めるか（となりの2マスが両方あいているときだけ。角に引っかからない） */
function canStep(blocked: BlockedFn, x: number, y: number, dx: number, dy: number) {
  if (blocked(x + dx, y + dy)) return false;
  if (dx !== 0 && dy !== 0 && (blocked(x + dx, y) || blocked(x, y + dy))) return false;
  return true;
}

/** (gx, gy) までの歩数を、ぜんぶのマスについて数える（ななめは 1.4 歩を 14、まっすぐを 10 と数える） */
export function buildFlow(w: number, h: number, blocked: BlockedFn, gx: number, gy: number): Flow {
  const dist = new Int32Array(w * h).fill(-1);
  const flow: Flow = { w, h, gx, gy, dist };
  if (gx < 0 || gy < 0 || gx >= w || gy >= h) return flow;
  // 歩数が小さい順に広げる（ダイクストラ。重さは 10 と 14 だけなので かごを2つ使う）
  const buckets: number[][] = [];
  const push = (k: number, d: number) => {
    (buckets[d] ??= []).push(k);
  };
  dist[gy * w + gx] = 0;
  push(gy * w + gx, 0);
  for (let d = 0; d < buckets.length; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const k of list) {
      if (dist[k] !== d) continue;
      const x = k % w;
      const y = (k - x) / w;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !canStep(blocked, x, y, dx, dy)) continue;
        const nd = d + (dx && dy ? 14 : 10);
        const nk = ny * w + nx;
        if (dist[nk] === -1 || nd < dist[nk]) {
          dist[nk] = nd;
          push(nk, nd);
        }
      }
    }
  }
  return flow;
}

export const flowAt = (f: Flow, tx: number, ty: number) =>
  tx < 0 || ty < 0 || tx >= f.w || ty >= f.h ? -1 : f.dist[ty * f.w + tx];

/** (tx, ty) から 1歩すすむマス。行けないときは null */
export function nextStep(f: Flow, blocked: BlockedFn, tx: number, ty: number): { tx: number; ty: number } | null {
  const here = flowAt(f, tx, ty);
  let best: { tx: number; ty: number } | null = null;
  let bd = here < 0 ? Infinity : here;
  for (const [dx, dy] of DIRS) {
    const d = flowAt(f, tx + dx, ty + dy);
    if (d < 0 || d >= bd || !canStep(blocked, tx, ty, dx, dy)) continue;
    bd = d;
    best = { tx: tx + dx, ty: ty + dy };
  }
  return best;
}

/**
 * (x0,y0) から (x1,y1) まで、はば 2r のからだが まっすぐ通れるか。
 * 線の真ん中と、左右 r ずつずらした線の上を 少しずつ調べる。
 */
export function lineClear(blocked: BlockedFn, ts: number, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return true;
  const nx = -dy / len;
  const ny = dx / len;
  const n = Math.ceil(len / 8);
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const x = x0 + dx * k;
    const y = y0 + dy * k;
    for (const o of [0, r, -r]) {
      if (blocked(Math.floor((x + nx * o) / ts), Math.floor((y + ny * o) / ts))) return false;
    }
  }
  return true;
}

/**
 * 魔物が いま向かうべき点。
 * まっすぐ見通せれば目的地そのもの。見通せなければ、流れの表にそって何歩か先まで見て、
 * まっすぐ行ける いちばん先のマスの真ん中（角をなめらかに回る）。行き先がなければ null。
 */
export function waypoint(
  f: Flow,
  blocked: BlockedFn,
  ts: number,
  from: { x: number; y: number },
  goal: { x: number; y: number },
  r: number,
  lookAhead = 6,
): { x: number; y: number } | null {
  if (lineClear(blocked, ts, from.x, from.y, goal.x, goal.y, r)) return goal;
  let tx = Math.floor(from.x / ts);
  let ty = Math.floor(from.y / ts);
  let best: { x: number; y: number } | null = null;
  for (let i = 0; i < lookAhead; i++) {
    const s = nextStep(f, blocked, tx, ty);
    if (!s) break;
    tx = s.tx;
    ty = s.ty;
    const c = { x: (tx + 0.5) * ts, y: (ty + 0.5) * ts };
    // 1歩目は かならず使う（からだの はばのぶん見通せなくても、そのマスへは行ける）
    if (i === 0 || lineClear(blocked, ts, from.x, from.y, c.x, c.y, r)) best = c;
    else break;
    if (tx === f.gx && ty === f.gy) break;
  }
  return best;
}
