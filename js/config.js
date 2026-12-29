(function (global) {
  "use strict";

  const GAME_CONFIG = Object.freeze({
    title: "Galleon Sextant",
    version: "0.1.0",

    // Logical canvas resolution (aspect ratio preserved during responsive scaling)
    canvas: Object.freeze({
      width: 1280,
      height: 720,
      backgroundColor: "#091926",
    }),

    // Timing safeguards
    timing: Object.freeze({
      maxDeltaSeconds: 0.05,
      targetFps: 60,
    }),

    // Shared palette ready for future phases
    palette: Object.freeze({
      skyTop: "#0a1c2e",
      skyBottom: "#143852",
      brass: "#d4af37",
      brassSoft: "rgba(212, 175, 55, 0.25)",
      textPrimary: "#eef4f8",
      textMuted: "#9eb4c4",
    }),
  });

  global.GalleonSextant = global.GalleonSextant || {};
  global.GalleonSextant.CONFIG = GAME_CONFIG;
})(window);
