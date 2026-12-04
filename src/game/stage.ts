// 見下ろし画面の共通の道具：歩く当たり判定・木や岩の描きかた・フィールドの描きかた
import { isBlocked, tileOf, TS, type Field, type FieldLook } from "../logic/fields";
import { circle, ctx, glow, H, W } from "./canvas";

export { TS };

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

/** タイルごとに決まった 0〜1 の数（模様のばらつきに使う） */
export function hash(x: number, y: number, k = 0) {
  let n = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** 物の足もとの影 */
export function shadow(x: number, y: number, rx: number, ry: number, a = 0.35) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ctx.fill();
}

/** 奥から手前の順に描くもの（足もとの y が小さい順） */
export interface Drawable {
  y: number;
  draw: () => void;
}

// ---------------------------------------------------------------- フィールドの色
interface Palette {
  grass: [string, string];
  tuft: string;
  flowers: string[];
  path: [string, string];
  stone: [string, string];
  pond: [string, string];
  leaf: [string, string, string];
  trunk: string;
  rock: [string, string];
  /** 地面にかける夜の色 */
  night: string;
}

const PALETTES: Record<FieldLook, Palette> = {
  meadow: {
    grass: ["#2d5236", "#30583a"],
    tuft: "#3f7048",
    flowers: ["#f0c8f0", "#fff3a8", "#a8d8ff"],
    path: ["#5a4a38", "#4f4132"],
    stone: ["#5e6170", "#53566a"],
    pond: ["#1c4060", "#2a5a80"],
    leaf: ["#1f4a2c", "#2b603a", "#3a7a4a"],
    trunk: "#4a3426",
    rock: ["#6a6a7a", "#8a8a9c"],
    night: "rgba(14,16,48,0.28)",
  },
  forest: {
    grass: ["#1f3e2a", "#22432e"],
    tuft: "#2f5a3a",
    flowers: ["#d8b0ff", "#ffe08a"],
    path: ["#4a3c2e", "#41352a"],
    stone: ["#565a68", "#4c5060"],
    pond: ["#183850", "#244e70"],
    leaf: ["#143520", "#1d482b", "#2a5e38"],
    trunk: "#3e2a1e",
    rock: ["#5e6070", "#7c7e90"],
    night: "rgba(10,12,40,0.36)",
  },
  marsh: {
    grass: ["#2e4a44", "#32504a"],
    tuft: "#46685c",
    flowers: ["#c8e8ff", "#f8d0e8"],
    path: ["#4e4a3e", "#454236"],
    stone: ["#5c6470", "#525a68"],
    pond: ["#16384a", "#24586e"],
    leaf: ["#1e3e36", "#2a5248", "#3a6a5c"],
    trunk: "#3a3028",
    rock: ["#646c78", "#848c98"],
    night: "rgba(12,18,46,0.3)",
  },
};

// ---------------------------------------------------------------- 木と岩（町でも使う）
export function drawTree(x: number, y: number, seed: number, leaf: [string, string, string], trunk: string) {
  // x, y は根もと
  const s = 0.85 + seed * 0.35;
  shadow(x, y - 2, 20 * s, 8 * s, 0.3);
  ctx.fillStyle = trunk;
  ctx.fillRect(x - 4, y - 16 * s, 8, 16 * s);
  circle(x, y - 30 * s, 20 * s, leaf[0]);
  circle(x - 7 * s, y - 34 * s, 13 * s, leaf[1]);
  circle(x + 8 * s, y - 31 * s, 12 * s, leaf[1]);
  circle(x - 3 * s, y - 40 * s, 9 * s, leaf[2]);
}

