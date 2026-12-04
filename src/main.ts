// 場面の切りかえ：タイトル →（はじめてなら お話）→ 地獄の町（拠点）→ 地獄の門の地図 → フィールドでミッション → 結果 →（ランクアップの儀式）→ 町
import "./style.css";
import { BODY_PARTS, TUNE } from "./config";
import { recordKey } from "./logic/fields";
import { addPoints, bodyLimitFor, checkReclaim, loadSave, rankFor, reclaim, writeSave, type SaveData } from "./logic/progress";
import { drawShinigami } from "./game/actor";
import { audioInit, sfx, toggleMute } from "./game/audio";
import { beginFrame, ctx, glow, H, rr, txt, W } from "./game/canvas";
import { input, setTouchMode } from "./game/input";
import { drawSoul, Run, type RunResult } from "./game/play";
import { Town } from "./game/town";
import { Menu } from "./game/ui";
import { WorldMap } from "./game/worldmap";

type Scene =
  | { kind: "title" }
  | { kind: "intro"; i: number; t: number }
  | { kind: "town" }
  | { kind: "shop"; menu: Menu; msg: string; msgT: number }
  | { kind: "map"; map: WorldMap }
  | { kind: "play"; run: Run }
  | { kind: "result"; res: RunResult; record: boolean }
  | { kind: "rank"; rank: number; t: number };

let save: SaveData = loadSave();
let scene: Scene = { kind: "title" };
let t = 0;
let town: Town | null = null;

function persist(s: SaveData) {
  save = s;
  writeSave(save);
}

addEventListener("keydown", (e) => {
  if (e.code === "KeyM") toggleMute();
});

// ---------------------------------------------------------------- 地獄の町（拠点）
function getTown() {
  town ??= new Town();
  return town;
}

/** 町へもどる。フィールドや地図から帰ってきたときは、地獄の門の前に立つ */
function goTown(atGate = false) {
  if (atGate) getTown().placeAtGate();
  scene = { kind: "town" };
}

function updateTown(dt: number) {
  if (input.pressed("debug")) {
    // ためしに遊ぶ用：T でおくりポイント +200
    persist(addPoints(save, 200));
    sfx.bonus();
    if (rankFor(save.total) > save.rankSeen) return startRankCeremony();
  }
  const a = getTown().update(dt, save);
  if (a?.kind === "map") scene = { kind: "map", map: new WorldMap(save) };
  if (a?.kind === "shop") scene = { kind: "shop", menu: shopMenu(), msg: "", msgT: 0 };
}

function drawTown() {
  const tw = getTown();
  tw.draw();
  tw.drawHud(save);
}

// ---------------------------------------------------------------- 地図
function updateMap(s: Extract<Scene, { kind: "map" }>, dt: number) {
  const a = s.map.update(dt);
  if (a?.kind === "town") goTown(true);
  if (a?.kind === "play") scene = { kind: "play", run: new Run(a.mission, a.field, save, persist) };
}

// ---------------------------------------------------------------- からだ預かり所（体を取りもどす）
//   どの部分から取りもどすかは 自由に選べる。値段は 何か所目かで決まる
function shopMenu(): Menu {
  const items = BODY_PARTS.map((part) => {
    const c = checkReclaim(save, part.id);
    if (!c.ok && c.reason === "have") return { label: `${part.name}　もどった`, sub: part.effect, enabled: false };
    const why = c.ok
      ? `${c.cost}ポイント`
      : c.reason === "rank"
        ? `「${TUNE.rankNames[Math.min(rankFor(save.total) + 1, TUNE.rankNames.length - 1)]}」になると 返してもらえる`
        : `${c.cost}ポイント（たりない）`;
    return { label: `${part.name}　${why}`, sub: part.effect, enabled: c.ok };
  });
  items.push({ label: "もどる", sub: "", enabled: true });
  return new Menu(items);
}

