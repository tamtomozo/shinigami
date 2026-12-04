// フィールド（野外のステージ）。1つ＝1まとまりで定義し、地獄の門の地図から選ぶ。
//   入るたびに 種（seed）を変えて作るので、毎回ちがう形になる（泉の場所も変わる）。
//   フィールドごとの「らしさ」（林の多さ・池の多さ・出る魔物）は FieldDef で決まる。
//   同じ種からは いつも同じ形になるので、テストで確かめられる。
//
//   文字の地図
//   .  草　,  花　p  土の道　s  石だたみ（泉のふち）　~  流転の泉
//   T  木（通れない）　R  岩（通れない）　w  池（歩く魔物と死神は通れない。飛ぶ魔物は通れる）
import { TUNE } from "../config";
import type { SaveData } from "./progress";

export const TS = 32;

export type FieldLook = "meadow" | "forest" | "marsh";

export interface FieldDef {
  id: string;
  name: string;
  /** 地図で出す説明 */
  desc: string;
  /** 大きさ（タイル） */
  w: number;
  h: number;
  /** 流転の泉の半径（タイル）。場所は入るたびに変わる */
  springR: number;
  /** 木のかたまりの数と、かたまりの半径（タイル） */
  groves: number;
  groveSize: [number, number];
  rocks: number;
  ponds: number;
  flowers: number;
  /** 泉から外へのびる土の道の数 */
  paths: number;
  /** 魔物の出やすさ（魔物の種類の id → 重み） */
  enemies: Record<string, number>;
  /** 地図の上の場所（960×540 の画面の座標） */
  mapPos: { x: number; y: number };
  /** このフィールドの「ふつうの回収」をクリアすると、行けるようになる */
  unlockAfter?: string;
  look: FieldLook;
}

export const FIELDS: FieldDef[] = [
  {
    id: "nohara",
    name: "しずかな野原",
    desc: "ひらけた 草原。はじめての 回収に",
    w: 52,
    h: 36,
    springR: 2.5,
    groves: 12,
    groveSize: [1, 3],
    rocks: 16,
    ponds: 1,
    flowers: 140,
    paths: 3,
    enemies: { urotsuki: 3, hanekko: 1, fuwari: 1 },
    mapPos: { x: 310, y: 340 },
    look: "meadow",
  },
  {
    id: "mori",
    name: "ゆうやみの森",
    desc: "木が しげって 見通しが わるい。はねっこが 多い",
    w: 54,
    h: 40,
    springR: 2.5,
    groves: 34,
    groveSize: [2, 4],
    rocks: 10,
    ponds: 0,
    flowers: 50,
    paths: 4,
    enemies: { urotsuki: 2, hanekko: 3, fuwari: 1 },
    mapPos: { x: 540, y: 180 },
    unlockAfter: "nohara",
    look: "forest",
  },
  {
    id: "shitsugen",
    name: "きりの湿原",
    desc: "池が 多い。ふわりは 池の上も 飛んでくる",
    w: 56,
    h: 40,
    springR: 2.5,
    groves: 9,
    groveSize: [1, 3],
    rocks: 8,
    ponds: 10,
    flowers: 70,
    paths: 4,
    enemies: { urotsuki: 1, hanekko: 1, fuwari: 3 },
    mapPos: { x: 790, y: 330 },
    unlockAfter: "mori",
    look: "marsh",
  },
];

export const fieldById = (id: string) => FIELDS.find((f) => f.id === id) ?? FIELDS[0];

/** 記録のかぎ（フィールドとミッションの組） */
export const recordKey = (fieldId: string, missionId: string) => `${fieldId}:${missionId}`;

/** 行けるフィールドか */
export function isFieldOpen(save: SaveData, def: FieldDef): boolean {
  return !def.unlockAfter || save.best[recordKey(def.unlockAfter, "normal")] !== undefined;
}

// ---------------------------------------------------------------- 地図を作る
export interface Field {
  def: FieldDef;
  /** この形を作った種 */
  seed: number;
  w: number;
  h: number;
  /** tiles[ty][tx] */
  tiles: string[][];
  /** 死神のスタート（足もと・ピクセル） */
  start: { x: number; y: number };
  /** 泉の中心と半径（ピクセル） */
  spring: { x: number; y: number; r: number };
  /** 魔物が出てくる裂け目（ピクセル） */
  rifts: { x: number; y: number }[];
}

/** 死神と歩く魔物が通れないタイル */
export const isBlocked = (c: string) => c === "T" || c === "R" || c === "w" || c === "~";
/** 飛ぶ魔物も通れないタイル（いまは無し。外のはしだけ） */
export const isFlyBlocked = (_c: string) => false;

export function tileOf(f: Field, tx: number, ty: number): string {
  if (tx < 0 || ty < 0 || tx >= f.w || ty >= f.h) return "T";
  return f.tiles[ty][tx];
}

/** 決まった種から、毎回同じ並びの数を出す */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 外まわりの木の厚さ（タイル） */
const BORDER = 2;

/** 入るたびに使う、新しい種 */
export const randomSeed = () => Math.floor(Math.random() * 0x7fffffff);

/** 遊べる形か（裂け目がじゅうぶんあり、歩ける所が広い） */
export function isPlayable(f: Field): boolean {
  let open = 0;
  for (const row of f.tiles) for (const c of row) if (!isBlocked(c)) open++;
  return f.rifts.length >= MIN_RIFTS && open / (f.w * f.h) > 0.42;
}

const MIN_RIFTS = 6;

/**
 * 種から フィールドを作る。まれに 遊びにくい形（林で ふさがれて せまい など）になったら、
 * 種をずらして 作りなおす。
 */
