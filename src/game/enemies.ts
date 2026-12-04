// 魔物（たましいどろぼう）。1種類＝1まとまりで定義する。
// 種類を足すときは KINDS に1つ足すだけでよいようにする（出やすさはフィールドごとに logic/fields.ts で決める）。
// 見下ろし画面なので、x・y は地面の上の場所、z は地面からの高さ（はねる・飛ぶ）。
import { TUNE } from "../config";
import { awarenessScale } from "../logic/souls";
import { sfx } from "./audio";
import { circle, ctx, glow, H, rr, txt, W } from "./canvas";
import { moveBody, shadow, type Body, type SolidFn } from "./stage";

export interface EnemyEnv {
  /** 歩く魔物が通れないタイル */
  solid: SolidFn;
  /** 動ける範囲（足もとの真ん中） */
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  /** 死神の足もと */
  px: number;
  py: number;
  /** 死神が持っている魂の数（気づく範囲が変わる） */
  carried: number;
  /** 気づく範囲の倍率（昼は小さく、夜は大きい） */
  awareMul: number;
  /** 死神が安全地帯にいるか */
  playerSafe: boolean;
  /** 死神がやられて、いないとき */
  playerGone: boolean;
  /** 泉の中心と、安全地帯の半径（魔物は入れない） */
  spring: { x: number; y: number };
  safeR: number;
  /**
   * 歩く魔物が 死神のほうへ行くとき、いま向かう点（木や池を回りこむ道すじ）。
   * x, y は魔物の足もと、r はからだの半径。行き先がなければ null
   */
  route(x: number, y: number, r: number): { x: number; y: number } | null;
}

export type Mode = "wander" | "notice" | "chase";

/** 足もとの箱（Body）は 半径 r の四角 */
export interface Enemy extends Body {
  kind: EnemyKind;
  hp: number;
  /** 向き（長さ1） */
  fx: number;
  fy: number;
  /** 地面からの高さと、上向きの速さ */
  z: number;
  vz: number;
  /** かべに当たった（向きを変える合図） */
  blocked: boolean;
  /** 歩こうとしているのに、ほとんど進めていない時間（引っかかっている） */
  stuckT: number;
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
  t: number;
}

export interface EnemyKind {
  id: string;
  name: string;
  /** 足もとの半径（ぶつかる・鎌が当たる） */
  r: number;
  /** 見た目の大きさ */
  w: number;
  h: number;
  hp: number;
  /** 倒したときに出る魂の数（最小・最大） */
  drop: [number, number];
  /** 木や池の上も飛べる */
  flying: boolean;
  wander(e: Enemy, env: EnemyEnv, dt: number): void;
  chase(e: Enemy, env: EnemyEnv, dt: number): void;
  /** x, y は見た目の足もと（高さのぶん上げた場所） */
  draw(e: Enemy, x: number, y: number): void;
}

/** はねる魔物の重さ（高さの速さが減る量） */
const HOP_G = 900;
/** 低いところにいるときだけ、死神にぶつかる */
export const LOW_Z = 18;

export const gx = (e: Enemy) => e.x + e.w / 2;
export const gy = (e: Enemy) => e.y + e.h / 2;

function face(e: Enemy, dx: number, dy: number) {
  const d = Math.hypot(dx, dy);
  if (d > 0.001) {
    e.fx = dx / d;
    e.fy = dy / d;
  }
}

/** 地面を歩く魔物の、ふつうのうろうろ（ときどき立ち止まる。かべに当たったら向きを変える） */
function roam(e: Enemy, dt: number, speed: number) {
  e.phaseT -= dt;
  if (e.phaseT <= 0 || e.blocked) {
    e.phaseT = 1 + Math.random() * 2;
    if (Math.random() < 0.25 && !e.blocked) {
      e.vx = 0;
      e.vy = 0;
      return;
    }
    const a = Math.random() * Math.PI * 2;
    face(e, Math.cos(a), Math.sin(a));
    e.vx = e.fx * speed;
    e.vy = e.fy * speed;
  }
}

