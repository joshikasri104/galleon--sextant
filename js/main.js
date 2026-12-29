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
    const gameKeys = new Set([
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ]);

    window.addEventListener("keydown", (event) => {
      if (state.mode === "playing" && gameKeys.has(event.code)) {
        event.preventDefault();
      }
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

    const isGameOver = Boolean(GS.shoals && GS.shoals.state && GS.shoals.state.gameOver);

    if (GS.player && state.mode === "playing" && !isGameOver) {
      GS.player.update(dt);
      if (GS.menu && GS.menu.updateDepthUI) {
        GS.menu.updateDepthUI(GS.player.getCurrentDepthMeters());
      }
    }

    if (GS.shoals && state.mode === "playing") {
      GS.shoals.update(dt);
    }

    if (GS.ballast && state.mode === "playing") {
      GS.ballast.update(dt);
    }

    if (GS.mirrors && state.mode === "playing") {
      GS.mirrors.update(dt);
    }

    if (GS.sealanes && state.mode === "playing") {
      GS.sealanes.update(dt);
    }

    if (GS.sextant && state.mode === "playing") {
      GS.sextant.update(dt);
    }

    if (GS.gravity && state.mode === "playing") {
      GS.gravity.update(dt);
    }

    if (GS.physics && state.mode === "playing") {
      GS.physics.update(dt);
    }

    if (GS.hud && state.mode === "playing") {
      GS.hud.update(dt);
    }

    if (GS.tutorial && state.mode === "playing") {
      GS.tutorial.update();
    }

    if (state.mode === "playing") {
      const frameEl = document.getElementById("game-frame");
      if (frameEl) {
        const uiCaptured =
          (GS.sextant && GS.sextant.isPointerCaptured()) ||
          (GS.mirrors && GS.mirrors.isPointerCaptured());
        frameEl.classList.toggle("is-sextant-hover", Boolean(uiCaptured));
      }
    }
  }

  function render() {
    if (GS.underwater) {
      GS.underwater.render(ctx);
    } else {
      ctx.fillStyle = CONFIG.canvas.backgroundColor;
      ctx.fillRect(0, 0, CONFIG.canvas.width, CONFIG.canvas.height);
    }

    if (GS.sealanes && state.mode === "playing") {
      GS.sealanes.render(ctx);
    }

    if (GS.shoals && state.mode === "playing") {
      GS.shoals.render(ctx);
    }

    if (GS.ballast && state.mode === "playing") {
      GS.ballast.render(ctx);
    }

    if (GS.mirrors && state.mode === "playing") {
      GS.mirrors.render(ctx);
    }

    if (GS.player && state.mode === "playing") {
      GS.player.render(ctx);
    }

    if (GS.physics && state.mode === "playing") {
      GS.physics.render(ctx);
    }

    if (GS.sextant && state.mode === "playing") {
      GS.sextant.render(ctx);
    }

    if (GS.gravity && state.mode === "playing") {
      GS.gravity.render(ctx);
    }

    if (GS.tutorial && state.mode === "playing") {
      GS.tutorial.render(ctx);
    }

    if (GS.hud && state.mode === "playing" && GS.hud.renderIntroBanner) {
      GS.hud.renderIntroBanner(ctx);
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
    if (GS.sextant) {
      GS.sextant.init();
    }
    if (GS.mirrors) {
      GS.mirrors.init();
    }
    if (GS.sealanes) {
      GS.sealanes.init();
    }
    if (GS.shoals) {
      GS.shoals.init();
    }
    if (GS.ballast) {
      GS.ballast.init();
    }
    if (GS.gravity) {
      GS.gravity.init();
    }
    if (GS.hud) {
      GS.hud.init();
    }
    if (GS.tutorial) {
      GS.tutorial.init();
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
