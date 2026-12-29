(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  // Compact docked instrument frame & expanded calibration frame (logical canvas coords)
  const DOCK_FRAME = Object.freeze({
    x: WIDTH - 294,
    y: HEIGHT - 284,
    w: 274,
    h: 266,
    pivotX: WIDTH - 157,
    pivotY: HEIGHT - 196,
    arcRadius: 112,
  });

  const EXPANDED_FRAME = Object.freeze({
    x: WIDTH / 2 - 230,
    y: HEIGHT / 2 - 208,
    w: 460,
    h: 416,
    pivotX: WIDTH / 2,
    pivotY: HEIGHT / 2 - 86,
    arcRadius: 186,
  });

  // Difficulty scaling tied directly to the 4 underwater levels
  const LEVEL_TUNING = Object.freeze({
    1: { angleTol: 3.6, ballastTol: 11, currentAmp: 8, currentSpeed: 0.55 },
    2: { angleTol: 2.8, ballastTol: 8.5, currentAmp: 14, currentSpeed: 0.8 },
    3: { angleTol: 2.2, ballastTol: 6.5, currentAmp: 20, currentSpeed: 1.05 },
    4: { angleTol: 1.7, ballastTol: 5.0, currentAmp: 26, currentSpeed: 1.3 },
  });

  const sextant = {
    expanded: false,

    // User-controlled mechanism values
    angle: 32,          // Index arm angle in degrees [0..90]
    ballastTrim: 50,    // Rigger pulley counterweight trim [0..100]

    // Physics state for hanging ballast plumb-bob
    plumbAngle: 0,      // radians
    plumbVel: 0,        // rad/s
    horizonTilt: 0,     // effective tilt error in degrees (0 = perfectly level)

    // Current ocean drift target that ballast trim counteracts
    currentBias: 0,     // [20..80] ideal ballast neutral point

    // Active celestial/beacon alignment target
    targetAngle: 45,    // [12..82] degrees
    bearingsLocked: 0,
    alignmentPct: 0,    // [0..1]
    isAligned: false,

    // Interaction state
    draggingPart: null, // null | "arm" | "ballast" | "vernier"
    hoverPart: null,
    pointerInsidePanel: false,
    feedbackText: "",
    feedbackTimer: 0,
    feedbackColor: "#7fe0ea",
    lockPulse: 0,
    lastVernierX: 0,
  };

  function getFrame() {
    return sextant.expanded ? EXPANDED_FRAME : DOCK_FRAME;
  }

  function getTuning() {
    return LEVEL_TUNING[state.level] || LEVEL_TUNING[1];
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function pickNewTarget() {
    // Pick a distinct target bearing & ocean current counterweight bias
    let nextAngle = 14 + Math.random() * 68;
    if (Math.abs(nextAngle - sextant.targetAngle) < 12) {
      nextAngle = nextAngle > 45 ? nextAngle - 24 : nextAngle + 24;
    }
    sextant.targetAngle = Math.round(clamp(nextAngle, 12, 82) * 10) / 10;
    sextant.currentBias = Math.round(24 + Math.random() * 52);
  }

  function showFeedback(text, color, duration) {
    sextant.feedbackText = text;
    sextant.feedbackColor = color;
    sextant.feedbackTimer = duration || 1.6;
  }

  function reset() {
    sextant.expanded = false;
    sextant.angle = 30;
    sextant.ballastTrim = 50;
    sextant.plumbAngle = 0;
    sextant.plumbVel = 0;
    sextant.horizonTilt = 0;
    sextant.bearingsLocked = 0;
    sextant.alignmentPct = 0;
    sextant.isAligned = false;
    sextant.draggingPart = null;
    sextant.hoverPart = null;
    sextant.pointerInsidePanel = false;
    sextant.feedbackText = "";
    sextant.feedbackTimer = 0;
    sextant.lockPulse = 0;
    pickNewTarget();
    state.entities.sextant = sextant;
  }

  // Geometry helpers relative to current instrument frame
  function getArmGeometry(frame) {
    // Map sextant 0° (pointing down-left) to 90° (pointing down-right)
    // Standard brass sextant arc centered straight down (Math.PI / 2)
    const rad = Math.PI / 2 + ((sextant.angle - 45) * Math.PI) / 180;
    const tipX = frame.pivotX + Math.cos(rad) * frame.arcRadius;
    const tipY = frame.pivotY + Math.sin(rad) * frame.arcRadius;
    return { rad, tipX, tipY };
  }

  function getBallastGeometry(frame) {
    const lineLen = sextant.expanded ? 112 : 68;
    const barLeft = frame.x + 26;
    const barRight = frame.x + frame.w - 26;
    const barY = frame.y + frame.h - (sextant.expanded ? 62 : 44);
    const knobX = barLeft + (sextant.ballastTrim / 100) * (barRight - barLeft);

    const bobX = frame.pivotX + Math.sin(sextant.plumbAngle) * lineLen;
    const bobY = frame.pivotY + Math.cos(sextant.plumbAngle) * lineLen;
    return { barLeft, barRight, barY, knobX, bobX, bobY, lineLen };
  }

  function getButtonRects(frame) {
    const btnH = sextant.expanded ? 28 : 22;
    const expandW = sextant.expanded ? 86 : 62;
    const lockW = sextant.expanded ? 124 : 90;
    return {
      expand: {
        x: frame.x + frame.w - expandW - 10,
        y: frame.y + 8,
        w: expandW,
        h: btnH - 2,
      },
      lock: {
        x: frame.x + frame.w - lockW - 12,
        y: frame.y + frame.h - btnH - 8,
        w: lockW,
        h: btnH,
      },
      vernier: {
        x: frame.x + 12,
        y: frame.y + frame.h - btnH - 8,
        w: sextant.expanded ? 148 : 112,
        h: btnH,
      },
    };
  }

  function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function hitTestPanel(px, py) {
    const frame = getFrame();
    return pointInRect(px, py, frame);
  }

  function hitTestPart(px, py) {
    const frame = getFrame();
    if (!pointInRect(px, py, frame)) {
      return null;
    }
    const btns = getButtonRects(frame);
    if (pointInRect(px, py, btns.expand)) return "btn-expand";
    if (pointInRect(px, py, btns.lock)) return "btn-lock";
    if (pointInRect(px, py, btns.vernier)) return "vernier";

    const bal = getBallastGeometry(frame);
    if (Math.hypot(px - bal.knobX, py - bal.barY) <= 18 ||
        (py >= bal.barY - 12 && py <= bal.barY + 12 && px >= bal.barLeft - 8 && px <= bal.barRight + 8)) {
      return "ballast";
    }

    const arm = getArmGeometry(frame);
    if (Math.hypot(px - arm.tipX, py - arm.tipY) <= 22) {
      return "arm";
    }

    // Clicking anywhere near the graduated arc drags the index arm intuitively
    const dPivot = Math.hypot(px - frame.pivotX, py - frame.pivotY);
    if (dPivot >= frame.arcRadius * 0.45 && dPivot <= frame.arcRadius + 18 && py >= frame.pivotY - 10) {
      return "arm";
    }

    return "panel";
  }

  function updateArmFromPointer(px, py) {
    const frame = getFrame();
    const rawRad = Math.atan2(py - frame.pivotY, px - frame.pivotX);
    const deg = 45 + ((rawRad - Math.PI / 2) * 180) / Math.PI;
    const next = clamp(Math.round(deg * 10) / 10, 0, 90);
    if (Math.abs(next - sextant.angle) >= 0.4 && GS.audio && GS.audio.playMechanicalTick) {
      GS.audio.playMechanicalTick();
    }
    sextant.angle = next;
  }

  function updateBallastFromPointer(px) {
    const frame = getFrame();
    const bal = getBallastGeometry(frame);
    const pct = ((px - bal.barLeft) / (bal.barRight - bal.barLeft)) * 100;
    const next = clamp(Math.round(pct * 10) / 10, 0, 100);
    if (Math.abs(next - sextant.ballastTrim) >= 1.2 && GS.audio && GS.audio.playBallastCreak) {
      GS.audio.playBallastCreak();
    }
    sextant.ballastTrim = next;
  }

  function attemptLockBearing() {
    if (sextant.isAligned) {
      const bonus = Math.round(120 + state.level * 50 + sextant.alignmentPct * 80);
      state.score += bonus;
      sextant.bearingsLocked += 1;
      sextant.lockPulse = 1.0;

      if (GS.menu && GS.menu.updateLevelUI) {
        GS.menu.updateLevelUI();
      }
      if (GS.audio) {
        GS.audio.playTestChime();
      }

      showFeedback(`BEARING LOCKED +${bonus}`, "#ffe28a", 2.0);
      pickNewTarget();
      if (GS.gravity && GS.gravity.recordAction) {
        GS.gravity.recordAction("sextant-lock");
      }
    } else {
      const angleDiff = sextant.targetAngle - sextant.angle;
      const tiltErr = sextant.horizonTilt;
      let hint = "ALIGN BEARING";
      if (Math.abs(tiltErr) > getTuning().ballastTol * 0.45) {
        hint = tiltErr > 0 ? "TRIM BALLAST ◀ (Z)" : "TRIM BALLAST ▶ (X)";
      } else if (Math.abs(angleDiff) > getTuning().angleTol) {
        hint = angleDiff > 0 ? "SWEEP ARM RIGHT (R)" : "SWEEP ARM LEFT (Q)";
      }
      showFeedback(hint, "#f0a06e", 1.5);
      if (GS.audio) {
        GS.audio.playHover();
      }
    }
  }

  function toggleExpanded() {
    sextant.expanded = !sextant.expanded;
    sextant.draggingPart = null;
    if (GS.audio) {
      GS.audio.playClick();
    }
  }

  function isPointerCaptured() {
    if (state.mode !== "playing") {
      return false;
    }
    return sextant.draggingPart !== null || sextant.pointerInsidePanel || sextant.expanded;
  }

  function bindEvents() {
    const canvas = GS.canvas || document.getElementById("game-canvas");
    if (!canvas) {
      return;
    }

    canvas.addEventListener("pointermove", (event) => {
      if (state.mode !== "playing" || !GS.toLogicalCoords) {
        sextant.pointerInsidePanel = false;
        return;
      }
      const pos = GS.toLogicalCoords(event.clientX, event.clientY);
      sextant.pointerInsidePanel = hitTestPanel(pos.x, pos.y);
      sextant.hoverPart = hitTestPart(pos.x, pos.y);

      if (sextant.draggingPart === "arm") {
        updateArmFromPointer(pos.x, pos.y);
      } else if (sextant.draggingPart === "ballast") {
        updateBallastFromPointer(pos.x);
      } else if (sextant.draggingPart === "vernier") {
        const dx = pos.x - sextant.lastVernierX;
        sextant.lastVernierX = pos.x;
        sextant.angle = clamp(Math.round((sextant.angle + dx * 0.12) * 10) / 10, 0, 90);
      }
    });

    canvas.addEventListener("pointerdown", (event) => {
      if (state.mode !== "playing" || !GS.toLogicalCoords) {
        return;
      }
      const pos = GS.toLogicalCoords(event.clientX, event.clientY);
      const part = hitTestPart(pos.x, pos.y);
      if (!part) {
        if (sextant.expanded) {
          sextant.expanded = false;
        }
        return;
      }

      if (part === "btn-expand") {
        toggleExpanded();
      } else if (part === "btn-lock") {
        attemptLockBearing();
      } else if (part === "arm") {
        sextant.draggingPart = "arm";
        updateArmFromPointer(pos.x, pos.y);
      } else if (part === "ballast") {
        sextant.draggingPart = "ballast";
        updateBallastFromPointer(pos.x);
      } else if (part === "vernier") {
        sextant.draggingPart = "vernier";
        sextant.lastVernierX = pos.x;
      } else {
        sextant.draggingPart = "panel";
      }
    });

    window.addEventListener("pointerup", () => {
      sextant.draggingPart = null;
    });

    // Scroll wheel smoothly rotates index arm (Shift = ballast trim, Alt = ultra-fine)
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (state.mode !== "playing") {
          return;
        }
        event.preventDefault();
        const dir = event.deltaY < 0 ? 1 : -1;
        if (event.shiftKey) {
          sextant.ballastTrim = clamp(sextant.ballastTrim + dir * 2.5, 0, 100);
        } else {
          const step = event.altKey ? 0.2 : 1.2;
          sextant.angle = clamp(
            Math.round((sextant.angle + dir * step) * 10) / 10,
            0,
            90
          );
        }
      },
      { passive: false }
    );

    window.addEventListener("keydown", (event) => {
      if (state.mode !== "playing" || event.repeat) {
        return;
      }
      if (event.code === "KeyE") {
        toggleExpanded();
      } else if (event.code === "KeyF") {
        attemptLockBearing();
      }
    });
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    const keys = state.input.keys;
    const tuning = getTuning();
    const t = state.time.elapsed;

    // Keyboard rotation & fine adjustment controls
    const fineScale = keys.AltLeft || keys.AltRight ? 0.25 : 1;
    const armRate = 32 * fineScale;
    const ballastRate = 42 * fineScale;

    if (keys.KeyQ) {
      sextant.angle = clamp(sextant.angle - armRate * dt, 0, 90);
      if (GS.audio && GS.audio.playMechanicalTick) GS.audio.playMechanicalTick();
    }
    if (keys.KeyR) {
      sextant.angle = clamp(sextant.angle + armRate * dt, 0, 90);
      if (GS.audio && GS.audio.playMechanicalTick) GS.audio.playMechanicalTick();
    }
    if (keys.Comma) {
      sextant.angle = clamp(sextant.angle - 6 * dt, 0, 90);
      if (GS.audio && GS.audio.playMechanicalTick) GS.audio.playMechanicalTick();
    }
    if (keys.Period) {
      sextant.angle = clamp(sextant.angle + 6 * dt, 0, 90);
      if (GS.audio && GS.audio.playMechanicalTick) GS.audio.playMechanicalTick();
    }
    if (keys.KeyZ || keys.BracketLeft) {
      sextant.ballastTrim = clamp(sextant.ballastTrim - ballastRate * dt, 0, 100);
      if (GS.audio && GS.audio.playBallastCreak) GS.audio.playBallastCreak();
    }
    if (keys.KeyX || keys.BracketRight) {
      sextant.ballastTrim = clamp(sextant.ballastTrim + ballastRate * dt, 0, 100);
      if (GS.audio && GS.audio.playBallastCreak) GS.audio.playBallastCreak();
    }

    // Dynamic ocean current + shifting deck cannon ballast affecting the plumb-bob
    const deckShift = GS.ballast && GS.ballast.getDeckTiltBias
      ? GS.ballast.getDeckTiltBias() * 4.5
      : 0;
    const swayWave =
      Math.sin(t * tuning.currentSpeed) * tuning.currentAmp * 0.45 +
      Math.sin(t * tuning.currentSpeed * 2.1 + 1.4) * tuning.currentAmp * 0.16 +
      deckShift;

    const idealTrim = clamp(sextant.currentBias + swayWave, 8, 92);
    // Effective horizon tilt error in degrees (0 when ballast counterbalances current)
    const targetTiltDeg = (sextant.ballastTrim - idealTrim) * 0.42;
    const targetRad = clamp((targetTiltDeg * Math.PI) / 180, -0.45, 0.45);

    // Damped spring-pendulum physics for authentic underwater ballast counterweight feel
    const stiffness = 18;
    const damping = 5.4;
    const acc = (targetRad - sextant.plumbAngle) * stiffness - sextant.plumbVel * damping;
    sextant.plumbVel += acc * dt;
    sextant.plumbAngle += sextant.plumbVel * dt;
    sextant.horizonTilt = (sextant.plumbAngle * 180) / Math.PI;

    // Alignment evaluation: both index arm angle AND ballast level must converge
    const angleErr = Math.abs(sextant.angle - sextant.targetAngle);
    const tiltErr = Math.abs(sextant.horizonTilt);
    const angleScore = clamp(1 - angleErr / (tuning.angleTol * 4.5), 0, 1);
    const tiltScore = clamp(1 - tiltErr / (tuning.ballastTol * 2.2), 0, 1);

    sextant.alignmentPct = angleScore * 0.62 + tiltScore * 0.38;
    sextant.isAligned =
      angleErr <= tuning.angleTol && tiltErr <= tuning.ballastTol * 0.48;

    // Fade timers
    if (sextant.feedbackTimer > 0) {
      sextant.feedbackTimer = Math.max(0, sextant.feedbackTimer - dt);
    }
    if (sextant.lockPulse > 0) {
      sextant.lockPulse = Math.max(0, sextant.lockPulse - dt * 1.4);
    }
  }

  // Draws subtle world-space celestial target beam & diver sighting ray so ocean feels connected
  function drawWorldSightingRays(ctx) {
    const p = GS.player ? GS.player.state : null;
    if (!p) {
      return;
    }

    const t = state.time.elapsed;
    const targetRad = -Math.PI / 2 + ((sextant.targetAngle - 45) * Math.PI) / 180;
    const armRad = -Math.PI / 2 + ((sextant.angle - 45) * Math.PI) / 180;
    const rayLen = 420;

    ctx.save();
    // Celestial target beacon line descending from sunlit ocean surface
    const tx = p.x + Math.cos(targetRad) * rayLen;
    const ty = p.y + Math.sin(targetRad) * rayLen;
    const targetGrad = ctx.createLinearGradient(p.x, p.y, tx, ty);
    targetGrad.addColorStop(0, "rgba(255, 224, 128, 0.28)");
    targetGrad.addColorStop(1, "rgba(255, 224, 128, 0.04)");
    ctx.strokeStyle = targetGrad;
    ctx.lineWidth = sextant.isAligned ? 3 : 1.6;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 8);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shimmering target star marker on target ray
    const starDist = 230;
    const sx = p.x + Math.cos(targetRad) * starDist;
    const sy = Math.max(54, p.y + Math.sin(targetRad) * starDist);
    const pulse = 0.72 + Math.sin(t * 3.5) * 0.28;
    ctx.fillStyle = sextant.isAligned
      ? `rgba(255, 236, 150, ${pulse})`
      : `rgba(127, 224, 234, ${pulse * 0.85})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sextant.isAligned ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Diver's live sextant arm projection ray
    const ax = p.x + Math.cos(armRad) * 280;
    const ay = p.y + Math.sin(armRad) * 280;
    ctx.strokeStyle = sextant.isAligned
      ? "rgba(255, 230, 130, 0.78)"
      : "rgba(127, 224, 234, 0.32)";
    ctx.lineWidth = sextant.isAligned ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 8);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    // Expanding golden lock wave upon successful calibration
    if (sextant.lockPulse > 0) {
      const r = (1 - sextant.lockPulse) * 220 + 20;
      ctx.strokeStyle = `rgba(255, 226, 128, ${sextant.lockPulse * 0.85})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawInstrument(ctx) {
    const frame = getFrame();
    const arm = getArmGeometry(frame);
    const bal = getBallastGeometry(frame);
    const btns = getButtonRects(frame);
    const isExp = sextant.expanded;

    ctx.save();

    // Subtle darkened backdrop when expanded for focus
    if (isExp) {
      ctx.fillStyle = "rgba(2, 10, 18, 0.45)";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    // Glassmorphic brass instrument bezel
    ctx.fillStyle = "rgba(4, 20, 34, 0.86)";
    ctx.strokeStyle = sextant.isAligned
      ? "rgba(255, 226, 132, 0.85)"
      : "rgba(224, 190, 102, 0.48)";
    ctx.lineWidth = sextant.isAligned ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.w, frame.h, 14);
    ctx.fill();
    ctx.stroke();

    // Header bar & live readout
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f2d682";
    ctx.font = `700 ${isExp ? 14 : 11}px "Palatino Linotype", Georgia, serif`;
    ctx.fillText("RIGGER-BALLAST SEXTANT", frame.x + 12, frame.y + (isExp ? 22 : 18));

    // Expand/Dock toggle button
    ctx.fillStyle =
      sextant.hoverPart === "btn-expand"
        ? "rgba(24, 72, 100, 0.92)"
        : "rgba(10, 38, 58, 0.85)";
    ctx.strokeStyle = "rgba(224, 190, 102, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(btns.expand.x, btns.expand.y, btns.expand.w, btns.expand.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d9eef4";
    ctx.font = `600 ${isExp ? 11 : 9.5}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      isExp ? "DOCK (E)" : "ZOOM (E)",
      btns.expand.x + btns.expand.w / 2,
      btns.expand.y + btns.expand.h / 2 + 0.5
    );

    // Compact readout row: Angle / Target / Tilt / Locked
    const readY = frame.y + (isExp ? 52 : 38);
    ctx.font = `600 ${isExp ? 12 : 10}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#8cdde8";
    ctx.fillText(`ANG ${sextant.angle.toFixed(1)}°`, frame.x + 12, readY);
    ctx.fillStyle = "#f2d682";
    ctx.fillText(`TGT ${sextant.targetAngle.toFixed(1)}°`, frame.x + (isExp ? 108 : 80), readY);
    const tiltAbs = Math.abs(sextant.horizonTilt);
    ctx.fillStyle =
      tiltAbs <= getTuning().ballastTol * 0.48 ? "#6ee7a8" : "#f0a06e";
    ctx.fillText(`TILT ${sextant.horizonTilt >= 0 ? "+" : ""}${sextant.horizonTilt.toFixed(1)}°`, frame.x + (isExp ? 206 : 152), readY);
    ctx.textAlign = "right";
    ctx.fillStyle = "#a6c6d4";
    ctx.fillText(`★ ${sextant.bearingsLocked}`, frame.x + frame.w - 12, readY);

    // === Brass Graduated Sextant Arc (0° to 90°) ===
    const startRad = Math.PI / 2 - Math.PI / 4; // 0°
    const endRad = Math.PI / 2 + Math.PI / 4;   // 90°
    const r = frame.arcRadius;

    // Horizon datum bar (tilts visibly with ballast imbalance!)
    ctx.save();
    ctx.translate(frame.pivotX, frame.pivotY);
    ctx.rotate(sextant.plumbAngle);
    ctx.strokeStyle =
      tiltAbs <= getTuning().ballastTol * 0.48
        ? "rgba(110, 231, 168, 0.52)"
        : "rgba(127, 224, 234, 0.28)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, 0);
    ctx.lineTo(r * 0.85, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Target bearing indicator marker on outer arc
    const tgtRad = Math.PI / 2 + ((sextant.targetAngle - 45) * Math.PI) / 180;
    const tx = frame.pivotX + Math.cos(tgtRad) * (r + 1);
    const ty = frame.pivotY + Math.sin(tgtRad) * (r + 1);
    ctx.fillStyle = sextant.isAligned ? "#ffe28a" : "#5be2f0";
    ctx.beginPath();
    ctx.arc(tx, ty, isExp ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();

    // Sextant frame side arms
    ctx.strokeStyle = "#b88e34";
    ctx.lineWidth = isExp ? 6 : 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(frame.pivotX, frame.pivotY);
    ctx.lineTo(frame.pivotX + Math.cos(startRad) * r, frame.pivotY + Math.sin(startRad) * r);
    ctx.moveTo(frame.pivotX, frame.pivotY);
    ctx.lineTo(frame.pivotX + Math.cos(endRad) * r, frame.pivotY + Math.sin(endRad) * r);
    ctx.stroke();

    // Main brass graduated arc
    ctx.strokeStyle = "#e0be66";
    ctx.lineWidth = isExp ? 10 : 7;
    ctx.beginPath();
    ctx.arc(frame.pivotX, frame.pivotY, r, startRad, endRad);
    ctx.stroke();

    ctx.strokeStyle = "#2b1d0b";
    ctx.lineWidth = 1.2;
    for (let deg = 0; deg <= 90; deg += 5) {
      const a = Math.PI / 2 + ((deg - 45) * Math.PI) / 180;
      const major = deg % 15 === 0;
      const inner = r - (major ? (isExp ? 10 : 7) : isExp ? 5 : 4);
      const outer = r + (major ? 4 : 2);
      ctx.beginPath();
      ctx.moveTo(frame.pivotX + Math.cos(a) * inner, frame.pivotY + Math.sin(a) * inner);
      ctx.lineTo(frame.pivotX + Math.cos(a) * outer, frame.pivotY + Math.sin(a) * outer);
      ctx.stroke();

      if (deg % 30 === 0) {
        ctx.fillStyle = "#f2d682";
        ctx.font = `600 ${isExp ? 10.5 : 8.5}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(
          `${deg}°`,
          frame.pivotX + Math.cos(a) * (r + (isExp ? 18 : 13)),
          frame.pivotY + Math.sin(a) * (r + (isExp ? 18 : 13))
        );
      }
    }

    // === Hanging Rigger-Ballast Plumb-Bob & Pulley Line ===
    ctx.strokeStyle = "rgba(182, 206, 214, 0.72)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(frame.pivotX, frame.pivotY);
    ctx.lineTo(bal.bobX, bal.bobY);
    ctx.stroke();

    // Brass plumb-bob counterweight
    ctx.save();
    ctx.translate(bal.bobX, bal.bobY);
    ctx.rotate(-sextant.plumbAngle);
    ctx.fillStyle =
      tiltAbs <= getTuning().ballastTol * 0.48 ? "#6ee7a8" : "#d9a248";
    ctx.strokeStyle = "#2b1c0a";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(isExp ? 10 : 7, -2);
    ctx.lineTo(0, -10);
    ctx.lineTo(isExp ? -10 : -7, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // === Rotatable Brass Index Arm ===
    ctx.strokeStyle =
      sextant.draggingPart === "arm" || sextant.hoverPart === "arm"
        ? "#fff1b8"
        : "#f2cf70";
    ctx.lineWidth = isExp ? 5.5 : 4;
    ctx.beginPath();
    ctx.moveTo(frame.pivotX, frame.pivotY);
    ctx.lineTo(arm.tipX, arm.tipY);
    ctx.stroke();

    // Drag handle ring on tip of index arm
    ctx.fillStyle =
      sextant.draggingPart === "arm" ? "#ffe99e" : "#183e54";
    ctx.strokeStyle = "#fae298";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(arm.tipX, arm.tipY, isExp ? 10 : 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center pivot mirror hub
    ctx.fillStyle = "#0a2a3f";
    ctx.strokeStyle = "#f2d682";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(frame.pivotX, frame.pivotY, isExp ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // === Rigger Ballast Trim Track (Pulley Slider) ===
    ctx.strokeStyle = "rgba(127, 224, 234, 0.28)";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bal.barLeft, bal.barY);
    ctx.lineTo(bal.barRight, bal.barY);
    ctx.stroke();

    // Plumb target notch at center
    const midX = (bal.barLeft + bal.barRight) / 2;
    ctx.strokeStyle = "rgba(110, 231, 168, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(midX, bal.barY - 6);
    ctx.lineTo(midX, bal.barY + 6);
    ctx.stroke();

    // Draggable ballast pulley knob
    ctx.fillStyle =
      sextant.draggingPart === "ballast" || sextant.hoverPart === "ballast"
        ? "#ffe69c"
        : "#d9b252";
    ctx.strokeStyle = "#0b1f2e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bal.knobX, bal.barY, isExp ? 9 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#98bac9";
    ctx.font = `600 ${isExp ? 10 : 8.5}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      `BALLAST ${Math.round(sextant.ballastTrim)}%  [Z / X]`,
      midX,
      bal.barY - (isExp ? 15 : 12)
    );

    // === Vernier Fine-Tune Wheel Control ===
    ctx.fillStyle =
      sextant.draggingPart === "vernier" || sextant.hoverPart === "vernier"
        ? "rgba(24, 72, 96, 0.92)"
        : "rgba(8, 30, 46, 0.85)";
    ctx.strokeStyle = "rgba(127, 224, 234, 0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(btns.vernier.x, btns.vernier.y, btns.vernier.w, btns.vernier.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#b8dce6";
    ctx.font = `600 ${isExp ? 10 : 8.5}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      "FINE DRAG [ , / . ]",
      btns.vernier.x + btns.vernier.w / 2,
      btns.vernier.y + btns.vernier.h / 2 + 0.5
    );

    // === Alignment Lock Button ===
    ctx.fillStyle = sextant.isAligned
      ? "rgba(224, 186, 76, 0.96)"
      : sextant.hoverPart === "btn-lock"
      ? "rgba(24, 68, 92, 0.95)"
      : "rgba(10, 38, 56, 0.88)";
    ctx.strokeStyle = sextant.isAligned
      ? "#fff2b6"
      : "rgba(224, 190, 102, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(btns.lock.x, btns.lock.y, btns.lock.w, btns.lock.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sextant.isAligned ? "#091b28" : "#e8f3f7";
    ctx.font = `700 ${isExp ? 11 : 9}px system-ui, sans-serif`;
    ctx.fillText(
      sextant.isAligned ? "LOCK (F) ✓" : "LOCK (F)",
      btns.lock.x + btns.lock.w / 2,
      btns.lock.y + btns.lock.h / 2 + 0.5
    );

    // === Alignment Progress Meter along bottom edge of bezel ===
    const barW = frame.w - 24;
    const barY = frame.y + frame.h - 4;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(frame.x + 12, barY - 2, barW, 3);
    ctx.fillStyle = sextant.isAligned ? "#ffe28a" : "#5be2f0";
    ctx.fillRect(frame.x + 12, barY - 2, barW * sextant.alignmentPct, 3);

    // Transient feedback banner above instrument
    if (sextant.feedbackTimer > 0 && sextant.feedbackText) {
      const alpha = Math.min(1, sextant.feedbackTimer * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      ctx.font = `700 ${isExp ? 14 : 11.5}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(2, 12, 22, 0.78)";
      ctx.beginPath();
      ctx.roundRect(frame.x + frame.w / 2 - 96, frame.y - 28, 192, 22, 999);
      ctx.fill();
      ctx.fillStyle = sextant.feedbackColor;
      ctx.fillText(sextant.feedbackText, frame.x + frame.w / 2, frame.y - 16.5);
      ctx.restore();
    }

    ctx.restore();
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }
    drawWorldSightingRays(ctx);
    drawInstrument(ctx);
  }

  function init() {
    reset();
    bindEvents();
  }

  GS.sextant = {
    state: sextant,
    init,
    reset,
    update,
    render,
    toggleExpanded,
    attemptLockBearing,
    isPointerCaptured,
  };
})(window);
