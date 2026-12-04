// 遊んで詰める数字は、ぜんぶここに集める。
// 「数字を詰める」ときは、このファイルだけを見ればよいようにする。

export const TUNE = {
  // ---- 魂の列 ----
  /** 攻撃を受けたときに散らばる割合（あしが もどるたびに 0.1 へる） */
  scatterRate: 0.3,
  /** 散らばった魂が点滅して、拾い直せる秒数（止まってから数える） */
  scatterBlinkSec: 4,
  /** 魔物を倒して出た魂が、その場に残る秒数（止まってから数える） */
  dropLifeSec: 8,
  /** はじけた魂のいきおいが、1秒後に残る割合（小さいほど早く止まる） */
  soulFriction: 0.05,
  /** 魂がこれより遅くなったら止まる（ピクセル/秒） */
  soulStopSpeed: 14,
  /** 散らばった直後、拾えない秒数（すぐ吸い戻さないように） */
  pickupDelaySec: 0.5,
  /** 魂を拾える範囲（死神の足もとからのピクセル） */
  pickupRadius: 64,

  // ---- 流転の泉 ----
  /** 泉のふちから、この距離まで近づくと魂を流す（ピクセル） */
  bankReach: 40,
  /** 泉のまわりの安全地帯。魔物は入れない（泉の中心からのピクセル） */
  safeRadius: 230,

  // ---- 魔物が気づく範囲 ----
  /** ふつうの気づく範囲（ピクセル） */
  awareBase: 170,
  /** 持っている数ごとの倍率。上から順に見る */
  awareSteps: [
    { min: 30, scale: 2 },
    { min: 10, scale: 1.5 },
  ],
  /** 「！」を出してから動き出すまでの秒数 */
  awareDelaySec: 0.55,

  // ---- 泉に流す ----
  /** まとめボーナス。気づく範囲の区切りとそろえる */
  bonusSteps: [
    { min: 30, mult: 1.5 },
    { min: 10, mult: 1.2 },
  ],
  /** 魂が1つずつ泉へすべりこむ間隔（秒） */
  sendIntervalSec: 0.13,

  // ---- 取りもどす体（効き目は BODY_PARTS を見る） ----
  /** 体が もどる前の 鎌 */
  scythe: { range: 54, dmg: 1, coolSec: 0.34 },
  /** 体が もどる前に 連れて歩ける魂 */
  carryCap: 30,
  /** 何こ目に取りもどすかで決まる値段（おくりポイント）。どの部分でも同じ */
  bodyCost: [60, 100, 140, 180, 220, 260, 300],
  /** ランクごとに、取りもどせる数（見習い・一人前・大死神） */
  bodyLimit: [1, 4, 7],
  /** 目がもどると、夜でも 自分のまわりが これだけ広く 見える */
  eyesSight: 1.7,

  // ---- ランク ----
  rankNames: ["見習い死神", "一人前の死神", "大死神"],
  /** これまでにためたおくりポイントの合計で上がる */
  rankPoints: [0, 300, 1000],

  // ---- 死神 ----
  hp: 3,
  invulnSec: 1.3,
  /** 歩く速さ（ピクセル/秒） */
  moveSpeed: 200,

  // ---- 魂を食べた魔物の大きさ ----
  /** おなかの魂がこの数になると、いちばん大きくなる */
  bellyScaleFull: 20,
  /** いちばん大きいときの倍率（見た目・鎌が当たる範囲・ぶつかる範囲） */
  bellyScaleMax: 1.8,

  // ---- 昼と夜（地上のフィールド） ----
  /** 1日の長さ（秒）。ふつうのミッションは 入ったときの時刻が 毎回ちがう */
  dayLengthSec: 200,
  /** 気づく範囲の倍率（昼・夜）。夜は 魂の光が目立つ */
  awareDayScale: 0.85,
  awareNightScale: 1.3,
  /** 同時に出ている魔物の上限（昼・夜） */
  maxEnemiesDay: 4,
  maxEnemiesNight: 7,
  /** 夜のいちばん暗いときの 画面の暗さ（0〜1） */
  nightDark: 0.72,

  // ---- 魔物の出かた ----
  /** はじめに出しておく数 */
  startEnemies: 4,
  respawnSec: 4,
  /** 死神からこれより離れた裂け目からだけ出てくる */
  spawnMinDist: 420,
} as const;

// ---------------------------------------------------------------- 取りもどす体
// 主人公は、事故で命を落として 死神になった英雄。
// 閻魔さまに あずけた体を、魂を送って ためた おくりポイントで 少しずつ取りもどす。
// どこから取りもどすかは 自由に選べる。部分を足すときは BODY_PARTS に1つ足し、効き目を logic/body.ts に書く。

export type BodyPartId = "armR" | "armL" | "heart" | "back" | "legR" | "legL" | "eyes";

export interface BodyPartDef {
  id: BodyPartId;
  name: string;
  /** 取りもどすと どうなるか（あずかり所で出す） */
  effect: string;
}

export const BODY_PARTS: BodyPartDef[] = [
  { id: "armR", name: "右うで", effect: "鎌が とおくまで とどき、はやく ふれる" },
  { id: "armL", name: "左うで", effect: "両手で ふれる。一撃が 強くなる" },
  { id: "heart", name: "心臓", effect: "あたたかい むねに、魂を 30こ多く 連れて歩ける" },
  { id: "back", name: "せなか", effect: "魂を おぶえる。40こ多く 連れて歩ける" },
  { id: "legR", name: "右あし", effect: "ふんばれる。攻撃を うけても 魂を おとしにくい" },
  { id: "legL", name: "左あし", effect: "もっと ふんばれる。魂を さらに おとしにくい" },
  { id: "eyes", name: "目", effect: "夜でも まわりが よく見える" },
];

export const bodyPart = (id: BodyPartId) => BODY_PARTS.find((p) => p.id === id)!;

export interface MissionDef {
  id: string;
  name: string;
  desc: string;
  /** 流す魂の目標数（ふつうの回収） */
  goalSouls?: number;
  /** 制限時間（秒）。夜明けまでに */
  timeLimitSec?: number;
}

export const MISSIONS: MissionDef[] = [
  { id: "normal", name: "ふつうの回収", desc: "魂を 50こ 流そう", goalSouls: 50 },
  { id: "dawn", name: "夜明けまでに", desc: "朝日が出るまでに おくりポイントを ためよう", timeLimitSec: 150 },
];
