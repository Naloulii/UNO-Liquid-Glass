// Procedural Web Audio API glass & card sound synthesizer for UNO Liquid Glass.

const MUTE_KEY = "ulg_muted";

export function createAudio() {
  let ctx = null;
  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    muted = false;
  }

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function tone({ freq, endFreq = null, duration = 0.09, type = "sine", gain = 0.12, delay = 0 }) {
    if (muted) return;
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function cardSwish({ freq = 2200, duration = 0.055, gain = 0.06, delay = 0 }) {
    if (muted) return;
    const ac = ensureContext();
    if (!ac) return;
    const n = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;

    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 1.2;

    const g = ac.createGain();
    g.gain.value = gain;

    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start(ac.currentTime + delay);
  }

  function playClick() {
    tone({ freq: 1120, endFreq: 840, duration: 0.04, gain: 0.055 });
  }

  function playCard() {
    cardSwish({ freq: 2100, duration: 0.05, gain: 0.065 });
    tone({ freq: 480, endFreq: 240, duration: 0.065, type: "triangle", gain: 0.11 });
    tone({ freq: 1320, endFreq: 980, duration: 0.045, type: "sine", gain: 0.035 });
  }

  function playDraw() {
    cardSwish({ freq: 1650, duration: 0.065, gain: 0.055 });
    tone({ freq: 340, endFreq: 520, duration: 0.075, type: "sine", gain: 0.07 });
  }

  function playAction() {
    cardSwish({ freq: 2400, duration: 0.05, gain: 0.065 });
    tone({ freq: 587.33, duration: 0.09, type: "sine", gain: 0.11 });
    tone({ freq: 880, duration: 0.13, type: "sine", gain: 0.09, delay: 0.055 });
  }

  function playWild() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone({ freq: f, duration: 0.16, type: "sine", gain: 0.085, delay: i * 0.04 });
    });
  }

  function playPenalty() {
    tone({ freq: 330, endFreq: 190, duration: 0.14, type: "triangle", gain: 0.15 });
    tone({ freq: 260, endFreq: 140, duration: 0.16, type: "triangle", gain: 0.13, delay: 0.08 });
    cardSwish({ freq: 1800, duration: 0.07, gain: 0.08, delay: 0.04 });
  }

  function playUno() {
    tone({ freq: 784, duration: 0.11, type: "sine", gain: 0.13, delay: 0 });
    tone({ freq: 1046.5, duration: 0.24, type: "sine", gain: 0.14, delay: 0.08 });
    tone({ freq: 1318.5, duration: 0.28, type: "sine", gain: 0.09, delay: 0.11 });
  }

  function playWin() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      tone({ freq: f, duration: 0.34, type: "sine", gain: 0.11, delay: i * 0.08 });
    });
  }

  function playYourTurn() {
    tone({ freq: 587.33, duration: 0.1, type: "sine", gain: 0.085, delay: 0 });
    tone({ freq: 880, duration: 0.16, type: "sine", gain: 0.075, delay: 0.07 });
  }

  function playJumpIn() {
    tone({ freq: 659.25, endFreq: 1318.5, duration: 0.14, type: "triangle", gain: 0.14 });
    tone({ freq: 1046.5, duration: 0.18, type: "sine", gain: 0.09, delay: 0.06 });
  }

  function playRoulette() {
    [440, 523.25, 659.25, 587.33, 784].forEach((f, i) => {
      tone({ freq: f, duration: 0.09, type: "sine", gain: 0.09, delay: i * 0.055 });
    });
  }

  function playLose() {
    [392, 349.23, 311.13, 261.63].forEach((f, i) => {
      tone({ freq: f, duration: 0.28, type: "triangle", gain: 0.09, delay: i * 0.09 });
    });
  }

  function toggleMute() {
    muted = !muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {}
    if (!muted) playClick();
    return muted;
  }

  return {
    isMuted: () => muted,
    toggleMute,
    playClick,
    playCard,
    playDraw,
    playAction,
    playWild,
    playPenalty,
    playUno,
    playWin,
    playLose,
    playYourTurn,
    playJumpIn,
    playRoulette
  };
}