export function drawRock(x: number, y: number, seed: number, col: [string, string]) {
  shadow(x, y - 3, 15, 6, 0.3);
  ctx.beginPath();
  ctx.ellipse(x, y - 11, 15 + seed * 3, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = col[0];
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x - 4, y - 15, 7, 5, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = col[1];
  ctx.fill();
}

// ---------------------------------------------------------------- フィールドの描きかた
export class FieldView {
  private ground: HTMLCanvasElement;
  readonly pal: Palette;

  constructor(readonly f: Field) {
    this.pal = PALETTES[f.def.look];
    this.ground = document.createElement("canvas");
    this.ground.width = f.w * TS;
    this.ground.height = f.h * TS;
    this.paintGround(this.ground.getContext("2d")!);
  }

  /** 地面は動かないので、はじめに1枚の絵にしておく */
  private paintGround(g: CanvasRenderingContext2D) {
    const f = this.f;
    const p = this.pal;
    for (let ty = 0; ty < f.h; ty++)
      for (let tx = 0; tx < f.w; tx++) {
        const c = f.tiles[ty][tx];
        const x = tx * TS;
        const y = ty * TS;
        const r = hash(tx, ty);
        const base = c === "p" ? p.path : c === "s" || c === "~" ? p.stone : p.grass;
        g.fillStyle = base[r < 0.5 ? 0 : 1];
        g.fillRect(x, y, TS, TS);
        if (c === "." || c === "," || c === "T" || c === "R") {
          // 草の葉
          g.fillStyle = p.tuft;
          for (let i = 0; i < 3; i++) {
            const gx = x + 4 + hash(tx, ty, i + 1) * 24;
            const gy = y + 6 + hash(tx, ty, i + 7) * 22;
            g.fillRect(gx, gy, 2, 5);
            g.fillRect(gx + 3, gy + 1, 2, 4);
          }
        }
        if (c === ",") {
          for (let i = 0; i < 3; i++) {
            g.fillStyle = p.flowers[Math.floor(hash(tx, ty, i + 20) * p.flowers.length)];
            g.beginPath();
            g.arc(x + 5 + hash(tx, ty, i + 30) * 22, y + 5 + hash(tx, ty, i + 40) * 22, 2.2, 0, Math.PI * 2);
            g.fill();
          }
        }
        if (c === "s") {
          // 石だたみのすきま
          g.strokeStyle = "rgba(0,0,0,0.25)";
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, y + 0.5, TS - 1, TS - 1);
          g.beginPath();
          g.moveTo(x + (ty % 2 ? 16 : 8), y);
          g.lineTo(x + (ty % 2 ? 16 : 8), y + TS);
          g.stroke();
        }
        if (c === "w") {
          g.fillStyle = p.pond[0];
          g.fillRect(x, y, TS, TS);
          // 岸のふち
          g.fillStyle = "rgba(170,210,190,0.35)";
          if (tileOf(f, tx, ty - 1) !== "w") g.fillRect(x, y, TS, 3);
          if (tileOf(f, tx, ty + 1) !== "w") g.fillRect(x, y + TS - 3, TS, 3);
          if (tileOf(f, tx - 1, ty) !== "w") g.fillRect(x, y, 3, TS);
          if (tileOf(f, tx + 1, ty) !== "w") g.fillRect(x + TS - 3, y, 3, TS);
        }
      }
    // 夜の色をかける
    g.fillStyle = p.night;
    g.fillRect(0, 0, f.w * TS, f.h * TS);
  }

  drawGround(camX: number, camY: number, t: number) {
    const sx = Math.max(0, Math.floor(camX));
    const sy = Math.max(0, Math.floor(camY));
    const w = Math.min(W + 2, this.ground.width - sx);
    const h = Math.min(H + 2, this.ground.height - sy);
    ctx.drawImage(this.ground, sx, sy, w, h, sx - camX, sy - camY, w, h);
    // 池のさざなみ
    const f = this.f;
    const tx0 = Math.max(0, Math.floor(camX / TS));
    const ty0 = Math.max(0, Math.floor(camY / TS));
    const tx1 = Math.min(f.w - 1, Math.floor((camX + W) / TS));
    const ty1 = Math.min(f.h - 1, Math.floor((camY + H) / TS));
    ctx.fillStyle = "rgba(160,210,240,0.35)";
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++)
        if (f.tiles[ty][tx] === "w") {
          const off = (t * 14 + hash(tx, ty) * TS) % TS;
          ctx.fillRect(tx * TS - camX + off - 5, ty * TS - camY + 10 + (tx % 2) * 10, 8, 2);
        }
  }

  /** ゆっくり流れる霧（湿原） */
  drawFog(camX: number, camY: number, t: number) {
    const fw = this.f.w * TS;
    for (let i = 0; i < 7; i++) {
      const x = ((((i * 397 + t * (10 + i * 3)) % (fw + 600)) + fw + 600) % (fw + 600)) - 300 - camX;
      const y = ((i * 263) % (this.f.h * TS)) - camY;
      if (x < -320 || x > W + 320 || y < -140 || y > H + 140) continue;
      const g = ctx.createRadialGradient(x, y, 10, x, y, 280);
      g.addColorStop(0, "rgba(210,225,240,0.16)");
      g.addColorStop(1, "rgba(210,225,240,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, 300, 110, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 流転の泉（地面の上・物の下に描く） */
  drawSpring(camX: number, camY: number, t: number, bankR: number, safeR: number) {
    const s = this.f.spring;
    const x = s.x - camX;
    const y = s.y - camY;
    // 安全地帯の目じるし
    glow(x, y, safeR, "rgba(90,200,255,0.18)", 0.6);
    ctx.beginPath();
    ctx.arc(x, y, safeR, 0, Math.PI * 2);
    ctx.setLineDash([4, 10]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(150,220,255,0.22)";
    ctx.stroke();
    // ここに立つと流す、の輪
    ctx.beginPath();
    ctx.arc(x, y, bankR, 0, Math.PI * 2);
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -t * 12;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(170,235,255,0.45)";
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    // 水
    const g = ctx.createRadialGradient(x, y, 0, x, y, s.r);
    g.addColorStop(0, "#bff0ff");
    g.addColorStop(0.35, "#4ab8e8");
    g.addColorStop(1, "#164a80");
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#8a90a8";
    ctx.stroke();
    // 広がる波の輪
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.35 + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(x, y, s.r * 0.15 + s.r * 0.8 * k, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(220,250,255,${0.5 * (1 - k)})`;
      ctx.stroke();
    }
    glow(x, y, s.r * 1.6 + Math.sin(t * 2) * 6, "rgba(120,210,255,0.7)", 0.45);
    // 立ちのぼる光の粒
    for (let i = 0; i < 10; i++) {
      const k = (t * 0.4 + i * 0.137) % 1;
      const a = i * 2.4;
      const px = x + Math.cos(a) * s.r * 0.6 * (0.3 + (i % 3) * 0.3);
      const py = y + Math.sin(a) * s.r * 0.4 - k * 70;
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.fillStyle = "#e0f8ff";
      ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 木と岩（魔物や死神といっしょに、奥から順に描く）。
   * see の場所（死神）が木のうしろにかくれるときは、その木をすけさせる。
   */
  objects(camX: number, camY: number, see: { x: number; y: number } | null): Drawable[] {
    const f = this.f;
    const out: Drawable[] = [];
    const tx0 = Math.max(0, Math.floor(camX / TS) - 1);
    const ty0 = Math.max(0, Math.floor(camY / TS));
    const tx1 = Math.min(f.w - 1, Math.floor((camX + W) / TS) + 1);
    const ty1 = Math.min(f.h - 1, Math.floor((camY + H) / TS) + 2);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const c = f.tiles[ty][tx];
        if (c !== "T" && c !== "R") continue;
        const bx = (tx + 0.5) * TS;
        const by = (ty + 1) * TS - 4;
        const seed = hash(tx, ty, 99);
        if (c === "T") {
          const jx = (hash(tx, ty, 5) - 0.5) * 8;
          const hide = see && see.y < by && see.y > by - 64 && Math.abs(see.x - bx - jx) < 30;
          out.push({
            y: by,
            draw: () => {
              if (hide) ctx.globalAlpha = 0.45;
              drawTree(bx + jx - camX, by - camY, seed, this.pal.leaf, this.pal.trunk);
              ctx.globalAlpha = 1;
            },
          });
        } else out.push({ y: by, draw: () => drawRock(bx - camX, by - camY, seed, this.pal.rock) });
      }
    return out;
  }
}

/** 死神と歩く魔物の当たり判定 */
export const fieldSolid = (f: Field): SolidFn => (tx, ty) => isBlocked(tileOf(f, tx, ty));
