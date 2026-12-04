// 死神の見た目（見下ろし。町とフィールドで使う）
//   主人公は 事故で命を落とした英雄。取りもどした体の部分は、ほねから 元の体の色になる。
import type { BodyPartId } from "../config";
import type { Body } from "../logic/body";
import { circle, ctx, glow, rr } from "./canvas";
import { shadow } from "./stage";

export interface ShinigamiPose {
  /** 向き（長さ1） */
  fx: number;
  fy: number;
  /** 歩いた時間（足ぶみ・ゆれ） */
  walk: number;
  moving: boolean;
  /** 鎌をふっている途中 0〜1。ふっていないときは -1 */
  swing: number;
  /** 鎌の届く距離 */
  reach: number;
}

const BONE = "#ddd8c8";
const SKIN = "#e8c09a";
const BOOT = "#6a4428";
const HERO_RED = "#d83a3a";

/** x, y は足もと。body は取りもどした体。mark の部分を光らせる（あずかり所で選んでいるとき） */
export function drawShinigami(x: number, y: number, p: ShinigamiPose, body: Body = [], mark?: BodyPartId) {
  const has = (id: BodyPartId) => body.includes(id);
  const lr = p.fx < -0.2 ? -1 : 1;
  const back = p.fy < -0.6;
  const bob = p.moving ? Math.abs(Math.sin(p.walk * 10)) * 2.5 : Math.sin(p.walk * 2) * 0.8;
  const top = y - 40 - bob;
  const markAt = (id: BodyPartId, mx: number, my: number) => {
    if (mark !== id) return;
    glow(mx, my, 22, "rgba(255,240,150,0.95)", 0.6 + Math.sin(p.walk * 6) * 0.2);
    ctx.beginPath();
    ctx.arc(mx, my, 9 + Math.sin(p.walk * 6), 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#ffe27a";
    ctx.stroke();
  };
  shadow(x, y - 1, 15, 6);

  // 鎌のふり（向いている方へ扇形）
  if (p.swing >= 0) {
    const a = Math.atan2(p.fy, p.fx);
    const from = a - 1.2;
    const cur = from + 2.4 * p.swing;
    ctx.beginPath();
    ctx.arc(x, y - 14, p.reach * 0.85, Math.min(from, cur), Math.max(from, cur));
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(220,240,255,0.65)";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - 14, p.reach * 0.85, cur - 0.25, cur);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }

  // あし（マントのすその下）。ほねは細く、もどったら くつ
  const step = p.moving ? Math.sin(p.walk * 10) * 3 : 0;
  const leg = (id: BodyPartId, lx: number, off: number) => {
    markAt(id, lx, y - 5);
    if (has(id)) {
      rr(lx - 3.5, y - 10 + off, 7, 10 - off, 2);
      ctx.fillStyle = BOOT;
      ctx.fill();
      ctx.fillStyle = HERO_RED;
      ctx.fillRect(lx - 3.5, y - 10 + off, 7, 2);
    } else {
      ctx.beginPath();
      ctx.moveTo(lx, y - 10 + off);
      ctx.lineTo(lx, y - 1);
      ctx.lineWidth = 2;
      ctx.strokeStyle = BONE;
      ctx.stroke();
      ctx.fillStyle = BONE;
      ctx.fillRect(lx - 2, y - 2, 4, 2);
    }
  };
  leg("legR", x - 5, Math.max(0, step));
  leg("legL", x + 5, Math.max(0, -step));

  // せなか：英雄の赤いスカーフ（向いている方と反対へ なびく）
  const scarfTail = () => {
    if (!has("back")) return;
    const wave = Math.sin(p.walk * 8) * 3;
    ctx.beginPath();
    ctx.moveTo(x - lr * 4, top + 21);
    ctx.quadraticCurveTo(x - lr * 16, top + 22 + wave, x - lr * 22, top + 30 - wave);
    ctx.lineTo(x - lr * 16, top + 31);
    ctx.quadraticCurveTo(x - lr * 12, top + 26, x - lr * 2, top + 25);
    ctx.fillStyle = HERO_RED;
    ctx.fill();
  };
  if (!back) scarfTail();

  // うで：鎌を持つのは右うで（鎌の側）、反対が左うで
  const armLine = (id: BodyPartId, sx: number, sy: number, hx: number, hy: number) => {
    markAt(id, (sx + hx) / 2, (sy + hy) / 2);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(hx, hy);
    ctx.lineCap = "round";
    if (has(id)) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = SKIN;
      ctx.stroke();
      circle(hx, hy, 3, "#c8a040");
    } else {
      ctx.lineWidth = 2;
      ctx.strokeStyle = BONE;
      ctx.stroke();
      circle(hx, hy, 2, BONE);
    }
    ctx.lineCap = "butt";
  };
  const sway = p.moving ? Math.sin(p.walk * 10) * 2 : 0;
  const arms = () => {
    if (p.swing >= 0) {
      // 鎌をふるときは 両うでを 向いている方へ
      const hx = x + p.fx * 15;
      const hy = y - 18 + p.fy * 6;
      armLine("armR", x - 7, top + 18, hx - 2, hy);
      armLine("armL", x + 7, top + 18, hx + 2, hy + 1);
      return;
    }
    const gx = x - lr * 10;
    armLine("armR", x - lr * 8, top + 18, gx, top + 24);
    armLine("armL", x + lr * 8, top + 18, x + lr * 12 + sway * 0.5, top + 31);
  };

  // 鎌は、こちらを向いているときは からだの奥、うしろを向いているときは 手前に描く
  const scythe = () => {
    if (p.swing >= 0) return;
    const hx = x - lr * 12;
    ctx.beginPath();
    ctx.moveTo(hx, y - 4);
    ctx.lineTo(hx + lr * 4, top - 12);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#8a6a4a";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx + lr * 4, top - 12);
    ctx.quadraticCurveTo(hx + lr * 22, top - 18, hx + lr * 28, top - 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#d8e0f0";
    ctx.stroke();
  };
  if (!back) scythe();

  // マント（すそが ひらひら。あしが見えるように 少し短い）
  ctx.beginPath();
  ctx.moveTo(x - 9, top + 14);
  ctx.lineTo(x + 9, top + 14);
  ctx.lineTo(x + 14 + sway, y - 8);
  for (let i = 3; i >= 0; i--) ctx.lineTo(x - 14 + sway + (28 / 4) * i, y - 6 - (i % 2 ? 4 : 0));
  ctx.closePath();
  ctx.fillStyle = "#3a2470";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c8b8ff";
  ctx.stroke();

  // 心臓：むねの中で とくん、とくん と光る
  markAt("heart", x, top + 22);
  if (has("heart") && !back) {
    const beat = Math.max(0, Math.sin(p.walk * 7)) ** 6;
    glow(x + 2, top + 22, 10 + beat * 6, "rgba(255,90,110,0.95)", 0.7);
    circle(x + 2, top + 22, 2.5 + beat, "#ff6a7a");
  }
  // せなか（スカーフの首まわり）
  markAt("back", x, top + 20);
  if (has("back")) {
    rr(x - 10, top + 18, 20, 5, 2);
    ctx.fillStyle = HERO_RED;
    ctx.fill();
  }
  if (!back) arms();

  // フード
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c8b8ff";
  rr(x - 12, top, 24, 24, 11);
  ctx.fillStyle = "#4a3088";
  ctx.fill();
  ctx.stroke();
  if (!back) {
    // 顔（向いている方へ少しずらす）。目がもどる前は、ほねの顔の からっぽの目
    const fx = x + p.fx * 3;
    const fy = top + 13 + Math.max(0, p.fy) * 2;
    circle(fx, fy, 8, "#f2eee6");
    const ex = p.fx * 2;
    markAt("eyes", fx, fy - 1);
    if (has("eyes")) {
      for (const s of [-1, 1]) {
        circle(fx + s * 3 + ex, fy - 1, 2.3, "#fff");
        circle(fx + s * 3 + ex * 1.3, fy - 1, 1.5, "#3a7ad8");
        circle(fx + s * 3 + ex * 1.3 - 0.6, fy - 1.6, 0.6, "#fff");
      }
    } else {
      circle(fx - 3 + ex, fy - 1, 2, "#1a1030");
      circle(fx + 3 + ex, fy - 1, 2, "#1a1030");
    }
  } else {
    // うしろ姿：フードのとがり
    ctx.beginPath();
    ctx.moveTo(x - 6, top + 4);
    ctx.lineTo(x, top - 4);
    ctx.lineTo(x + 6, top + 4);
    ctx.fillStyle = "#4a3088";
    ctx.fill();
    scarfTail();
    arms();
    scythe();
  }
}
