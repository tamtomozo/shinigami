// 1回の遊び（フィールド1つで、ミッション1回ぶん）
//   核の一文：「魔物から取り返した魂を、落とさずに流転の泉まで連れていく」
import { TUNE, type MissionDef } from "../config";
import { carryCapOf, scatterRateOf, scytheOf, sightOf } from "../logic/body";
import { awareByTime, clockAt, darkness, DUSK, glowOfSky, maxEnemiesByTime, TIME_NAMES, timeOfDay, type TimeOfDay } from "../logic/dayclock";
import { generateField, isBlocked, randomSeed, tileOf, type Field, type FieldDef } from "../logic/fields";
import { buildFlow, waypoint, type BlockedFn, type Flow } from "../logic/pathfind";
import { addPoints, type SaveData } from "../logic/progress";
import { stepSoul, type SoulWorld } from "../logic/soulPhysics";
import { bonusMultiplier, composeTrail, countTiers, scatterCount, sendPoints, TIER_VALUE, type Tier } from "../logic/souls";
import { drawShinigami } from "./actor";
import { setChoir, sfx } from "./audio";
import { circle, ctx, glow, H, rr, txt, W } from "./canvas";
import {
  awareRadius,
  drawEnemy,
  drawEnemyOverlay,
  enemyBody,
  enemyGround,
  feedEnemy,
  gx,
  gy,
  hitRadius,
  LOW_Z,
  makeEnemy,
  pickKind,
  updateEnemy,
  type Enemy,
  type EnemyEnv,
} from "./enemies";
import { input, moveDir } from "./input";
import { fieldSolid, FieldView, moveBody, TS, type Body, type Drawable, type SolidFn } from "./stage";
import { Menu } from "./ui";

export interface RunResult {
  mission: MissionDef;
  field: FieldDef;
  cleared: boolean;
  /** 流した魂の数 */
  sent: number;
  /** ためたおくりポイント */
  points: number;
  reason: "clear" | "dawn" | "quit";
}

/** 足もとの箱は 幅20×高さ14 */
interface Player extends Body {
  fx: number;
  fy: number;
  walk: number;
  moving: boolean;
  hp: number;
  invuln: number;
  knockT: number;
  attackT: number;
  coolT: number;
  hitSet: Set<Enemy>;
  downT: number;
}

interface FreeSoul {
  /** 地面の上の場所 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  delay: number;
  /** 攻撃を受けて散らばった魂（ずっと点滅） */
  scattered: boolean;
  /** 止まっている */
  landed: boolean;
  /** 魔物に吸いこまれている途中 */
  target: Enemy | null;
  eating: boolean;
  t: number;
}

interface SendItem {
  tier: Tier;
  sx: number;
  sy: number;
  x: number;
  y: number;
  launchAt: number;
  p: number;
  done: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  t: number;
  color: string;
  size: number;
}

const RADIUS: Record<Tier, number> = { odama: 13, tama: 9, hitodama: 6 };
const REBIRTH = ["はな", "ことり", "ねこ", "ちょうちょ", "こいぬ", "人の赤ちゃん", "さかな", "うさぎ"];
/** 魂がういている高さ（地面から） */
const FLOAT = 22;
const ATTACK_SEC = 0.16;

export class Run {
  readonly field: Field;
  private readonly view: FieldView;
  private readonly solid: SolidFn;
  private readonly soulWorld: SoulWorld;
  private p: Player;
  carried = 0;
  private history: { x: number; y: number }[] = [];
  private trailPos: { x: number; y: number }[] = [];
  private souls: FreeSoul[] = [];
  private enemies: Enemy[] = [];
  private parts: Particle[] = [];
  private pops: Popup[] = [];
  private sending: { items: SendItem[]; t: number; total: number; counter: number; idx: number } | null = null;
  private stolenPool = 0;
  /** 死神のいるマスまでの歩数の表（死神が別のマスに移ったら作り直す） */
  private flow: Flow | null = null;
  /** 道さがしの行き先のマス（死神のいるマス） */
  private goalT = { tx: -1, ty: -1 };
  /** 歩く魔物の道さがしで 通れないマス（木・岩・池・泉と、安全地帯の奥） */
  private readonly enemyBlocked: BlockedFn;
  private spawnT = 0;
  private camX = 0;
  private camY = 0;
  private t = 0;
  private shake = 0;
  private banner: { text: string; sub: string; t: number } | null = null;
  private fullMsgT = 0;
  sent = 0;
  points = 0;
  private timeLeft: number;
  /** 入ったときの時刻（0〜1。毎回ちがう） */
  private readonly clockStart: number;
  /** いまの時刻（0〜1） */
  private phase = 0;
  private tod: TimeOfDay = "day";
  /** 夜の暗さを描く 画面と同じ大きさの絵 */
  private readonly dark: HTMLCanvasElement;
  private readonly darkCtx: CanvasRenderingContext2D;
  private endT = -1;
  private endReason: RunResult["reason"] = "clear";
  paused = false;
  private pauseMenu = new Menu([{ label: "つづける" }, { label: "やめて もどる" }]);

