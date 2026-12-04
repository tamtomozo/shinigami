// 魔物（たましいどろぼう）。1種類＝1まとまりで定義する。
// 種類を足すときは KINDS に1つ足すだけでよいようにする。
import { TUNE } from "../config";
import { awarenessScale } from "../logic/souls";
import { sfx } from "./audio";
import { circle, ctx, glow, rr, txt } from "./canvas";
import { groundAhead, moveBody, wallAhead, type Body, type Stage } from "./stage";

export interface EnemyEnv {
  stage: Stage;
  /** 死神のからだの中心 */
  px: number;
  py: number;
  /** 死神が持っている魂の数（気づく範囲が変わる） */
  carried: number;
  /** 死神が安全地帯にいるか */
  playerSafe: boolean;
  /** 死神がやられて、いないとき */
  playerGone: boolean;
}

export type Mode = "wander" | "notice" | "chase";

export interface Enemy extends Body {
  kind: EnemyKind;
  hp: number;
  dir: number;
  mode: Mode;
  modeT: number;
  /** 見失っている時間 */
  lostT: number;
  /** 種類ごとに使う、行動の段階と時間 */
  phase: string;
  phaseT: number;
  /** おなかの中の魂（食べた魂。倒すと出てくる） */
  belly: number;
  /** いまの大きさの倍率（おなかの魂が多いほど大きい。少しずつ近づける） */
  scale: number;
  /** 魂を食べたときの「ぶるん」 */
  gulpT: number;
  flash: number;
  hurtT: number;
  /** 出てくるときの演出 */
  appearT: number;
  /** 気づいたことを頭の上に出す（！ や ？） */
  mark: string;
  markT: number;
  dead: boolean;
  /** 前に気づいた範囲（描画用） */
  t: number;
}

export interface EnemyKind {
  id: string;
  name: string;
  w: number;
  h: number;
  hp: number;
  /** 倒したときに出る魂の数（最小・最大） */
  drop: [number, number];
  flying: boolean;
  /** 出てくる割合 */
  weight: number;
  wander(e: Enemy, env: EnemyEnv, dt: number): void;
  chase(e: Enemy, env: EnemyEnv, dt: number): void;
  draw(e: Enemy, x: number, y: number): void;
}

const cx = (e: Enemy) => e.x + e.w / 2;
const cy = (e: Enemy) => e.y + e.h / 2;

/** 地面を歩く魔物の、ふつうのうろうろ */
function walkAround(e: Enemy, env: EnemyEnv, speed: number) {
  if (e.onGround && (!groundAhead(env.stage, e, e.dir) || wallAhead(env.stage, e, e.dir))) e.dir *= -1;
  e.vx = e.dir * speed;
}

function eyes(e: Enemy, x: number, y: number, color = "#ffe14a") {
  const ex = x + e.w / 2 + e.dir * 5;
  circle(ex - 6, y + e.h * 0.38, 4, color);
  circle(ex + 6, y + e.h * 0.38, 4, color);
  circle(ex - 6 + e.dir * 1.5, y + e.h * 0.38, 2, "#2a0010");
  circle(ex + 6 + e.dir * 1.5, y + e.h * 0.38, 2, "#2a0010");
}

