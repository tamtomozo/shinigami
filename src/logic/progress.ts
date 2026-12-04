// ランク・体の取りもどし・保存。画面とは切り離して、テストで確かめられるようにする。
import { BODY_PARTS, TUNE, type BodyPartId } from "../config";

export interface SaveData {
  /** いま使えるおくりポイント */
  points: number;
  /** これまでにためたおくりポイントの合計（使っても減らない。ランクはこれで決まる） */
  total: number;
  /** 取りもどした体の部分（取りもどした順） */
  body: BodyPartId[];
  /** はじめの お話を 見た */
  introSeen: boolean;
  /** 儀式を見たランク。これより上がったら儀式の場面を出す */
  rankSeen: number;
  /** 記録。かぎは「フィールド:ミッション」（例 nohara:normal） */
  best: Record<string, number>;
}

export function newSave(): SaveData {
  return { points: 0, total: 0, body: [], introSeen: false, rankSeen: 0, best: {} };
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

export type ReclaimCheck =
  | { ok: true; cost: number }
  | { ok: false; reason: "have" | "rank" | "points"; cost: number };

/** 次に取りもどすときの値段（何こ目かで決まる。どの部分でも同じ） */
export function nextBodyCost(save: SaveData): number {
  return TUNE.bodyCost[Math.min(save.body.length, TUNE.bodyCost.length - 1)];
}

/** いまのランクで 取りもどせる数 */
export const bodyLimitFor = (total: number) => TUNE.bodyLimit[rankFor(total)];

/** その部分を いま取りもどせるか */
export function checkReclaim(save: SaveData, id: BodyPartId): ReclaimCheck {
  const cost = nextBodyCost(save);
  if (save.body.includes(id)) return { ok: false, reason: "have", cost: 0 };
  if (save.body.length >= bodyLimitFor(save.total)) return { ok: false, reason: "rank", cost };
  if (save.points < cost) return { ok: false, reason: "points", cost };
  return { ok: true, cost };
}

export function reclaim(save: SaveData, id: BodyPartId): SaveData {
  const c = checkReclaim(save, id);
  if (!c.ok) return save;
  return { ...save, points: save.points - c.cost, body: [...save.body, id] };
}

/** 鎌・ランタン・マントを買っていたころの保存を、取りもどした体に直す */
export function migrateLevels(levels: Partial<Record<"scythe" | "lantern" | "cloak", number>>): BodyPartId[] {
  const out: BodyPartId[] = [];
  const steps: Record<string, [BodyPartId, BodyPartId]> = { scythe: ["armR", "armL"], lantern: ["heart", "back"], cloak: ["legR", "legL"] };
  for (const [k, parts] of Object.entries(steps)) {
    const lv = levels[k as keyof typeof levels] ?? 0;
    for (let i = 0; i < Math.min(lv, 2); i++) out.push(parts[i]);
  }
  return out;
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
    const d = JSON.parse(raw) as Partial<SaveData> & { levels?: Record<string, number> };
    const base = newSave();
    const known = new Set(BODY_PARTS.map((p) => p.id));
    const body = (d.body ?? migrateLevels(d.levels ?? {})).filter((id) => known.has(id));
    // 前から遊んでいた人には、はじめの お話を出さない
    const introSeen = d.introSeen ?? (d.total ?? 0) > 0;
    const { levels: _old, ...rest } = d;
    return { ...base, ...rest, body, introSeen, best: migrateBest(d.best ?? {}) };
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
