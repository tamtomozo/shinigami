import { describe, expect, it } from "vitest";
import { TUNE } from "../src/config";
import { FIELDS, flood, generateField, isBlocked, isFieldOpen, recordKey, TS } from "../src/logic/fields";
import { migrateBest, newSave } from "../src/logic/progress";

describe("フィールドの地図", () => {
  it("同じフィールドは いつも同じ形", () => {
    for (const def of FIELDS) expect(generateField(def).tiles).toEqual(generateField(def).tiles);
  });

  for (const def of FIELDS) {
    describe(def.name, () => {
      const f = generateField(def);
      const st = { tx: Math.floor(f.start.x / TS), ty: Math.floor(f.start.y / TS) };
      const reach = flood(f.tiles, st.tx, st.ty);

      it("スタートは 歩ける所で、泉のふち（流せる所）にある", () => {
        expect(isBlocked(f.tiles[st.ty][st.tx])).toBe(false);
        expect(Math.hypot(f.start.x - f.spring.x, f.start.y - f.spring.y)).toBeLessThan(f.spring.r + TUNE.bankReach);
      });

      it("歩ける所は ぜんぶ スタートから行ける（魂が取りに行けない所に止まらない）", () => {
        for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (!isBlocked(f.tiles[y][x])) expect(reach[y][x]).toBe(true);
      });

      it("歩ける広さが じゅうぶんある（4割以上）", () => {
        let n = 0;
        for (const row of reach) for (const v of row) if (v) n++;
        expect(n / (f.w * f.h)).toBeGreaterThan(0.4);
      });

      it("裂け目は 6か所以上。どれも 歩いて行けて、安全地帯の外", () => {
        expect(f.rifts.length).toBeGreaterThanOrEqual(6);
        for (const r of f.rifts) {
          expect(reach[Math.floor(r.y / TS)][Math.floor(r.x / TS)]).toBe(true);
          expect(Math.hypot(r.x - f.spring.x, r.y - f.spring.y)).toBeGreaterThan(TUNE.safeRadius);
        }
      });

      it("泉のまわりに 泉のタイルがあり、魔物の出る種類が決まっている", () => {
        expect(f.tiles[Math.floor(f.spring.y / TS)][Math.floor(f.spring.x / TS)]).toBe("~");
        expect(Object.values(def.enemies).some((w) => w > 0)).toBe(true);
      });
    });
  }
});

describe("地図から行けるフィールド", () => {
  it("はじめは しずかな野原だけ。前のフィールドの ふつうの回収を クリアすると 次が開く", () => {
    const [nohara, mori, shitsugen] = FIELDS;
    let s = newSave();
    expect(isFieldOpen(s, nohara)).toBe(true);
    expect(isFieldOpen(s, mori)).toBe(false);
    // 夜明けまでに だけでは開かない
    s = { ...s, best: { [recordKey("nohara", "dawn")]: 50 } };
    expect(isFieldOpen(s, mori)).toBe(false);
    s = { ...s, best: { ...s.best, [recordKey("nohara", "normal")]: 1 } };
    expect(isFieldOpen(s, mori)).toBe(true);
    expect(isFieldOpen(s, shitsugen)).toBe(false);
  });

  it("フィールドができる前の記録は、しずかな野原の記録になる", () => {
    expect(migrateBest({ normal: 1, dawn: 120 })).toEqual({ "nohara:normal": 1, "nohara:dawn": 120 });
    expect(migrateBest({ "mori:dawn": 80 })).toEqual({ "mori:dawn": 80 });
  });
});