function updateShop(s: Extract<Scene, { kind: "shop" }>) {
  s.msgT = Math.max(0, s.msgT - 1 / 60);
  if (input.pressed("back")) return goTown();
  const sel = s.menu.sel;
  const c = s.menu.update();
  if (c < 0) return;
  if (c === BODY_PARTS.length) return goTown();
  const part = BODY_PARTS[c];
  persist(reclaim(save, part.id));
  sfx.bonus();
  s.menu = shopMenu();
  s.menu.sel = sel;
  s.msg = `${part.name}が もどってきた！`;
  s.msgT = 2.4;
}

function drawShop(s: Extract<Scene, { kind: "shop" }>) {
  getTown().draw();
  ctx.fillStyle = "rgba(14,6,12,0.86)";
  ctx.fillRect(0, 0, W, H);
  txt("からだ預かり所", W / 2, 40, 32, "#fff");
  txt(
    `おくりポイント ${save.points}　　返してもらえるのは ${bodyLimitFor(save.total)}か所まで（${TUNE.rankNames[rankFor(save.total)]}）`,
    W / 2,
    80,
    17,
    "#ffe9a8",
  );
  // いまの すがた。選んでいる部分が光る
  const sel = BODY_PARTS[s.menu.sel];
  glow(170, 300, 170, "rgba(150,120,255,0.5)", 0.35);
  ctx.save();
  ctx.translate(170, 400);
  ctx.scale(3.4, 3.4);
  drawShinigami(0, 0, { fx: 0, fy: 1, walk: t, moving: false, swing: -1, reach: 0 }, save.body, sel?.id);
  ctx.restore();
  txt(`体 ${save.body.length} / ${BODY_PARTS.length}`, 170, 440, 20, "#e0d8ff");
  s.menu.draw(330, 104, 600, 48, 4);
  if (s.msgT > 0) txt(s.msg, 170, 480, 22, "#bfffd0");
}

// ---------------------------------------------------------------- 結果
function finishRun(res: RunResult) {
  let record = false;
  const m = res.mission;
  const key = recordKey(res.field.id, m.id);
  if (res.cleared) {
    const v = m.goalSouls ? 1 : res.points;
    if (save.best[key] === undefined || v > save.best[key]) {
      record = !m.goalSouls || save.best[key] === undefined;
      persist({ ...save, best: { ...save.best, [key]: v } });
    }
  }
  scene = { kind: "result", res, record };
}

function updateResult() {
  if (input.pressed("ok") || input.pressed("attack") || input.tap()) {
    sfx.ok();
    if (rankFor(save.total) > save.rankSeen) startRankCeremony();
    else goTown(true);
  }
}

function drawResult(s: Extract<Scene, { kind: "result" }>) {
  drawNight(s.res.reason === "dawn" ? 1 : 0);
  const r = s.res;
  const head = r.reason === "clear" ? "ミッション クリア！" : r.reason === "dawn" ? "夜明けまで よくがんばった！" : "とちゅうで もどった";
  txt(head, W / 2, 110, 38, "#fff");
  txt(`${r.field.name}　${r.mission.name}`, W / 2, 160, 20, "#cbbcf0");
  txt(`流した魂　${r.sent}こ`, W / 2, 230, 28, "#bfe6ff");
  txt(`ためた おくりポイント　+${r.points}`, W / 2, 278, 28, "#ffe9a8");
  if (s.record) txt("★ 新記録！", W / 2, 330, 26, "#ffcf6a");
  if (r.reason === "quit") txt("流した魂と ポイントは なくならない", W / 2, 330, 18, "#cbbcf0");
  txt("タップ / Z で つぎへ", W / 2, H - 60, 18, "#9a8ac0");
}

// ---------------------------------------------------------------- ランクアップの儀式（閻魔さまから称号を授かる）
function startRankCeremony() {
  const rank = save.rankSeen + 1;
  persist({ ...save, rankSeen: rank });
  scene = { kind: "rank", rank, t: 0 };
  sfx.bonus();
}

function updateRank(s: Extract<Scene, { kind: "rank" }>, dt: number) {
  s.t += dt;
  if (s.t > 1.2 && (input.pressed("ok") || input.pressed("attack") || input.tap())) {
    sfx.ok();
    if (rankFor(save.total) > save.rankSeen) startRankCeremony();
    else goTown(true);
  }
}