/** 死神のほうへ行くとき、いま向かう点（見通せれば死神、見通せなければ 回りこむ道すじの先） */
function chaseTarget(e: Enemy, env: EnemyEnv) {
  return env.route(gx(e), gy(e), e.kind.r) ?? { x: env.px, y: env.py };
}

/** 死神のほうへ歩く。木や池は回りこむ。それでも引っかかったら、少しのあいだ横へよける */
function walkToward(e: Enemy, env: EnemyEnv, dt: number, speed: number) {
  const tg = chaseTarget(e, env);
  const dx = tg.x - gx(e);
  const dy = tg.y - gy(e);
  if (e.stuckT > 0.3 && e.phase !== "side") {
    e.phase = "side";
    e.phaseT = 0.45;
    e.stuckT = 0;
    const s = Math.random() < 0.5 ? 1 : -1;
    face(e, -dy * s, dx * s);
  }
  if (e.phase === "side") {
    e.phaseT -= dt;
    if (e.phaseT <= 0) e.phase = "";
  } else face(e, dx, dy);
  e.vx = e.fx * speed;
  e.vy = e.fy * speed;
}

function eyes(e: Enemy, x: number, y: number, color = "#ffe14a") {
  if (e.fy < -0.7) return; // うしろを向いているときは目が見えない
  const ex = x + e.fx * 4;
  const ey = y + Math.max(0, e.fy) * 2;
  circle(ex - 6, ey, 4, color);
  circle(ex + 6, ey, 4, color);
  circle(ex - 6 + e.fx * 1.5, ey + e.fy * 1.2, 2, "#2a0010");
  circle(ex + 6 + e.fx * 1.5, ey + e.fy * 1.2, 2, "#2a0010");
}

