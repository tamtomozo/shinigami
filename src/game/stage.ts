// ステージ：文字の地図から作る。
//   # かべ・床   = 下から通りぬけられる足場   ~ 流転の川
//   P 死神のスタート   @ 魔物が出てくる裂け目   . なにもない
import { ctx, glow, H, W } from "./canvas";

export const TS = 32;
export const ROWS = 17;

// 左から順につなげる。1つのかたまりは下そろえ（足りない上の行は空になる）
const CHUNKS = [
  // 川と川岸（安全地帯）
  `
............
............
............
............
............
............
.....P......
~~~~########
~~~~########`,
  // ゆるやかな足場
  `
..........................
..........................
..............=====.......
..........................
..........................
.......=====..........@...
..........................
##########################
##########################`,
  // 段と小さなくぼみ
  `
..............................
...........@..................
.........======...............
..............................
..............................
....###...............###.....
....###......@........###.....
####################....######
##############################`,
  // 高い足場
  `
............................
...................@........
....======.......=====......
............................
.............@..............
..........#####.............
..........#####.........@...
############################
############################`,
  // おくのかべ
  `
.......................#
.......................#
..........=====........#
.......................#
....@..................#
.......................#
...........@...........#
########################
########################`,
];

export interface Stage {
  w: number;
  rows: string[][];
  start: { x: number; y: number };
  rifts: { x: number; y: number }[];
  /** 死神が進める左はし（川のふち） */
  leftLimit: number;
  /** ここより左に立つと、魂を川に流す */
  bankX: number;
  /** ここより左に魔物は入れない */
  safeX: number;
  /** 魂が流れこむ場所 */
  riverPoint: { x: number; y: number };
}

export function buildStage(): Stage {
  const rows: string[] = Array(ROWS).fill("");
  for (const chunk of CHUNKS) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter((l) => l.length);
    const w = Math.max(...lines.map((l) => l.length));
    const pad = ROWS - lines.length;
    for (let r = 0; r < ROWS; r++) rows[r] += (r < pad ? "" : lines[r - pad]).padEnd(w, ".");
  }
  const grid = rows.map((r) => r.split(""));
  let start = { x: 0, y: 0 };
  const rifts: { x: number; y: number }[] = [];
  let riverEnd = 0;
  grid.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c === "P") {
        start = { x: x * TS + TS / 2, y: (y + 1) * TS };
        row[x] = ".";
      } else if (c === "@") {
        rifts.push({ x: x * TS + TS / 2, y: y * TS + TS / 2 });
        row[x] = ".";
      } else if (c === "~") riverEnd = Math.max(riverEnd, x + 1);
    }),
  );
  return {
    w: grid[0].length,
    rows: grid,
    start,
    rifts,
    leftLimit: riverEnd * TS,
    bankX: (riverEnd + 4) * TS,
    safeX: (riverEnd + 7) * TS,
    riverPoint: { x: (riverEnd / 2) * TS, y: (ROWS - 2) * TS + 8 },
  };
}

export function tileAt(s: Stage, tx: number, ty: number): string {
  if (tx < 0 || tx >= s.w) return "#";
  if (ty < 0 || ty >= ROWS) return ".";
  return s.rows[ty][tx];
}
export const isSolid = (c: string) => c === "#";
export const isPlatform = (c: string) => c === "=";

export interface Body {
  x: number; // 左上
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  onGround: boolean;
}

/** 横→縦の順に動かして、床やかべにめりこまないようにする */
export function moveBody(s: Stage, b: Body, dt: number, dropThrough = false) {
  // 横
  b.x += b.vx * dt;
  const y0 = Math.floor(b.y / TS);
  const y1 = Math.floor((b.y + b.h - 1) / TS);
  if (b.vx > 0) {
    const tx = Math.floor((b.x + b.w) / TS);
    for (let ty = y0; ty <= y1; ty++)
      if (isSolid(tileAt(s, tx, ty))) {
        b.x = tx * TS - b.w;
        b.vx = 0;
        break;
      }
  } else if (b.vx < 0) {
    const tx = Math.floor(b.x / TS);
    for (let ty = y0; ty <= y1; ty++)
      if (isSolid(tileAt(s, tx, ty))) {
        b.x = (tx + 1) * TS;
        b.vx = 0;
        break;
      }
  }
  // 縦
  const prevBottom = b.y + b.h;
  b.y += b.vy * dt;
  b.onGround = false;
  const x0 = Math.floor(b.x / TS);
  const x1 = Math.floor((b.x + b.w - 1) / TS);
  if (b.vy > 0) {
    const ty = Math.floor((b.y + b.h) / TS);
    for (let tx = x0; tx <= x1; tx++) {
      const c = tileAt(s, tx, ty);
      const landPlat = isPlatform(c) && !dropThrough && prevBottom <= ty * TS + 1;
      if (isSolid(c) || landPlat) {
        b.y = ty * TS - b.h;
        b.vy = 0;
        b.onGround = true;
        break;
      }
    }
  } else if (b.vy < 0) {
    const ty = Math.floor(b.y / TS);
    for (let tx = x0; tx <= x1; tx++)
      if (isSolid(tileAt(s, tx, ty))) {
        b.y = (ty + 1) * TS;
        b.vy = 0;
        break;
      }
  }
}

