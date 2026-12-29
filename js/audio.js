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
      if (!raw) {
        return;
      }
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

  function ensureContext() {
    const AudioContextCtor = global.AudioContext || global.webkitAudioContext;
    if (!AudioContextCtor) {
      return null;
    }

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
    if (!audioCtx || !masterGain || !musicGain || !sfxGain) {
      return;
    }
    const now = audioCtx.currentTime;
    const masterLevel = state.audio.muted ? 0 : 1;
    masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
    musicGain.gain.setTargetAtTime(state.audio.musicVolume * 0.28, now, 0.08);
    sfxGain.gain.setTargetAtTime(state.audio.sfxVolume * 0.45, now, 0.03);
  }

  function startAmbientBed() {
    if (!audioCtx || ambientNodes) {
      return;
    }

    // Soft filtered low-frequency ocean drone
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 210;
    filter.Q.value = 1.2;

    const droneA = audioCtx.createOscillator();
    droneA.type = "sine";
    droneA.frequency.value = 55; // A1

    const droneB = audioCtx.createOscillator();
    droneB.type = "triangle";
    droneB.frequency.value = 82.41; // E2

    const droneBGain = audioCtx.createGain();
    droneBGain.gain.value = 0.22;

    // Gentle LFO swaying the underwater filter cutoff
    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    droneA.connect(filter);
    droneB.connect(droneBGain);
    droneBGain.connect(filter);
    filter.connect(musicGain);

    droneA.start();
    droneB.start();
    lfo.start();

    ambientNodes = { droneA, droneB, lfo, filter };
  }

  function playTone(options) {
    const ctx = ensureContext();
    if (!ctx || state.audio.muted || state.audio.sfxVolume <= 0) {
      return;
    }

    const now = ctx.currentTime + (options.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = options.type || "sine";
    osc.frequency.setValueAtTime(options.freq, now);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        options.endFreq,
        now + options.duration
      );
    }

    const peak = options.volume || 0.25;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

    osc.connect(gain);
    gain.connect(sfxGain);

    osc.start(now);
    osc.stop(now + options.duration + 0.03);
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
    // Rising brass-like nautical chord
    playTone({ type: "triangle", freq: 293.66, duration: 0.45, volume: 0.22 });
    playTone({ type: "sine", freq: 440, duration: 0.55, volume: 0.2, delay: 0.08 });
    playTone({ type: "sine", freq: 587.33, duration: 0.7, volume: 0.18, delay: 0.16 });
  }

  function playTestChime() {
    playTone({ type: "sine", freq: 523.25, duration: 0.28, volume: 0.24 });
    playTone({ type: "sine", freq: 659.25, duration: 0.34, volume: 0.2, delay: 0.1 });
    playTone({ type: "sine", freq: 783.99, duration: 0.48, volume: 0.22, delay: 0.2 });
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
  };
})(window);
