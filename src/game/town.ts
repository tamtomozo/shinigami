// 地獄の町（拠点）。死神が歩いて、からだ預かり所・閻魔庁・地獄の門に入る。
//   文字の地図
//   #  がけ　.  赤土　=  石だたみ　^  ようがん（通れない）　Y  かれ木　L  ちょうちん
//   建物と鬼は BUILDINGS・NPCS で上に置く（置いた所は通れない）
import { BODY_PARTS, TUNE } from "../config";
import { bodyLimitFor, pointsToNextRank, rankFor, type SaveData } from "../logic/progress";
import { drawShinigami } from "./actor";
import { sfx } from "./audio";
import { circle, ctx, glow, H, rr, txt, W } from "./canvas";
import { input, moveDir } from "./input";
import { hash, moveBody, shadow, TS, type Body, type Drawable } from "./stage";

const MAP = [
  "########################################",
  "####................................####",
  "####................................####",
  "#..............Y.........Y.............#",
  "#.Y................==..................#",
  "#............Y...L.==.L..............Y.#",
  "#..................==..................#",
  "#..................==..................#",
  "#..Y...............==...Y..............#",
  "#.............Y..L.==.L................#",
  "#..................==................Y.#",
  "#......==..........==.........==.......#",
  "#..==================================..#",
  "#..==================================..#",
  "#...L........L.....==.....L........L...#",
  "#................L.==.L................#",
  "#.Y................==..................#",
  "#..........Y.......==..................#",
  "#..................==..^^^^^^==^^^^^^^^#",
  "#..................==..^^^^^^==^^^^^^^^#",
  "#.....==...........==........==........#",
  "#.....==......Y..L.==.L......==......Y.#",
  "#.....===============....Y...==...Y....#",
  "###................==..................#",
  "###....................................#",
  "########################################",
];
export const TOWN_W = MAP[0].length;
export const TOWN_H = MAP.length;

export type TownPlace = "gate" | "shop" | "enma" | "tea";

interface Building {
  id: TownPlace;
  name: string;
  /** 建物がしめるタイル（左上と大きさ） */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 入口の真ん中（タイルのさかいめ。x=8 なら 8*TS） */
  doorX: number;
  roof: string;
  wall: string;
}

export const BUILDINGS: Building[] = [
  { id: "gate", name: "地獄の門", x: 17, y: 1, w: 6, h: 3, doorX: 20, roof: "#9a2020", wall: "#3a2a30" },
  { id: "shop", name: "からだ預かり所", x: 4, y: 7, w: 8, h: 4, doorX: 8, roof: "#7a2a20", wall: "#4a3030" },
  { id: "enma", name: "閻魔庁", x: 26, y: 4, w: 10, h: 7, doorX: 31, roof: "#2a1418", wall: "#8a2020" },
  { id: "tea", name: "鬼の茶屋", x: 3, y: 16, w: 7, h: 4, doorX: 7, roof: "#4a3a2a", wall: "#5a4434" },
];

interface Npc {
  name: string;
  tx: number;
  ty: number;
  body: string;
  lines: string[];
}

/** 町の鬼たち（遊びかたを、やさしい言葉で教えてくれる） */
export const NPCS: Npc[] = [
  {
    name: "赤鬼のゴウ",
    tx: 24,
    ty: 5,
    body: "#d04a3a",
    lines: [
      "門の 先は 人の世の 野原や 森だ。地図から 行き先を えらんでくれ。",
      "泉の まわりには 魔物は 入ってこられない。あぶなくなったら 泉へ にげるんだ。",
      "人の世の 地面は 行くたびに 形が かわる。泉の 場所も ちがうから、まず 泉を おぼえておけ。",
    ],
  },
  {
    name: "青鬼のスイ",
    tx: 12,
    ty: 15,
    body: "#3a6ad0",
    lines: [
      "魂を たくさん 連れているほど 光が 強くなって、魔物に 見つかりやすく なるよ。",
      "でも まとめて 流せば ボーナス！ 10こで ×1.2、30こで ×1.5 だよ。",
      "夜は 魂の光が よく目立つ。魔物も ふえるから、昼のうちに かせぐのも 手だよ。",
    ],
  },
  {
    name: "黄鬼のキイ",
    tx: 33,
    ty: 21,
    body: "#d0a030",
    lines: [
      "攻撃を うけると 魂が 散らばっちゃう。点滅している うちに 拾いなおそう。",
      "点滅が 終わると 魔物が 食べちゃう。でも その魔物を 倒せば とりかえせるよ。",
      "あしを 取りもどすと ふんばれて、魂を おとしにくく なるんだって。",
    ],
  },
];

