// 効果音はぜんぶ WebAudio で鳴らす（試作なので音ファイルは使わない）
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let choir: { gain: GainNode } | null = null;
let muted = false;

export function audioInit() {
  if (ac) {
    if (ac.state === "suspended") void ac.resume();
    return;
  }
  try {
    ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = 0.5;
    master.connect(ac.destination);
    startChoir();
  } catch {
    ac = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (master && ac) master.gain.setTargetAtTime(muted ? 0 : 0.5, ac.currentTime, 0.05);
  return muted;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  if (!ac || !master) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** 魂が多いほど重なっていく、かすかな合唱 */
function startChoir() {
  if (!ac || !master) return;
  const gain = ac.createGain();
  gain.gain.value = 0;
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  for (const f of [220, 277.2, 329.6, 440]) {
    const o = ac.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    o.detune.value = (Math.random() - 0.5) * 14;
    o.connect(filter);
    o.start();
  }
  filter.connect(gain);
  gain.connect(master);
  choir = { gain };
}

/** 0〜1（ランタンのうまり具合） */
export function setChoir(k: number) {
  if (!ac || !choir) return;
  choir.gain.gain.setTargetAtTime(Math.min(1, k) * 0.035, ac.currentTime, 0.3);
}

export const sfx = {
  jump: () => tone(380, 0.12, "square", 0.06, 620),
  slash: () => tone(900, 0.09, "sawtooth", 0.05, 220),
  hitEnemy: () => tone(200, 0.1, "square", 0.08, 90),
  defeat: () => {
    tone(520, 0.12, "triangle", 0.1, 260);
    tone(780, 0.18, "triangle", 0.08, 1200, 0.06);
  },
  pickup: (n: number) => tone(880 + Math.min(n, 40) * 12, 0.07, "sine", 0.08),
  pon: (big: boolean) => {
    tone(big ? 660 : 990, 0.2, "triangle", 0.12, big ? 1320 : 1480);
    tone(big ? 990 : 1480, 0.25, "sine", 0.08, undefined, 0.07);
  },
  hurt: () => tone(300, 0.3, "sawtooth", 0.12, 70),
  breakup: () => tone(1200, 0.25, "triangle", 0.07, 300),
  notice: () => tone(1100, 0.08, "square", 0.05, 1400),
  eaten: () => tone(260, 0.18, "sine", 0.05, 130),
  send: (i: number) => tone(660 * Math.pow(2, Math.min(i, 24) / 12), 0.09, "sine", 0.08),
  bonus: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, "triangle", 0.1, undefined, i * 0.08)),
  select: () => tone(700, 0.06, "square", 0.05),
  ok: () => tone(880, 0.1, "triangle", 0.09, 1320),
  ng: () => tone(200, 0.15, "square", 0.06),
  rift: () => tone(140, 0.4, "sine", 0.07, 70),
};
