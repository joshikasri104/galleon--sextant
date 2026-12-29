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

    // Phase 2+ game update logic plugs in here
  }

  function render() {
    const { width, height } = CONFIG.canvas;
    const { skyTop, skyBottom, brass, brassSoft, textPrimary, textMuted } =
      CONFIG.palette;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, skyTop);
    bg.addColorStop(1, skyBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle calibration grid to confirm logical canvas coordinates
    ctx.strokeStyle = brassSoft;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 180, 0, Math.PI * 2);
    ctx.moveTo(width / 2 - 220, height / 2);
    ctx.lineTo(width / 2 + 220, height / 2);
    ctx.moveTo(width / 2, height / 2 - 220);
    ctx.lineTo(width / 2, height / 2 + 220);
    ctx.stroke();

    // Title plaque
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = brass;
    ctx.font = "600 44px Georgia, serif";
    ctx.fillText(CONFIG.title, width / 2, height / 2 - 18);

    ctx.fillStyle = textPrimary;
    ctx.font = "500 18px system-ui, sans-serif";
    ctx.fillText(
      `Canvas Ready — ${width}×${height} | Mode: ${state.mode}`,
      width / 2,
      height / 2 + 28
    );

    ctx.fillStyle = textMuted;
    ctx.font = "400 14px system-ui, sans-serif";
    ctx.fillText(
      `v${CONFIG.version} • Phase 1 Project Setup`,
      width / 2,
      height / 2 + 56
    );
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