function drawRank(s: Extract<Scene, { kind: "rank" }>) {
  ctx.fillStyle = "#1a0606";
  ctx.fillRect(0, 0, W, H);
  glow(W / 2, 180, 260, "rgba(255,120,60,0.8)", 0.5 + Math.sin(t * 2) * 0.1);
  drawEnma();
  const k = Math.min(1, s.t / 1);
  ctx.globalAlpha = k;
  txt("よくぞ 魂を 送りとどけた。", W / 2, 320, 22, "#fff");
  txt(`そなたに「${TUNE.rankNames[s.rank]}」の 称号を さずける！`, W / 2, 360, 26, "#ffe27a");
  txt(`あずけた体を ${TUNE.bodyLimit[s.rank]}か所まで 返してもらえるようになった`, W / 2, 410, 18, "#ffcaa0");
  ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i++) {
    const a = t * 0.8 + (i / 8) * Math.PI * 2;
    drawSoul(i % 3 === 0 ? "odama" : "tama", W / 2 + Math.cos(a) * 200, 170 + Math.sin(a) * 70, t + i, 0.8);
  }
  if (s.t > 1.2) txt("タップ / Z で つぎへ", W / 2, H - 50, 18, "#c08a7a");
}

/** 閻魔さま（四角と丸の仮の姿） */
function drawEnma() {
  rr(W / 2 - 70, 90, 140, 150, 20);
  ctx.fillStyle = "#b02a2a";
  ctx.fill();
  rr(W / 2 - 60, 60, 120, 40, 8);
  ctx.fillStyle = "#2a1a1a";
  ctx.fill();
  txt("王", W / 2, 80, 24, "#ffd75a", "center", "");
  txt("閻魔さま", W / 2, 260, 16, "#ffcaa0");
}

// ---------------------------------------------------------------- はじめの お話
const INTRO: { who: "" | "閻魔さま"; text: string }[] = [
  { who: "", text: "きみは、人びとを 守ってきた 英雄だった。" },
  { who: "", text: "ところが ある日、思いがけない 事故で 命を 落としてしまった。" },
  { who: "閻魔さま", text: "まだ 寿命では なかったのじゃが…。体は 元にもどせぬまま、ここへ 来てしまった。" },
  { who: "閻魔さま", text: "そなたの 体は、わしが あずかっておこう。そのかわり、死神として はたらくのじゃ。" },
  { who: "閻魔さま", text: "人の世では、魔物が 魂を うばっておる。取り返して、流転の泉へ 送りとどけよ。" },
  { who: "閻魔さま", text: "おくりポイントを ためれば、体を 少しずつ 返してやろう。どこから 返すかは そなたが 選べ。" },
];

function updateIntro(s: Extract<Scene, { kind: "intro" }>, dt: number) {
  s.t += dt;
  if (s.t > 0.4 && (input.pressed("ok") || input.pressed("attack") || input.tap())) {
    sfx.select();
    s.i++;
    s.t = 0;
    if (s.i >= INTRO.length) {
      persist({ ...save, introSeen: true });
      goTown();
    }
  }
  if (input.pressed("back")) {
    persist({ ...save, introSeen: true });
    goTown();
  }
}

function drawIntro(s: Extract<Scene, { kind: "intro" }>) {
  const line = INTRO[Math.min(s.i, INTRO.length - 1)];
  ctx.fillStyle = line.who ? "#1a0606" : "#0c0818";
  ctx.fillRect(0, 0, W, H);
  if (line.who) {
    glow(W / 2, 180, 260, "rgba(255,120,60,0.8)", 0.45 + Math.sin(t * 2) * 0.1);
    drawEnma();
  } else {
    // ほねの すがたになった 英雄
    glow(W / 2, 220, 160, "rgba(150,120,255,0.6)", 0.4);
    ctx.save();
    ctx.translate(W / 2, 290);
    ctx.scale(3, 3);
    drawShinigami(0, 0, { fx: 0, fy: 1, walk: t, moving: false, swing: -1, reach: 0 }, []);
    ctx.restore();
  }
  ctx.globalAlpha = Math.min(1, s.t * 3);
  rr(60, 340, W - 120, 110, 16);
  ctx.fillStyle = "rgba(20,10,30,0.92)";
  ctx.fill();
  ctx.strokeStyle = "#d8b8a0";
  ctx.lineWidth = 3;
  ctx.stroke();
  if (line.who) txt(line.who, 90, 366, 18, "#ffd08a", "left");
  txt(line.text, 90, 404, 19, "#fff", "left");
  ctx.globalAlpha = 1;
  txt("タップ / Z で つぎへ　Esc で とばす", W / 2, H - 40, 15, "#9a8ac0");
}

