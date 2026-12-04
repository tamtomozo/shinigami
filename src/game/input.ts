// キーボードとタッチ（スティック・ボタン）の入力
import { audioInit } from "./audio";
import { cv, toGameXY } from "./canvas";

export type Act = "left" | "right" | "up" | "down" | "attack" | "ok" | "back" | "pause" | "debug";

const held = new Set<Act>();
const pressed = new Set<Act>();
let tap: { x: number; y: number } | null = null;

const KEYS: Record<string, Act[]> = {
  ArrowLeft: ["left"], KeyA: ["left"],
  ArrowRight: ["right"], KeyD: ["right"],
  ArrowUp: ["up"], KeyW: ["up"],
  ArrowDown: ["down"], KeyS: ["down"],
  KeyX: ["attack", "ok"], KeyJ: ["attack", "ok"],
  Space: ["attack", "ok"], KeyZ: ["attack", "ok"],
  Enter: ["ok"],
  Escape: ["back", "pause"], KeyP: ["pause"], Backspace: ["back"],
  KeyT: ["debug"],
};

/** 同じ動きを、いくつのキー・ボタンが押しているか（片方を離しても止まらないように） */
const count = new Map<Act, number>();
function down(a: Act) {
  count.set(a, (count.get(a) ?? 0) + 1);
  if (!held.has(a)) pressed.add(a);
  held.add(a);
}
function up(a: Act) {
  const n = Math.max(0, (count.get(a) ?? 0) - 1);
  count.set(a, n);
  if (n === 0) held.delete(a);
}

const keyDown = new Set<string>();
addEventListener("keydown", (e) => {
  const acts = KEYS[e.code];
  if (!acts) return;
  e.preventDefault();
  audioInit();
  if (e.repeat || keyDown.has(e.code)) return;
  keyDown.add(e.code);
  acts.forEach(down);
});
addEventListener("keyup", (e) => {
  if (!keyDown.delete(e.code)) return;
  KEYS[e.code]?.forEach(up);
});
addEventListener("blur", () => {
  keyDown.clear();
  held.clear();
  count.clear();
});

// ---- タッチ（指で触ったときだけ出る） ----
const touchLayer = document.getElementById("touch")!;
function showTouch() {
  touchLayer.classList.add("on");
}
if (matchMedia("(pointer: coarse)").matches) showTouch();
addEventListener("touchstart", showTouch, { once: true });

for (const el of Array.from(document.querySelectorAll<HTMLElement>(".tb"))) {
  const acts = (el.dataset.k ?? "").split(",") as Act[];
  let on = false;
  const press = (e: Event) => {
    e.preventDefault();
    audioInit();
    if (on) return;
    on = true;
    el.classList.add("hold");
    acts.forEach(down);
  };
  const release = (e: Event) => {
    e.preventDefault();
    if (!on) return;
    on = false;
    el.classList.remove("hold");
    acts.forEach(up);
  };
  el.addEventListener("pointerdown", press);
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("pointerleave", release);
}

/** 左下のスティック：さわった所からの向きで、上下左右（ななめも）を押す */
const stick = document.getElementById("stick");
const knob = document.getElementById("knob");
if (stick && knob) {
  let id = -1;
  const dirs = new Set<Act>();
  const set = (next: Set<Act>) => {
    for (const a of dirs) if (!next.has(a)) up(a);
    for (const a of next) if (!dirs.has(a)) down(a);
    dirs.clear();
    next.forEach((a) => dirs.add(a));
  };
  const move = (e: PointerEvent) => {
    const r = stick.getBoundingClientRect();
    const R = r.width / 2;
    let dx = e.clientX - (r.left + R);
    let dy = e.clientY - (r.top + R);
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const next = new Set<Act>();
    if (d > R * 0.25) {
      const nx = dx / Math.max(d, 1);
      const ny = dy / Math.max(d, 1);
      if (nx > 0.38) next.add("right");
      if (nx < -0.38) next.add("left");
      if (ny > 0.38) next.add("down");
      if (ny < -0.38) next.add("up");
    }
    set(next);
  };
  stick.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    audioInit();
    id = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    move(e);
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId === id) move(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    knob.style.transform = "";
    set(new Set());
  };
  stick.addEventListener("pointerup", end);
  stick.addEventListener("pointercancel", end);
}

/** タッチの「かま」ボタンの文字（町では「しらべる」）と、ひとやすみボタン（遊んでいるときだけ出す） */
export function setTouchMode(action: string, pause: boolean) {
  const el = document.querySelector<HTMLElement>('.tb[data-k="attack,ok"]');
  if (el && el.textContent !== action) el.textContent = action;
  const pa = document.querySelector<HTMLElement>('.tb[data-k="pause"]');
  if (pa) pa.style.display = pause ? "" : "none";
}

// ---- 画面のタップ（メニューや地図を選ぶ） ----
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

/** 歩く向き（長さ1。ななめも同じ速さ）。押していなければ 0,0 */
export function moveDir(): { x: number; y: number } {
  const x = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);
  const y = (held.has("down") ? 1 : 0) - (held.has("up") ? 1 : 0);
  if (!x && !y) return { x: 0, y: 0 };
  const d = Math.hypot(x, y);
  return { x: x / d, y: y / d };
}
