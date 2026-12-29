(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const state = GS.state;

  const ACTIONS_PER_SHIFT = 5;
  const GRAVITY_ACCEL = 96; // gentle tactile pull along active gravity vector

  // Canvas 2D (+x right, +y down): clockwise 90° rotation maps (x, y) -> (-y, x)
  const DIRECTIONS = Object.freeze([
    Object.freeze({ index: 0, label: "DOWN",  deg: 0,   gx: 0,  gy: 1,  arrow: "↓" }),
    Object.freeze({ index: 1, label: "LEFT",  deg: 90,  gx: -1, gy: 0,  arrow: "←" }),
    Object.freeze({ index: 2, label: "UP",    deg: 180, gx: 0,  gy: -1, arrow: "↑" }),
    Object.freeze({ index: 3, label: "RIGHT", deg: 270, gx: 1,  gy: 0,  arrow: "→" }),
  ]);

  const gravityState = {
    dirIndex: 0,            // 0=DOWN, 1=LEFT, 2=UP, 3=RIGHT
    gx: 0,
    gy: 1,
    targetDeg: 0,
    displayDeg: 0,          // smoothly animated clockwise rotation angle

    actionsSinceShift: 0,   // [0..4], shifts automatically on the 5th action
    totalActions: 0,
    shiftCount: 0,

    // Visual transition feedback
    shiftBannerText: "",
    shiftBannerTimer: 0,
    shiftWave: 0,           // [1..0] expanding radial shockwave
    shiftPulse: 0,          // brief tint pulse
  };

  function getCurrentDirection() {
    return DIRECTIONS[gravityState.dirIndex] || DIRECTIONS[0];
  }

  function getVector() {
    return { gx: gravityState.gx, gy: gravityState.gy };
  }

  function updateHUD() {
    if (GS.hud && GS.hud.sync) {
      GS.hud.sync(false);
      return;
    }
    const el = document.getElementById("hud-gravity-badge");
    if (!el) return;
    const d = getCurrentDirection();
    el.textContent = `Gravity: ${d.arrow} ${d.label}`;
    el.classList.toggle("is-shifted", gravityState.dirIndex !== 0);
  }

  function reset() {
    gravityState.dirIndex = 0;
    gravityState.gx = 0;
    gravityState.gy = 1;
    gravityState.targetDeg = 0;
    gravityState.displayDeg = 0;
    gravityState.actionsSinceShift = 0;
    gravityState.totalActions = 0;
    gravityState.shiftCount = 0;
    gravityState.shiftBannerText = "";
    gravityState.shiftBannerTimer = 0;
    gravityState.shiftWave = 0;
    gravityState.shiftPulse = 0;
    state.entities.gravity = gravityState;
    updateHUD();
  }

  function rotateClockwise90() {
    // Rotate exact vector clockwise in Canvas 2D: (gx, gy) -> (-gy, gx)
    const nextIdx = (gravityState.dirIndex + 1) % 4;
    const nextDir = DIRECTIONS[nextIdx];

    gravityState.dirIndex = nextIdx;
    gravityState.gx = nextDir.gx;
    gravityState.gy = nextDir.gy;
    gravityState.targetDeg += 90;
    gravityState.shiftCount += 1;
    gravityState.shiftBannerText = `GRAVITY SHIFT 90° CW  →  ${nextDir.arrow} ${nextDir.label}`;
    gravityState.shiftBannerTimer = 2.4;
    gravityState.shiftWave = 1.0;
    gravityState.shiftPulse = 1.0;

    // Gentle nudge to diver velocity along new gravity direction so shift is immediately felt
    if (GS.player && GS.player.state) {
      GS.player.state.vx += nextDir.gx * 68;
      GS.player.state.vy += nextDir.gy * 68;
    }

    if (GS.audio) {
      GS.audio.playGravityShift ? GS.audio.playGravityShift() : GS.audio.playStartGame();
    }

    updateHUD();
    return nextDir;
  }

  // Called on every successful player action (bearing lock, prism lock, route align, etc.)
  function recordAction(reason) {
    gravityState.totalActions += 1;
    gravityState.actionsSinceShift += 1;

    let shifted = false;
    if (gravityState.actionsSinceShift >= ACTIONS_PER_SHIFT) {
      gravityState.actionsSinceShift = 0;
      rotateClockwise90();
      shifted = true;
    } else {
      updateHUD();
    }

    return {
      shifted,
      reason: reason || "action",
      actionsSinceShift: gravityState.actionsSinceShift,
      totalActions: gravityState.totalActions,
      direction: getCurrentDirection(),
    };
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    // Smoothly animate displayDeg toward targetDeg (always clockwise!)
    const diff = gravityState.targetDeg - gravityState.displayDeg;
    if (Math.abs(diff) > 0.05) {
      gravityState.displayDeg += diff * Math.min(1, dt * 6.5);
    } else {
      gravityState.displayDeg = gravityState.targetDeg;
    }

    if (gravityState.shiftBannerTimer > 0) {
      gravityState.shiftBannerTimer = Math.max(
        0,
        gravityState.shiftBannerTimer - dt
      );
    }
    if (gravityState.shiftWave > 0) {
      gravityState.shiftWave = Math.max(0, gravityState.shiftWave - dt * 1.15);
    }
    if (gravityState.shiftPulse > 0) {
      gravityState.shiftPulse = Math.max(0, gravityState.shiftPulse - dt * 1.8);
    }
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }

    const w = GS.CONFIG.canvas.width;
    const h = GS.CONFIG.canvas.height;
    const t = state.time.elapsed;

    // 1. Subtle ambient gravity-direction tint & floating pull indicator when rotated
    if (gravityState.shiftPulse > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(127, 224, 234, ${gravityState.shiftPulse * 0.14})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 2. Expanding radial shift wave centered on diver
    if (gravityState.shiftWave > 0) {
      const p = GS.player ? GS.player.state : { x: w / 2, y: h / 2 };
      const rad = (1 - gravityState.shiftWave) * 340 + 24;
      ctx.save();
      ctx.strokeStyle = `rgba(162, 236, 252, ${gravityState.shiftWave * 0.72})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Compact rotating brass gravity compass dial (top-left below two-row HUD bar)
    const cx = 44;
    const cy = 122;
    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = "rgba(4, 20, 34, 0.78)";
    ctx.strokeStyle =
      gravityState.dirIndex === 0
        ? "rgba(224, 190, 102, 0.42)"
        : "rgba(127, 224, 234, 0.75)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Progress arc showing successful actions toward the 5th-action shift
    const pct = gravityState.actionsSinceShift / ACTIONS_PER_SHIFT;
    if (pct > 0) {
      ctx.strokeStyle = "#f2d682";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Rotating pointer needle pointing strictly in active gravity direction
    ctx.rotate((gravityState.displayDeg * Math.PI) / 180);
    // Needle shaft points down at 0° (DOWN), left at 90° CW, up at 180°, right at 270°
    ctx.fillStyle = gravityState.dirIndex === 0 ? "#e0be66" : "#7fe0ea";
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(5, 2);
    ctx.lineTo(-5, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(3, 2);
    ctx.lineTo(-3, 2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Subtle edge glow showing which wall is currently the "down" pull surface
    if (gravityState.dirIndex !== 0) {
      ctx.save();
      const pulse = 0.65 + Math.sin(t * 3.2) * 0.35;
      let grad;
      if (gravityState.dirIndex === 1) {
        // LEFT
        grad = ctx.createLinearGradient(0, 0, 48, 0);
        grad.addColorStop(0, `rgba(127, 224, 234, ${0.22 * pulse})`);
        grad.addColorStop(1, "rgba(127, 224, 234, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 48, h);
      } else if (gravityState.dirIndex === 2) {
        // UP
        grad = ctx.createLinearGradient(0, 0, 0, 48);
        grad.addColorStop(0, `rgba(127, 224, 234, ${0.22 * pulse})`);
        grad.addColorStop(1, "rgba(127, 224, 234, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, 48);
      } else if (gravityState.dirIndex === 3) {
        // RIGHT
        grad = ctx.createLinearGradient(w, 0, w - 48, 0);
        grad.addColorStop(0, `rgba(127, 224, 234, ${0.22 * pulse})`);
        grad.addColorStop(1, "rgba(127, 224, 234, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(w - 48, 0, 48, h);
      }
      ctx.restore();
    }

    // 4. Crisp top-center notification banner when gravity rotates 90° CW
    if (gravityState.shiftBannerTimer > 0 && gravityState.shiftBannerText) {
      const alpha = Math.min(1, gravityState.shiftBannerTimer * 1.2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      ctx.font = '700 14px "Palatino Linotype", Georgia, serif';
      ctx.fillStyle = "rgba(4, 22, 36, 0.88)";
      ctx.strokeStyle = "#7fe0ea";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 178, 94, 356, 32, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff1bc";
      ctx.fillText(gravityState.shiftBannerText, w / 2, 115);
      ctx.restore();
    }
  }

  function init() {
    reset();
  }

  GS.gravity = {
    state: gravityState,
    DIRECTIONS,
    ACTIONS_PER_SHIFT,
    GRAVITY_ACCEL,
    init,
    reset,
    update,
    render,
    recordAction,
    rotateClockwise90,
    getCurrentDirection,
    getVector,
    updateHUD,
  };
})(window);