// ---------------------------------------------------------------- 種類
export const KINDS: EnemyKind[] = [
  {
    id: "urotsuki",
    name: "うろつき",
    w: 30,
    h: 30,
    hp: 2,
    drop: [1, 2],
    flying: false,
    weight: 3,
    wander(e, env) {
      walkAround(e, env, 50);
    },
    chase(e, env) {
      // 死神のほうへまっすぐ歩いてくる。崖では止まる
      e.dir = env.px < cx(e) ? -1 : 1;
      e.vx = groundAhead(env.stage, e, e.dir) ? e.dir * 105 : 0;
    },
    draw(e, x, y) {
      rr(x, y + 4, e.w, e.h - 4, 10);
      ctx.fillStyle = e.flash > 0 ? "#fff" : "#6a3f8a";
      ctx.fill();
      eyes(e, x, y);
    },
  },
  {
    id: "hanekko",
    name: "はねっこ",
    w: 28,
    h: 26,
    hp: 2,
    drop: [2, 3],
    flying: false,
    weight: 2,
    wander(e, env, dt) {
      e.vx = 0;
      e.phaseT -= dt;
      if (e.onGround && e.phaseT <= 0) {
        if (wallAhead(env.stage, e, e.dir) || !groundAhead(env.stage, e, e.dir)) e.dir *= -1;
        e.vy = -300;
        e.vx = e.dir * 70;
        e.phaseT = 1.2;
      }
    },
    chase(e, env, dt) {
      // しゃがむ（予備動作）→ 死神へ向かって大ジャンプ
      e.phaseT -= dt;
      if (!e.onGround) return;
      e.vx = 0;
      if (e.phase !== "crouch" && e.phaseT <= 0) {
        e.phase = "crouch";
        e.phaseT = 0.4;
        e.dir = env.px < cx(e) ? -1 : 1;
      } else if (e.phase === "crouch" && e.phaseT <= 0) {
        e.phase = "";
        e.phaseT = 1.1;
        const dx = Math.max(-200, Math.min(200, env.px - cx(e)));
        e.vy = -560;
        e.vx = dx * 1.4;
      }
    },
    draw(e, x, y) {
      const squash = e.phase === "crouch" ? 6 : 0;
      rr(x - squash / 2, y + squash, e.w + squash, e.h - squash, 12);
      ctx.fillStyle = e.flash > 0 ? "#fff" : e.phase === "crouch" ? "#d0506a" : "#a03a5a";
      ctx.fill();
      eyes(e, x - squash / 2, y + squash);
    },
  },
  {
    id: "fuwari",
    name: "ふわり",
    w: 30,
    h: 26,
    hp: 1,
    drop: [1, 3],
    flying: true,
    weight: 2,
    wander(e, _env, dt) {
      e.phaseT += dt;
      e.vx = e.dir * 40;
      e.vy = Math.sin(e.phaseT * 2) * 30;
      if (Math.random() < dt * 0.3) e.dir *= -1;
    },
    chase(e, env, dt) {
      // 死神の上のほうにつく → ふるえる（予備動作）→ まっすぐ急降下 → 上へもどる
      e.phaseT -= dt;
      if (e.phase === "" || e.phase === "hover") {
        e.phase = "hover";
        const tx = env.px - cx(e);
        const ty = env.py - 110 - cy(e);
        e.vx = Math.sign(tx) * Math.min(Math.abs(tx) * 2, 120);
        e.vy = Math.sign(ty) * Math.min(Math.abs(ty) * 2, 90);
        e.dir = tx < 0 ? -1 : 1;
        if (e.phaseT <= 0 && Math.abs(tx) < 160) {
          e.phase = "windup";
          e.phaseT = 0.55;
        }
      } else if (e.phase === "windup") {
        e.vx = 0;
        e.vy = 0;
        if (e.phaseT <= 0) {
          const dx = env.px - cx(e);
          const dy = env.py - cy(e);
          const d = Math.hypot(dx, dy) || 1;
          e.vx = (dx / d) * 380;
          e.vy = (dy / d) * 380;
          e.phase = "swoop";
          e.phaseT = 0.6;
        }
      } else if (e.phase === "swoop") {
        if (e.phaseT <= 0) {
          e.phase = "rise";
          e.phaseT = 0.8;
        }
      } else if (e.phase === "rise") {
        e.vx *= 0.9;
        e.vy = -120;
        if (e.phaseT <= 0) {
          e.phase = "hover";
          e.phaseT = 1.6;
        }
      }
    },
    draw(e, x, y) {
      const shake = e.phase === "windup" ? Math.sin(e.t * 60) * 2 : 0;
      // まるい頭と、ぎざぎざのすそ
      const sx = x + shake;
      ctx.beginPath();
      ctx.moveTo(sx, y + e.h);
      ctx.lineTo(sx, y + 12);
      ctx.arc(sx + e.w / 2, y + 12, e.w / 2, Math.PI, 0);
      ctx.lineTo(sx + e.w, y + e.h);
      for (let i = 3; i >= 1; i--) ctx.lineTo(sx + (e.w / 4) * i, y + e.h - (i % 2 ? 6 : 0));
      ctx.closePath();
      ctx.fillStyle = e.flash > 0 ? "#fff" : e.phase === "windup" ? "#7fe0c0" : "#4a8a7a";
      ctx.fill();
      eyes(e, x + shake, y - 2, "#ff7070");
    },
  },
];

// ---------------------------------------------------------------- 共通
export function pickKind(): EnemyKind {
  const total = KINDS.reduce((s, k) => s + k.weight, 0);
  let r = Math.random() * total;
  for (const k of KINDS) {
    r -= k.weight;
    if (r <= 0) return k;
  }
  return KINDS[0];
}

export function makeEnemy(kind: EnemyKind, x: number, y: number, belly: number): Enemy {
  return {
    kind,
    x: x - kind.w / 2,
    y: y - kind.h / 2,
    w: kind.w,
    h: kind.h,
    vx: 0,
    vy: 0,
    onGround: false,
    hp: kind.hp,
    dir: Math.random() < 0.5 ? -1 : 1,
    mode: "wander",
    modeT: 0,
    lostT: 0,
    phase: "",
    phaseT: Math.random(),
    belly,
    scale: bellyScale(belly),
    gulpT: 0,
    flash: 0,
    hurtT: 0,
    appearT: 0.6,
    mark: "",
    markT: 0,
    dead: false,
    t: Math.random() * 10,
  };
}

export function awareRadius(carried: number) {
  return TUNE.awareBase * awarenessScale(carried);
}

/** おなかの魂の数 → 大きさの倍率 */
export function bellyScale(belly: number) {
  const k = Math.min(belly, TUNE.bellyScaleFull) / TUNE.bellyScaleFull;
  return 1 + (TUNE.bellyScaleMax - 1) * k;
}

