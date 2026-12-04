// メニュー：キーボード（上下・決定）でも、画面のタップでも選べる
import { sfx } from "./audio";
import { ctx, rr, txt } from "./canvas";
import { input } from "./input";

export interface MenuItem {
  label: string;
  sub?: string;
  /** false のときは灰色。選ぶと「ブー」 */
  enabled?: boolean;
}

export class Menu {
  sel = 0;
  private rects: { x: number; y: number; w: number; h: number }[] = [];
  constructor(public items: MenuItem[]) {}

  /** 決まったら番号、まだなら -1 */
  update(): number {
    const n = this.items.length;
    if (input.pressed("up")) {
      this.sel = (this.sel + n - 1) % n;
      sfx.select();
    }
    if (input.pressed("down")) {
      this.sel = (this.sel + 1) % n;
      sfx.select();
    }
    let chosen = -1;
    if (input.pressed("ok")) chosen = this.sel;
    const tap = input.tap();
    if (tap)
      this.rects.forEach((r, i) => {
        if (tap.x >= r.x && tap.x <= r.x + r.w && tap.y >= r.y && tap.y <= r.y + r.h) {
          this.sel = i;
          chosen = i;
        }
      });
    if (chosen < 0) return -1;
    if (this.items[chosen].enabled === false) {
      sfx.ng();
      return -1;
    }
    sfx.ok();
    return chosen;
  }

  draw(x: number, y: number, w: number, h: number, gap = 12) {
    this.rects = [];
    this.items.forEach((it, i) => {
      const yy = y + i * (h + gap);
      this.rects.push({ x, y: yy, w, h });
      const on = i === this.sel;
      rr(x, yy, w, h, 12);
      ctx.fillStyle = on ? "rgba(120,90,200,0.9)" : "rgba(40,24,70,0.85)";
      ctx.fill();
      ctx.lineWidth = on ? 3 : 2;
      ctx.strokeStyle = on ? "#d8c8ff" : "#6a5490";
      ctx.stroke();
      const dim = it.enabled === false;
      if (it.sub) {
        txt(it.label, x + 20, yy + h * 0.36, 22, dim ? "#8a80a0" : "#fff", "left");
        txt(it.sub, x + 20, yy + h * 0.72, 15, dim ? "#7a7090" : "#cbbcf0", "left");
      } else txt(it.label, x + w / 2, yy + h / 2, 24, dim ? "#8a80a0" : "#fff");
    });
  }
}