  constructor(
    readonly mission: MissionDef,
    readonly fieldDef: FieldDef,
    private save: SaveData,
    private onSave: (s: SaveData) => void,
  ) {
    this.field = generateField(fieldDef, randomSeed());
    this.view = new FieldView(this.field);
    this.solid = fieldSolid(this.field);
    const f = this.field;
    this.soulWorld = {
      ts: TS,
      solid: (tx, ty) => isBlocked(tileOf(f, tx, ty)),
      minX: TS,
      maxX: (f.w - 1) * TS,
      minY: TS,
      maxY: (f.h - 1) * TS,
    };
    // 安全地帯の奥（マスの真ん中が 輪より半マス以上内側）は、道すじに使わない。
    // 死神が今いるマスだけは、輪のきわでも行き先にする
    const inner = TUNE.safeRadius - TS / 2;
    this.enemyBlocked = (tx, ty) => {
      if (this.solid(tx, ty)) return true;
      if (tx === this.goalT.tx && ty === this.goalT.ty) return false;
      return Math.hypot((tx + 0.5) * TS - f.spring.x, (ty + 0.5) * TS - f.spring.y) < inner;
    };
    const s = f.start;
    this.p = {
      x: s.x - 10, y: s.y - 7, w: 20, h: 14, vx: 0, vy: 0,
      fx: 1, fy: 0, walk: 0, moving: false,
      hp: TUNE.hp, invuln: 0, knockT: 0, attackT: 0, coolT: 0, hitSet: new Set(), downT: 0,
    };
    this.resetHistory();
    this.snapCamera();
    this.timeLeft = mission.timeLimitSec ?? 0;
    // ふつうのミッションは 昼〜夕方のどこかから（いきなり真夜中には ならない）
    this.clockStart = Math.random() * DUSK;
    this.phase = clockAt(0, this.clockStart, mission.timeLimitSec);
    this.tod = timeOfDay(this.phase);
    this.dark = document.createElement("canvas");
    this.dark.width = W;
    this.dark.height = H;
    this.darkCtx = this.dark.getContext("2d")!;
    for (let i = 0; i < TUNE.startEnemies; i++) this.spawnEnemy(true);
    this.banner = { text: `${fieldDef.name}　${mission.name}`, sub: mission.desc, t: 2.6 };
  }

  // ---- 取りもどした体の効き目 ----
  private get cap() {
    return carryCapOf(this.save.body);
  }
  private get scythe() {
    return scytheOf(this.save.body);
  }
  private get scatterRate() {
    return scatterRateOf(this.save.body);
  }
  /** いまの 魔物の気づく範囲（持っている数と、昼か夜か） */
  private get aware() {
    return awareRadius(this.carried) * awareByTime(this.phase);
  }

  /** 死神の足もと（地面の上） */
  private get pcx() {
    return this.p.x + this.p.w / 2;
  }
  private get pcy() {
    return this.p.y + this.p.h / 2;
  }
  private get alive() {
    return this.p.downT <= 0;
  }
  private get springDist() {
    return Math.hypot(this.pcx - this.field.spring.x, this.pcy - this.field.spring.y);
  }

  /** 試作の確認用：いまの様子（自動テストから読む） */
  debugState() {
    return {
      field: this.fieldDef.id,
      seed: this.field.seed,
      time: this.tod,
      phase: Math.round(this.phase * 100) / 100,
      carried: this.carried,
      hp: this.p.hp,
      x: Math.round(this.pcx),
      y: Math.round(this.pcy),
      enemies: this.enemies.map((e) => ({ kind: e.kind.id, mode: e.mode, belly: e.belly, x: Math.round(gx(e)), y: Math.round(gy(e)) })),
      freeSouls: this.souls.length,
      eating: this.souls.filter((s) => s.eating).length,
      stolenPool: this.stolenPool,
      sent: this.sent,
      points: this.points,
      trail: composeTrail(this.carried).length,
    };
  }

  private resetHistory() {
    this.history = [{ x: this.pcx, y: this.pcy }];
  }

