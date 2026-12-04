// 1回の遊び（ミッション1回ぶん）
//   核の一文：「魔物から取り返した魂を、落とさずに流転の川まで連れていく」
import { TUNE, type MissionDef } from "../config";
import { addPoints, type SaveData } from "../logic/progress";
import { bonusMultiplier, composeTrail, countTiers, scatterCount, sendPoints, TIER_VALUE, type Tier } from "../logic/souls";
import { setChoir, sfx } from "./audio";
import { circle, ctx, glow, H, rr, txt, W } from "./canvas";
import { awareRadius, drawEnemy, enemyBox, enemyCenter, feedEnemy, makeEnemy, pickKind, updateEnemy, type Enemy, type EnemyEnv } from "./enemies";
import { input } from "./input";
import { stepSoul, type SoulWorld } from "../logic/soulPhysics";
import { buildStage, drawBackground, drawStage, isPlatform, isSolid, moveBody, ROWS, tileAt, TS, type Body, type Stage } from "./stage";
import { Menu } from "./ui";

export interface RunResult {
  mission: MissionDef;
  cleared: boolean;
  /** 流した魂の数 */
  sent: number;
  /** ためたおくりポイント */
  points: number;
  reason: "clear" | "dawn" | "quit";
}

interface Player extends Body {
  dir: number;
  hp: number;
  invuln: number;
  attackT: number;
  coolT: number;
  hitSet: Set<Enemy>;
  downT: number;
  coyote: number;
  jumpBuf: number;
  dropT: number;
}

interface FreeSoul {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  delay: number;
  /** 攻撃を受けて散らばった魂（ずっと点滅） */
  scattered: boolean;
  /** 床や足場の上に止まっている */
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

export class Run {
  readonly stage: Stage = buildStage();
  private readonly soulWorld: SoulWorld = {
    ts: TS,
    solid: (tx, ty) => isSolid(tileAt(this.stage, tx, ty)),
    platform: (tx, ty) => isPlatform(tileAt(this.stage, tx, ty)),
    minX: this.stage.leftLimit,
    maxX: this.stage.w * TS - TS,
  };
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
  private spawnT = 0;
  private camX = 0;
  private readonly camY = ROWS * TS - H;
  private t = 0;
  private shake = 0;
  private banner: { text: string; sub: string; t: number } | null = null;
  private fullMsgT = 0;
  sent = 0;
  points = 0;
  private timeLeft: number;
  private endT = -1;
  private endReason: RunResult["reason"] = "clear";
  paused = false;
  private pauseMenu = new Menu([{ label: "つづける" }, { label: "やめて もどる" }]);

  constructor(
    readonly mission: MissionDef,
    private save: SaveData,
    private onSave: (s: SaveData) => void,
  ) {
    const s = this.stage.start;
    this.p = {
      x: s.x - 12, y: s.y - 38, w: 24, h: 38, vx: 0, vy: 0, onGround: false,
      dir: 1, hp: TUNE.hp, invuln: 0, attackT: 0, coolT: 0, hitSet: new Set(), downT: 0, coyote: 0, jumpBuf: 0, dropT: 0,
    };
    this.resetHistory();
    this.timeLeft = mission.timeLimitSec ?? 0;
    for (let i = 0; i < TUNE.maxEnemies - 2; i++) this.spawnEnemy(true);
    this.banner = { text: mission.name, sub: mission.desc, t: 2.6 };
  }

  // ---- 強化の値 ----
  private get cap() {
    return TUNE.lanternCap[this.save.levels.lantern];
  }
  private get scythe() {
    return TUNE.scythe[this.save.levels.scythe];
  }
  private get scatterRate() {
    return TUNE.scatterRate[this.save.levels.cloak];
  }

  private get pcx() {
    return this.p.x + this.p.w / 2;
  }
  private get pcy() {
    return this.p.y + this.p.h / 2;
  }
  private get alive() {
    return this.p.downT <= 0;
  }

  /** 試作の確認用：いまの様子（自動テストから読む） */
  debugState() {
    return {
      carried: this.carried,
      hp: this.p.hp,
      x: Math.round(this.pcx),
      enemies: this.enemies.map((e) => ({ kind: e.kind.id, mode: e.mode, belly: e.belly, x: Math.round(e.x) })),
      freeSouls: this.souls.length,
      eating: this.souls.filter((s) => s.eating).length,
      stolenPool: this.stolenPool,
      sent: this.sent,
      points: this.points,
      trail: composeTrail(this.carried).length,
    };
  }

