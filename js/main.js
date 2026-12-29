(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas ? canvas.getContext("2d") : null;

  let rafId = null;

  function resizeCanvas() {
    if (!canvas || !ctx) {
      return;
    }

    const logicalW = CONFIG.canvas.width;
    const logicalH = CONFIG.canvas.height;
    const aspect = logicalW / logicalH;

    const padding = 24;
    const availW = Math.max(320, window.innerWidth - padding);
    const availH = Math.max(180, window.innerHeight - padding);

    let cssW = availW;
    let cssH = cssW / aspect;

    if (cssH > availH) {
      cssH = availH;
      cssW = cssH * aspect;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.style.width = `${Math.floor(cssW)}px`;
    canvas.style.height = `${Math.floor(cssH)}px`;
    canvas.width = Math.floor(logicalW * dpr);
    canvas.height = Math.floor(logicalH * dpr);

    // Map drawing coordinates directly to the logical canvas resolution
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    state.viewport.cssWidth = cssW;
    state.viewport.cssHeight = cssH;
    state.viewport.scale = cssW / logicalW;
    state.viewport.dpr = dpr;
  }

  function toLogicalCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CONFIG.canvas.width / rect.width;
    const scaleY = CONFIG.canvas.height / rect.height;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function bindInputListeners() {
    window.addEventListener("keydown", (event) => {
      state.input.keys[event.code] = true;
    });

    window.addEventListener("keyup", (event) => {
      state.input.keys[event.code] = false;
    });

    window.addEventListener("blur", () => {
      state.input.keys = {};
      state.input.pointer.isDown = false;
    });

    canvas.addEventListener("pointermove", (event) => {
      const pos = toLogicalCoords(event.clientX, event.clientY);
      state.input.pointer.x = pos.x;
      state.input.pointer.y = pos.y;
      state.input.pointer.inside = true;
    });

    canvas.addEventListener("pointerdown", (event) => {
      const pos = toLogicalCoords(event.clientX, event.clientY);
      state.input.pointer.x = pos.x;
      state.input.pointer.y = pos.y;
      state.input.pointer.isDown = true;
    });

    window.addEventListener("pointerup", () => {
      state.input.pointer.isDown = false;
    });

    canvas.addEventListener("pointerleave", () => {
      state.input.pointer.inside = false;
    });
  }

  function update(dt) {
    state.time.elapsed += dt;
    state.time.delta = dt;
    state.time.frameCount += 1;
    if (dt > 0) {
      state.time.fps = Math.round(1 / dt);
    }

    if (GS.underwater) {
      GS.underwater.update(dt);
    }

    // Phase 3+ gameplay simulation hooks in here when state.mode === "playing"
  }

  function renderPlayingPlaceholder() {
    const { width, height } = CONFIG.canvas;
    const lvl = GS.getSelectedLevel();

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Subtle brass sighting banner positioned in the clear upper water column
    const bannerY = 128;
    ctx.strokeStyle = "rgba(224, 190, 102, 0.25)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 210, bannerY + 42);
    ctx.lineTo(width / 2 + 210, bannerY + 42);
    ctx.stroke();

    ctx.fillStyle = CONFIG.palette.brass;
    ctx.font = '600 32px "Palatino Linotype", Georgia, serif';
    ctx.fillText(`Level ${lvl.id}: ${lvl.name}`, width / 2, bannerY - 12);

    ctx.fillStyle = CONFIG.palette.textPrimary;
    ctx.font = "500 16px system-ui, sans-serif";
    ctx.fillText(
      `Depth ${lvl.depth} • ${lvl.difficulty} Dive Initialized`,
      width / 2,
      bannerY + 20
    );

    ctx.fillStyle = CONFIG.palette.textMuted;
    ctx.font = "400 13px system-ui, sans-serif";
    ctx.fillText(
      "Press Esc or Main Menu to return",
      width / 2,
      bannerY + 60
    );
    ctx.restore();
  }

  function render() {
    if (GS.underwater) {
      GS.underwater.render(ctx);
    } else {
      ctx.fillStyle = CONFIG.canvas.backgroundColor;
      ctx.fillRect(0, 0, CONFIG.canvas.width, CONFIG.canvas.height);
    }

    if (state.mode === "playing") {
      renderPlayingPlaceholder();
    }
  }

  function loop(timestamp) {
    if (!state.isRunning) {
      return;
    }

    if (state.time.lastTimestamp === 0) {
      state.time.lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - state.time.lastTimestamp) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), CONFIG.timing.maxDeltaSeconds);
    state.time.lastTimestamp = timestamp;

    update(dt);
    render();

    rafId = window.requestAnimationFrame(loop);
  }

  function start() {
    if (!canvas || !ctx || state.isRunning) {
      return;
    }

    state.isRunning = true;
    state.time.lastTimestamp = 0;
    rafId = window.requestAnimationFrame(loop);
  }

  function stop() {
    state.isRunning = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function init() {
    if (!canvas || !ctx) {
      console.error("Galleon Sextant: Unable to initialize 2D canvas context.");
      return;
    }

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    bindInputListeners();
    if (GS.menu) {
      GS.menu.init();
    }
    start();
  }

  // Expose engine controls on the shared namespace
  GS.canvas = canvas;
  GS.ctx = ctx;
  GS.resizeCanvas = resizeCanvas;
  GS.toLogicalCoords = toLogicalCoords;
  GS.start = start;
  GS.stop = stop;
  GS.update = update;
  GS.render = render;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
