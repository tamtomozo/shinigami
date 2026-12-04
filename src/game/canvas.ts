// 画面の大きさと、描くときに使う道具
export const W = 960;
export const H = 540;
export const FONT = '"Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';

export const cv = document.getElementById("game") as HTMLCanvasElement;
export const ctx = cv.getContext("2d")!;
let scale = 1;
let cssScale = 1;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cssScale = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = `${W * cssScale}px`;
  cv.style.height = `${H * cssScale}px`;
  cv.width = Math.round(W * cssScale * dpr);
  cv.height = Math.round(H * cssScale * dpr);
  scale = cv.width / W;
}
addEventListener("resize", resize);
resize();

/** 毎フレームの最初に呼ぶ。以後は 960×540 の座標で描ける */
export function beginFrame() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}

/** 画面をタップした位置を 960×540 の座標に直す */
export function toGameXY(clientX: number, clientY: number) {
  const r = cv.getBoundingClientRect();
  return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
}

export function txt(s: string, x: number, y: number, size: number, fill = "#fff", align: CanvasTextAlign = "center", stroke = "#1a0f2e") {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (stroke) {
    ctx.lineWidth = Math.max(3, size / 5);
    ctx.strokeStyle = stroke;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}

export function rr(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function circle(x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** ぼんやり光る丸（魂・泉の光など） */
export function glow(x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}