  private resetHistory() {
    this.history = [{ x: this.pcx, y: this.p.y + 6 }];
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
    return { mission: this.mission, cleared, sent: this.sent, points: this.points, reason };
  }

  // ---------------------------------------------------------------- 死神
  private updatePlayer(dt: number) {
    const p = this.p;
    p.invuln = Math.max(0, p.invuln - dt);
    p.coolT = Math.max(0, p.coolT - dt);
    p.attackT = Math.max(0, p.attackT - dt);
    p.dropT = Math.max(0, p.dropT - dt);
    if (p.downT > 0) {
      p.downT -= dt;
      if (p.downT <= 0) this.respawn();
      return;
    }
    const ended = this.endT >= 0;
    // 横
    const want = ended ? 0 : (input.held("right") ? 1 : 0) - (input.held("left") ? 1 : 0);
    if (want) p.dir = want;
    const target = want * TUNE.moveSpeed;
    const acc = p.onGround ? 2400 : 1500;
    if (p.vx < target) p.vx = Math.min(target, p.vx + acc * dt);
    else if (p.vx > target) p.vx = Math.max(target, p.vx - acc * dt);
    // ジャンプ（地面をはなれて少しの間・押すのが少し早くても飛べる）
    p.coyote = p.onGround ? 0.1 : p.coyote - dt;
    p.jumpBuf = !ended && input.pressed("jump") ? 0.12 : p.jumpBuf - dt;
    if (p.jumpBuf > 0 && p.coyote > 0) {
      if (input.held("down")) p.dropT = 0.25;
      else {
        p.vy = -TUNE.jumpVel;
        sfx.jump();
      }
      p.jumpBuf = 0;
      p.coyote = 0;
    }
    if (!input.held("jump") && p.vy < -200) p.vy *= Math.pow(0.0005, dt);
    p.vy = Math.min(p.vy + TUNE.gravity * dt, 1000);
    moveBody(this.stage, p, dt, p.dropT > 0);
    if (p.x < this.stage.leftLimit) {
      p.x = this.stage.leftLimit;
      p.vx = 0;
    }
    // 鎌
    if (!ended && input.pressed("attack") && p.coolT <= 0) {
      p.attackT = 0.16;
      p.coolT = this.scythe.coolSec;
      p.hitSet.clear();
      sfx.slash();
    }
    if (p.attackT > 0) this.scytheHits();

    // 川岸に着いたら流す
    if (this.pcx < this.stage.bankX && p.onGround && this.carried > 0 && !this.sending && !ended) this.startSending();
  }

  private scytheHits() {
    const p = this.p;
    const r = this.scythe.range;
    const hx = p.dir > 0 ? this.pcx : this.pcx - r;
    const box = { x: hx, y: p.y - 12, w: r, h: p.h + 16 };
    for (const e of this.enemies) {
      if (e.dead || e.appearT > 0 || p.hitSet.has(e) || !overlap(box, enemyBox(e))) continue;
      p.hitSet.add(e);
      e.hp -= this.scythe.dmg;
      e.flash = 0.12;
      e.hurtT = 0.25;
      e.vx = p.dir * 260;
      e.vy = e.kind.flying ? -60 : -220;
      if (e.mode === "wander") {
        e.mode = "chase";
        e.phase = "";
        e.phaseT = 0.6;
      }
      this.burst(e.x + e.w / 2, e.y + e.h / 2, 6, "#fff", 160);
      sfx.hitEnemy();
      if (e.hp <= 0) this.defeat(e);
    }
  }

  private defeat(e: Enemy) {
    e.dead = true;
    const [a, b] = e.kind.drop;
    const n = a + Math.floor(Math.random() * (b - a + 1)) + e.belly;
    const c = enemyCenter(e);
    for (let i = 0; i < n; i++) this.addFreeSoul(c.x, c.y, false);
    this.burst(c.x, c.y, 14, "#b080ff", 220);
    if (e.belly > 0) this.popup("とりかえした！", c.x, c.y - 30, "#bfe6ff", 18);
    sfx.defeat();
  }

  private hurtPlayer(fromX: number) {
    const p = this.p;
    p.hp -= 1;
    p.invuln = TUNE.invulnSec;
    const away = this.pcx < fromX ? -1 : 1;
    p.vx = away * 300;
    p.vy = -380;
    this.shake = 0.3;
    sfx.hurt();
    const n = p.hp <= 0 ? this.carried : scatterCount(this.carried, this.scatterRate);
    this.scatter(n);
    if (p.hp <= 0) {
      p.downT = 1.6;
      this.banner = { text: "ばたんきゅう…", sub: "川から やりなおし", t: 1.6 };
    }
  }

