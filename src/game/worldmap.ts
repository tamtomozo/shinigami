// 地図：地獄の門から、人の世のフィールドを選ぶ。選んだら、ミッションを選ぶ。
import { MISSIONS, type MissionDef } from "../config";
import { FIELDS, isFieldOpen, recordKey, type FieldDef } from "../logic/fields";
import type { SaveData } from "../logic/progress";
import { sfx } from "./audio";
import { circle, ctx, glow, H, rr, txt, W } from "./canvas";
import { input } from "./input";
import { Menu } from "./ui";

export type MapAction = { kind: "town" } | { kind: "play"; field: FieldDef; mission: MissionDef } | null;

/** 地図の上の 地獄の門 */
const GATE = { x: 110, y: 300 };
const NODE_R = 34;

export class WorldMap {
  /** 0 は地獄の門（町へもどる）、1〜 はフィールド */
  sel = 1;
  private t = 0;
  private missionMenu: Menu | null = null;

  constructor(private save: SaveData) {}

  /** 試作の確認用 */
  debugState() {
    return { sel: this.sel, missionMenu: this.missionMenu !== null };
  }

  private nodePos(i: number) {
    return i === 0 ? GATE : FIELDS[i - 1].mapPos;
  }

  private choose(i: number): MapAction {
    if (i === 0) {
      sfx.ok();
      return { kind: "town" };
    }
    const f = FIELDS[i - 1];
    if (!isFieldOpen(this.save, f)) {
      sfx.ng();
      return null;
    }
    sfx.ok();
    this.missionMenu = new Menu([
      ...MISSIONS.map((m) => ({ label: m.name, sub: m.desc + this.record(f, m) })),
      { label: "もどる" },
    ]);
    return null;
  }

  private record(f: FieldDef, m: MissionDef) {
    const best = this.save.best[recordKey(f.id, m.id)];
    if (best === undefined) return "";
    return m.goalSouls ? "　★クリアずみ" : `　さいこう ${best}ポイント`;
  }

  update(dt: number): MapAction {
    this.t += dt;
    if (this.missionMenu) {
      if (input.pressed("back")) {
        this.missionMenu = null;
        return null;
      }
      const c = this.missionMenu.update();
      if (c < 0) return null;
      if (c === MISSIONS.length) {
        this.missionMenu = null;
        return null;
      }
      return { kind: "play", field: FIELDS[this.sel - 1], mission: MISSIONS[c] };
    }
    if (input.pressed("back")) return this.choose(0);
    const n = FIELDS.length + 1;
    if (input.pressed("right") || input.pressed("down")) {
      this.sel = (this.sel + 1) % n;
      sfx.select();
    }
    if (input.pressed("left") || input.pressed("up")) {
      this.sel = (this.sel + n - 1) % n;
      sfx.select();
    }
    const tap = input.tap();
    if (tap)
      for (let i = 0; i < n; i++) {
        const q = this.nodePos(i);
        if (Math.hypot(tap.x - q.x, tap.y - q.y) < NODE_R + 10) {
          // 選んでいる所をもう一度さわると決定
          if (this.sel === i) return this.choose(i);
          this.sel = i;
          sfx.select();
        }
      }
    if (input.pressed("ok")) return this.choose(this.sel);
    return null;
  }

