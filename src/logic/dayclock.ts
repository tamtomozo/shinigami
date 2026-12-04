// 地上の昼と夜。画面とは切り離して、テストで確かめられるようにする。
//   1日を 0〜1 の「時刻」であらわす。0 が昼のはじめ。
//   昼 → 夕方（だんだん暗く）→ 夜 → 明け方（だんだん明るく）→ 次の昼
//   夜は 魂の光が目立つので、魔物に気づかれやすく、魔物の数もふえる。
import { TUNE } from "../config";

export type TimeOfDay = "day" | "dusk" | "night" | "dawn";

/** 時刻の区切り（夕方のはじめ・夜のはじめ・明け方のはじめ） */
export const DUSK = 0.4;
export const NIGHT = 0.5;
export const DAWN = 0.88;

const wrap = (p: number) => ((p % 1) + 1) % 1;
const smooth = (k: number) => k * k * (3 - 2 * k);

export function timeOfDay(phase: number): TimeOfDay {
  const p = wrap(phase);
  if (p < DUSK) return "day";
  if (p < NIGHT) return "dusk";
  if (p < DAWN) return "night";
  return "dawn";
}

/** 暗さ 0（昼）〜 1（夜） */
export function darkness(phase: number): number {
  const p = wrap(phase);
  if (p < DUSK) return 0;
  if (p < NIGHT) return smooth((p - DUSK) / (NIGHT - DUSK));
  if (p < DAWN) return 1;
  return 1 - smooth((p - DAWN) / (1 - DAWN));
}

/** 夕焼け・朝焼けの色の強さ 0〜1（夕方・明け方のまんなかで いちばん強い） */
export function glowOfSky(phase: number): number {
  const p = wrap(phase);
  if (p >= DUSK && p < NIGHT) return Math.sin(((p - DUSK) / (NIGHT - DUSK)) * Math.PI);
  if (p >= DAWN) return Math.sin(((p - DAWN) / (1 - DAWN)) * Math.PI);
  return 0;
}

/** 暗さに合わせて、昼の値と夜の値のあいだをとる */
export const byLight = (phase: number, day: number, night: number) => day + (night - day) * darkness(phase);

/** 魔物の気づく範囲の倍率（夜は 魂の光が目立つ） */
export const awareByTime = (phase: number) => byLight(phase, TUNE.awareDayScale, TUNE.awareNightScale);

/** 同時に出ている魔物の数の上限 */
export const maxEnemiesByTime = (phase: number) => Math.round(byLight(phase, TUNE.maxEnemiesDay, TUNE.maxEnemiesNight));

/**
 * 遊びはじめからの秒数 → 時刻。
 *   ふつうのミッション：入ったときの時刻（start）から、1日 dayLengthSec 秒で進む
 *   夜明けまでに：夕方からはじまり、制限時間の終わりに 明け方のまんなかになる
 */
export function clockAt(elapsed: number, start: number, timeLimitSec?: number): number {
  if (timeLimitSec) {
    const from = DUSK + 0.02;
    const to = (DAWN + 1) / 2;
    return from + (to - from) * Math.min(1, elapsed / timeLimitSec);
  }
  return wrap(start + elapsed / TUNE.dayLengthSec);
}

export const TIME_NAMES: Record<TimeOfDay, string> = { day: "昼", dusk: "夕方", night: "夜", dawn: "明け方" };