/** 足元の少し先が床かどうか（魔物が崖で引き返すのに使う） */
export function groundAhead(s: Stage, b: Body, dir: number): boolean {
  const fx = dir > 0 ? b.x + b.w + 2 : b.x - 2;
  const c = tileAt(s, Math.floor(fx / TS), Math.floor((b.y + b.h + 2) / TS));
  return isSolid(c) || isPlatform(c);
}
export function wallAhead(s: Stage, b: Body, dir: number): boolean {
  const fx = dir > 0 ? b.x + b.w + 2 : b.x - 2;
  return isSolid(tileAt(s, Math.floor(fx / TS), Math.floor((b.y + b.h / 2) / TS)));
}

// ---------------------------------------------------------------- 描く
export function drawBackground(camX: number, t: number, dawn: number) {
  // dawn：0＝夜、1＝夜明け
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, mix("#140a2a", "#6b4a8a", dawn));
  g.addColorStop(1, mix("#2a1440", "#e89a6a", dawn));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 遠くの岩山（ゆっくり動く）
  ctx.fillStyle = "rgba(10,4,24,0.55)";
  for (let i = -1; i < 9; i++) {
    const x = i * 160 - ((camX * 0.25) % 160);
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + 80, 260 + Math.sin(i * 2.3) * 40);
    ctx.lineTo(x + 160, H);
    ctx.fill();
  }
  // ただよう光の粒
  for (let i = 0; i < 24; i++) {
    const x = (((i * 173 - camX * 0.5 + t * 8) % W) + W) % W;
    const y = 60 + ((i * 97) % 300) + Math.sin(t + i) * 8;
    ctx.fillStyle = `rgba(180,160,255,${0.15 + 0.1 * Math.sin(t * 2 + i)})`;
    ctx.fillRect(x, y, 2, 2);
  }
}

function mix(a: string, b: string, k: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(",")})`;
}

export function drawStage(s: Stage, camX: number, camY: number, t: number) {
  const tx0 = Math.max(0, Math.floor(camX / TS));
  const tx1 = Math.min(s.w - 1, Math.floor((camX + W) / TS));
  // 安全地帯のしるし（川の光がとどく範囲）
  const sx = s.safeX - camX;
  if (sx > 0) {
    const g = ctx.createLinearGradient(0, 0, sx, 0);
    g.addColorStop(0, "rgba(90,200,255,0.16)");
    g.addColorStop(1, "rgba(90,200,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, sx, H);
  }
  for (let ty = 0; ty < ROWS; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const c = s.rows[ty][tx];
      const x = tx * TS - camX;
      const y = ty * TS - camY;
      if (c === "#") {
        const top = tileAt(s, tx, ty - 1) !== "#";
        ctx.fillStyle = "#3a2a4e";
        ctx.fillRect(x, y, TS, TS);
        ctx.fillStyle = "#2c1f3c";
        ctx.fillRect(x + 2, y + 2, TS - 4, TS - 4);
        if (top) {
          ctx.fillStyle = "#6a5490";
          ctx.fillRect(x, y, TS, 4);
        }
      } else if (c === "=") {
        ctx.fillStyle = "#7a6098";
        ctx.fillRect(x, y, TS, 8);
        ctx.fillStyle = "#4a3866";
        ctx.fillRect(x + 4, y + 8, 4, 6);
        ctx.fillRect(x + TS - 8, y + 8, 4, 6);
      } else if (c === "~") {
        ctx.fillStyle = "#1a5a8a";
        ctx.fillRect(x, y, TS, TS);
        ctx.fillStyle = "rgba(140,220,255,0.5)";
        const off = (t * 40 + tx * 11 + ty * 7) % TS;
        ctx.fillRect(x + off - 6, y + 6 + (ty % 2) * 12, 10, 2);
      }
    }
  // 川の光
  const rp = s.riverPoint;
  glow(rp.x - camX, rp.y - camY, 120 + Math.sin(t * 2) * 8, "rgba(120,210,255,0.6)", 0.5);
  // 川岸の目印（ここに立つと流す）
  const bx = s.bankX - camX;
  ctx.fillStyle = "rgba(160,230,255,0.35)";
  ctx.fillRect(bx - 2, (ROWS - 2) * TS - camY - 40, 4, 40);
}
