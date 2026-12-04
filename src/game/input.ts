// キーボードとタッチボタンの入力
import { audioInit } from "./audio";
import { cv, toGameXY } from "./canvas";

export type Act = "left" | "right" | "up" | "down" | "jump" | "attack" | "ok" | "back" | "pause" | "debug";

const held = new Set<Act>();
const pressed = new Set<Act>();
let tap: { x: number; y: number } | null = null;

const KEYS: Record<string, Act[]> = {
  ArrowLeft: ["left"], KeyA: ["left"],
  ArrowRight: ["right"], KeyD: ["right"],
  ArrowUp: ["up", "jump"], KeyW: ["up", "jump"],
  ArrowDown: ["down"], KeyS: ["down"],
  Space: ["jump", "ok"], KeyZ: ["jump", "ok"],
  KeyX: ["attack"], KeyJ: ["attack"],
  Enter: ["ok"],
  Escape: ["back", "pause"], KeyP: ["pause"], Backspace: ["back"],
  KeyT: ["debug"],
};

function down(a: Act) {
  if (!held.has(a)) pressed.add(a);
  held.add(a);
}
function up(a: Act) {
  held.delete(a);
}

addEventListener("keydown", (e) => {
  const acts = KEYS[e.code];
  if (!acts) return;
  e.preventDefault();
  audioInit();
  if (e.repeat) return;
  acts.forEach(down);
});
addEventListener("keyup", (e) => KEYS[e.code]?.forEach(up));
addEventListener("blur", () => held.clear());

// ---- タッチボタン（HTML の .tb） ----
const touchLayer = document.getElementById("touch")!;
function showTouch() {
  touchLayer.classList.add("on");
}
if (matchMedia("(pointer: coarse)").matches) showTouch();
addEventListener("touchstart", showTouch, { once: true });

for (const el of Array.from(document.querySelectorAll<HTMLElement>(".tb"))) {
  const acts = (el.dataset.k ?? "").split(",") as Act[];
  const on = (e: Event) => {
    e.preventDefault();
    audioInit();
    el.classList.add("hold");
    acts.forEach(down);
  };
  const off = (e: Event) => {
    e.preventDefault();
    el.classList.remove("hold");
    acts.forEach(up);
  };
  el.addEventListener("pointerdown", on);
  el.addEventListener("pointerup", off);
  el.addEventListener("pointercancel", off);
  el.addEventListener("pointerleave", off);
}

// ---- 画面のタップ（メニューを選ぶ） ----
cv.addEventListener("pointerdown", (e) => {
  audioInit();
  tap = toGameXY(e.clientX, e.clientY);
});

export const input = {
  held: (a: Act) => held.has(a),
  pressed: (a: Act) => pressed.has(a),
  /** このフレームに画面をタップした位置 */
  tap: () => tap,
  /** フレームの最後に呼ぶ */
  endFrame() {
    pressed.clear();
    tap = null;
  },
};