  // ================================================================ 更新
  update(dt: number): RunResult | null {
    if (input.pressed("pause") && this.endT < 0) {
      this.paused = !this.paused;
      this.pauseMenu.sel = 0;
      return null;
    }
    if (this.paused) {
      const c = this.pauseMenu.update();
      if (c === 0) this.paused = false;
      if (c === 1) return this.result("quit");
      return null;
    }
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    this.fullMsgT = Math.max(0, this.fullMsgT - dt);

    // ためしに遊ぶ用：T で魂を10こ足す
    if (input.pressed("debug")) this.changeCarried(Math.min(this.cap, this.carried + 10));

    this.updateClock();
    this.updatePlayer(dt);
    this.updateTrail(dt);
    this.updateEnemies(dt);
    this.updateSouls(dt);
    this.updateSending(dt);
    this.updateEffects(dt);
    setChoir(this.carried / this.cap);

    // ---- ミッションの終わり ----
    if (this.endT < 0) {
      // まとめボーナスの表示を見せ終わってから、クリアを出す
      if (this.mission.goalSouls && this.sent >= this.mission.goalSouls && !this.sending && !this.banner) {
        this.endT = 2;
        this.endReason = "clear";
        this.banner = { text: "ミッション クリア！", sub: `魂を ${this.sent}こ 流した`, t: 2 };
        sfx.bonus();
      }
      if (this.mission.timeLimitSec) {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) {
          this.timeLeft = 0;
          if (this.sending) this.finishSending(true);
          this.endT = 2.4;
          this.endReason = "dawn";
          this.banner = {
            text: "夜明けだ！",
            sub: this.carried > 0 ? `持っていた ${this.carried}こは 流せなかった…` : "死神は 地獄へ かえる時間",
            t: 2.4,
          };
          this.changeCarried(0);
          sfx.bonus();
        }
      }
    } else {
      this.endT -= dt;
      if (this.endT <= 0) return this.result(this.endReason);
    }
    return null;
  }

  private result(reason: RunResult["reason"]): RunResult {
    setChoir(0);
    const cleared = reason === "clear" || reason === "dawn";
    return { mission: this.mission, field: this.fieldDef, cleared, sent: this.sent, points: this.points, reason };
  }

  // ---------------------------------------------------------------- 昼と夜
  private updateClock() {
    const elapsed = this.mission.timeLimitSec ? this.mission.timeLimitSec - this.timeLeft : this.t;
    this.phase = clockAt(elapsed, this.clockStart, this.mission.timeLimitSec);
    const tod = timeOfDay(this.phase);
    if (tod === this.tod) return;
    this.tod = tod;
    if (this.banner || this.endT >= 0) return;
    // 夜と昼が かわるときだけ 知らせる（夜明けまでに の明け方は、ミッションの終わりで知らせる）
    if (tod === "night") {
      this.banner = { text: "夜に なった", sub: "魂の光が 目立つ。魔物が ふえて、遠くから 気づかれるぞ", t: 2.4 };
      sfx.rift();
    } else if (tod === "day") {
      this.banner = { text: "朝が きた", sub: "魔物が へって、見つかりにくくなった", t: 2.2 };
      sfx.ok();
    }
  }

  // ---------------------------------------------------------------- 死神
  private updatePlayer(dt: number) {
    const p = this.p;
    p.invuln = Math.max(0, p.invuln - dt);
    p.coolT = Math.max(0, p.coolT - dt);
    p.attackT = Math.max(0, p.attackT - dt);
    p.knockT = Math.max(0, p.knockT - dt);
    if (p.downT > 0) {
      p.downT -= dt;
      if (p.downT <= 0) this.respawn();
      return;
    }
    const ended = this.endT >= 0;
    // 8方向に歩く（ふき飛ばされている間は動かせない）
    const d = ended || p.knockT > 0 ? { x: 0, y: 0 } : moveDir();
    p.moving = d.x !== 0 || d.y !== 0;
    if (p.moving) {
      p.walk += dt;
      // 鎌をふっている間は向きを変えない
      if (p.attackT <= 0) {
        p.fx = d.x;
        p.fy = d.y;
      }
    }
    if (p.knockT <= 0) {
      const k = 1 - Math.pow(0.0001, dt);
      p.vx += (d.x * TUNE.moveSpeed - p.vx) * k;
      p.vy += (d.y * TUNE.moveSpeed - p.vy) * k;
    } else {
      p.vx *= Math.pow(0.05, dt);
      p.vy *= Math.pow(0.05, dt);
    }
    moveBody(p, dt, this.solid);

    // 鎌
    if (!ended && input.pressed("attack") && p.coolT <= 0) {
      p.attackT = ATTACK_SEC;
      p.coolT = this.scythe.coolSec;
      p.hitSet.clear();
      sfx.slash();
    }
    if (p.attackT > 0) this.scytheHits();

    // 泉のふちに着いたら流す
    if (this.springDist < this.field.spring.r + TUNE.bankReach && this.carried > 0 && !this.sending && !ended) this.startSending();
  }

  /** 向いている方の扇形（左右 70度ほど）にいる魔物に当たる */
  private scytheHits() {
    const p = this.p;
    const reach = this.scythe.range;
    const fa = Math.atan2(p.fy, p.fx);
    for (const e of this.enemies) {
      if (e.dead || e.appearT > 0 || p.hitSet.has(e) || e.z > 50) continue;
      const dx = gx(e) - this.pcx;
      const dy = gy(e) - this.pcy;
      const d = Math.hypot(dx, dy);
      if (d > reach + hitRadius(e)) continue;
      let da = Math.abs(Math.atan2(dy, dx) - fa);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (d > 20 && da > 1.25) continue;
      p.hitSet.add(e);
      e.hp -= this.scythe.dmg;
      e.flash = 0.12;
      e.hurtT = 0.25;
      const n = d || 1;
      e.vx = (dx / n) * 260;
      e.vy = (dy / n) * 260;
      if (e.mode === "wander") {
        e.mode = "chase";
        e.phase = "";
        e.phaseT = 0.6;
      }
      const c = enemyBody(e);
      this.burst(c.x, c.y, 6, "#fff", 160);
      sfx.hitEnemy();
      if (e.hp <= 0) this.defeat(e);
    }
  }

  private defeat(e: Enemy) {
    e.dead = true;
    const [a, b] = e.kind.drop;
    const n = a + Math.floor(Math.random() * (b - a + 1)) + e.belly;
    const g = enemyGround(e);
    for (let i = 0; i < n; i++) this.addFreeSoul(g.x, g.y, false);
    const c = enemyBody(e);
    this.burst(c.x, c.y, 14, "#b080ff", 220);
    if (e.belly > 0) this.popup("とりかえした！", c.x, c.y - 30, "#bfe6ff", 18);
    sfx.defeat();
  }

  private hurtPlayer(fromX: number, fromY: number) {
    const p = this.p;
    p.hp -= 1;
    p.invuln = TUNE.invulnSec;
    const dx = this.pcx - fromX;
    const dy = this.pcy - fromY;
    const d = Math.hypot(dx, dy) || 1;
    p.vx = (dx / d) * 320;
    p.vy = (dy / d) * 320;
    p.knockT = 0.22;
    this.shake = 0.3;
    sfx.hurt();
    const n = p.hp <= 0 ? this.carried : scatterCount(this.carried, this.scatterRate);
    this.scatter(n);
    if (p.hp <= 0) {
      p.downT = 1.6;
      this.banner = { text: "ばたんきゅう…", sub: "泉から やりなおし", t: 1.6 };
    }
  }

  private respawn() {
    const p = this.p;
    const s = this.field.start;
    p.x = s.x - p.w / 2;
    p.y = s.y - p.h / 2;
    p.vx = p.vy = 0;
    p.hp = TUNE.hp;
    p.invuln = 2;
    this.resetHistory();
    this.trailPos = [];
  }

  // ---------------------------------------------------------------- 魂の列
  /** 持っている数を変える。合体の「ポン」と、割れる演出もここで出す */
  private changeCarried(next: number) {
    const prev = this.carried;
    const before = countTiers(prev);
    const after = countTiers(next);
    this.carried = next;
    const at = (i: number) => {
      const q = this.trailPos[i] ?? { x: this.pcx, y: this.pcy };
      return { x: q.x, y: q.y - FLOAT };
    };
    if (next > prev) {
      // 合体した：新しくできた大きい魂の場所で「ポン」
      if (after.odama > before.odama) {
        const q = at(after.odama - 1);
        this.burst(q.x, q.y, 16, "#ffd75a", 200);
        this.popup("ポン！", q.x, q.y - 18, "#ffe27a", 18);
        sfx.pon(true);
      } else if (after.tama > before.tama) {
        const q = at(after.odama + after.tama - 1);
        this.burst(q.x, q.y, 10, "#ffffff", 150);
        sfx.pon(false);
      }
    } else if (next < prev) {
      // 大きい魂が割れた：なくなった おおだま・たま の場所で はじける
      let broke = false;
      for (let i = after.odama; i < before.odama; i++) {
        const q = at(i);
        this.burst(q.x, q.y, 18, "#ffd75a", 260);
        broke = true;
      }
      if (after.tama < before.tama) {
        const q = at(before.odama);
        this.burst(q.x, q.y, 10, "#ffffff", 220);
        broke = true;
      }
      if (broke) sfx.breakup();
    }
  }

  private updateTrail(dt: number) {
    // 死神の通った道を記録する（ヘビのように、あとからたどる）
    const head = { x: this.pcx, y: this.pcy };
    const last = this.history[this.history.length - 1];
    if (Math.hypot(head.x - last.x, head.y - last.y) > 3) {
      this.history.push(head);
      if (this.history.length > 400) this.history.shift();
    }
    const tiers = composeTrail(this.carried);
    // 道すじにそって、うしろからの距離で並べる
    const targets: { x: number; y: number }[] = [];
    let want = 14;
    let i = this.history.length - 1;
    let acc = 0;
    let prev = head;
    tiers.forEach((tier, k) => {
      want += k === 0 ? RADIUS[tier] : RADIUS[tiers[k - 1]] + RADIUS[tier] + 4;
      while (i >= 0) {
        const h = this.history[i];
        const d = Math.hypot(prev.x - h.x, prev.y - h.y);
        if (acc + d >= want) {
          const f = (want - acc) / d;
          targets.push({ x: prev.x + (h.x - prev.x) * f, y: prev.y + (h.y - prev.y) * f });
          return;
        }
        acc += d;
        prev = h;
        i--;
      }
      targets.push({ ...prev });
    });
    const k = 1 - Math.pow(0.0005, dt);
    this.trailPos.length = Math.min(this.trailPos.length, targets.length);
    targets.forEach((tg, n) => {
      const cur = this.trailPos[n];
      if (!cur) this.trailPos[n] = { x: head.x, y: head.y };
      else {
        cur.x += (tg.x - cur.x) * k;
        cur.y += (tg.y - cur.y) * k;
      }
    });
  }

  // ---------------------------------------------------------------- 散らばった魂・魔物から出た魂
  private addFreeSoul(x: number, y: number, scattered: boolean) {
    const a = Math.random() * Math.PI * 2;
    const sp = scattered ? 220 + Math.random() * 220 : 110 + Math.random() * 150;
    this.souls.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: scattered ? TUNE.scatterBlinkSec : TUNE.dropLifeSec,
      delay: scattered ? TUNE.pickupDelaySec : 0.25,
      scattered, landed: false, target: null, eating: false, t: Math.random() * 6,
    });
  }

  private scatter(n: number) {
    if (n <= 0) return;
    this.changeCarried(this.carried - n);
    for (let i = 0; i < n; i++) this.addFreeSoul(this.pcx, this.pcy, true);
    this.popup("おとした！", this.pcx, this.p.y - 50, "#ff8a8a", 18);
  }

  private nearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.appearT > 0) continue;
      const d = Math.hypot(gx(e) - x, gy(e) - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private updateSouls(dt: number) {
    let picked = 0;
    let eatenSound = false;
    for (const s of this.souls) {
      s.t += dt;
      if (s.eating) {
        // 魔物のおなかへ吸いこまれる（s.y はこのとき見た目の高さ）
        if (!s.target || s.target.dead) s.target = this.nearestEnemy(s.x, s.y);
        if (!s.target) {
          this.stolenPool++;
          this.burst(s.x, s.y, 4, "#8090ff", 80);
          s.life = -99;
          continue;
        }
        const c = enemyBody(s.target);
        const dx = c.x - s.x;
        const dy = c.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d < 14) {
          feedEnemy(s.target);
          s.life = -99;
          eatenSound = true;
          continue;
        }
        const sp = 260 + s.t * 120;
        s.x += (dx / d) * sp * dt;
        s.y += (dy / d) * sp * dt;
        continue;
      }
      s.delay -= dt;
      // 残り時間は、止まってから減らす
      if (s.landed) s.life -= dt;
      stepSoul(s, dt, this.soulWorld);
      // 拾う
      if (this.alive && s.delay <= 0 && Math.hypot(s.x - this.pcx, s.y - this.pcy) < TUNE.pickupRadius) {
        if (this.carried + picked < this.cap) {
          picked++;
          s.life = -99;
          this.burst(s.x, s.y - FLOAT, 3, "#9fe0ff", 60);
          continue;
        } else if (this.fullMsgT <= 0) {
          this.popup("もう 連れて歩けない！", this.pcx, this.p.y - 60, "#ffcf6a", 16);
          this.fullMsgT = 1.5;
        }
      }
      if (s.life <= 0) {
        s.eating = true;
        s.t = 0;
        s.y -= FLOAT;
        s.target = this.nearestEnemy(s.x, s.y);
      }
    }
    if (picked) {
      this.changeCarried(this.carried + picked);
      sfx.pickup(this.carried);
    }
    if (eatenSound) sfx.eaten();
    this.souls = this.souls.filter((s) => s.life > -99);
  }

  // ---------------------------------------------------------------- 魔物
  private spawnEnemy(instant = false) {
    const far = this.field.rifts.filter((r) => Math.hypot(r.x - this.pcx, r.y - this.pcy) > TUNE.spawnMinDist);
    if (!far.length) return;
    const r = far[Math.floor(Math.random() * far.length)];
    const e = makeEnemy(pickKind(this.fieldDef.enemies), r.x, r.y, this.stolenPool);
    this.stolenPool = 0;
    if (instant) e.appearT = 0;
    else sfx.rift();
    this.enemies.push(e);
  }

  /** 死神が別のマスに移ったら、歩数の表を作り直す */
  private updateFlow() {
    const tx = Math.floor(this.pcx / TS);
    const ty = Math.floor(this.pcy / TS);
    if (this.flow && this.goalT.tx === tx && this.goalT.ty === ty) return;
    this.goalT = { tx, ty };
    this.flow = buildFlow(this.field.w, this.field.h, this.enemyBlocked, tx, ty);
  }

  private updateEnemies(dt: number) {
    const f = this.field;
    if (this.alive) this.updateFlow();
    const env: EnemyEnv = {
      solid: this.solid,
      bounds: { minX: TS * 2, maxX: (f.w - 2) * TS, minY: TS * 2, maxY: (f.h - 2) * TS },
      px: this.pcx,
      py: this.pcy,
      carried: this.carried,
      awareMul: awareByTime(this.phase),
      playerSafe: this.springDist < TUNE.safeRadius,
      playerGone: !this.alive,
      spring: f.spring,
      safeR: TUNE.safeRadius,
      route: (x, y, r) =>
        this.flow ? waypoint(this.flow, this.enemyBlocked, TS, { x, y }, { x: this.pcx, y: this.pcy }, r) : null,
    };
    for (const e of this.enemies) {
      updateEnemy(e, env, dt);
      if (this.alive && this.p.invuln <= 0 && e.appearT <= 0 && !e.dead && this.endT < 0 && e.z < LOW_Z) {
        if (Math.hypot(gx(e) - this.pcx, gy(e) - this.pcy) < 10 + hitRadius(e)) this.hurtPlayer(gx(e), gy(e));
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.enemies.length < maxEnemiesByTime(this.phase)) {
      this.spawnT += dt;
      if (this.spawnT >= TUNE.respawnSec) {
        this.spawnT = 0;
        this.spawnEnemy();
      }
    } else this.spawnT = 0;
  }

  // ---------------------------------------------------------------- 泉に流す
  private startSending() {
    const tiers = composeTrail(this.carried);
    const items: SendItem[] = tiers.map((tier, i) => {
      const q = this.trailPos[i] ?? { x: this.pcx, y: this.pcy };
      return { tier, sx: q.x, sy: q.y - FLOAT, x: q.x, y: q.y - FLOAT, launchAt: i * TUNE.sendIntervalSec, p: 0, done: false };
    });
    this.sending = { items, t: 0, total: this.carried, counter: 0, idx: 0 };
    this.carried = 0;
    this.trailPos = [];
  }

  private updateSending(dt: number) {
    const sd = this.sending;
    if (!sd) return;
    sd.t += dt;
    const rp = this.field.spring;
    for (const it of sd.items) {
      if (it.done || sd.t < it.launchAt) continue;
      it.p = Math.min(1, it.p + dt / 0.5);
      const u = it.p;
      const cxp = (it.sx + rp.x) / 2;
      const cyp = Math.min(it.sy, rp.y) - 90;
      it.x = (1 - u) * (1 - u) * it.sx + 2 * (1 - u) * u * cxp + u * u * rp.x;
      it.y = (1 - u) * (1 - u) * it.sy + 2 * (1 - u) * u * cyp + u * u * rp.y;
      if (u >= 1) this.landItem(it);
    }
    if (sd.items.every((i) => i.done)) this.finishSending(false);
  }

  private landItem(it: SendItem) {
    const sd = this.sending!;
    it.done = true;
    sd.counter += TIER_VALUE[it.tier];
    sfx.send(sd.idx++);
    const rp = this.field.spring;
    this.burst(rp.x, rp.y, it.tier === "hitodama" ? 4 : 10, it.tier === "odama" ? "#ffd75a" : "#bfe6ff", 140);
    if (it.tier === "odama") {
      const what = REBIRTH[Math.floor(Math.random() * REBIRTH.length)];
      this.popup(`${what}に てんせい！`, rp.x + (Math.random() - 0.5) * 140, rp.y - 90 - Math.random() * 50, "#ffe9a8", 16);
    }
  }

  private finishSending(instant: boolean) {
    const sd = this.sending;
    if (!sd) return;
    if (instant) sd.items.forEach((i) => (i.done = true));
    const total = sd.total;
    const pts = sendPoints(total);
    const mult = bonusMultiplier(total);
    this.sent += total;
    this.points += pts;
    this.save = addPoints(this.save, pts);
    this.onSave(this.save);
    const rp = this.field.spring;
    if (mult > 1) {
      this.banner = { text: `まとめて ${total}こ！ ×${mult} ボーナス`, sub: `おくりポイント +${pts}`, t: 2.2 };
      sfx.bonus();
    } else {
      this.popup(`おくりポイント +${pts}`, rp.x, rp.y - 130, "#bfe6ff", 20);
      sfx.ok();
    }
    this.sending = null;
  }

  // ---------------------------------------------------------------- 演出
  private burst(x: number, y: number, n: number, color: string, sp: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = sp * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, max: 0.5, color, size: 2 + Math.random() * 3 });
    }
  }

  private popup(text: string, x: number, y: number, color: string, size: number) {
    this.pops.push({ text, x, y, t: 1.3, color, size });
  }

  private cameraTarget() {
    const f = this.field;
    const x = this.pcx - W / 2 + this.p.fx * 30;
    const y = this.pcy - 20 - H / 2 + this.p.fy * 20;
    return {
      x: Math.max(0, Math.min(f.w * TS - W, x)),
      y: Math.max(0, Math.min(f.h * TS - H, y)),
    };
  }

  private snapCamera() {
    const c = this.cameraTarget();
    this.camX = c.x;
    this.camY = c.y;
  }

  private updateEffects(dt: number) {
    for (const q of this.parts) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= Math.pow(0.1, dt);
      q.vy *= Math.pow(0.1, dt);
    }
    this.parts = this.parts.filter((q) => q.life > 0);
    for (const q of this.pops) {
      q.t -= dt;
      q.y -= 30 * dt;
    }
    this.pops = this.pops.filter((q) => q.t > 0);
    const c = this.cameraTarget();
    const k = Math.min(1, dt * 5);
    this.camX += (c.x - this.camX) * k;
    this.camY += (c.y - this.camY) * k;
  }

  // ================================================================ 描く
  draw() {
    ctx.fillStyle = "#0c0618";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * this.shake * 3, (Math.random() - 0.5) * 10 * this.shake * 3);
    const cx = this.camX;
    const cy = this.camY;
    this.view.drawGround(cx, cy, this.t);
    // 裂け目
    for (const r of this.field.rifts) {
      const x = r.x - cx;
      const y = r.y - cy;
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
      ctx.beginPath();
      ctx.ellipse(x, y, 16, 6 + Math.sin(this.t * 3 + r.x) * 1.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(30,0,40,0.7)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(200,90,255,0.45)";
      ctx.stroke();
    }
    this.view.drawSpring(cx, cy, this.t, this.field.spring.r + TUNE.bankReach, TUNE.safeRadius);

    // 魂の光＝魔物に気づかれる範囲（光が強いほど遠くまで気づかれる）
    if (this.alive) {
      const r = this.aware;
      const k = Math.min(1, this.carried / 30);
      glow(this.pcx - cx, this.pcy - cy, r, `rgba(${Math.round(120 + 135 * k)},${Math.round(200 + 20 * k)},255,0.55)`, 0.18 + 0.3 * k);
      ctx.beginPath();
      ctx.arc(this.pcx - cx, this.pcy - cy, r, 0, Math.PI * 2);
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgba(200,230,255,${0.12 + 0.2 * k})`;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 地面の魂（止まっている魂・すべっている魂）
    for (const s of this.souls) {
      if (s.eating) continue;
      circle(s.x - cx, s.y - cy, 4, "rgba(0,0,0,0.25)");
    }

    // 列は半透明で、魔物より奥に描く
    const tiers = composeTrail(this.carried);
    this.trailPos.forEach((q, i) => {
      const tier = tiers[i];
      if (tier) drawSoul(tier, q.x - cx, q.y - cy - FLOAT + Math.sin(this.t * 3 + i) * 3, this.t + i, 0.75);
    });

    // 木・岩・魔物・死神を、奥から手前の順に
    const list: Drawable[] = this.view.objects(cx, cy, this.alive ? { x: this.pcx, y: this.pcy } : null);
    for (const e of this.enemies) list.push({ y: gy(e), draw: () => drawEnemy(e, cx, cy) });
    list.push({ y: this.p.y + this.p.h, draw: () => this.drawPlayer(cx, cy) });
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();
    if (this.fieldDef.look === "marsh") this.view.drawFog(cx, cy, this.t);
    this.drawSky(cx, cy);
    // 夜でも 魔物の目と「！」は見えるように、暗さの上に描く
    const dk = darkness(this.phase) * TUNE.nightDark;
    for (const e of this.enemies) drawEnemyOverlay(e, cx, cy, dk);

    // 散らばった魂・魔物から出た魂（木のかげに かくれないように、上に描く）
    for (const s of this.souls) {
      if (s.eating) {
        drawSoul("hitodama", s.x - cx, s.y - cy, s.t, 0.6);
        continue;
      }
      const blink = s.scattered || s.life < 2;
      const fast = s.life < 1.2 ? 12 : 6;
      const sy = s.y - cy - FLOAT + 8 - (1 + Math.sin(s.t * 3)) * 2;
      if (blink && Math.floor(this.t * fast) % 2 === 0) {
        circle(s.x - cx, sy, 4, "rgba(160,220,255,0.35)");
        continue;
      }
      drawSoul("hitodama", s.x - cx, sy, s.t, 1);
    }
    // 泉へ流れていく魂
    if (this.sending) for (const it of this.sending.items) if (!it.done) drawSoul(it.tier, it.x - cx, it.y - cy, this.t, 1);

    for (const q of this.parts) {
      ctx.globalAlpha = q.life / q.max;
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - cx - q.size / 2, q.y - cy - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
    for (const q of this.pops) {
      ctx.globalAlpha = Math.min(1, q.t * 2);
      txt(q.text, q.x - cx, q.y - cy, q.size, q.color);
    }
    ctx.globalAlpha = 1;
    // 流しているあいだの数
    if (this.sending) {
      const rp = this.field.spring;
      txt(`+${this.sending.counter}`, rp.x - cx, rp.y - cy - 110, 34, "#e6f6ff");
    }
    ctx.restore();
    this.drawHud();
    if (this.paused) this.drawPause();
  }

  /**
   * 夕焼け・朝焼けの色と、夜の暗さ。
   * 暗さには 光のあなをあける：死神のまわり（魂が多いほど明るい・目がもどると広い）・泉・地面の魂
   */
  private drawSky(cx: number, cy: number) {
    const sky = glowOfSky(this.phase);
    if (sky > 0.01) {
      ctx.fillStyle = this.tod === "dusk" ? `rgba(255,120,50,${(0.3 * sky).toFixed(3)})` : `rgba(255,170,140,${(0.24 * sky).toFixed(3)})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    const dk = darkness(this.phase) * TUNE.nightDark;
    if (dk < 0.01) return;
    const g = this.darkCtx;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, W, H);
    g.fillStyle = `rgba(6,8,30,${dk.toFixed(3)})`;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "destination-out";
    const hole = (x: number, y: number, r: number, a: number) => {
      if (x < -r || x > W + r || y < -r || y > H + r) return;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(0,0,0,${a})`);
      gr.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    if (this.alive) {
      const r = (85 + 75 * Math.min(1, this.carried / 30)) * sightOf(this.save.body);
      hole(this.pcx - cx, this.pcy - cy - 16, r, 0.95);
    }
    const sp = this.field.spring;
    hole(sp.x - cx, sp.y - cy, sp.r * 2.7, 1);
    for (const s of this.souls) hole(s.x - cx, s.y - cy - (s.eating ? 0 : FLOAT), 44, 0.7);
    if (this.sending) for (const it of this.sending.items) if (!it.done) hole(it.x - cx, it.y - cy, 50, 0.8);
    g.globalCompositeOperation = "source-over";
    ctx.drawImage(this.dark, 0, 0, W, H);
  }

  private drawPlayer(cx: number, cy: number) {
    const p = this.p;
    const x = this.pcx - cx;
    const y = p.y + p.h - cy;
    if (!this.alive) {
      const k = Math.max(0, p.downT / 1.6);
      ctx.globalAlpha = k;
      rr(x - 16, y - 10, 32, 12, 6);
      ctx.fillStyle = "#30203f";
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) return;
    drawShinigami(x, y, {
      fx: p.fx,
      fy: p.fy,
      walk: p.moving ? p.walk : this.t,
      moving: p.moving,
      swing: p.attackT > 0 ? 1 - p.attackT / ATTACK_SEC : -1,
      reach: this.scythe.range,
    }, this.save.body);
  }

  private drawHud() {
    // 体力
    for (let i = 0; i < TUNE.hp; i++) {
      const on = i < this.p.hp;
      circle(30 + i * 30, 28, 11, on ? "#ff6a8a" : "rgba(255,255,255,0.15)");
      if (on) circle(26 + i * 30, 24, 3, "rgba(255,255,255,0.7)");
    }
    // 連れて歩ける数
    const fill = this.carried / this.cap;
    const flick = fill >= 0.8 && Math.floor(this.t * 8) % 2 === 0;
    rr(18, 46, 150, 18, 8);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fill();
    rr(18, 46, Math.max(10, 150 * fill), 18, 8);
    ctx.fillStyle = flick ? "#ffe9a0" : fill >= 1 ? "#ffb84a" : "#7fd0ff";
    ctx.fill();
    txt(`魂 ${this.carried} / ${this.cap}`, 93, 55, 13, "#fff");

    // ミッション
    const m = this.mission;
    if (m.goalSouls) txt(`${m.name}　流した魂 ${this.sent} / ${m.goalSouls}`, W / 2, 26, 20, "#e8e0ff");
    if (m.timeLimitSec) {
      const s = Math.ceil(this.timeLeft);
      const urgent = this.timeLeft < 20;
      txt(`${m.name}　夜明けまで ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, W / 2, 26, 20, urgent ? "#ffb070" : "#e8e0ff");
    }
    txt(`おくりポイント +${this.points}`, W - 20, 26, 18, "#bfe6ff", "right");
    txt(this.fieldDef.name, W - 20, 52, 14, "#a8c8b0", "right");
    this.drawClock(W - 20, 76);

    // 泉の方角（画面の外にあるとき）
    this.drawSpringArrow();

    if (this.banner) {
      const a = Math.min(1, this.banner.t * 2);
      ctx.globalAlpha = a;
      rr(W / 2 - 300, 150, 600, 96, 16);
      ctx.fillStyle = "rgba(20,10,40,0.8)";
      ctx.fill();
      txt(this.banner.text, W / 2, 182, 32, "#fff");
      txt(this.banner.sub, W / 2, 222, 18, "#cbbcf0");
      ctx.globalAlpha = 1;
    }
  }

  /** 昼・夕方・夜・明け方（右はしを x にそろえる） */
  private drawClock(x: number, y: number) {
    const name = TIME_NAMES[this.tod];
    const night = this.tod === "night";
    txt(name, x, y, 15, night ? "#c8d0ff" : this.tod === "day" ? "#fff3b0" : "#ffc8a0", "right");
    const ix = x - 22 - name.length * 15;
    if (night || this.tod === "dawn") {
      // 月
      glow(ix, y, 16, "rgba(200,210,255,0.8)", 0.5);
      circle(ix, y, 8, "#eef0ff");
      circle(ix - 2, y - 2, 2, "#c8cce0");
      circle(ix + 3, y + 3, 1.5, "#c8cce0");
    } else {
      glow(ix, y, 16, "rgba(255,220,120,0.9)", 0.6);
      circle(ix, y, 7, this.tod === "dusk" ? "#ff9a50" : "#ffd75a");
    }
  }

  /** 泉が画面の外にあるとき、画面のふちに 泉の方角を出す */
  private drawSpringArrow() {
    const s = this.field.spring;
    const x = s.x - this.camX;
    const y = s.y - this.camY;
    if (x > -20 && x < W + 20 && y > -20 && y < H + 20) return;
    // 上の表示（体力・ランタン・ミッション）に重ならないよう、上は 90 からの枠の中に出す
    const top = 90;
    const cx = W / 2;
    const cy = (top + H - 40) / 2;
    const a = Math.atan2(y - cy, x - cx);
    const k = Math.min((W / 2 - 40) / Math.abs(Math.cos(a) || 1e-6), (H - 40 - cy) / Math.abs(Math.sin(a) || 1e-6));
    const ax = cx + Math.cos(a) * k;
    const ay = cy + Math.sin(a) * k;
    glow(ax, ay, 30, "rgba(120,210,255,0.8)", 0.5 + Math.sin(this.t * 4) * 0.15);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -10);
    ctx.lineTo(-8, 10);
    ctx.closePath();
    ctx.fillStyle = "#bfeaff";
    ctx.fill();
    ctx.restore();
    txt("泉", ax - Math.cos(a) * 26, ay - Math.sin(a) * 26, 14, "#dff6ff");
  }

  private drawPause() {
    ctx.fillStyle = "rgba(10,5,20,0.7)";
    ctx.fillRect(0, 0, W, H);
    txt("ひとやすみ", W / 2, 150, 40, "#fff");
    this.pauseMenu.draw(W / 2 - 160, 210, 320, 60);
  }
}

/** 魂を描く：ひとだま（青い火）・たま（白く光る）・おおだま（金色・顔つき） */
export function drawSoul(tier: Tier, x: number, y: number, t: number, alpha: number) {
  const r = RADIUS[tier];
  const color = tier === "odama" ? "#ffd75a" : tier === "tama" ? "#f4f8ff" : "#7fd0ff";
  ctx.globalAlpha = alpha;
  glow(x, y, r * 2.6, tier === "odama" ? "rgba(255,210,90,0.9)" : "rgba(140,210,255,0.9)", alpha * 0.6);
  ctx.globalAlpha = alpha;
  // しっぽの火
  ctx.beginPath();
  ctx.moveTo(x - r * 0.8, y);
  ctx.quadraticCurveTo(x + Math.sin(t * 6) * r * 0.6, y - r * 2.4, x + r * 0.8, y);
  ctx.fillStyle = color;
  ctx.fill();
  circle(x, y, r, color);
  if (tier === "odama") {
    circle(x - 4, y - 1, 1.8, "#5a3a10");
    circle(x + 4, y - 1, 1.8, "#5a3a10");
    ctx.beginPath();
    ctx.arc(x, y + 2, 3.5, 0.2, Math.PI - 0.2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#5a3a10";
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
