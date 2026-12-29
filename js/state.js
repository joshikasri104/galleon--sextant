(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  function createInitialState() {
    return {
      // High-level game lifecycle: "ready" | "playing" | "paused" | "gameover"
      mode: "ready",
      isRunning: false,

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

      // Gameplay variables (ready to extend in subsequent phases)
      score: 0,
      bestScore: 0,
      level: 1,
      entities: {},
    };
  }

  const gameState = createInitialState();

  function resetGameState() {
    const fresh = createInitialState();
    const currentBest = Math.max(gameState.bestScore, gameState.score);

    gameState.mode = fresh.mode;
    gameState.isRunning = fresh.isRunning;
    gameState.time = fresh.time;
    gameState.score = 0;
    gameState.bestScore = currentBest;
    gameState.level = 1;
    gameState.entities = {};
  }

  GS.state = gameState;
  GS.createInitialState = createInitialState;
  GS.resetGameState = resetGameState;
})(window);
