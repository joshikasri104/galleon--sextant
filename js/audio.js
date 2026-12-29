(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  let audioCtx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let ambientNodes = null;
  let ambientBubbleTimer = null;

  // Throttle timestamps so continuous dragging sounds silky, never spammy
  const lastPlayed = {
    tick: 0,
    creak: 0,
    impact: 0,
  };

  function clamp01(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return 0;
    }
    return Math.min(1, Math.max(0, num));
  }

  function loadSettings() {
    try {
      const raw = global.localStorage.getItem(CONFIG.audio.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.muted === "boolean") {
        state.audio.muted = parsed.muted;
      }
      if (parsed.musicVolume !== undefined) {
        state.audio.musicVolume = clamp01(parsed.musicVolume);
      }
      if (parsed.sfxVolume !== undefined) {
        state.audio.sfxVolume = clamp01(parsed.sfxVolume);
      }
    } catch (_err) {
      // Ignore storage errors (private mode or restricted file:// contexts)
    }
  }

  function saveSettings() {
    try {
      global.localStorage.setItem(
        CONFIG.audio.storageKey,
        JSON.stringify({
          muted: state.audio.muted,
          musicVolume: state.audio.musicVolume,
          sfxVolume: state.audio.sfxVolume,
        })
      );
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function createNoiseBuffer(ctx, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm brown-ish ocean current noise
    let lastOut = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    return buf;
  }

  function ensureContext() {
    const AudioContextCtor = global.AudioContext || global.webkitAudioContext;
    if (!AudioContextCtor) return null;

    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
      masterGain = audioCtx.createGain();
      musicGain = audioCtx.createGain();
      sfxGain = audioCtx.createGain();

      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      applyGains();
      startAmbientBed();
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    return audioCtx;
  }

  function applyGains() {
    if (!audioCtx || !masterGain || !musicGain || !sfxGain) return;
    const now = audioCtx.currentTime;
    const masterLevel = state.audio.muted ? 0 : 1;
    masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
    musicGain.gain.setTargetAtTime(state.audio.musicVolume * 0.34, now, 0.08);
    sfxGain.gain.setTargetAtTime(state.audio.sfxVolume * 0.48, now, 0.03);
  }

  function scheduleAmbientBlip() {
    if (ambientBubbleTimer) return;
    ambientBubbleTimer = global.setInterval(() => {
      if (!audioCtx || audioCtx.state !== "running") return;
      if (state.audio.muted || state.audio.musicVolume <= 0.02) return;

      const now = audioCtx.currentTime;
      const roll = Math.random();

      if (roll < 0.65) {
        // Gentle rising deep-water bubble blip
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const baseFreq = 260 + Math.random() * 240;
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 2.1, now + 0.14);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(now);
        osc.stop(now + 0.18);
      } else {
        // Soft distant submarine/sonar harmonic echo
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(196 + (Math.random() - 0.5) * 28, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.045, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(now);
        osc.stop(now + 1.65);
      }
    }, 3600);
  }

  function startAmbientBed() {
    if (!audioCtx || ambientNodes) return;

    // 1. Warm low-frequency ocean chord drone
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 215;
    filter.Q.value = 1.2;

    const droneA = audioCtx.createOscillator();
    droneA.type = "sine";
    droneA.frequency.value = 55; // A1

    const droneB = audioCtx.createOscillator();
    droneB.type = "triangle";
    droneB.frequency.value = 82.41; // E2

    const droneBGain = audioCtx.createGain();
    droneBGain.gain.value = 0.22;

    // Slow LFO swaying underwater filter cutoff
    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 72;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    droneA.connect(filter);
    droneB.connect(droneBGain);
    droneBGain.connect(filter);
    filter.connect(musicGain);

    droneA.start();
    droneB.start();
    lfo.start();

    // 2. Layered filtered deep-sea current wash noise
    const noiseSrc = audioCtx.createBufferSource();
    noiseSrc.buffer = createNoiseBuffer(audioCtx, 4);
    noiseSrc.loop = true;

    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 280;
    noiseFilter.Q.value = 0.7;

    const noiseGain = audioCtx.createGain();
    noiseGain.gain.value = 0.26;

    const waveLfo = audioCtx.createOscillator();
    const waveLfoGain = audioCtx.createGain();
    waveLfo.type = "sine";
    waveLfo.frequency.value = 0.13;
    waveLfoGain.gain.value = 110;
    waveLfo.connect(waveLfoGain);
    waveLfoGain.connect(noiseFilter.frequency);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(musicGain);

    noiseSrc.start();
    waveLfo.start();

    ambientNodes = { droneA, droneB, lfo, filter, noiseSrc, waveLfo };
    scheduleAmbientBlip();
  }

  function playTone(options) {
    const ctx = ensureContext();
    if (!ctx || state.audio.muted || state.audio.sfxVolume <= 0) return;

    const now = ctx.currentTime + (options.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = options.type || "sine";
    osc.frequency.setValueAtTime(options.freq, now);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFreq),
        now + options.duration
      );
    }

    const peak = options.volume || 0.25;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + (options.attack || 0.015));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

    osc.connect(gain);
    gain.connect(sfxGain);

    osc.start(now);
    osc.stop(now + options.duration + 0.04);
  }

  function playHover() {
    playTone({ type: "sine", freq: 520, endFreq: 660, duration: 0.07, volume: 0.08 });
  }

  function playClick() {
    playTone({ type: "triangle", freq: 392, endFreq: 262, duration: 0.11, volume: 0.22 });
    playTone({ type: "sine", freq: 784, endFreq: 587, duration: 0.14, volume: 0.1, delay: 0.01 });
  }

  function playSelect() {
    playTone({ type: "sine", freq: 440, duration: 0.16, volume: 0.2 });
    playTone({ type: "sine", freq: 659.25, duration: 0.22, volume: 0.18, delay: 0.06 });
  }

  function playStartGame() {
    playTone({ type: "triangle", freq: 293.66, duration: 0.45, volume: 0.22 });
    playTone({ type: "sine", freq: 440, duration: 0.55, volume: 0.2, delay: 0.08 });
    playTone({ type: "sine", freq: 587.33, duration: 0.7, volume: 0.18, delay: 0.16 });
  }

  function playTestChime() {
    playTone({ type: "sine", freq: 523.25, duration: 0.28, volume: 0.24 });
    playTone({ type: "sine", freq: 659.25, duration: 0.34, volume: 0.2, delay: 0.1 });
    playTone({ type: "sine", freq: 783.99, duration: 0.48, volume: 0.22, delay: 0.2 });
  }

  // Mechanical brass gear ratchet tick (throttled for dragging & scrolling)
  function playMechanicalTick() {
    const nowMs = Date.now();
    if (nowMs - lastPlayed.tick < 65) return;
    lastPlayed.tick = nowMs;
    playTone({ type: "square", freq: 920, endFreq: 540, duration: 0.032, volume: 0.045, attack: 0.004 });
    playTone({ type: "triangle", freq: 1480, endFreq: 860, duration: 0.025, volume: 0.03, attack: 0.003 });
  }

  // Low pulley / chain creak for ballast trim & shifting weight feedback
  function playBallastCreak() {
    const nowMs = Date.now();
    if (nowMs - lastPlayed.creak < 110) return;
    lastPlayed.creak = nowMs;
    playTone({ type: "sawtooth", freq: 128, endFreq: 96, duration: 0.08, volume: 0.055, attack: 0.01 });
    playTone({ type: "triangle", freq: 240, endFreq: 185, duration: 0.07, volume: 0.045, delay: 0.015 });
  }

  // Crystalline mirror-prism activation chime
  function playMirrorLock() {
    playTone({ type: "sine", freq: 587.33, duration: 0.32, volume: 0.2 });
    playTone({ type: "sine", freq: 880, duration: 0.42, volume: 0.18, delay: 0.07 });
    playTone({ type: "sine", freq: 1174.66, duration: 0.54, volume: 0.14, delay: 0.14 });
  }

  // Deep resonant sonar swell for 90° clockwise gravity shift
  function playGravityShift() {
    playTone({ type: "sine", freq: 110, endFreq: 220, duration: 0.65, volume: 0.26, attack: 0.06 });
    playTone({ type: "triangle", freq: 164.81, endFreq: 329.63, duration: 0.55, volume: 0.16, delay: 0.08 });
    playTone({ type: "sine", freq: 440, endFreq: 330, duration: 0.72, volume: 0.14, delay: 0.18 });
  }

  // Soft underwater collision thud
  function playWaterImpact() {
    const nowMs = Date.now();
    if (nowMs - lastPlayed.impact < 140) return;
    lastPlayed.impact = nowMs;
    playTone({ type: "sine", freq: 145, endFreq: 52, duration: 0.16, volume: 0.24, attack: 0.008 });
    playTone({ type: "triangle", freq: 92, endFreq: 42, duration: 0.19, volume: 0.16, delay: 0.01 });
  }

  function setMuted(muted) {
    state.audio.muted = Boolean(muted);
    ensureContext();
    applyGains();
    saveSettings();
  }

  function toggleMute() {
    setMuted(!state.audio.muted);
    return state.audio.muted;
  }

  function setMusicVolume(volume) {
    state.audio.musicVolume = clamp01(volume);
    ensureContext();
    applyGains();
    saveSettings();
  }

  function setSfxVolume(volume) {
    state.audio.sfxVolume = clamp01(volume);
    ensureContext();
    applyGains();
    saveSettings();
  }

  function unlock() {
    ensureContext();
  }

  loadSettings();

  GS.audio = {
    unlock,
    setMuted,
    toggleMute,
    setMusicVolume,
    setSfxVolume,
    playHover,
    playClick,
    playSelect,
    playStartGame,
    playTestChime,
    playMechanicalTick,
    playBallastCreak,
    playMirrorLock,
    playGravityShift,
    playWaterImpact,
  };
})(window);