export type TownAction = { kind: "map" } | { kind: "shop" } | null;

interface Talk {
  name: string;
  lines: string[];
  i: number;
}

interface Spot {
  x: number;
  y: number;
  label: string;
  act: () => TownAction;
}

export class Town {
  private solidGrid: boolean[][];
  private ground: HTMLCanvasElement;
  private p: Body & { fx: number; fy: number; walk: number; moving: boolean };
  private camX = 0;
  private camY = 0;
  private t = 0;
  private talk: Talk | null = null;
  private near: Spot | null = null;
  private save: SaveData | null = null;
  private spots: Spot[];

  constructor() {
    this.solidGrid = MAP.map((row) => row.split("").map((c) => c === "#" || c === "^" || c === "Y" || c === "L"));
    for (const b of BUILDINGS) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) this.solidGrid[y][x] = true;
    for (const n of NPCS) this.solidGrid[n.ty][n.tx] = true;
    this.ground = document.createElement("canvas");
    this.ground.width = TOWN_W * TS;
    this.ground.height = TOWN_H * TS;
    this.paintGround(this.ground.getContext("2d")!);
    this.p = { x: 0, y: 0, w: 20, h: 14, vx: 0, vy: 0, fx: 0, fy: 1, walk: 0, moving: false };
    this.spots = [
      ...BUILDINGS.map((b) => ({
        x: b.doorX * TS,
        y: (b.y + b.h) * TS + 10,
        label: b.id === "gate" ? "フィールドへ" : "はいる",
        act: (): TownAction => this.enter(b),
      })),
      ...NPCS.map((n) => ({
        x: (n.tx + 0.5) * TS,
        y: (n.ty + 1) * TS + 4,
        label: "はなす",
        act: (): TownAction => {
          this.talk = { name: n.name, lines: n.lines, i: 0 };
          return null;
        },
      })),
    ];
    this.placeAtStart();
  }

  /** はじめて町に来たとき：大通りのまんなか */
  placeAtStart() {
    this.placeAt(20 * TS, 16 * TS, 0, -1);
  }
  /** フィールドから帰ってきたとき：地獄の門の前 */
  placeAtGate() {
    this.placeAt(20 * TS, 5 * TS + 8, 0, 1);
  }
  private placeAt(x: number, y: number, fx: number, fy: number) {
    this.p.x = x - this.p.w / 2;
    this.p.y = y - this.p.h / 2;
    this.p.vx = this.p.vy = 0;
    this.p.fx = fx;
    this.p.fy = fy;
    this.talk = null;
    this.snapCamera();
  }

  private get pcx() {
    return this.p.x + this.p.w / 2;
  }
  private get pcy() {
    return this.p.y + this.p.h / 2;
  }

  /** 試作の確認用 */
  debugState() {
    return { x: Math.round(this.pcx), y: Math.round(this.pcy), near: this.near?.label ?? null, talk: this.talk?.name ?? null };
  }

  private enter(b: Building): TownAction {
    if (b.id === "gate") return { kind: "map" };
    if (b.id === "shop") return { kind: "shop" };
    if (b.id === "tea") {
      this.talk = { name: b.name, lines: ["「じゅんびちゅう」の ふだが かかっている。"], i: 0 };
      return null;
    }
    // 閻魔さま：いまの称号と、次の称号までと、体の ようすを教えてくれる
    const save = this.save!;
    const r = rankFor(save.total);
    const next = pointsToNextRank(save.total);
    const left = BODY_PARTS.length - save.body.length;
    this.talk = {
      name: "閻魔さま",
      lines: [
        `そなたは いま「${TUNE.rankNames[r]}」じゃ。`,
        next === null ? "もはや 教えることは ない。りっぱな 大死神じゃ。" : `次の 称号まで、おくりポイントを あと ${next}。はげむのじゃ。`,
        left === 0
          ? "あずかっていた 体は、ぜんぶ 返したぞ。英雄の すがたに もどったな。"
          : `あずかっている 体は あと ${left}か所。預かり所の 鬼に たのめば、ポイントと ひきかえに 返すぞ。`,
        `称号が 上がるほど、たくさん 返してやれる。いまは ${bodyLimitFor(save.total)}か所までじゃ。`,
      ],
      i: 0,
    };
    return null;
  }

  update(dt: number, save: SaveData): TownAction {
    this.save = save;
    this.t += dt;
    const p = this.p;
    if (this.talk) {
      p.vx = p.vy = 0;
      p.moving = false;
      if (input.pressed("ok") || input.tap()) {
        sfx.select();
        this.talk.i++;
        if (this.talk.i >= this.talk.lines.length) this.talk = null;
      }
      return null;
    }
    const d = moveDir();
    p.moving = d.x !== 0 || d.y !== 0;
    if (p.moving) {
      p.walk += dt;
      p.fx = d.x;
      p.fy = d.y;
    }
    p.vx = d.x * TUNE.moveSpeed;
    p.vy = d.y * TUNE.moveSpeed;
    moveBody(p, dt, (tx, ty) => tx < 0 || ty < 0 || tx >= TOWN_W || ty >= TOWN_H || this.solidGrid[ty][tx]);

    // 近くの入口・鬼
    this.near = null;
    let bd = 46;
    for (const s of this.spots) {
      const dd = Math.hypot(s.x - this.pcx, s.y - this.pcy);
      if (dd < bd) {
        bd = dd;
        this.near = s;
      }
    }
    if (this.near && input.pressed("ok")) {
      sfx.ok();
      return this.near.act();
    }

    const k = Math.min(1, dt * 6);
    const c = this.cameraTarget();
    this.camX += (c.x - this.camX) * k;
    this.camY += (c.y - this.camY) * k;
    return null;
  }

  private cameraTarget() {
    return {
      x: Math.max(0, Math.min(TOWN_W * TS - W, this.pcx - W / 2)),
      y: Math.max(0, Math.min(TOWN_H * TS - H, this.pcy - 20 - H / 2)),
    };
  }
  private snapCamera() {
    const c = this.cameraTarget();
    this.camX = c.x;
    this.camY = c.y;
  }

  // ================================================================ 描く
  private paintGround(g: CanvasRenderingContext2D) {
    for (let ty = 0; ty < TOWN_H; ty++)
      for (let tx = 0; tx < TOWN_W; tx++) {
        const c = MAP[ty][tx];
        const x = tx * TS;
        const y = ty * TS;
        const r = hash(tx, ty);
        if (c === "#") {
          g.fillStyle = r < 0.5 ? "#1e1016" : "#22121a";
          g.fillRect(x, y, TS, TS);
          if (MAP[ty + 1]?.[tx] !== "#" && ty + 1 < TOWN_H) {
            g.fillStyle = "#3a2028";
            g.fillRect(x, y + TS - 8, TS, 8);
          }
        } else if (c === "=") {
          g.fillStyle = r < 0.5 ? "#4e3e48" : "#544450";
          g.fillRect(x, y, TS, TS);
          g.strokeStyle = "rgba(0,0,0,0.3)";
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, y + 0.5, TS - 1, TS - 1);
          g.beginPath();
          g.moveTo(x, y + 16);
          g.lineTo(x + TS, y + 16);
          g.moveTo(x + (ty % 2 ? 10 : 22), y);
          g.lineTo(x + (ty % 2 ? 10 : 22), y + 16);
          g.stroke();
        } else {
          // 赤土（ようがんのタイルも 下は土）
          g.fillStyle = r < 0.5 ? "#3a1c20" : "#3e2024";
          g.fillRect(x, y, TS, TS);
          g.fillStyle = "rgba(0,0,0,0.25)";
          for (let i = 0; i < 2; i++) g.fillRect(x + hash(tx, ty, i + 1) * 28, y + hash(tx, ty, i + 5) * 28, 3, 2);
        }
      }
  }

  draw() {
    const cx = this.camX;
    const cy = this.camY;
    ctx.fillStyle = "#12060a";
    ctx.fillRect(0, 0, W, H);
    const sx = Math.max(0, Math.floor(cx));
    const sy = Math.max(0, Math.floor(cy));
    const w = Math.min(W + 2, this.ground.width - sx);
    const h = Math.min(H + 2, this.ground.height - sy);
    ctx.drawImage(this.ground, sx, sy, w, h, sx - cx, sy - cy, w, h);

    // ようがん（ゆらゆら光る）
    for (let ty = 0; ty < TOWN_H; ty++)
      for (let tx = 0; tx < TOWN_W; tx++) {
        if (MAP[ty][tx] !== "^") continue;
        const x = tx * TS - cx;
        const y = ty * TS - cy;
        if (x < -TS || x > W || y < -TS || y > H) continue;
        ctx.fillStyle = "#b8361a";
        ctx.fillRect(x, y, TS, TS);
        for (let i = 0; i < 2; i++) {
          const k = (this.t * 0.6 + hash(tx, ty, i) ) % 1;
          ctx.fillStyle = `rgba(255,${180 + i * 40},80,${0.7 * Math.sin(k * Math.PI)})`;
          ctx.beginPath();
          ctx.arc(x + 6 + hash(tx, ty, i + 3) * 20, y + 6 + hash(tx, ty, i + 9) * 20, 3 + k * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    glow(31 * TS - cx, 19 * TS - cy, 300, "rgba(255,90,30,0.5)", 0.35 + Math.sin(this.t * 2) * 0.05);

    // 建物・かれ木・ちょうちん・鬼・死神を、奥から手前の順に
    const list: Drawable[] = [];
    const tx0 = Math.max(0, Math.floor(cx / TS) - 1);
    const tx1 = Math.min(TOWN_W - 1, Math.floor((cx + W) / TS) + 1);
    const ty0 = Math.max(0, Math.floor(cy / TS));
    const ty1 = Math.min(TOWN_H - 1, Math.floor((cy + H) / TS) + 2);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const c = MAP[ty][tx];
        const bx = (tx + 0.5) * TS;
        const by = (ty + 1) * TS - 4;
        if (c === "Y") list.push({ y: by, draw: () => drawDeadTree(bx - cx, by - cy, hash(tx, ty, 3)) });
        if (c === "L") list.push({ y: by, draw: () => drawLantern(bx - cx, by - cy, this.t + tx) });
      }
    for (const b of BUILDINGS) list.push({ y: (b.y + b.h) * TS, draw: () => drawBuilding(b, cx, cy, this.t) });
    for (const n of NPCS)
      list.push({ y: (n.ty + 1) * TS - 4, draw: () => drawOni(n, (n.tx + 0.5) * TS - cx, (n.ty + 1) * TS - 4 - cy, this.t, this.pcx - (n.tx + 0.5) * TS) });
    list.push({
      y: this.p.y + this.p.h,
      draw: () =>
        drawShinigami(this.pcx - cx, this.p.y + this.p.h - cy, {
          fx: this.p.fx,
          fy: this.p.fy,
          walk: this.p.moving ? this.p.walk : this.t,
          moving: this.p.moving,
          swing: -1,
          reach: 0,
        }, this.save?.body ?? []),
    });
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();

    // ただよう火の粉
    for (let i = 0; i < 28; i++) {
      const k = (this.t * 0.08 + i * 0.137) % 1;
      const x = ((i * 211 - cx * 0.3) % W + W) % W + Math.sin(this.t + i) * 10;
      const y = H - k * (H + 40);
      ctx.fillStyle = `rgba(255,${140 + (i % 3) * 30},70,${0.5 * Math.sin(k * Math.PI)})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // 建物の名前（門は がくに書いてある）
    for (const b of BUILDINGS) {
      if (b.id === "gate") continue;
      const x = b.doorX * TS - cx;
      const y = b.y * TS - cy - 26;
      if (x < -100 || x > W + 100 || y < -40 || y > H + 40) continue;
      txt(b.name, x, y, 16, "#ffe0b0");
    }
    // しらべられる所
    if (this.near && !this.talk) {
      const x = this.near.x - cx;
      const y = this.p.y - cy - 62 + Math.sin(this.t * 5) * 2;
      rr(x - 64, y - 14, 128, 28, 12);
      ctx.fillStyle = "rgba(20,10,30,0.85)";
      ctx.fill();
      ctx.strokeStyle = "#ffd08a";
      ctx.lineWidth = 2;
      ctx.stroke();
      txt(`Z：${this.near.label}`, x, y, 15, "#fff");
    }
  }

  /** 町の上に出す画面（会話・上の情報） */
  drawHud(save: SaveData) {
    const r = rankFor(save.total);
    rr(12, 12, 370, 54, 12);
    ctx.fillStyle = "rgba(20,8,16,0.75)";
    ctx.fill();
    txt(TUNE.rankNames[r], 26, 30, 18, "#ffe9a8", "left");
    txt(`おくりポイント ${save.points}　体 ${save.body.length} / ${BODY_PARTS.length}`, 26, 52, 15, "#cbbcf0", "left");
    txt("地獄の町", W - 20, 26, 20, "#ffd0b0", "right");
    // 会話の窓は上に出す（下はスマホのスティックとボタンがあるので）
    if (this.talk) {
      const y = 80;
      rr(60, y, W - 120, 110, 16);
      ctx.fillStyle = "rgba(20,10,30,0.92)";
      ctx.fill();
      ctx.strokeStyle = "#d8b8a0";
      ctx.lineWidth = 3;
      ctx.stroke();
      txt(this.talk.name, 90, y + 26, 18, "#ffd08a", "left");
      txt(this.talk.lines[this.talk.i], 90, y + 64, 19, "#fff", "left");
      if (Math.floor(this.t * 3) % 2) txt("▼", W - 90, y + 92, 16, "#ffd08a");
    }
  }
}

// ---------------------------------------------------------------- 町の物の描きかた
function drawDeadTree(x: number, y: number, seed: number) {
  shadow(x, y - 2, 14, 5, 0.35);
  ctx.strokeStyle = "#140a0e";
  ctx.lineCap = "round";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x, y - 2);
  ctx.lineTo(x + (seed - 0.5) * 6, y - 34);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 22);
  ctx.lineTo(x - 12, y - 36);
  ctx.moveTo(x + 1, y - 28);
  ctx.lineTo(x + 13, y - 42);
  ctx.moveTo(x + (seed - 0.5) * 6, y - 34);
  ctx.lineTo(x - 4, y - 48);
  ctx.stroke();
  ctx.lineCap = "butt";
}

function drawLantern(x: number, y: number, t: number) {
  shadow(x, y - 2, 8, 3, 0.35);
  ctx.fillStyle = "#2a1a1a";
  ctx.fillRect(x - 2, y - 40, 4, 40);
  ctx.fillRect(x - 8, y - 44, 16, 4);
  glow(x, y - 32, 46 + Math.sin(t * 3) * 3, "rgba(255,120,60,0.7)", 0.5);
  rr(x - 8, y - 40, 16, 18, 7);
  ctx.fillStyle = "#e0402a";
  ctx.fill();
  ctx.fillStyle = "rgba(255,220,150,0.6)";
  ctx.fillRect(x - 6, y - 33, 12, 2);
}

function drawBuilding(b: Building, cx: number, cy: number, t: number) {
  const x = b.x * TS - cx;
  const y = b.y * TS - cy;
  const w = b.w * TS;
  const h = b.h * TS;
  if (x > W + 40 || x + w < -40 || y > H + 40 || y + h < -80) return;
  const dx = b.doorX * TS - cx;
  const bottom = y + h;
  shadow(x + w / 2, bottom - 2, w / 2 + 6, 10, 0.35);

  if (b.id === "gate") {
    // 2本の太い柱と赤いはり。あいだに 人の世へつづく うずまき
    const g = ctx.createRadialGradient(dx, bottom - 40, 4, dx, bottom - 40, 60);
    g.addColorStop(0, "#e0b0ff");
    g.addColorStop(0.5, "#6a2a9a");
    g.addColorStop(1, "#1a0a2a");
    ctx.fillStyle = g;
    ctx.fillRect(x + 24, y + 20, w - 48, h - 20);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(dx, bottom - 40, 12 + i * 14 + Math.sin(t * 2 + i) * 3, t * (1 + i * 0.4), t * (1 + i * 0.4) + 4);
      ctx.strokeStyle = "rgba(230,200,255,0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = "#3a2a30";
    ctx.fillRect(x + 4, y + 4, 24, h - 4);
    ctx.fillRect(x + w - 28, y + 4, 24, h - 4);
    ctx.fillStyle = b.roof;
    rr(x - 14, y - 18, w + 28, 18, 6);
    ctx.fill();
    ctx.fillRect(x, y + 8, w, 10);
    ctx.fillStyle = "#ffd75a";
    rr(dx - 46, y - 15, 92, 24, 4);
    ctx.fill();
    txt(b.name, dx, y - 3, 15, "#5a1010", "center", "");
    return;
  }

  // かべ（下の 1.6マス）と 屋根（上）
  const wallTop = bottom - TS * 1.6;
  ctx.fillStyle = b.wall;
  ctx.fillRect(x + 6, wallTop, w - 12, bottom - wallTop);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  for (let i = 1; i < b.w; i++) ctx.fillRect(x + i * TS - 1, wallTop, 2, bottom - wallTop);
  // 屋根（そり返った軒）
  ctx.beginPath();
  ctx.moveTo(x - 12, wallTop + 4);
  ctx.quadraticCurveTo(x + w / 2, wallTop - 8, x + w + 12, wallTop + 4);
  ctx.lineTo(x + w - 10, y - 14);
  ctx.lineTo(x + 10, y - 14);
  ctx.closePath();
  ctx.fillStyle = b.roof;
  ctx.fill();
  ctx.strokeStyle = b.id === "enma" ? "#e0b040" : "rgba(0,0,0,0.4)";
  ctx.lineWidth = 3;
  ctx.stroke();
  // 屋根のかわら
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  for (let yy = y; yy < wallTop - 6; yy += 12) {
    ctx.beginPath();
    ctx.moveTo(x + 4, yy);
    ctx.lineTo(x + w - 4, yy);
    ctx.stroke();
  }
  // 入口
  ctx.fillStyle = "#140a0c";
  ctx.fillRect(dx - 18, bottom - 40, 36, 40);
  if (b.id === "shop") {
    // のれん
    ctx.fillStyle = "#2a3a8a";
    for (let i = 0; i < 3; i++) ctx.fillRect(dx - 18 + i * 12 + 1, bottom - 40, 10, 22);
    txt("預", dx, bottom - 28, 14, "#fff", "center", "");
  } else if (b.id === "enma") {
    // 金の柱と、大きな看板
    ctx.fillStyle = "#e0b040";
    ctx.fillRect(dx - 26, bottom - 46, 6, 46);
    ctx.fillRect(dx + 20, bottom - 46, 6, 46);
    rr(dx - 34, wallTop - 30, 68, 26, 4);
    ctx.fillStyle = "#1a0a0a";
    ctx.fill();
    ctx.strokeStyle = "#e0b040";
    ctx.stroke();
    txt("閻魔", dx, wallTop - 17, 16, "#ffd75a", "center", "");
  } else if (b.id === "tea") {
    ctx.fillStyle = "#c8b890";
    ctx.fillRect(dx - 14, bottom - 36, 28, 32);
    txt("準備中", dx, bottom - 20, 9, "#5a3a20", "center", "");
    drawLantern(x + w - 18, bottom, t);
  }
}

function drawOni(n: Npc, x: number, y: number, t: number, lookX: number) {
  const bob = Math.sin(t * 2 + n.tx) * 1.2;
  const top = y - 44 - bob;
  shadow(x, y - 1, 15, 6);
  // からだと とらがらの こしみの
  rr(x - 13, top + 18, 26, 26, 8);
  ctx.fillStyle = n.body;
  ctx.fill();
  ctx.fillStyle = "#f0c040";
  ctx.fillRect(x - 13, y - 12 - bob, 26, 9);
  ctx.fillStyle = "#1a1010";
  for (let i = 0; i < 3; i++) ctx.fillRect(x - 9 + i * 8, y - 12 - bob, 3, 9);
  // 頭とつの
  circle(x, top + 12, 13, n.body);
  ctx.fillStyle = "#f4ecd0";
  ctx.beginPath();
  ctx.moveTo(x - 9, top + 2);
  ctx.lineTo(x - 6, top - 9);
  ctx.lineTo(x - 3, top + 1);
  ctx.moveTo(x + 3, top + 1);
  ctx.lineTo(x + 6, top - 9);
  ctx.lineTo(x + 9, top + 2);
  ctx.fill();
  // 顔（死神のほうを見る）
  const ex = Math.max(-3, Math.min(3, lookX / 30));
  circle(x - 5 + ex, top + 11, 2.6, "#fff");
  circle(x + 5 + ex, top + 11, 2.6, "#fff");
  circle(x - 5 + ex * 1.3, top + 11, 1.4, "#1a1010");
  circle(x + 5 + ex * 1.3, top + 11, 1.4, "#1a1010");
  ctx.beginPath();
  ctx.arc(x + ex, top + 16, 4, 0.2, Math.PI - 0.2);
  ctx.strokeStyle = "#3a1010";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