  draw() {
    // 夜の人の世（古い地図のような色）
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#141a34");
    g.addColorStop(1, "#22183a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 陸地
    ctx.fillStyle = "#24384a";
    ctx.beginPath();
    ctx.ellipse(500, 300, 430, 210, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2a4250";
    ctx.beginPath();
    ctx.ellipse(560, 280, 330, 150, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // 地獄の門のあたり（赤い）
    glow(GATE.x, GATE.y, 120, "rgba(255,80,40,0.6)", 0.5);

    // 道（門 → 野原 → 森 → 湿原）
    ctx.setLineDash([8, 10]);
    ctx.lineWidth = 4;
    for (let i = 0; i < FIELDS.length; i++) {
      const a = this.nodePos(i);
      const b = this.nodePos(i + 1);
      const open = isFieldOpen(this.save, FIELDS[i]);
      ctx.strokeStyle = open ? "rgba(255,230,170,0.7)" : "rgba(160,160,190,0.3)";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 50, b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // しるし
    for (let i = 0; i <= FIELDS.length; i++) {
      const q = this.nodePos(i);
      const on = i === this.sel;
      if (on) glow(q.x, q.y, 70, "rgba(255,230,160,0.8)", 0.5 + Math.sin(this.t * 4) * 0.15);
      if (i === 0) {
        rr(q.x - 26, q.y - 30, 52, 50, 6);
        ctx.fillStyle = "#3a1a1a";
        ctx.fill();
        ctx.fillStyle = "#c02a2a";
        ctx.fillRect(q.x - 32, q.y - 36, 64, 10);
        ctx.fillStyle = "#6a2a9a";
        ctx.fillRect(q.x - 14, q.y - 20, 28, 40);
        txt("地獄の門", q.x, q.y + 42, 15, on ? "#fff" : "#ffcaa0");
        continue;
      }
      const f = FIELDS[i - 1];
      const open = isFieldOpen(this.save, f);
      circle(q.x, q.y, NODE_R, open ? "#2e5a3a" : "#3a3a4a");
      ctx.lineWidth = on ? 4 : 2;
      ctx.strokeStyle = on ? "#fff3c0" : open ? "#9ad0a0" : "#6a6a80";
      ctx.stroke();
      if (open) drawFieldIcon(f, q.x, q.y);
      else txt("？", q.x, q.y, 26, "#9a9ab0");
      txt(open ? f.name : "？？？", q.x, q.y + NODE_R + 16, 16, on ? "#fff" : open ? "#d8f0d8" : "#8a8aa0");
    }

    txt("地図　行き先を えらぼう", W / 2, 34, 26, "#fff");

    // 下の説明
    rr(40, H - 96, W - 80, 80, 14);
    ctx.fillStyle = "rgba(14,8,28,0.88)";
    ctx.fill();
    if (this.sel === 0) {
      txt("地獄の門", 64, H - 72, 22, "#ffcaa0", "left");
      txt("町へ もどる", 64, H - 40, 16, "#cbbcf0", "left");
    } else {
      const f = FIELDS[this.sel - 1];
      if (isFieldOpen(this.save, f)) {
        txt(f.name, 64, H - 72, 22, "#fff", "left");
        const recs = MISSIONS.map((m) => m.name + (this.record(f, m) || "　まだ")).join("　／　");
        txt(`${f.desc}　　${recs}`, 64, H - 40, 15, "#cbbcf0", "left");
      } else {
        const need = FIELDS.find((x) => x.id === f.unlockAfter);
        txt("まだ 行けない", 64, H - 72, 22, "#a0a0b8", "left");
        txt(`「${need?.name ?? ""}」の ふつうの回収を クリアすると 行ける`, 64, H - 40, 16, "#cbbcf0", "left");
      }
    }
    if (!this.missionMenu) txt("←→ えらぶ　Z けってい　Esc 町へ", W - 60, H - 112, 13, "#8a80b0", "right");

    if (this.missionMenu) {
      ctx.fillStyle = "rgba(10,5,20,0.6)";
      ctx.fillRect(0, 0, W, H);
      txt(`${FIELDS[this.sel - 1].name}　ミッションを えらぼう`, W / 2, 120, 26, "#fff");
      this.missionMenu.draw(W / 2 - 300, 160, 600, 76, 16);
    }
  }
}

/** 地図のしるしの絵（野原・森・湿原） */
function drawFieldIcon(f: FieldDef, x: number, y: number) {
  if (f.look === "meadow") {
    ctx.fillStyle = "#6aa070";
    for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 8 - 1, y - 2 - (i % 2 ? 6 : 10), 3, 14);
    circle(x - 10, y + 10, 3, "#f0c8f0");
    circle(x + 9, y + 8, 3, "#fff3a8");
  } else if (f.look === "forest") {
    for (const dx of [-12, 0, 12]) {
      ctx.fillStyle = "#3a2a20";
      ctx.fillRect(x + dx - 2, y + 4, 4, 10);
      ctx.beginPath();
      ctx.moveTo(x + dx, y - 18 + (dx === 0 ? -4 : 0));
      ctx.lineTo(x + dx - 10, y + 6);
      ctx.lineTo(x + dx + 10, y + 6);
      ctx.fillStyle = "#4a8a5a";
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "#4a90b0";
    ctx.beginPath();
    ctx.ellipse(x - 6, y + 6, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + 10, y - 6, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(220,230,255,0.35)";
    ctx.fillRect(x - 24, y - 14, 48, 4);
  }
}
