(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const LANE_HALF_WIDTH = 34;
  const GATE_RADIUS = 34;
  const ACTIVATION_DURATION = 1.45; // seconds for cascading light wave
  const BEST_SCORE_KEY = "galleon_sextant_best_v1";

  function loadBestScore() {
    try {
      const saved = Number(global.localStorage.getItem(BEST_SCORE_KEY));
      if (Number.isFinite(saved) && saved > state.bestScore) {
        state.bestScore = saved;
      }
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function saveBestScore() {
    try {
      global.localStorage.setItem(BEST_SCORE_KEY, String(state.bestScore));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function computeCompletionSummary(passageBonus, hullBonus, isNewBest) {
    const hull = GS.shoals && GS.shoals.state ? GS.shoals.state.hull : 3;
    const maxHull = GS.shoals && GS.shoals.state ? GS.shoals.state.maxHull : 3;
    const elapsedSec = GS.hud && GS.hud.getElapsedSeconds ? GS.hud.getElapsedSeconds() : 0;
    const formattedTime = GS.hud && GS.hud.formatTime ? GS.hud.formatTime(elapsedSec) : "00:00";
    const bearingsLocked = GS.sextant && GS.sextant.state ? GS.sextant.state.bearingsLocked : 0;
    const mirrorTotal = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.length : 1;
    const mirrorLocked = GS.mirrors && GS.mirrors.state
      ? GS.mirrors.state.receivers.filter((r) => r.locked).length
      : mirrorTotal;
    const tutProg = GS.tutorial && GS.tutorial.isActive() && GS.tutorial.getProgress
      ? GS.tutorial.getProgress()
      : null;

    // 1–3 Star performance rating
    let stars = 1;
    if (hull >= maxHull && elapsedSec <= 95) {
      stars = 3;
    } else if (hull >= 2 || elapsedSec <= 120) {
      stars = 2;
    }
    if (tutProg && tutProg.done === tutProg.total && hull >= 2) {
      stars = 3;
    }

    return {
      stars,
      passageBonus,
      hullBonus,
      hull,
      maxHull,
      elapsedSec,
      formattedTime,
      bearingsLocked,
      mirrorLocked,
      mirrorTotal,
      tutProg,
      totalScore: state.score,
      bestScore: state.bestScore,
      isNewBest,
    };
  }

  // Curved safe navigation corridors (keep clear of top HUD & bottom-right sextant)
  const LEVEL_LANES = Object.freeze({
    1: [
      { x: 156, y: 248 },
      { x: 340, y: 214 },
      { x: 560, y: 286 },
      { x: 760, y: 232 },
      { x: 960, y: 240 },
      { x: 1120, y: 186 },
    ],
    2: [
      { x: 148, y: 292 },
      { x: 332, y: 176 },
      { x: 536, y: 256 },
      { x: 730, y: 318 },
      { x: 938, y: 218 },
      { x: 1126, y: 178 },
    ],
    3: [
      { x: 142, y: 284 },
      { x: 318, y: 152 },
      { x: 530, y: 196 },
      { x: 742, y: 274 },
      { x: 944, y: 152 },
      { x: 1134, y: 184 },
    ],
    4: [
      { x: 140, y: 304 },
      { x: 316, y: 184 },
      { x: 508, y: 292 },
      { x: 706, y: 194 },
      { x: 924, y: 298 },
      { x: 1132, y: 196 },
    ],
  });

  const laneState = {
    waypoints: [],
    samples: [],        // densely sampled smooth polyline along lane
    totalLength: 0,
    active: false,      // ONLY true once GS.mirrors.state.allLit === true
    activationProgress: 0, // [0..1] cascading glow wave
    playerInLane: false,
    gateReached: false,
    sparkles: [],
    sparkleAccum: 0,
  };

  function sampleCatmullRom(pts, stepsPerSeg) {
    const samples = [];
    const n = pts.length;
    if (n < 2) return samples;

    for (let i = 0; i < n - 1; i += 1) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];

      for (let s = 0; s < stepsPerSeg; s += 1) {
        const t = s / stepsPerSeg;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const y =
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
        samples.push({ x, y, dist: 0 });
      }
    }
    samples.push({ x: pts[n - 1].x, y: pts[n - 1].y, dist: 0 });

    let total = 0;
    for (let i = 1; i < samples.length; i += 1) {
      total += Math.hypot(
        samples[i].x - samples[i - 1].x,
        samples[i].y - samples[i - 1].y
      );
      samples[i].dist = total;
    }
    return { samples, totalLength: total };
  }

  function reset() {
    const rawPts = LEVEL_LANES[state.level] || LEVEL_LANES[1];
    laneState.waypoints = rawPts.map((p) => ({ x: p.x, y: p.y }));
    const sampled = sampleCatmullRom(laneState.waypoints, 18);
    laneState.samples = sampled.samples;
    laneState.totalLength = sampled.totalLength;
    laneState.active = false;
    laneState.activationProgress = 0;
    laneState.playerInLane = false;
    laneState.gateReached = false;
    laneState.sparkles = [];
    laneState.sparkleAccum = 0;

    state.entities.sealanes = laneState;
    hidePassageBanner();
  }

  function getDistanceToLane(px, py) {
    let best = Infinity;
    for (let i = 0; i < laneState.samples.length; i += 1) {
      const s = laneState.samples[i];
      const d = Math.hypot(px - s.x, py - s.y);
      if (d < best) best = d;
    }
    return best;
  }

  function isPlayerInSafeLane() {
    return laneState.active && laneState.activationProgress > 0.25 && laneState.playerInLane;
  }

  function getPointAtProgress(frac) {
    const targetDist = Math.max(0, Math.min(1, frac)) * laneState.totalLength;
    const samples = laneState.samples;
    if (samples.length < 2) return samples[0] || { x: 0, y: 0, angle: 0 };

    for (let i = 1; i < samples.length; i += 1) {
      if (samples[i].dist >= targetDist) {
        const prev = samples[i - 1];
        const curr = samples[i];
        const span = Math.max(0.0001, curr.dist - prev.dist);
        const u = (targetDist - prev.dist) / span;
        return {
          x: prev.x + (curr.x - prev.x) * u,
          y: prev.y + (curr.y - prev.y) * u,
          angle: Math.atan2(curr.y - prev.y, curr.x - prev.x),
        };
      }
    }
    const last = samples[samples.length - 1];
    const prev = samples[samples.length - 2];
    return {
      x: last.x,
      y: last.y,
      angle: Math.atan2(last.y - prev.y, last.x - prev.x),
    };
  }

  function showPassageBanner(summary) {
    const banner = document.getElementById("passage-banner");
    if (!banner) return;
    const kickerEl = document.getElementById("passage-kicker");
    const titleEl = document.getElementById("passage-title");
    const subEl = document.getElementById("passage-subtitle");
    const starsEl = document.getElementById("passage-stars");
    const summaryEl = document.getElementById("passage-summary");
    const nextBtn = document.getElementById("btn-next-level");
    const lvl = GS.getSelectedLevel();
    const hasNext = state.level < CONFIG.levels.length;

    if (kickerEl) {
      kickerEl.textContent =
        state.level === 1 ? "Training Chamber Complete" : "Safe Sea Lane Navigated";
    }
    if (titleEl) {
      titleEl.textContent = hasNext
        ? `Level ${lvl.id} Cleared!`
        : `Abyssal Voyage Complete!`;
    }
    if (subEl) {
      subEl.textContent = `${lvl.name} (${lvl.depth}) mastered.`;
    }
    if (starsEl && summary) {
      const starNodes = starsEl.querySelectorAll(".star");
      starNodes.forEach((node, idx) => {
        node.classList.toggle("is-earned", idx < summary.stars);
      });
    }
    if (summaryEl && summary) {
      const newBadge = summary.isNewBest
        ? '<span class="best-badge">New Best</span>'
        : "";
      const tutRow = summary.tutProg
        ? `<div class="summary-row"><span>${state.level === 1 ? "Training Objectives" : "Passage Objectives"}</span><strong>${summary.tutProg.done}/${summary.tutProg.total}</strong></div>`
        : "";
      summaryEl.innerHTML = `
        <div class="summary-row"><span>Clear Time</span><strong>${summary.formattedTime}</strong></div>
        <div class="summary-row"><span>Mirrors Aligned</span><strong>${summary.mirrorLocked}/${summary.mirrorTotal}</strong></div>
        <div class="summary-row"><span>Sextant Bearings</span><strong>${summary.bearingsLocked}</strong></div>
        ${tutRow}
        <div class="summary-row"><span>Safe Passage Bonus</span><strong>+${summary.passageBonus}</strong></div>
        <div class="summary-row"><span>Hull Integrity (${summary.hull}/${summary.maxHull})</span><strong>+${summary.hullBonus}</strong></div>
        <div class="summary-row is-total"><span>Total Score${newBadge}</span><strong>${summary.totalScore}</strong></div>
        <div class="summary-row"><span>Best Score</span><strong>${summary.bestScore}</strong></div>
      `;
    }
    if (nextBtn) {
      nextBtn.hidden = !hasNext;
    }
    banner.hidden = false;
  }

  function hidePassageBanner() {
    const banner = document.getElementById("passage-banner");
    if (banner) {
      banner.hidden = true;
    }
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    // Strict activation gate: Safe sea lanes activate ONLY when ALL horizon mirrors align!
    const mirrorsAligned = Boolean(GS.mirrors && GS.mirrors.state && GS.mirrors.state.allLit);
    if (mirrorsAligned && !laneState.active) {
      laneState.active = true;
      laneState.activationProgress = 0;
    }

    if (laneState.active && laneState.activationProgress < 1) {
      laneState.activationProgress = Math.min(
        1,
        laneState.activationProgress + dt / ACTIVATION_DURATION
      );
    }

    // Check diver presence inside the lit safe corridor & exit gate
    const p = GS.player ? GS.player.state : null;
    if (p && laneState.active && laneState.activationProgress > 0.25) {
      laneState.playerInLane =
        getDistanceToLane(p.x, p.y) <= LANE_HALF_WIDTH + p.radius * 0.45;

      const gate = laneState.waypoints[laneState.waypoints.length - 1];
      if (
        gate &&
        !laneState.gateReached &&
        laneState.activationProgress >= 0.95 &&
        Math.hypot(p.x - gate.x, p.y - gate.y) <= GATE_RADIUS + p.radius
      ) {
        laneState.gateReached = true;
        // Mark tutorial gate step done immediately before computing summary
        if (GS.tutorial && GS.tutorial.state) {
          GS.tutorial.state.reachedGate = true;
          if (GS.tutorial.syncDOM) GS.tutorial.syncDOM();
        }

        const passageBonus = 500 + state.level * 100;
        const intactHull = GS.shoals && GS.shoals.state ? GS.shoals.state.hull : 3;
        const hullBonus = intactHull * 150;
        const prevBest = state.bestScore;

        state.score += passageBonus + hullBonus;
        const isNewBest = state.score > prevBest;
        if (isNewBest) {
          state.bestScore = state.score;
          saveBestScore();
        }
        if (GS.menu && GS.menu.updateLevelUI) {
          GS.menu.updateLevelUI();
        }
        if (GS.audio) {
          GS.audio.playStartGame();
        }
        const summary = computeCompletionSummary(passageBonus, hullBonus, isNewBest);
        showPassageBanner(summary);
      }
    } else {
      laneState.playerInLane = false;
    }

    // Emit gentle golden rising sparkles along the active safe sea lane
    if (laneState.active && laneState.samples.length > 0) {
      laneState.sparkleAccum += dt * (12 * laneState.activationProgress);
      while (laneState.sparkleAccum >= 1) {
        laneState.sparkleAccum -= 1;
        const pt = getPointAtProgress(Math.random() * laneState.activationProgress);
        laneState.sparkles.push({
          x: pt.x + (Math.random() - 0.5) * LANE_HALF_WIDTH * 1.4,
          y: pt.y + (Math.random() - 0.5) * LANE_HALF_WIDTH * 1.1,
          r: 1.2 + Math.random() * 2.6,
          vy: -14 - Math.random() * 20,
          life: 0.7 + Math.random() * 0.65,
          maxLife: 1.35,
          gold: Math.random() > 0.4,
        });
      }
    }

    for (let i = laneState.sparkles.length - 1; i >= 0; i -= 1) {
      const sp = laneState.sparkles[i];
      sp.life -= dt;
      sp.y += sp.vy * dt;
      if (sp.life <= 0) {
        laneState.sparkles.splice(i, 1);
      }
    }
  }

  function strokeSampledPath(ctx, maxDist) {
    const samples = laneState.samples;
    if (samples.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i += 1) {
      if (samples[i].dist > maxDist) {
        break;
      }
      ctx.lineTo(samples[i].x, samples[i].y);
    }
  }

  function drawDormantLane(ctx) {
    ctx.save();
    // Faint dashed nautical chart blueprint showing where the safe lane will appear
    ctx.strokeStyle = "rgba(120, 168, 186, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 12]);
    strokeSampledPath(ctx, laneState.totalLength);
    ctx.stroke();
    ctx.setLineDash([]);

    // Unlit brass way-buoys along waypoints
    for (let i = 0; i < laneState.waypoints.length; i += 1) {
      const wp = laneState.waypoints[i];
      ctx.fillStyle = "rgba(12, 34, 48, 0.72)";
      ctx.strokeStyle = "rgba(168, 148, 102, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Locked Safe Harbor Gate frame at end of route
    const gate = laneState.waypoints[laneState.waypoints.length - 1];
    if (gate) {
      ctx.strokeStyle = "rgba(218, 152, 92, 0.42)";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(gate.x, gate.y, GATE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = "700 9.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(220, 178, 124, 0.65)";
      ctx.fillText("ROUTE LOCKED", gate.x, gate.y + GATE_RADIUS + 14);
    }

    ctx.restore();
  }

  function drawActiveLane(ctx, t) {
    const activeDist = laneState.totalLength * laneState.activationProgress;
    const pulse = 0.85 + Math.sin(t * 3.8) * 0.15;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Wide translucent glowing safe corridor ribbon
    ctx.strokeStyle = `rgba(56, 212, 198, ${0.14 * pulse})`;
    ctx.lineWidth = LANE_HALF_WIDTH * 2;
    strokeSampledPath(ctx, activeDist);
    ctx.stroke();

    // Inner bright emerald-seafoam glow band
    ctx.strokeStyle = `rgba(110, 238, 210, ${0.26 * pulse})`;
    ctx.lineWidth = LANE_HALF_WIDTH * 0.9;
    strokeSampledPath(ctx, activeDist);
    ctx.stroke();

    // Outer dashed golden safety lane rails
    ctx.strokeStyle = `rgba(255, 226, 128, ${0.52 * pulse})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([14, 14]);
    ctx.lineDashOffset = -t * 36;
    strokeSampledPath(ctx, activeDist);
    ctx.stroke();
    ctx.setLineDash([]);

    // Flowing directional chevrons streaming toward the Safe Harbor Gate
    const chevronCount = 10;
    for (let i = 0; i < chevronCount; i += 1) {
      const frac = ((i / chevronCount) + t * 0.12) % 1;
      if (frac > laneState.activationProgress) continue;
      const pt = getPointAtProgress(frac);
      const fade = Math.sin(frac * Math.PI) * 0.85 + 0.15;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.angle);
      ctx.strokeStyle = `rgba(255, 240, 174, ${0.78 * fade})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-7, -8);
      ctx.lineTo(4, 0);
      ctx.lineTo(-7, 8);
      ctx.stroke();
      ctx.restore();
    }

    // Lit brass way-buoy beacons along waypoints
    for (let i = 0; i < laneState.waypoints.length - 1; i += 1) {
      const wp = laneState.waypoints[i];
      const threshold = i / (laneState.waypoints.length - 1);
      if (laneState.activationProgress < threshold) continue;
      const g = ctx.createRadialGradient(wp.x, wp.y, 1, wp.x, wp.y, 20);
      g.addColorStop(0, "rgba(255, 238, 160, 0.9)");
      g.addColorStop(1, "rgba(110, 231, 188, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff1b8";
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing Safe Harbor Exit Gate Portal
    const gate = laneState.waypoints[laneState.waypoints.length - 1];
    if (gate && laneState.activationProgress >= 0.82) {
      const gateGlow = ctx.createRadialGradient(
        gate.x,
        gate.y,
        6,
        gate.x,
        gate.y,
        GATE_RADIUS + 26
      );
      gateGlow.addColorStop(0, `rgba(255, 240, 160, ${0.65 * pulse})`);
      gateGlow.addColorStop(0.5, `rgba(110, 238, 200, ${0.32 * pulse})`);
      gateGlow.addColorStop(1, "rgba(110, 238, 200, 0)");
      ctx.fillStyle = gateGlow;
      ctx.beginPath();
      ctx.arc(gate.x, gate.y, GATE_RADIUS + 26, 0, Math.PI * 2);
      ctx.fill();

      // Rotating double brass portal ring
      ctx.save();
      ctx.translate(gate.x, gate.y);
      ctx.rotate(t * 0.9);
      ctx.strokeStyle = "#ffe692";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, GATE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = "#8bf7d2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gate.x, gate.y, GATE_RADIUS - 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff2bc";
      ctx.fillText(
        laneState.gateReached ? "CLEARED ✓" : "SAFE PASSAGE",
        gate.x,
        gate.y + GATE_RADIUS + 16
      );
    }

    // Rising golden lane sparkles
    for (let i = 0; i < laneState.sparkles.length; i += 1) {
      const sp = laneState.sparkles[i];
      const a = Math.max(0, sp.life / sp.maxLife);
      ctx.fillStyle = sp.gold
        ? `rgba(255, 232, 138, ${a * 0.85})`
        : `rgba(128, 246, 224, ${a * 0.78})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }
    const t = state.time.elapsed;
    if (laneState.active) {
      drawActiveLane(ctx, t);
    } else {
      drawDormantLane(ctx);
    }
  }

  function init() {
    loadBestScore();
    reset();
  }

  GS.sealanes = {
    state: laneState,
    LEVEL_LANES,
    init,
    reset,
    update,
    render,
    isPlayerInSafeLane,
    getDistanceToLane,
    computeCompletionSummary,
    hidePassageBanner,
  };
})(window);