/** 魂を1つ食べる */
export function feedEnemy(e: Enemy) {
  e.belly++;
  e.gulpT = 0.25;
}

/**
 * 見た目どおりの大きさの箱（鎌が当たる・死神がぶつかる）。
 * 歩く魔物は足元、飛ぶ魔物は真ん中を中心に大きくする。
 * 床やかべとの当たりは元の大きさのまま（大きくなってもめりこまない）。
 */
export function enemyBox(e: Enemy) {
  const w = e.w * e.scale;
  const h = e.h * e.scale;
  const x = e.x + e.w / 2 - w / 2;
  const y = e.kind.flying ? e.y + e.h / 2 - h / 2 : e.y + e.h - h;
  return { x, y, w, h };
}

export function updateEnemy(e: Enemy, env: EnemyEnv, dt: number) {
  e.t += dt;
  e.flash = Math.max(0, e.flash - dt);
  e.gulpT = Math.max(0, e.gulpT - dt);
  e.scale += (bellyScale(e.belly) - e.scale) * Math.min(1, dt * 5);
  e.markT = Math.max(0, e.markT - dt);
  if (e.appearT > 0) {
    e.appearT -= dt;
    return;
  }
  // 攻撃を受けてのけぞっている間は、動きを決めない
  if (e.hurtT > 0) {
    e.hurtT -= dt;
  } else {
    // ---- 気づく・見失う ----
    const d = Math.hypot(env.px - cx(e), env.py - cy(e));
    const r = awareRadius(env.carried);
    const canSee = !env.playerSafe && !env.playerGone;
    if (e.mode === "wander") {
      if (canSee && d < r) {
        e.mode = "notice";
        e.modeT = TUNE.awareDelaySec;
        e.mark = "！";
        e.markT = 0.9;
        e.dir = env.px < cx(e) ? -1 : 1;
        sfx.notice();
      }
    } else if (e.mode === "notice") {
      // 一拍おく：その場で止まって「！」を見せる
      e.modeT -= dt;
      e.vx = 0;
      if (e.kind.flying) e.vy = 0;
      if (e.modeT <= 0) {
        e.mode = "chase";
        e.phase = "";
        e.phaseT = 0.2;
      }
    } else {
      e.lostT = canSee && d < r * 1.6 ? 0 : e.lostT + dt;
      if (e.lostT > 2) {
        e.mode = "wander";
        e.phase = "";
        e.lostT = 0;
        e.mark = "？";
        e.markT = 0.8;
      }
    }
    if (e.mode === "wander") e.kind.wander(e, env, dt);
    else if (e.mode === "chase") e.kind.chase(e, env, dt);
  }

  // ---- 動かす ----
  if (!e.kind.flying) e.vy = Math.min(e.vy + TUNE.gravity * dt, 900);
  if (e.hurtT > 0) e.vx *= Math.pow(0.02, dt);
  moveBody(env.stage, e, dt);
  // 飛ぶ魔物は、大きくなっても地面にしずまないようにする
  if (e.kind.flying) e.y = Math.max(40, Math.min(e.y, 15 * 32 - e.h / 2 - (e.h * e.scale) / 2 - 4));
  // 安全地帯には入れない
  const minX = env.stage.safeX;
  if (e.x < minX) {
    e.x = minX;
    if (e.vx < 0) e.vx = 0;
    if (e.mode === "wander") e.dir = 1;
  }
}

export function drawEnemy(e: Enemy, camX: number, camY: number) {
  const x = e.x - camX;
  const y = e.y - camY;
  if (e.appearT > 0) {
    // 裂け目が開いて出てくる
    const k = (1 - e.appearT / 0.6) * e.scale;
    ctx.save();
    ctx.translate(x + e.w / 2, y + e.h / 2);
    ctx.scale(k, k);
    ctx.translate(-(x + e.w / 2), -(y + e.h / 2));
    e.kind.draw(e, x, y);
    ctx.restore();
    return;
  }
  // おなかの魂が多いほど大きく描く（食べた瞬間は「ぶるん」とふくらむ）
  const s = e.scale * (1 + Math.sin((e.gulpT / 0.25) * Math.PI) * 0.12);
  const ax = x + e.w / 2;
  const ay = e.kind.flying ? y + e.h / 2 : y + e.h;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(s, s);
  ctx.translate(-ax, -ay);
  e.kind.draw(e, x, y);
  // おなかの魂がすけて見える（数は出さない）
  if (e.belly > 0) glow(x + e.w / 2, y + e.h * 0.62, e.w * 0.45, "rgba(140,200,255,0.9)", 0.75);
  ctx.restore();
  const b = enemyBox(e);
  if (e.markT > 0) txt(e.mark, b.x - camX + b.w / 2, b.y - camY - 14 - (0.9 - e.markT) * 10, 22, e.mark === "！" ? "#ff5050" : "#c0c0ff");
}

/** 見た目の真ん中（魂が吸いこまれる先・倒したとき魂が出る場所） */
export const enemyCenter = (e: Enemy) => {
  const b = enemyBox(e);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};