  private respawn() {
    const p = this.p;
    const s = this.stage.start;
    p.x = s.x - p.w / 2;
    p.y = s.y - p.h;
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
    const at = (i: number) => this.trailPos[i] ?? { x: this.pcx, y: this.p.y };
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
    const head = { x: this.pcx, y: this.p.y + 6 };
    const last = this.history[this.history.length - 1];
    if (Math.hypot(head.x - last.x, head.y - last.y) > 3) {
      this.history.push(head);
      if (this.history.length > 400) this.history.shift();
    }
    const tiers = composeTrail(this.carried);
    // 道すじにそって、うしろからの距離で並べる
    const targets: { x: number; y: number }[] = [];
    let want = 18;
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
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const sp = scattered ? 200 + Math.random() * 220 : 120 + Math.random() * 160;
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
    this.popup("おとした！", this.pcx, this.p.y - 30, "#ff8a8a", 18);
  }

  /** 魂の動き（ゆっくり落ちて、床や足場の上で止まる）。中身は logic/soulPhysics.ts */
  private moveFreeSoul(s: FreeSoul, dt: number) {
    stepSoul(s, dt, this.soulWorld);
  }

  private nearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.appearT > 0) continue;
      const c = enemyCenter(e);
      const d = Math.hypot(c.x - x, c.y - y);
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
        // 魔物のおなかへ吸いこまれる
        if (!s.target || s.target.dead) s.target = this.nearestEnemy(s.x, s.y);
        if (!s.target) {
          this.stolenPool++;
          this.burst(s.x, s.y, 4, "#8090ff", 80);
          s.life = -99;
          continue;
        }
        const c = enemyCenter(s.target);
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
      // 残り時間は、床に着いてから減らす（ゆっくり落ちているあいだに食べられないように）
      if (s.landed) s.life -= dt;
      this.moveFreeSoul(s, dt);
      // 拾う
      if (this.alive && s.delay <= 0 && Math.hypot(s.x - this.pcx, s.y - this.pcy) < TUNE.pickupRadius) {
        if (this.carried + picked < this.cap) {
          picked++;
          s.life = -99;
          this.burst(s.x, s.y, 3, "#9fe0ff", 60);
          continue;
        } else if (this.fullMsgT <= 0) {
          this.popup("ランタンが いっぱい！", this.pcx, this.p.y - 40, "#ffcf6a", 16);
          this.fullMsgT = 1.5;
        }
      }
      if (s.life <= 0) {
        s.eating = true;
        s.t = 0;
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
    const far = this.stage.rifts.filter((r) => Math.abs(r.x - this.pcx) > TUNE.spawnMinDist);
    if (!far.length) return;
    const r = far[Math.floor(Math.random() * far.length)];
    const e = makeEnemy(pickKind(), r.x, r.y, this.stolenPool);
    this.stolenPool = 0;
    if (instant) e.appearT = 0;
    this.enemies.push(e);
  }