// ---------------------------------------------------------------- 種類
export const KINDS: EnemyKind[] = [
  {
    id: "urotsuki",
    name: "うろつき",
    r: 12,
    w: 32,
    h: 30,
    hp: 2,
    drop: [1, 2],
    flying: false,
    wander(e, _env, dt) {
      roam(e, dt, 50);
    },
    chase(e, env, dt) {
      // 死神のほうへ まっすぐ歩いてくる
      walkToward(e, env, dt, 105);
    },
    draw(e, x, y) {
      const step = Math.hypot(e.vx, e.vy) > 1 ? Math.sin(e.t * 12) * 2 : 0;
      rr(x - e.w / 2, y - e.h + Math.abs(step), e.w, e.h - Math.abs(step), 11);
      ctx.fillStyle = e.flash > 0 ? "#fff" : "#6a3f8a";
      ctx.fill();
      // つの
      ctx.fillStyle = e.flash > 0 ? "#fff" : "#4a2a66";
      ctx.beginPath();
      ctx.moveTo(x - 10, y - e.h + 4);
      ctx.lineTo(x - 6, y - e.h - 6);
      ctx.lineTo(x - 2, y - e.h + 4);
      ctx.moveTo(x + 2, y - e.h + 4);
      ctx.lineTo(x + 6, y - e.h - 6);
      ctx.lineTo(x + 10, y - e.h + 4);
      ctx.fill();
      eyes(e, x, y - e.h * 0.6);
    },
  },
  {
    id: "hanekko",
    name: "はねっこ",
    r: 11,
    w: 28,
    h: 26,
    hp: 2,
    drop: [2, 3],
    flying: false,
    wander(e, _env, dt) {
      // ぴょん、ぴょん と はねて動く
      if (e.z > 0) return;
      e.vx = 0;
      e.vy = 0;
      e.phaseT -= dt;
      if (e.phaseT <= 0) {
        const a = Math.random() * Math.PI * 2;
        face(e, Math.cos(a), Math.sin(a));
        e.vz = 220;
        e.vx = e.fx * 80;
        e.vy = e.fy * 80;
        e.phaseT = 0.9 + Math.random() * 0.6;
      }
    },
    chase(e, env, dt) {
      // しゃがむ（予備動作）→ 死神がいた所へ 大ジャンプ。
      // 木や池でさえぎられているときは、回りこむ道すじにそって ぴょんぴょん進む
      if (e.z > 0) return;
      e.phaseT -= dt;
      e.vx = 0;
      e.vy = 0;
      if (e.phase !== "crouch" && e.phaseT <= 0) {
        const tg = chaseTarget(e, env);
        const direct = tg.x === env.px && tg.y === env.py;
        if (direct) {
          e.phase = "crouch";
          e.phaseT = 0.45;
          face(e, env.px - gx(e), env.py - gy(e));
        } else {
          // 回りこむときは 予備動作なしの 小さなジャンプ
          const dx = tg.x - gx(e);
          const dy = tg.y - gy(e);
          const d = Math.hypot(dx, dy) || 1;
          face(e, dx, dy);
          const air = (2 * 220) / HOP_G;
          const sp = Math.min(d, 90) / air;
          e.vz = 220;
          e.vx = (dx / d) * sp;
          e.vy = (dy / d) * sp;
          e.phaseT = 0.15;
        }
      } else if (e.phase === "crouch" && e.phaseT <= 0) {
        e.phase = "";
        e.phaseT = 1.0;
        const dx = env.px - gx(e);
        const dy = env.py - gy(e);
        const d = Math.hypot(dx, dy) || 1;
        const air = (2 * 340) / HOP_G;
        const sp = Math.min(d, 220) / air;
        e.vz = 340;
        e.vx = (dx / d) * sp;
        e.vy = (dy / d) * sp;
      }
    },
    draw(e, x, y) {
      const squash = e.phase === "crouch" && e.z <= 0 ? 7 : e.z > 0 ? -3 : 0;
      const w = e.w + squash;
      const h = e.h - squash;
      rr(x - w / 2, y - h, w, h, 12);
      ctx.fillStyle = e.flash > 0 ? "#fff" : e.phase === "crouch" ? "#e0607a" : "#a03a5a";
      ctx.fill();
      // 耳
      ctx.fillStyle = e.flash > 0 ? "#fff" : "#802a46";
      rr(x - 10, y - h - 8, 6, 12, 3);
      ctx.fill();
      rr(x + 4, y - h - 8, 6, 12, 3);
      ctx.fill();
      eyes(e, x, y - h * 0.55);
    },
  },
  {
    id: "fuwari",
    name: "ふわり",
    r: 12,
    w: 30,
    h: 28,
    hp: 1,
    drop: [1, 3],
    flying: true,
    wander(e, _env, dt) {
      e.phaseT -= dt;
      if (e.phaseT <= 0) {
        const a = Math.random() * Math.PI * 2;
        face(e, Math.cos(a), Math.sin(a));
        e.phaseT = 1.5 + Math.random() * 2;
      }
      e.vx = e.fx * 40;
      e.vy = e.fy * 40;
    },
    chase(e, env, dt) {
      // 死神から少し離れた所につく → ふるえる（予備動作）→ まっすぐ急降下 → 離れる
      e.phaseT -= dt;
      const dx = env.px - gx(e);
      const dy = env.py - gy(e);
      const d = Math.hypot(dx, dy) || 1;
      if (e.phase === "" || e.phase === "hover") {
        e.phase = "hover";
        const want = d - 130;
        e.vx = (dx / d) * Math.max(-90, Math.min(120, want * 2));
        e.vy = (dy / d) * Math.max(-90, Math.min(120, want * 2));
        face(e, dx, dy);
        if (e.phaseT <= 0 && d < 220) {
          e.phase = "windup";
          e.phaseT = 0.55;
        }
      } else if (e.phase === "windup") {
        e.vx = 0;
        e.vy = 0;
        face(e, dx, dy);
        if (e.phaseT <= 0) {
          e.vx = e.fx * 380;
          e.vy = e.fy * 380;
          e.phase = "swoop";
          e.phaseT = 0.55;
        }
      } else if (e.phase === "swoop") {
        if (e.phaseT <= 0) {
          e.phase = "rise";
          e.phaseT = 0.8;
        }
      } else if (e.phase === "rise") {
        e.vx = -(dx / d) * 110;
        e.vy = -(dy / d) * 110;
        if (e.phaseT <= 0) {
          e.phase = "hover";
          e.phaseT = 1.6;
        }
      }
    },
    draw(e, x, y) {
      const shake = e.phase === "windup" ? Math.sin(e.t * 60) * 2 : 0;
      const sx = x + shake;
      const top = y - e.h;
      // まるい頭と、ぎざぎざのすそ
      ctx.beginPath();
      ctx.moveTo(sx - e.w / 2, y);
      ctx.lineTo(sx - e.w / 2, top + 13);
      ctx.arc(sx, top + 13, e.w / 2, Math.PI, 0);
      ctx.lineTo(sx + e.w / 2, y);
      for (let i = 3; i >= 1; i--) ctx.lineTo(sx - e.w / 2 + (e.w / 4) * i, y - (i % 2 ? 6 : 0));
      ctx.closePath();
      ctx.fillStyle = e.flash > 0 ? "#fff" : e.phase === "windup" ? "#7fe0c0" : "#4a8a7a";
      ctx.globalAlpha = 0.92;
      ctx.fill();
      ctx.globalAlpha = 1;
      eyes(e, sx, top + 12, "#ff7070");
    },
  },
];

