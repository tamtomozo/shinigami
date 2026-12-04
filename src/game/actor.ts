// 死神の見た目（見下ろし。町とフィールドで使う）
import { circle, ctx, rr } from "./canvas";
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

/** x, y は足もと */
export function drawShinigami(x: number, y: number, p: ShinigamiPose) {
  const lr = p.fx < -0.2 ? -1 : 1;
  const back = p.fy < -0.6;
  const bob = p.moving ? Math.abs(Math.sin(p.walk * 10)) * 2.5 : Math.sin(p.walk * 2) * 0.8;
  const top = y - 40 - bob;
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

  // マント（すそが ひらひら）
  const sway = p.moving ? Math.sin(p.walk * 10) * 2 : 0;
  ctx.beginPath();
  ctx.moveTo(x - 9, top + 14);
  ctx.lineTo(x + 9, top + 14);
  ctx.lineTo(x + 14 + sway, y - 2);
  for (let i = 3; i >= 0; i--) ctx.lineTo(x - 14 + sway + (28 / 4) * i, y - (i % 2 ? 4 : 0));
  ctx.closePath();
  ctx.fillStyle = "#3a2470";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c8b8ff";
  ctx.stroke();

  // フード
  rr(x - 12, top, 24, 24, 11);
  ctx.fillStyle = "#4a3088";
  ctx.fill();
  ctx.stroke();
  if (!back) {
    // 顔（向いている方へ少しずらす）
    const fx = x + p.fx * 3;
    const fy = top + 13 + Math.max(0, p.fy) * 2;
    circle(fx, fy, 8, "#f2eee6");
    const ex = p.fx * 2;
    circle(fx - 3 + ex, fy - 1, 1.7, "#1a1030");
    circle(fx + 3 + ex, fy - 1, 1.7, "#1a1030");
  } else {
    // うしろ姿：フードのとがり
    ctx.beginPath();
    ctx.moveTo(x - 6, top + 4);
    ctx.lineTo(x, top - 4);
    ctx.lineTo(x + 6, top + 4);
    ctx.fillStyle = "#4a3088";
    ctx.fill();
    scythe();
  }
}
