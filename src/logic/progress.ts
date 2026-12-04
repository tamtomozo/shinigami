// ランク・お店・保存。画面とは切り離して、テストで確かめられるようにする。
import { TUNE, type UpgradeKind } from "../config";

export interface SaveData {
  /** いま使えるおくりポイント */
  points: number;
  /** これまでにためたおくりポイントの合計（使っても減らない。ランクはこれで決まる） */
  total: number;
  levels: Record<UpgradeKind, number>;
  /** 儀式を見たランク。これより上がったら儀式の場面を出す */
  rankSeen: number;
  /** 記録。かぎは「フィールド:ミッション」（例 nohara:normal） */
  best: Record<string, number>;
}

export function newSave(): SaveData {
  return { points: 0, total: 0, levels: { scythe: 0, lantern: 0, cloak: 0 }, rankSeen: 0, best: {} };
}

export function rankFor(total: number): number {
  let r = 0;
  TUNE.rankPoints.forEach((p, i) => {
    if (total >= p) r = i;
  });
  return r;
}

/** 次のランクまでのポイント。最高ランクなら null */
export function pointsToNextRank(total: number): number | null {
  const next = TUNE.rankPoints[rankFor(total) + 1];
  return next === undefined ? null : next - total;
}

export type BuyCheck = { ok: true; cost: number } | { ok: false; reason: "max" | "rank" | "points"; cost: number };

/** 次の段階が買えるか。段階 n（0から）は、ランク n になると買える */
export function checkBuy(save: SaveData, kind: UpgradeKind): BuyCheck {
  const next = save.levels[kind] + 1;
  if (next >= TUNE.upgradeCost.length) return { ok: false, reason: "max", cost: 0 };
  const cost = TUNE.upgradeCost[next];
  if (rankFor(save.total) < next) return { ok: false, reason: "rank", cost };
  if (save.points < cost) return { ok: false, reason: "points", cost };
  return { ok: true, cost };
}

export function buy(save: SaveData, kind: UpgradeKind): SaveData {
  const c = checkBuy(save, kind);
  if (!c.ok) return save;
  return { ...save, points: save.points - c.cost, levels: { ...save.levels, [kind]: save.levels[kind] + 1 } };
}

export function addPoints(save: SaveData, pts: number): SaveData {
  return { ...save, points: save.points + pts, total: save.total + pts };
}

const KEY = "shinigami-save-v1";

/** フィールドを選べるようになる前の記録（かぎがミッションだけ）は、しずかな野原の記録にする */
export function migrateBest(best: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(best)) {
    const key = k.includes(":") ? k : `nohara:${k}`;
    out[key] = Math.max(out[key] ?? v, v);
  }
  return out;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return newSave();
    const d = JSON.parse(raw) as Partial<SaveData>;
    const base = newSave();
    return { ...base, ...d, levels: { ...base.levels, ...d.levels }, best: migrateBest(d.best ?? {}) };
  } catch {
    return newSave();
  }
}

export function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // 保存できない環境（プライベートモードなど）でも遊べるようにする
  }
}
