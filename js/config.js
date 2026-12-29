(function (global) {
  "use strict";

  const GAME_CONFIG = Object.freeze({
    title: "Galleon Sextant",
    subtitle: "Deep-Sea Navigation & Salvage",
    version: "0.2.0",

    // Logical canvas resolution (aspect ratio preserved during responsive scaling)
    canvas: Object.freeze({
      width: 1280,
      height: 720,
      backgroundColor: "#04121f",
    }),

    // Timing safeguards
    timing: Object.freeze({
      maxDeltaSeconds: 0.05,
      targetFps: 60,
    }),

    // Underwater brass & ocean palette
    palette: Object.freeze({
      surfaceGlow: "#1d6f8a",
      skyTop: "#0b3a53",
      skyMid: "#062134",
      skyBottom: "#030e19",
      seafloorFar: "#051a2a",
      seafloorNear: "#020b14",
      rayColor: "rgba(130, 224, 242, 0.07)",
      bubbleStroke: "rgba(186, 238, 250, 0.55)",
      bubbleFill: "rgba(145, 222, 240, 0.12)",
      brass: "#e0be66",
      brassDeep: "#a67c2e",
      brassSoft: "rgba(224, 190, 102, 0.24)",
      seafoam: "#7fe0ea",
      textPrimary: "#eef6f9",
      textMuted: "#98bac9",
    }),

    // Default audio settings
    audio: Object.freeze({
      storageKey: "galleon_sextant_audio_v1",
      muted: false,
      musicVolume: 0.4,
      sfxVolume: 0.7,
    }),

    // Level selection metadata
    levels: Object.freeze([
      Object.freeze({
        id: 1,
        name: "Sextant Training Chamber",
        depth: "18 m",
        difficulty: "Tutorial",
        description: "Beginner chamber: learn mirror alignment, dodge a calm shoal, and follow the glowing safe lane.",
        accent: "#5be3ec",
        waterTint: Object.freeze({ top: "#12576f", mid: "#083047", bottom: "#031422" }),
      }),
      Object.freeze({
        id: 2,
        name: "Shifting Ballast Passage",
        depth: "78 m",
        difficulty: "Medium",
        description: "Weave past moving shoals and swinging cannon ballast, align a 3-mirror chain, and adapt to 90° gravity shifts.",
        accent: "#52d1a0",
        waterTint: Object.freeze({ top: "#0b4652", mid: "#05232f", bottom: "#020e17" }),
      }),
      Object.freeze({
        id: 3,
        name: "Sunken Armada",
        depth: "160 m",
        difficulty: "Hard",
        description: "Navigate fractured galleon hulls where dim light filters through drifting silt.",
        accent: "#f0b85a",
        waterTint: Object.freeze({ top: "#0a2e47", mid: "#05192a", bottom: "#020a14" }),
      }),
      Object.freeze({
        id: 4,
        name: "Abyssal Trench",
        depth: "320 m",
        difficulty: "Expert",
        description: "Chart bioluminescent depths and recover the lost royal sextant.",
        accent: "#8fa8ff",
        waterTint: Object.freeze({ top: "#071c36", mid: "#030f21", bottom: "#010610" }),
      }),
    ]),
  });

  global.GalleonSextant = global.GalleonSextant || {};
  global.GalleonSextant.CONFIG = GAME_CONFIG;
})(window);