export function generateField(def: FieldDef, seed: number): Field {
  let f = buildField(def, seed);
  for (let i = 1; i < 30 && !isPlayable(f); i++) f = buildField(def, seed + i * 7919);
  return f;
}

function buildField(def: FieldDef, seed: number): Field {
  const { w, h } = def;
  const rnd = seeded(seed);
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const g: string[][] = Array.from({ length: h }, () => Array<string>(w).fill("."));
  const inner = (x: number, y: number) => x >= BORDER && y >= BORDER && x < w - BORDER && y < h - BORDER;
  const set = (x: number, y: number, c: string) => {
    if (inner(x, y)) g[y][x] = c;
  };
  const blob = (cx: number, cy: number, r: number, c: string, fill: number) => {
    for (let dy = -r - 1; dy <= r + 1; dy++)
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= r - 0.5 || (d <= r + 0.4 && rnd() < fill)) set(cx + dx, cy + dy, c);
      }
  };

  // 外まわりは森（ところどころ 1マス はみ出す）
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (edge < BORDER || (edge === BORDER && rnd() < 0.35)) g[y][x] = "T";
    }
  // 流転の泉の場所（外まわりから はなす）
  const S = {
    tx: ri(BORDER + 7, w - BORDER - 8),
    ty: ri(BORDER + 5, h - BORDER - 6),
    r: def.springR,
  };

  // 林・池・岩・花
  for (let i = 0; i < def.groves; i++) blob(ri(3, w - 4), ri(3, h - 4), ri(def.groveSize[0], def.groveSize[1]), "T", 0.55);
  for (let i = 0; i < def.ponds; i++) blob(ri(4, w - 5), ri(4, h - 5), ri(1, 3), "w", 0.6);
  for (let i = 0; i < def.rocks; i++) {
    const x = ri(3, w - 4);
    const y = ri(3, h - 4);
    set(x, y, "R");
    if (rnd() < 0.3) set(x + 1, y, "R");
  }
  for (let i = 0; i < def.flowers; i++) {
    const x = ri(2, w - 3);
    const y = ri(2, h - 3);
    if (g[y][x] === ".") g[y][x] = ",";
  }

  // 泉から外へ、ふらふらとのびる土の道（林を切りひらいて、つながりやすくする）
  for (let i = 0; i < def.paths; i++) {
    let a = (i / def.paths) * Math.PI * 2 + rnd() * 0.8;
    let x = S.tx;
    let y = S.ty;
    for (let step = 0; step < 200; step++) {
      a += (rnd() - 0.5) * 0.7;
      x += Math.cos(a);
      y += Math.sin(a);
      const tx = Math.round(x);
      const ty = Math.round(y);
      if (!inner(tx, ty) || !inner(tx + 1, ty + 1)) break;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set(tx + dx, ty + dy, "p");
    }
  }

  // 流転の泉と、まわりの石だたみ
  const ringOut = S.r + 1.6;
  for (let dy = -Math.ceil(ringOut + 3); dy <= ringOut + 3; dy++)
    for (let dx = -Math.ceil(ringOut + 3); dx <= ringOut + 3; dx++) {
      const x = S.tx + dx;
      const y = S.ty + dy;
      if (!inner(x, y)) continue;
      // タイルの真ん中で はかる（泉の中心はタイルの左上の角）
      const d = Math.hypot(x + 0.5 - S.tx, y + 0.5 - S.ty);
      if (d < S.r) g[y][x] = "~";
      else if (d < ringOut) g[y][x] = "s";
      else if (d < ringOut + 2.5 && isBlocked(g[y][x])) g[y][x] = ".";
    }

  // スタートは泉の右どなりの石だたみ（右がふさがっていたら左）
  let sx = Math.floor(S.tx + S.r + 0.5);
  if (!inner(sx + 1, S.ty)) sx = Math.floor(S.tx - S.r - 1);
  const startTile = { tx: sx, ty: Math.floor(S.ty) };

  // 歩いて行けない場所は木でうめる（魂や魔物が取りに行けない所に出ないように）
  const reach = flood(g, startTile.tx, startTile.ty);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!reach[y][x] && !isBlocked(g[y][x])) g[y][x] = "T";

  // 裂け目：泉から離れた、まわりがひらけた所。たがいに離す
  const spring = { x: S.tx * TS, y: S.ty * TS, r: S.r * TS };
  const cands: { tx: number; ty: number }[] = [];
  for (let y = BORDER; y < h - BORDER; y++)
    for (let x = BORDER; x < w - BORDER; x++) {
      if (!reach[y][x]) continue;
      const open = [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => !isBlocked(g[y + dy][x + dx])));
      const far = Math.hypot((x + 0.5) * TS - spring.x, (y + 0.5) * TS - spring.y) > TUNE.safeRadius + TS * 3;
      if (open && far) cands.push({ tx: x, ty: y });
    }
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  const rifts: { x: number; y: number }[] = [];
  for (const c of cands) {
    if (rifts.length >= 9) break;
    const x = (c.tx + 0.5) * TS;
    const y = (c.ty + 0.5) * TS;
    if (rifts.every((r) => Math.hypot(r.x - x, r.y - y) > TS * 8)) rifts.push({ x, y });
  }

  return {
    def,
    seed,
    w,
    h,
    tiles: g,
    start: { x: (startTile.tx + 0.5) * TS, y: (startTile.ty + 0.5) * TS },
    spring,
    rifts,
  };
}

/** (sx, sy) から歩いて行ける所 */
export function flood(g: string[][], sx: number, sy: number): boolean[][] {
  const h = g.length;
  const w = g[0].length;
  const seen = g.map((row) => row.map(() => false));
  const stack = [[sx, sy]];
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= w || y >= h || seen[y][x] || isBlocked(g[y][x])) continue;
    seen[y][x] = true;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}