// ---------------------------------------------------------------- 共通
/** フィールドごとの出やすさ（id → 重み）で選ぶ */
export function pickKind(weights: Record<string, number>): EnemyKind {
  const list = KINDS.filter((k) => (weights[k.id] ?? 0) > 0);
  const total = list.reduce((s, k) => s + weights[k.id], 0);
  let r = Math.random() * total;
  for (const k of list) {
    r -= weights[k.id];
    if (r <= 0) return k;
  }
  return list[0] ?? KINDS[0];
}

/** x, y は足もとの真ん中 */
export function makeEnemy(kind: EnemyKind, x: number, y: number, belly: number): Enemy {
  const a = Math.random() * Math.PI * 2;
  return {
    kind,
    x: x - kind.r,
    y: y - kind.r,
    w: kind.r * 2,
    h: kind.r * 2,
    vx: 0,
    vy: 0,
    hp: kind.hp,
    fx: Math.cos(a),
    fy: Math.sin(a),
    z: kind.flying ? 28 : 0,
    vz: 0,
    blocked: false,
    stuckT: 0,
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

/** 鎌が当たる・死神がぶつかる半径（大きくなると広がる。かべとの当たりは元の大きさのまま） */
export const hitRadius = (e: Enemy) => e.kind.r * e.scale;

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
    const d = Math.hypot(env.px - gx(e), env.py - gy(e));
    const r = awareRadius(env.carried) * env.awareMul;
    const canSee = !env.playerSafe && !env.playerGone;
    if (e.mode === "wander") {
      if (canSee && d < r) {
        e.mode = "notice";
        e.modeT = TUNE.awareDelaySec;
        e.mark = "！";
        e.markT = 0.9;
        face(e, env.px - gx(e), env.py - gy(e));
        sfx.notice();
      }
    } else if (e.mode === "notice") {
      // 一拍おく：その場で止まって「！」を見せる
      e.modeT -= dt;
      if (e.z <= 0 || e.kind.flying) {
        e.vx = 0;
        e.vy = 0;
      }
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
  if (e.hurtT > 0) {
    e.vx *= Math.pow(0.02, dt);
    e.vy *= Math.pow(0.02, dt);
  }
  if (e.kind.flying) {
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.blocked = false;
    // 急降下のときだけ 低く飛ぶ
    const wantZ = e.phase === "swoop" ? 6 : 28;
    e.z += (wantZ - e.z) * Math.min(1, dt * (e.phase === "swoop" ? 10 : 3));
  } else {
    const x0 = e.x;
    const y0 = e.y;
    const want = Math.hypot(e.vx, e.vy) * dt;
    const hit = moveBody(e, dt, env.solid);
    e.blocked = hit.hitX || hit.hitY;
    // かべぞいに すべっているだけなら 引っかかりではない。ほとんど進めていないときだけ数える
    const moved = Math.hypot(e.x - x0, e.y - y0);
    e.stuckT = want > 0.5 && moved < want * 0.3 ? e.stuckT + dt : 0;
    if (e.z > 0 || e.vz > 0) {
      e.vz -= HOP_G * dt;
      e.z += e.vz * dt;
      if (e.z <= 0) {
        e.z = 0;
        e.vz = 0;
        e.vx = 0;
        e.vy = 0;
      }
    }
  }
  // 動ける範囲から出ない
  const b = env.bounds;
  e.x = Math.max(b.minX - e.w / 2, Math.min(b.maxX - e.w / 2, e.x));
  e.y = Math.max(b.minY - e.h / 2, Math.min(b.maxY - e.h / 2, e.y));
  // 安全地帯には入れない（泉のまわりの輪の外へ押し出す）
  const sx = gx(e) - env.spring.x;
  const sy = gy(e) - env.spring.y;
  const sd = Math.hypot(sx, sy) || 1;
  const minD = env.safeR + e.kind.r;
  if (sd < minD) {
    e.x += (sx / sd) * (minD - sd);
    e.y += (sy / sd) * (minD - sd);
    if (e.mode === "wander") face(e, sx, sy);
  }
}

export function drawEnemy(e: Enemy, camX: number, camY: number) {
  const x = gx(e) - camX;
  const y = gy(e) - camY;
  if (e.appearT > 0) {
    // 裂け目が開いて出てくる
    const k = (1 - e.appearT / 0.6) * e.scale;
    shadow(x, y, 14 * k, 6 * k);
    ctx.save();
    ctx.translate(x, y - e.z);
    ctx.scale(k, k);
    ctx.translate(-x, -(y - e.z));
    e.kind.draw(e, x, y - e.z);
    ctx.restore();
    return;
  }
  // 影は地面に。高いほど小さくうすく
  const zk = Math.max(0.4, 1 - e.z / 80);
  shadow(x, y, e.kind.w * 0.45 * e.scale * zk, 6 * e.scale * zk, 0.35 * zk);
  // おなかの魂が多いほど大きく描く（食べた瞬間は「ぶるん」とふくらむ）
  const s = e.scale * (1 + Math.sin((e.gulpT / 0.25) * Math.PI) * 0.12);
  const ay = y - e.z;
  ctx.save();
  ctx.translate(x, ay);
  ctx.scale(s, s);
  ctx.translate(-x, -ay);
  e.kind.draw(e, x, ay);
  // おなかの魂がすけて見える（数は出さない）
  if (e.belly > 0) glow(x, ay - e.kind.h * 0.38, e.kind.w * 0.45, "rgba(140,200,255,0.9)", 0.75);
  ctx.restore();
}

/**
 * 夜の暗さの上に描くもの：光る目と、頭の上の「！」「？」。
 * dark は いまの画面の暗さ（0〜1）。暗いほど 目が光って見える
 */
export function drawEnemyOverlay(e: Enemy, camX: number, camY: number, dark: number) {
  const x = gx(e) - camX;
  const ay = gy(e) - camY - e.z;
  if (x < -60 || x > W + 60 || ay < -80 || ay > H + 80) return;
  if (dark > 0.1 && e.appearT <= 0) {
    const eyeY = ay - e.kind.h * e.scale * 0.6;
    const col = e.kind.id === "fuwari" ? "rgba(255,110,110,0.95)" : "rgba(255,225,80,0.95)";
    glow(x + e.fx * 4 * e.scale, eyeY, 18 * e.scale, col, Math.min(0.9, dark * 1.4));
  }
  if (e.markT > 0) txt(e.mark, x, ay - e.kind.h * e.scale - 14 - (0.9 - e.markT) * 10, 22, e.mark === "！" ? "#ff5050" : "#c0c0ff");
}

/** 地面の上の真ん中（倒したとき魂が出る場所） */
export const enemyGround = (e: Enemy) => ({ x: gx(e), y: gy(e) });
/** 見た目の真ん中（魂が吸いこまれる先） */
export const enemyBody = (e: Enemy) => ({ x: gx(e), y: gy(e) - e.z - (e.kind.h * e.scale) / 2 });
