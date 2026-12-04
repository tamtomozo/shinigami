// 遊んで詰める数字は、ぜんぶここに集める。
// 「数字を詰める」ときは、このファイルだけを見ればよいようにする。

export const TUNE = {
  // ---- 魂の列 ----
  /** 攻撃を受けたときに散らばる割合（マントの段階ごと） */
  scatterRate: [0.3, 0.2, 0.1],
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

  // ---- 強化（段階 0・1・2） ----
  lanternCap: [30, 60, 100],
  scythe: [
    { range: 54, dmg: 1, coolSec: 0.34 },
    { range: 70, dmg: 1, coolSec: 0.26 },
    { range: 86, dmg: 2, coolSec: 0.24 },
  ],
  /** 2段目・3段目の値段（おくりポイント） */
  upgradeCost: [0, 80, 220],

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

  // ---- 魔物の出かた ----
  maxEnemies: 6,
  respawnSec: 4,
  /** 死神からこれより離れた裂け目からだけ出てくる */
  spawnMinDist: 420,
} as const;

export type UpgradeKind = "scythe" | "lantern" | "cloak";

export const UPGRADE_INFO: Record<UpgradeKind, { name: string; desc: (lv: number) => string }> = {
  scythe: {
    name: "鎌",
    desc: (lv) => ["ふつうの鎌", "とどく距離がのびて、はやく振れる", "とどく距離がさらにのび、一撃が強い"][lv],
  },
  lantern: {
    name: "ランタン",
    desc: (lv) => `連れて歩ける魂 ${TUNE.lanternCap[lv]}こ`,
  },
  cloak: {
    name: "マント",
    desc: (lv) => `攻撃を受けたとき 散らばる魂 ${Math.round(TUNE.scatterRate[lv] * 10)}割`,
  },
};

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