  private updateEnemies(dt: number) {
    const env: EnemyEnv = {
      stage: this.stage,
      px: this.pcx,
      py: this.pcy,
      carried: this.carried,
      playerSafe: this.pcx < this.stage.safeX,
      playerGone: !this.alive,
    };
    for (const e of this.enemies) {
      updateEnemy(e, env, dt);
      if (this.alive && this.p.invuln <= 0 && e.appearT <= 0 && !e.dead && this.endT < 0) {
        const hurt = { x: this.p.x + 4, y: this.p.y + 4, w: this.p.w - 8, h: this.p.h - 6 };
        if (overlap(hurt, enemyBox(e))) this.hurtPlayer(e.x + e.w / 2);
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.enemies.length < TUNE.maxEnemies) {
      this.spawnT += dt;
      if (this.spawnT >= TUNE.respawnSec) {
        this.spawnT = 0;
        this.spawnEnemy();
      }
    } else this.spawnT = 0;
  }

  // ---------------------------------------------------------------- 川に流す
  private startSending() {
    const tiers = composeTrail(this.carried);
    const items: SendItem[] = tiers.map((tier, i) => {
      const q = this.trailPos[i] ?? { x: this.pcx, y: this.p.y };
      return { tier, sx: q.x, sy: q.y, x: q.x, y: q.y, launchAt: i * TUNE.sendIntervalSec, p: 0, done: false };
    });
    this.sending = { items, t: 0, total: this.carried, counter: 0, idx: 0 };
    this.carried = 0;
    this.trailPos = [];
  }

  private updateSending(dt: number) {
    const sd = this.sending;
    if (!sd) return;
    sd.t += dt;
    const rp = this.stage.riverPoint;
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
    const rp = this.stage.riverPoint;
    this.burst(rp.x, rp.y, it.tier === "hitodama" ? 4 : 10, it.tier === "odama" ? "#ffd75a" : "#bfe6ff", 140);
    if (it.tier === "odama") {
      const what = REBIRTH[Math.floor(Math.random() * REBIRTH.length)];
      this.popup(`${what}に てんせい！`, rp.x + 70, rp.y - 70 - Math.random() * 60, "#ffe9a8", 16);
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
    const rp = this.stage.riverPoint;
    if (mult > 1) {
      this.banner = { text: `まとめて ${total}こ！ ×${mult} ボーナス`, sub: `おくりポイント +${pts}`, t: 2.2 };
      sfx.bonus();
    } else {
      this.popup(`おくりポイント +${pts}`, rp.x + 90, rp.y - 110, "#bfe6ff", 20);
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
    // カメラ
    const want = this.pcx - W * 0.42 + this.p.dir * 40;
    this.camX += (want - this.camX) * Math.min(1, dt * 5);
    this.camX = Math.max(0, Math.min(this.stage.w * TS - W, this.camX));
  }

  // ================================================================ 描く
  draw() {
    const dawn = this.mission.timeLimitSec ? Math.max(0, 1 - this.timeLeft / this.mission.timeLimitSec) ** 2 : 0;
    drawBackground(this.camX, this.t, dawn);
    ctx.save();
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * this.shake * 3, (Math.random() - 0.5) * 10 * this.shake * 3);
    const cx = this.camX;
    const cy = this.camY;
    drawStage(this.stage, cx, cy, this.t);

    // 魂の光＝魔物に気づかれる範囲（光が強いほど遠くまで気づかれる）
    if (this.alive) {
      const r = awareRadius(this.carried);
      const k = Math.min(1, this.carried / 30);
      glow(this.pcx - cx, this.pcy - cy, r, `rgba(${Math.round(120 + 135 * k)},${Math.round(200 + 20 * k)},255,0.55)`, 0.25 + 0.35 * k);
      ctx.beginPath();
      ctx.arc(this.pcx - cx, this.pcy - cy, r, 0, Math.PI * 2);
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgba(200,230,255,${0.12 + 0.2 * k})`;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 列は半透明で、魔物や弾より奥に描く
    const tiers = composeTrail(this.carried);
    this.trailPos.forEach((q, i) => {
      const tier = tiers[i];
      if (tier) drawSoul(tier, q.x - cx, q.y - cy + Math.sin(this.t * 3 + i) * 3, this.t + i, 0.75);
    });
    // 川へ流れていく魂
    if (this.sending) for (const it of this.sending.items) if (!it.done) drawSoul(it.tier, it.x - cx, it.y - cy, this.t, 1);

    // 散らばった魂・魔物から出た魂
    for (const s of this.souls) {
      const blink = s.eating || s.scattered || s.life < 2;
      const fast = s.life < 1.2 ? 12 : 6;
      // ふわふわ ゆれる（上にだけゆらして、床にめりこまないようにする）
      const sy = s.y - cy - (s.eating ? 0 : (1 + Math.sin(s.t * 3)) * 2);
      if (blink && !s.eating && Math.floor(this.t * fast) % 2 === 0) {
        circle(s.x - cx, sy, 4, "rgba(160,220,255,0.35)");
        continue;
      }
      drawSoul("hitodama", s.x - cx, sy, s.t, s.eating ? 0.6 : 1);
    }

    for (const e of this.enemies) drawEnemy(e, cx, cy);
    this.drawPlayer(cx, cy);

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
      const rp = this.stage.riverPoint;
      txt(`+${this.sending.counter}`, rp.x - cx + 40, rp.y - cy - 60, 34, "#e6f6ff");
    }
    ctx.restore();
    this.drawHud();
    if (this.paused) this.drawPause();
  }

  private drawPlayer(cx: number, cy: number) {
    const p = this.p;
    if (!this.alive) {
      const k = Math.max(0, p.downT / 1.6);
      ctx.globalAlpha = k;
      rr(p.x - cx - 4, p.y - cy + p.h - 12, p.w + 8, 12, 6);
      ctx.fillStyle = "#30203f";
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) return;
    const x = p.x - cx;
    const y = p.y - cy;
    // 鎌のふり
    if (p.attackT > 0) {
      const k = 1 - p.attackT / 0.16;
      const r = this.scythe.range;
      ctx.beginPath();
      const a0 = p.dir > 0 ? -1.4 : Math.PI + 1.4;
      const a1 = p.dir > 0 ? -1.4 + 2.2 * k : Math.PI + 1.4 - 2.2 * k;
      ctx.arc(x + p.w / 2, y + p.h / 2, r * 0.9, Math.min(a0, a1), Math.max(a0, a1));
      ctx.lineWidth = 10;
      ctx.strokeStyle = "rgba(220,240,255,0.7)";
      ctx.stroke();
    }
    // マント（からだ）
    ctx.beginPath();
    ctx.moveTo(x + p.w / 2, y);
    ctx.lineTo(x + p.w + 4, y + p.h);
    ctx.lineTo(x - 4, y + p.h);
    ctx.closePath();
    ctx.fillStyle = "#3a2470";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#c8b8ff";
    ctx.stroke();
    rr(x + 1, y, p.w - 2, 20, 10);
    ctx.fillStyle = "#4a3088";
    ctx.fill();
    ctx.stroke();
    // 顔
    circle(x + p.w / 2 + p.dir * 3, y + 11, 7, "#f2eee6");
    circle(x + p.w / 2 + p.dir * 5, y + 10, 1.6, "#1a1030");
    // 鎌の柄
    if (p.attackT <= 0) {
      ctx.beginPath();
      ctx.moveTo(x + p.w / 2 - p.dir * 10, y + p.h);
      ctx.lineTo(x + p.w / 2 - p.dir * 4, y - 10);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#8a6a4a";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + p.w / 2 - p.dir * 4, y - 10);
      ctx.quadraticCurveTo(x + p.w / 2 + p.dir * 14, y - 16, x + p.w / 2 + p.dir * 20, y - 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#d8e0f0";
      ctx.stroke();
    }
  }

  private drawHud() {
    // 体力
    for (let i = 0; i < TUNE.hp; i++) {
      const on = i < this.p.hp;
      circle(30 + i * 30, 28, 11, on ? "#ff6a8a" : "rgba(255,255,255,0.15)");
      if (on) circle(26 + i * 30, 24, 3, "rgba(255,255,255,0.7)");
    }
    // ランタン（持てる数）
    const fill = this.carried / this.cap;
    const flick = fill >= 0.8 && Math.floor(this.t * 8) % 2 === 0;
    rr(18, 46, 150, 18, 8);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fill();
    rr(18, 46, Math.max(10, 150 * fill), 18, 8);
    ctx.fillStyle = flick ? "#ffe9a0" : fill >= 1 ? "#ffb84a" : "#7fd0ff";
    ctx.fill();
    txt(`ランタン ${this.carried} / ${this.cap}`, 93, 55, 13, "#fff");

    // ミッション
    const m = this.mission;
    if (m.goalSouls) txt(`${m.name}　流した魂 ${this.sent} / ${m.goalSouls}`, W / 2, 26, 20, "#e8e0ff");
    if (m.timeLimitSec) {
      const s = Math.ceil(this.timeLeft);
      const urgent = this.timeLeft < 20;
      txt(`${m.name}　夜明けまで ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, W / 2, 26, 20, urgent ? "#ffb070" : "#e8e0ff");
    }
    txt(`おくりポイント +${this.points}`, W - 20, 26, 18, "#bfe6ff", "right");

    if (this.banner) {
      const a = Math.min(1, this.banner.t * 2);
      ctx.globalAlpha = a;
      rr(W / 2 - 280, 150, 560, 96, 16);
      ctx.fillStyle = "rgba(20,10,40,0.8)";
      ctx.fill();
      txt(this.banner.text, W / 2, 182, 34, "#fff");
      txt(this.banner.sub, W / 2, 222, 18, "#cbbcf0");
      ctx.globalAlpha = 1;
    }
  }

  private drawPause() {
    ctx.fillStyle = "rgba(10,5,20,0.7)";
    ctx.fillRect(0, 0, W, H);
    txt("ひとやすみ", W / 2, 150, 40, "#fff");
    this.pauseMenu.draw(W / 2 - 160, 210, 320, 60);
  }
}

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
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
