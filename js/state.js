(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  function createInitialState() {
    const audioDefaults = GS.CONFIG.audio;

    return {
      // High-level game lifecycle: "menu" | "playing" | "paused" | "gameover"
      mode: "menu",
      isRunning: false,

      // UI overlay state
      menu: {
        activePanel: null, // null | "levels" | "instructions" | "sound"
      },

      // Timing metrics
      time: {
        elapsed: 0,
        delta: 0,
        lastTimestamp: 0,
        frameCount: 0,
        fps: 0,
      },

      // Responsive canvas viewport info
      viewport: {
        cssWidth: GS.CONFIG.canvas.width,
        cssHeight: GS.CONFIG.canvas.height,
        scale: 1,
        dpr: 1,
      },

      // Live player input state
      input: {
        keys: {},
        pointer: {
          x: GS.CONFIG.canvas.width / 2,
          y: GS.CONFIG.canvas.height / 2,
          isDown: false,
          inside: false,
        },
      },

      // Sound preferences
      audio: {
        muted: audioDefaults.muted,
        musicVolume: audioDefaults.musicVolume,
        sfxVolume: audioDefaults.sfxVolume,
      },

      // Gameplay variables (ready to extend in subsequent phases)
      score: 0,
      bestScore: 0,
      level: 1,
      entities: {},
    };
  }

  const gameState = createInitialState();

  function getSelectedLevel() {
    const levels = GS.CONFIG.levels;
    return levels.find((lvl) => lvl.id === gameState.level) || levels[0];
  }

  function resetGameState() {
    const currentBest = Math.max(gameState.bestScore, gameState.score);
    const currentLevel = gameState.level;
    const currentAudio = { ...gameState.audio };
    const fresh = createInitialState();

    gameState.mode = fresh.mode;
    gameState.isRunning = fresh.isRunning;
    gameState.menu = fresh.menu;
    gameState.time = fresh.time;
    gameState.score = 0;
    gameState.bestScore = currentBest;
    gameState.level = currentLevel;
    gameState.audio = currentAudio;
    gameState.entities = {};
  }

  GS.state = gameState;
  GS.getSelectedLevel = getSelectedLevel;
  GS.createInitialState = createInitialState;
  GS.resetGameState = resetGameState;
})(window);
