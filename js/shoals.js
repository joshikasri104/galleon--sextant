(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const MAX_HULL = 3;
  const INVULN_DURATION = 1.15;

  // Handcrafted moving underwater shoals per level (4 distinct movement patterns)
  // Patterns: "horizontal" | "vertical" | "sine" | "orbit"
  // All spawn origins keep clear of player start (290, 280) and exit gates
  const LEVEL_SHOALS = Object.freeze({
    1: [
      {
        pattern: "horizontal",
        cx: 605, cy: 360, rx: 40, ry: 18,
        ampX: 118, ampY: 8, speed: 0.48, phase: 0.0,
        tint: "#2e6472", accent: "#6be0d6",
      },
    ],
    2: [
      {
        pattern: "horizontal",
        cx: 560, cy: 176, rx: 44, ry: 19,
        ampX: 185, ampY: 12, speed: 0.92, phase: 0.4,
        tint: "#27585e", accent: "#64d8ae",
      },
      {
        pattern: "vertical",
        cx: 720, cy: 268, rx: 36, ry: 22,
        ampX: 8, ampY: 104, speed: 1.08, phase: 2.0,
        tint: "#2d5264", accent: "#e8a868",
      },
      {
        pattern: "sine",
        cx: 560, cy: 332, rx: 42, ry: 18,
        ampX: 218, ampY: 58, speed: 0.84, phase: 0.9,
        tint: "#2b5d69", accent: "#7fe0ea",
      },
    ],
    3: [
      {
        pattern: "horizontal",
        cx: 530, cy: 168, rx: 44, ry: 19,
        ampX: 190, ampY: 12, speed: 1.0, phase: 0.3,
        tint: "#3c4b5c", accent: "#f0b85a",
      },
      {
        pattern: "vertical",
        cx: 785, cy: 255, rx: 36, ry: 22,
        ampX: 8, ampY: 108, speed: 1.15, phase: 1.7,
        tint: "#33475c", accent: "#e88a68",
      },
      {
        pattern: "sine",
        cx: 525, cy: 325, rx: 40, ry: 18,
        ampX: 215, ampY: 62, speed: 0.92, phase: 2.4,
        tint: "#2d4c5c", accent: "#7cd4e0",
      },
      {
        pattern: "orbit",
        cx: 925, cy: 245, rx: 34, ry: 18,
        ampX: 74, ampY: 68, speed: 1.15, phase: 0.0,
        tint: "#394d66", accent: "#f2c872",
      },
    ],
    4: [
      {
        pattern: "horizontal",
        cx: 515, cy: 158, rx: 44, ry: 19,
        ampX: 210, ampY: 12, speed: 1.14, phase: 0.2,
        tint: "#2a3c5c", accent: "#8fa8ff",
      },
      {
        pattern: "vertical",
        cx: 660, cy: 268, rx: 36, ry: 22,
        ampX: 10, ampY: 112, speed: 1.28, phase: 1.1,
        tint: "#323b5e", accent: "#d88ea8",
      },
      {
        pattern: "sine",
        cx: 530, cy: 328, rx: 40, ry: 18,
        ampX: 230, ampY: 68, speed: 1.05, phase: 2.6,
        tint: "#263f59", accent: "#7ae2e8",
      },
      {
        pattern: "orbit",
        cx: 870, cy: 225, rx: 34, ry: 18,
        ampX: 82, ampY: 72, speed: 1.32, phase: 0.7,
        tint: "#2e4164", accent: "#f0c274",
      },
      {
        pattern: "orbit",
        cx: 410, cy: 235, rx: 30, ry: 16,
        ampX: 58, ampY: 58, speed: -1.18, phase: 3.1,
        tint: "#2b4a62", accent: "#7fe0ea",
      },
    ],
  });

  const shoalSystem = {
    shoals: [],
    hull: MAX_HULL,
    maxHull: MAX_HULL,
    invulnTimer: 0,
    gameOver: false,
    loseReason: "",
    patternPhase: 1,
    ripples: [],
    collisionCount: 0,
  };

  function createShoalInstance(def, idx) {
    // Give each shoal a tiny school of silver darting fish orbiting its ridge
    const fish = Array.from({ length: 5 }, (_, f) => ({
      offsetX: (f - 2) * 14,
      offsetY: -def.ry - 6 - (f % 2) * 8,
      phase: f * 1.3 + idx * 0.9,
      scale: 0.36 + (f % 3) * 0.08,
    }));

    return {
      id: idx + 1,
      pattern: def.pattern,
      cx: def.cx,
      cy: def.cy,
      x: def.cx,
      y: def.cy,
      prevX: def.cx,
      prevY: def.cy,
      vx: 0,
      vy: 0,
      rx: def.rx,
      ry: def.ry,
      ampX: def.ampX,
      ampY: def.ampY,
      speed: def.speed,
      phase: def.phase,
      tint: def.tint,
      accent: def.accent,
      hitFlash: 0,
      fish,
    };
  }

  function showGameOverBanner(reasonTitle, reasonSub) {
    const banner = document.getElementById("gameover-banner");
    if (!banner) return;
    const title = document.getElementById("gameover-title");
    const sub = document.getElementById("gameover-subtitle");
    const lvl = GS.getSelectedLevel();
    if (title && reasonTitle) {
      title.textContent = reasonTitle;
    }
    if (sub) {
      sub.textContent =
        reasonSub ||
        `Level ${lvl.id} • ${lvl.name} — Score: ${state.score} | Best: ${state.bestScore}`;
    }
    banner.hidden = false;
  }

  function triggerLose(reason) {
    if (shoalSystem.gameOver) return;
    shoalSystem.gameOver = true;
    shoalSystem.loseReason = reason || "hull";
    state.bestScore = Math.max(state.bestScore, state.score);
    const lvl = GS.getSelectedLevel();
    if (reason === "time") {
      showGameOverBanner(
        "Air Depleted — Time Expired",
        `Level ${lvl.id} • ${lvl.name} — Score: ${state.score} | Best: ${state.bestScore}`
      );
    } else {
      showGameOverBanner(
        "Diver Stranded — Hull Breached",
        `Level ${lvl.id} • ${lvl.name} — Score: ${state.score} | Best: ${state.bestScore}`
      );
    }
    if (GS.audio && GS.audio.playWaterImpact) {
      GS.audio.playWaterImpact();
    }
  }

  function shiftPatternPhase(phaseNum) {
    if (phaseNum <= shoalSystem.patternPhase) return;
    shoalSystem.patternPhase = phaseNum;
    for (let i = 0; i < shoalSystem.shoals.length; i += 1) {
      const s = shoalSystem.shoals[i];
      // Escalate speed & reverse alternating patterns so routes feel fresh & dynamic!
      s.speed = (i % 2 === 0 ? 1 : -1) * Math.abs(s.speed) * 1.28;
      s.ampX *= 1.12;
      s.ampY *= 1.1;
      s.hitFlash = 0.85;
    }
    if (GS.audio && GS.audio.playGravityShift) {
      GS.audio.playGravityShift();
    }
  }

  function hideGameOverBanner() {
    const banner = document.getElementById("gameover-banner");
    if (banner) {
      banner.hidden = true;
    }
  }

  function updateHullUI() {
    const el = document.getElementById("hud-hull-badge");
    if (!el) return;
    const full = "♥".repeat(Math.max(0, shoalSystem.hull));
    const empty = "♡".repeat(Math.max(0, shoalSystem.maxHull - shoalSystem.hull));
    el.textContent = `Hull: ${full}${empty}`;
    el.classList.toggle("is-low", shoalSystem.hull === 1);
  }

  function reset() {
    const defs = LEVEL_SHOALS[state.level] || LEVEL_SHOALS[1];
    shoalSystem.shoals = defs.map((d, i) => createShoalInstance(d, i));
    shoalSystem.hull = MAX_HULL;
    shoalSystem.invulnTimer = 0;
    shoalSystem.gameOver = false;
    shoalSystem.loseReason = "";
    shoalSystem.patternPhase = 1;
    shoalSystem.ripples = [];
    shoalSystem.collisionCount = 0;
    state.entities.shoals = shoalSystem;
    hideGameOverBanner();
    updateHullUI();
    updatePositions(0.016);
  }

  function updatePositions(dt) {
    const t = state.time.elapsed;
    const safeDt = Math.max(0.001, dt);

    for (let i = 0; i < shoalSystem.shoals.length; i += 1) {
      const s = shoalSystem.shoals[i];
      s.prevX = s.x;
      s.prevY = s.y;

      const u = t * s.speed + s.phase;
      if (s.pattern === "horizontal") {
        s.x = s.cx + Math.sin(u) * s.ampX;
        s.y = s.cy + Math.sin(u * 2.1) * s.ampY;
      } else if (s.pattern === "vertical") {
        s.x = s.cx + Math.cos(u * 1.4) * s.ampX;
        s.y = s.cy + Math.sin(u) * s.ampY;
      } else if (s.pattern === "sine") {
        s.x = s.cx + Math.sin(u * 0.85) * s.ampX;
        s.y = s.cy + Math.sin(u * 2.4) * s.ampY;
      } else if (s.pattern === "orbit") {
        s.x = s.cx + Math.cos(u) * s.ampX;
        s.y = s.cy + Math.sin(u) * s.ampY;
      }

      s.vx = (s.x - s.prevX) / safeDt;
      s.vy = (s.y - s.prevY) / safeDt;
      if (s.hitFlash > 0) {
        s.hitFlash = Math.max(0, s.hitFlash - dt * 3.5);
      }
    }
  }

  // Exact circle-vs-ellipse separation & knockback collision detection
  function resolvePlayerCollisions() {
    const p = GS.player ? GS.player.state : null;
    if (!p || shoalSystem.gameOver) {
      return;
    }

    // Do not penalize player after already reaching the exit gate
    if (GS.sealanes && GS.sealanes.state && GS.sealanes.state.gateReached) {
      return;
    }

    const inSafeLane = Boolean(GS.sealanes && GS.sealanes.isPlayerInSafeLane());

    for (let i = 0; i < shoalSystem.shoals.length; i += 1) {
      const s = shoalSystem.shoals[i];
      const rx = s.rx + p.radius * 0.82;
      const ry = s.ry + p.radius * 0.82;
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const normDist = Math.hypot(dx / rx, dy / ry);

      if (normDist >= 1) {
        continue;
      }

      // Compute outward separation vector
      let nx = dx;
      let ny = dy;
      if (Math.hypot(nx, ny) < 0.001) {
        nx = 0;
        ny = -1;
        p.x = s.x;
        p.y = s.y - ry;
      } else {
        const len = Math.hypot(nx / rx, ny / ry) || 1;
        p.x = s.x + dx / len;
        p.y = s.y + dy / len;
        const nLen = Math.hypot(dx / (rx * rx), dy / (ry * ry)) || 1;
        nx = dx / (rx * rx) / nLen;
        ny = dy / (ry * ry) / nLen;
      }

      // Apply unified mass-weighted impulse + outward separation from moving shoal
      if (GS.physics) {
        GS.physics.resolveImpulse(
          p,
          nx,
          ny,
          s.vx,
          s.vy,
          inSafeLane ? 0.35 : 0.65,
          0.18,
          1 / GS.physics.CONSTANTS.shoalMass
        );
        const minKick = inSafeLane ? 145 : 230;
        const vnAfter = p.vx * nx + p.vy * ny;
        if (vnAfter < minKick) {
          p.vx += nx * (minKick - vnAfter);
          p.vy += ny * (minKick - vnAfter);
        }
        if (GS.physics.isSupportingNormal(nx, ny)) {
          p.isGrounded = true;
          p.groundNormal = { x: nx, y: ny };
        }
      } else {
        const knockSpeed = inSafeLane ? 160 : 285;
        p.vx = nx * knockSpeed + s.vx * 0.25;
        p.vy = ny * knockSpeed + s.vy * 0.25;
      }
      p.collidingSurface = `shoal-${s.pattern}`;
      s.hitFlash = 1;

      if (shoalSystem.invulnTimer <= 0) {
        shoalSystem.collisionCount += 1;
        shoalSystem.invulnTimer = INVULN_DURATION;

        shoalSystem.ripples.push({
          x: p.x - nx * p.radius,
          y: p.y - ny * p.radius,
          r: 6,
          maxR: 48,
          alpha: 0.9,
          shielded: inSafeLane,
        });

        if (inSafeLane) {
          // Glowing Safe Sea Lane shields the diver from hull damage!
          if (GS.audio) {
            GS.audio.playSelect();
          }
        } else {
          p.hitFlash = 1;
          shoalSystem.hull = Math.max(0, shoalSystem.hull - 1);
          updateHullUI();
          if (GS.audio) {
            GS.audio.playWaterImpact ? GS.audio.playWaterImpact() : GS.audio.playClick();
          }

          if (shoalSystem.hull <= 0) {
            triggerLose("hull");
          }
        }
      }
    }
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    if (shoalSystem.invulnTimer > 0) {
      shoalSystem.invulnTimer = Math.max(0, shoalSystem.invulnTimer - dt);
    }

    updatePositions(dt);
    resolvePlayerCollisions();

    for (let i = shoalSystem.ripples.length - 1; i >= 0; i -= 1) {
      const rp = shoalSystem.ripples[i];
      rp.r += 110 * dt;
      rp.alpha -= 2.2 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        shoalSystem.ripples.splice(i, 1);
      }
    }
  }

  function drawPatrolGuide(ctx, s) {
    ctx.save();
    ctx.strokeStyle = "rgba(150, 212, 224, 0.12)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    if (s.pattern === "horizontal") {
      ctx.moveTo(s.cx - s.ampX, s.cy);
      ctx.lineTo(s.cx + s.ampX, s.cy);
    } else if (s.pattern === "vertical") {
      ctx.moveTo(s.cx, s.cy - s.ampY);
      ctx.lineTo(s.cx, s.cy + s.ampY);
    } else if (s.pattern === "orbit") {
      ctx.ellipse(s.cx, s.cy, s.ampX, s.ampY, 0, 0, Math.PI * 2);
    } else if (s.pattern === "sine") {
      for (let i = 0; i <= 24; i += 1) {
        const u = (i / 24) * Math.PI * 2;
        const px = s.cx + Math.sin(u * 0.85) * s.ampX;
        const py = s.cy + Math.sin(u * 2.4) * s.ampY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawShoal(ctx, s, t) {
    const dir = s.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(s.x, s.y);

    // Subtle trailing current wake behind moving shoal
    const wakeLen = Math.min(48, Math.hypot(s.vx, s.vy) * 0.25);
    if (wakeLen > 4) {
      const wAng = Math.atan2(-s.vy, -s.vx);
      ctx.save();
      ctx.rotate(wAng);
      const wakeGrad = ctx.createLinearGradient(0, 0, wakeLen + s.rx, 0);
      wakeGrad.addColorStop(0, "rgba(148, 224, 240, 0.22)");
      wakeGrad.addColorStop(1, "rgba(148, 224, 240, 0)");
      ctx.fillStyle = wakeGrad;
      ctx.beginPath();
      ctx.ellipse(s.rx * 0.65 + wakeLen * 0.4, 0, wakeLen, s.ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft ambient warning rim glow
    const halo = ctx.createRadialGradient(0, 0, s.rx * 0.45, 0, 0, s.rx + 18);
    halo.addColorStop(
      0,
      s.hitFlash > 0.1
        ? `rgba(255, 160, 120, ${0.42 * s.hitFlash})`
        : "rgba(92, 184, 202, 0.16)"
    );
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(0, 0, s.rx + 18, s.ry + 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Organic sculpted submerged reef / sandbar silhouette
    ctx.fillStyle = s.tint;
    ctx.strokeStyle =
      s.hitFlash > 0.1 ? "#ffb894" : "rgba(165, 224, 236, 0.36)";
    ctx.lineWidth = s.hitFlash > 0.1 ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sandy sunlit top ridge highlight
    ctx.fillStyle = "rgba(182, 228, 220, 0.18)";
    ctx.beginPath();
    ctx.ellipse(-s.rx * 0.08, -s.ry * 0.36, s.rx * 0.72, s.ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Darker keel underside shadow
    ctx.fillStyle = "rgba(2, 12, 22, 0.42)";
    ctx.beginPath();
    ctx.ellipse(0, s.ry * 0.42, s.rx * 0.78, s.ry * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny swaying coral sprigs crowning the shoal
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    [-s.rx * 0.42, 0, s.rx * 0.38].forEach((cx, idx) => {
      const sway = Math.sin(t * 2.5 + idx + s.phase) * 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, -s.ry * 0.72);
      ctx.quadraticCurveTo(cx + sway, -s.ry - 6, cx + sway * 1.2, -s.ry - 12);
      ctx.stroke();
    });

    // Darting silver reef fish riding the shoal's current eddy
    ctx.fillStyle = "rgba(196, 240, 250, 0.62)";
    for (let i = 0; i < s.fish.length; i += 1) {
      const f = s.fish[i];
      const fx = f.offsetX + Math.sin(t * 2.4 + f.phase) * 10;
      const fy = f.offsetY + Math.cos(t * 3.1 + f.phase) * 4;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(dir * f.scale, f.scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-18, -5);
      ctx.lineTo(-18, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawRipples(ctx) {
    ctx.save();
    for (let i = 0; i < shoalSystem.ripples.length; i += 1) {
      const rp = shoalSystem.ripples[i];
      ctx.strokeStyle = rp.shielded
        ? `rgba(110, 238, 200, ${Math.max(0, rp.alpha)})`
        : `rgba(255, 162, 114, ${Math.max(0, rp.alpha)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }
    const t = state.time.elapsed;
    for (let i = 0; i < shoalSystem.shoals.length; i += 1) {
      drawPatrolGuide(ctx, shoalSystem.shoals[i]);
    }
    for (let i = 0; i < shoalSystem.shoals.length; i += 1) {
      drawShoal(ctx, shoalSystem.shoals[i], t);
    }
    drawRipples(ctx);
  }

  function init() {
    reset();
  }

  GS.shoals = {
    state: shoalSystem,
    LEVEL_SHOALS,
    init,
    reset,
    update,
    render,
    updateHullUI,
    shiftPatternPhase,
    triggerLose,
    hideGameOverBanner,
  };
})(window);