// ---------------------------------------------------------------- タイトル
function updateTitle() {
  if (input.pressed("ok") || input.pressed("attack") || input.tap()) {
    audioInit();
    sfx.ok();
    if (save.introSeen) goTown();
    else scene = { kind: "intro", i: 0, t: 0 };
  }
}

/** タイトル・結果の背景：夜空（dawn：0＝夜、1＝夜明け） */
function drawNight(dawn: number) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, dawn ? "#6b4a8a" : "#140a2a");
  g.addColorStop(1, dawn ? "#e89a6a" : "#2a1440");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    const x = (i * 173) % W;
    const y = 20 + ((i * 97) % 300) + Math.sin(t + i) * 4;
    ctx.fillStyle = `rgba(200,190,255,${0.2 + 0.15 * Math.sin(t * 2 + i)})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // 流転の泉
  glow(W / 2, H - 40, 260, "rgba(110,200,255,0.7)", 0.35 + Math.sin(t * 2) * 0.05);
  ctx.beginPath();
  ctx.ellipse(W / 2, H - 30, 220, 40, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#1e5a8a";
  ctx.fill();
}

function drawTitle() {
  drawNight(0);
  txt("しにがみ見習いと 流転の泉", W / 2, 170, 48, "#fff");
  txt("〈試作〉 魂を落とさずに 泉まで連れていこう", W / 2, 230, 20, "#cbbcf0");
  const tiers = ["odama", "odama", "tama", "hitodama", "hitodama"] as const;
  tiers.forEach((tier, i) => drawSoul(tier, W / 2 - 60 - i * 34, 320 + Math.sin(t * 3 + i) * 6, t + i, 0.9));
  txt("タップ / Z で はじめる", W / 2, 420, 22, Math.floor(t * 2) % 2 ? "#ffe9a8" : "#fff");
}

// 試作の確認用：自動テストから いまの様子を読む
(window as unknown as { __shinigami: () => unknown }).__shinigami = () => ({
  scene: scene.kind,
  save,
  run: scene.kind === "play" ? scene.run.debugState() : null,
  town: town?.debugState() ?? null,
  map: scene.kind === "map" ? scene.map.debugState() : null,
});

// ---------------------------------------------------------------- ループ
const STEP = 1 / 60;
let acc = 0;
let last = performance.now();

function update(dt: number) {
  t += dt;
  switch (scene.kind) {
    case "title":
      return updateTitle();
    case "intro":
      return updateIntro(scene, dt);
    case "town":
      return updateTown(dt);
    case "map":
      return updateMap(scene, dt);
    case "shop":
      return updateShop(scene);
    case "play": {
      const res = scene.run.update(dt);
      if (res) finishRun(res);
      return;
    }
    case "result":
      return updateResult();
    case "rank":
      return updateRank(scene, dt);
  }
}

function draw() {
  setTouchMode(scene.kind === "play" ? "かま" : scene.kind === "town" ? "しらべる" : "けってい", scene.kind === "play");
  beginFrame();
  ctx.clearRect(0, 0, W, H);
  switch (scene.kind) {
    case "title":
      return drawTitle();
    case "intro":
      return drawIntro(scene);
    case "town":
      return drawTown();
    case "map":
      return scene.map.draw();
    case "shop":
      return drawShop(scene);
    case "play":
      return scene.run.draw();
    case "result":
      return drawResult(scene);
    case "rank":
      return drawRank(scene);
  }
}

function frame(now: number) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    update(STEP);
    input.endFrame();
    acc -= STEP;
    steps++;
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
