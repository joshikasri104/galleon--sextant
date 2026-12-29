(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  const MIRROR_HALF_LEN = 32;
  const MIRROR_HIT_RADIUS = 38;
  const RECEIVER_RADIUS = 20;
  const MAX_BOUNCES = 8;
  const CHARGE_TIME = 0.45; // seconds of beam lock required to activate a receiver
  const NEAR_MIRROR_DIST = 105;

  // Handcrafted optical puzzles for all 4 levels (all clear of top HUD & bottom-right sextant)
  const LEVEL_PUZZLES = Object.freeze({
    1: {
      emitter: { x: 140, y: 150, angle: 0.24 }, // auto-aimed dead-center on M1
      mirrors: [
        { x: 430, y: 222, angle: -0.14 }, // nearly aligned toward M2 for beginner "aha" moment!
        { x: 745, y: 178, angle: 0.42 },
      ],
      receivers: [
        { x: 885, y: 312, label: "A" },
      ],
      tutorialHints: true,
    },
    2: {
      emitter: { x: 126, y: 138, angle: 0.195 },
      mirrors: [
        { x: 430, y: 198, angle: 0.56 },
        { x: 585, y: 344, angle: -0.58 },
        { x: 815, y: 250, angle: 0.24 },
      ],
      receivers: [
        { x: 730, y: 146, label: "A" },
        { x: 985, y: 215, label: "B", requires: "A" },
      ],
    },
    3: {
      emitter: { x: 120, y: 142, angle: 0.18 },
      mirrors: [
        { x: 410, y: 196, angle: -0.45 },
        { x: 640, y: 146, angle: 0.65 },
        { x: 830, y: 326, angle: -0.22 },
      ],
      receivers: [
        { x: 690, y: 374, label: "A" },
        { x: 960, y: 204, label: "B" },
      ],
    },
    4: {
      emitter: { x: 118, y: 152, angle: 0.232 },
      mirrors: [
        { x: 380, y: 214, angle: -0.5 },
        { x: 600, y: 138, angle: 0.52 },
        { x: 840, y: 248, angle: -0.3 },
        { x: 720, y: 356, angle: 0.35 },
      ],
      receivers: [
        { x: 495, y: 348, label: "A" },
        { x: 1030, y: 286, label: "B" },
      ],
    },
  });

  const mirrorSystem = {
    emitter: { x: 140, y: 150, angle: 0.24 },
    mirrors: [],
    receivers: [],
    beamSegments: [],
    hitPoints: [],

    hoveredMirrorIdx: -1,
    draggingMirrorIdx: -1,
    nearestMirrorIdx: -1,
    lastDragAngle: 0,

    allLit: false,
    allLitAnnounced: false,
    celebrationTimer: 0,
    floatingPopups: [],
  };

  function getPuzzleForLevel(levelId) {
    return LEVEL_PUZZLES[levelId] || LEVEL_PUZZLES[1];
  }

  function reset() {
    const puzzle = getPuzzleForLevel(state.level);
    mirrorSystem.emitter = { ...puzzle.emitter };
    mirrorSystem.mirrors = puzzle.mirrors.map((m, i) => ({
      id: i + 1,
      x: m.x,
      y: m.y,
      angle: m.angle,
      displayAngle: m.angle,
      halfLen: MIRROR_HALF_LEN,
      hitGlow: 0,
    }));
    // Aim emitter dead-center on the first horizon mirror for exact entry alignment
    if (mirrorSystem.mirrors.length > 0) {
      const m0 = mirrorSystem.mirrors[0];
      mirrorSystem.emitter.angle = Math.atan2(
        m0.y - mirrorSystem.emitter.y,
        m0.x - mirrorSystem.emitter.x
      );
    }
    mirrorSystem.receivers = puzzle.receivers.map((r, i) => ({
      id: i + 1,
      x: r.x,
      y: r.y,
      label: r.label,
      requires: r.requires || null, // interconnected relay dependency
      unlocked: !r.requires,
      shieldWarnTimer: 0,
      radius: RECEIVER_RADIUS,
      receiving: false,
      charge: 0,
      locked: false,
      pulse: 0,
    }));
    mirrorSystem.beamSegments = [];
    mirrorSystem.hitPoints = [];
    mirrorSystem.hoveredMirrorIdx = -1;
    mirrorSystem.draggingMirrorIdx = -1;
    mirrorSystem.nearestMirrorIdx = -1;
    mirrorSystem.allLit = false;
    mirrorSystem.allLitAnnounced = false;
    mirrorSystem.celebrationTimer = 0;
    mirrorSystem.floatingPopups = [];

    traceBeams();
    state.entities.mirrors = mirrorSystem;
  }

  function isPointerCaptured() {
    if (state.mode !== "playing") {
      return false;
    }
    return mirrorSystem.draggingMirrorIdx !== -1 || mirrorSystem.hoveredMirrorIdx !== -1;
  }

  function getMirrorEndpoints(m) {
    const dx = Math.cos(m.angle) * m.halfLen;
    const dy = Math.sin(m.angle) * m.halfLen;
    return {
      x1: m.x - dx,
      y1: m.y - dy,
      x2: m.x + dx,
      y2: m.y + dy,
    };
  }

  // Exact ray (ox, oy) + t*(dx, dy) vs segment (x1, y1)-(x2, y2) intersection
  function intersectRaySegment(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) {
      return null;
    }
    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > 1.5 && u >= 0 && u <= 1) {
      return {
        t,
        x: ox + dx * t,
        y: oy + dy * t,
      };
    }
    return null;
  }

  // Ray vs circle intersection (for Receiver Points)
  function intersectRayCircle(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    let disc = b * b - 4 * c;
    if (disc < 0) return null;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / 2;
    const t2 = (-b + disc) / 2;
    const t = t1 > 1.5 ? t1 : t2 > 1.5 ? t2 : -1;
    if (t < 0) return null;
    return { t, x: ox + dx * t, y: oy + dy * t };
  }

  // Ray vs world bounds so beams terminate cleanly at screen edges
  function intersectRayBounds(ox, oy, dx, dy) {
    let minT = 1800;
    if (dx > 1e-6) minT = Math.min(minT, (WIDTH - ox) / dx);
    if (dx < -1e-6) minT = Math.min(minT, -ox / dx);
    if (dy > 1e-6) minT = Math.min(minT, (HEIGHT - oy) / dy);
    if (dy < -1e-6) minT = Math.min(minT, -oy / dy);
    return Math.max(0, minT);
  }

  // Optional occlusion check against the solid sunken galleon lower hull
  function intersectRayGalleonHull(ox, oy, dx, dy) {
    const uw = GS.underwater;
    if (!uw || !uw.GALLEON_TRANSFORM || !uw.GALLEON_COLLIDERS) {
      return null;
    }
    const hull = uw.GALLEON_COLLIDERS[0];
    const { x: gx, y: gy, angle } = uw.GALLEON_TRANSFORM;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);

    // Transform ray origin & direction into ship local space
    const tox = ox - gx;
    const toy = oy - gy;
    const lox = tox * cos - toy * sin;
    const loy = tox * sin + toy * cos;
    const ldx = dx * cos - dy * sin;
    const ldy = dx * sin + dy * cos;

    // Slab test against hull AABB
    const invX = Math.abs(ldx) > 1e-6 ? 1 / ldx : 1e9;
    const invY = Math.abs(ldy) > 1e-6 ? 1 / ldy : 1e9;
    const t1 = (hull.x - lox) * invX;
    const t2 = (hull.x + hull.w - lox) * invX;
    const t3 = (hull.y - loy) * invY;
    const t4 = (hull.y + hull.h - loy) * invY;
    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
    if (tmax >= Math.max(1.5, tmin) && tmin > 1.5) {
      return { t: tmin, x: ox + dx * tmin, y: oy + dy * tmin };
    }
    return null;
  }

  // Core ray tracer using true law of reflection: r = d - 2(d·n)n
  function traceBeams() {
    mirrorSystem.beamSegments = [];
    mirrorSystem.hitPoints = [];

    for (let i = 0; i < mirrorSystem.receivers.length; i += 1) {
      mirrorSystem.receivers[i].receiving = false;
    }

    let ox = mirrorSystem.emitter.x;
    let oy = mirrorSystem.emitter.y;
    let dx = Math.cos(mirrorSystem.emitter.angle);
    let dy = Math.sin(mirrorSystem.emitter.angle);
    let lastMirrorIdx = -1;

    for (let bounce = 0; bounce < MAX_BOUNCES; bounce += 1) {
      let bestT = intersectRayBounds(ox, oy, dx, dy);
      let hitType = "bounds";
      let hitIdx = -1;
      let hitX = ox + dx * bestT;
      let hitY = oy + dy * bestT;

      // Test horizon mirrors
      for (let i = 0; i < mirrorSystem.mirrors.length; i += 1) {
        if (i === lastMirrorIdx) continue;
        const ep = getMirrorEndpoints(mirrorSystem.mirrors[i]);
        const hit = intersectRaySegment(ox, oy, dx, dy, ep.x1, ep.y1, ep.x2, ep.y2);
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          hitType = "mirror";
          hitIdx = i;
          hitX = hit.x;
          hitY = hit.y;
        }
      }

      // Test receiver prisms (beam energizes prism and passes cleanly through!)
      for (let i = 0; i < mirrorSystem.receivers.length; i += 1) {
        const rec = mirrorSystem.receivers[i];
        const hit = intersectRayCircle(ox, oy, dx, dy, rec.x, rec.y, rec.radius);
        if (hit && hit.t < bestT) {
          rec.receiving = true;
          mirrorSystem.hitPoints.push({ x: hit.x, y: hit.y, kind: "receiver" });
        }
      }

      // Test shifting cannon ballast obstacle occlusion
      if (GS.ballast && GS.ballast.intersectRay) {
        const balHit = GS.ballast.intersectRay(ox, oy, dx, dy);
        if (balHit && balHit.t < bestT) {
          bestT = balHit.t;
          hitType = "ballast";
          hitX = balHit.x;
          hitY = balHit.y;
          GS.ballast.state.blockingBeam = true;
        }
      }

      // Test lower galleon hull occlusion
      const hullHit = intersectRayGalleonHull(ox, oy, dx, dy);
      if (hullHit && hullHit.t < bestT) {
        bestT = hullHit.t;
        hitType = "hull";
        hitX = hullHit.x;
        hitY = hullHit.y;
      }

      mirrorSystem.beamSegments.push({
        x1: ox,
        y1: oy,
        x2: hitX,
        y2: hitY,
        bounce,
      });

      if (hitType === "mirror") {
        const m = mirrorSystem.mirrors[hitIdx];
        m.hitGlow = 1;
        mirrorSystem.hitPoints.push({ x: hitX, y: hitY, kind: "mirror" });

        // Unit normal perpendicular to mirror surface
        const nx = -Math.sin(m.angle);
        const ny = Math.cos(m.angle);
        const dot = dx * nx + dy * ny;
        dx = dx - 2 * dot * nx;
        dy = dy - 2 * dot * ny;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;

        ox = hitX;
        oy = hitY;
        lastMirrorIdx = hitIdx;
      } else {
        if (hitType === "hull" || hitType === "ballast") {
          mirrorSystem.hitPoints.push({ x: hitX, y: hitY, kind: "hull" });
        }
        break;
      }
    }
  }

  function findMirrorAt(px, py) {
    let bestIdx = -1;
    let bestDist = MIRROR_HIT_RADIUS;
    for (let i = 0; i < mirrorSystem.mirrors.length; i += 1) {
      const m = mirrorSystem.mirrors[i];
      const d = Math.hypot(px - m.x, py - m.y);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function addPopup(x, y, text, color) {
    mirrorSystem.floatingPopups.push({
      x,
      y,
      text,
      color,
      life: 1.5,
      maxLife: 1.5,
    });
  }

  function bindEvents() {
    const canvas = GS.canvas || document.getElementById("game-canvas");
    if (!canvas) return;

    canvas.addEventListener("pointermove", (event) => {
      if (state.mode !== "playing" || !GS.toLogicalCoords) {
        mirrorSystem.hoveredMirrorIdx = -1;
        return;
      }
      // Yield to expanded/dragging sextant panel
      if (GS.sextant && GS.sextant.state.expanded) {
        mirrorSystem.hoveredMirrorIdx = -1;
        return;
      }

      const pos = GS.toLogicalCoords(event.clientX, event.clientY);
      if (mirrorSystem.draggingMirrorIdx !== -1) {
        const m = mirrorSystem.mirrors[mirrorSystem.draggingMirrorIdx];
        const ang = Math.atan2(pos.y - m.y, pos.x - m.x);
        const delta = ang - mirrorSystem.lastDragAngle;
        // Wrap delta cleanly across -PI/PI
        let wrapped = delta;
        if (wrapped > Math.PI) wrapped -= Math.PI * 2;
        if (wrapped < -Math.PI) wrapped += Math.PI * 2;
        m.angle += wrapped;
        mirrorSystem.lastDragAngle = ang;
        if (GS.audio && Math.abs(wrapped) > 0.008) {
          GS.audio.playMechanicalTick();
        }
      } else {
        mirrorSystem.hoveredMirrorIdx = findMirrorAt(pos.x, pos.y);
      }
    });

    canvas.addEventListener("pointerdown", (event) => {
      if (state.mode !== "playing" || !GS.toLogicalCoords) {
        return;
      }
      if (GS.sextant && GS.sextant.state.expanded) {
        return;
      }
      const pos = GS.toLogicalCoords(event.clientX, event.clientY);
      const idx = findMirrorAt(pos.x, pos.y);
      if (idx !== -1) {
        const m = mirrorSystem.mirrors[idx];
        mirrorSystem.draggingMirrorIdx = idx;
        mirrorSystem.lastDragAngle = Math.atan2(pos.y - m.y, pos.x - m.x);
        if (GS.audio) {
          GS.audio.playHover();
        }
      }
    });

    window.addEventListener("pointerup", () => {
      mirrorSystem.draggingMirrorIdx = -1;
    });

    // Capture wheel event when hovering a horizon mirror to rotate smoothly
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (state.mode !== "playing" || mirrorSystem.hoveredMirrorIdx === -1) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const m = mirrorSystem.mirrors[mirrorSystem.hoveredMirrorIdx];
        const dir = event.deltaY < 0 ? 1 : -1;
        const step = event.altKey ? 0.015 : 0.055;
        m.angle += dir * step;
        if (GS.audio) {
          GS.audio.playMechanicalTick();
        }
      },
      { passive: false, capture: true }
    );
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    // Track nearest mirror to the diver for proximity keyboard control (G / H)
    const p = GS.player ? GS.player.state : null;
    let nearestIdx = -1;
    let nearestDist = NEAR_MIRROR_DIST;
    if (p) {
      for (let i = 0; i < mirrorSystem.mirrors.length; i += 1) {
        const m = mirrorSystem.mirrors[i];
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
    }
    mirrorSystem.nearestMirrorIdx = nearestIdx;

    // Proximity OR hovered mirror keyboard rotation (G = CCW, H = CW)
    const activeIdx =
      mirrorSystem.hoveredMirrorIdx !== -1
        ? mirrorSystem.hoveredMirrorIdx
        : nearestIdx;
    if (activeIdx !== -1) {
      const m = mirrorSystem.mirrors[activeIdx];
      const keys = state.input.keys;
      const rate = keys.AltLeft || keys.AltRight ? 0.35 : 1.15;
      if (keys.KeyG) {
        m.angle -= rate * dt;
        if (GS.audio) GS.audio.playMechanicalTick();
      }
      if (keys.KeyH) {
        m.angle += rate * dt;
        if (GS.audio) GS.audio.playMechanicalTick();
      }
    }

    // Smoothly interpolate visual mirror rotation & decay hit glow
    for (let i = 0; i < mirrorSystem.mirrors.length; i += 1) {
      const m = mirrorSystem.mirrors[i];
      const diff = m.angle - m.displayAngle;
      m.displayAngle += diff * Math.min(1, dt * 16);
      m.hitGlow = Math.max(0, m.hitGlow - dt * 3.5);
    }

    // Recompute optical reflections
    traceBeams();

    // Charge & lock receivers hit by reflected beams (enforcing interconnected relays!)
    let lockedCount = 0;
    for (let i = 0; i < mirrorSystem.receivers.length; i += 1) {
      const rec = mirrorSystem.receivers[i];
      if (rec.shieldWarnTimer > 0) {
        rec.shieldWarnTimer = Math.max(0, rec.shieldWarnTimer - dt);
      }

      if (rec.receiving && !rec.unlocked) {
        // Blocked by locked relay dependency!
        if (rec.shieldWarnTimer <= 0) {
          rec.shieldWarnTimer = 1.4;
          addPopup(rec.x, rec.y - 28, `LOCK RX ${rec.requires} FIRST`, "#f0a06e");
          if (GS.audio) GS.audio.playHover();
        }
      } else if (rec.receiving && rec.unlocked) {
        rec.charge = Math.min(1, rec.charge + dt / CHARGE_TIME);
        rec.pulse = Math.min(1, rec.pulse + dt * 3);
        if (rec.charge >= 1 && !rec.locked) {
          rec.locked = true;
          const pts = 200 + state.level * 50;
          state.score += pts;
          if (GS.menu && GS.menu.updateLevelUI) {
            GS.menu.updateLevelUI();
          }
          if (GS.audio) {
            GS.audio.playMirrorLock ? GS.audio.playMirrorLock() : GS.audio.playSelect();
          }
          addPopup(rec.x, rec.y - 26, `PRISM ${rec.label} +${pts}`, "#6ee7a8");
          if (GS.gravity && GS.gravity.recordAction) {
            GS.gravity.recordAction("prism-lock");
          }

          // Unlock any interconnected receivers & escalate obstacle pattern!
          let unlockedAny = false;
          for (let j = 0; j < mirrorSystem.receivers.length; j += 1) {
            const other = mirrorSystem.receivers[j];
            if (other.requires === rec.label && !other.unlocked) {
              other.unlocked = true;
              unlockedAny = true;
              addPopup(other.x, other.y - 34, `RELAY ${other.label} UNLOCKED!`, "#7fe0ea");
            }
          }
          if (unlockedAny) {
            if (GS.shoals && GS.shoals.shiftPatternPhase) {
              GS.shoals.shiftPatternPhase(2);
            }
            if (GS.ballast && GS.ballast.shiftPatternPhase) {
              GS.ballast.shiftPatternPhase(2);
            }
          }
        }
      } else if (!rec.locked) {
        rec.charge = Math.max(0, rec.charge - dt * 1.4);
        rec.pulse = Math.max(0, rec.pulse - dt * 2.5);
      }
      if (rec.locked) {
        lockedCount += 1;
      }
    }

    mirrorSystem.allLit =
      mirrorSystem.receivers.length > 0 &&
      lockedCount === mirrorSystem.receivers.length;

    if (mirrorSystem.allLit && !mirrorSystem.allLitAnnounced) {
      mirrorSystem.allLitAnnounced = true;
      mirrorSystem.celebrationTimer = 3.2;
      const bonus = 300;
      state.score += bonus;
      if (GS.menu && GS.menu.updateLevelUI) {
        GS.menu.updateLevelUI();
      }
      if (GS.audio) {
        GS.audio.playTestChime();
      }
      addPopup(WIDTH * 0.5, 118, `HORIZON ROUTE ALIGNED +${bonus}`, "#ffe28a");
      if (GS.gravity && GS.gravity.recordAction) {
        GS.gravity.recordAction("route-aligned");
      }
    }

    if (mirrorSystem.celebrationTimer > 0) {
      mirrorSystem.celebrationTimer = Math.max(
        0,
        mirrorSystem.celebrationTimer - dt
      );
    }

    for (let i = mirrorSystem.floatingPopups.length - 1; i >= 0; i -= 1) {
      const pop = mirrorSystem.floatingPopups[i];
      pop.life -= dt;
      pop.y -= 24 * dt;
      if (pop.life <= 0) {
        mirrorSystem.floatingPopups.splice(i, 1);
      }
    }
  }

  function drawEmitter(ctx, t) {
    const e = mirrorSystem.emitter;
    const pulse = 0.72 + Math.sin(t * 3.2) * 0.28;

    ctx.save();
    ctx.translate(e.x, e.y);

    // Subtle brass mounting rod rising toward surface
    ctx.strokeStyle = "rgba(186, 152, 74, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -160);
    ctx.stroke();

    // Emitter halo
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    halo.addColorStop(0, `rgba(127, 238, 250, ${0.42 * pulse})`);
    halo.addColorStop(1, "rgba(127, 238, 250, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();

    // Directional brass projector housing
    ctx.rotate(e.angle);
    ctx.fillStyle = "#8a6726";
    ctx.strokeStyle = "#f2d682";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-14, -10, 26, 20, 6);
    ctx.fill();
    ctx.stroke();

    // Glowing lens face
    ctx.fillStyle = "#b8f7ff";
    ctx.beginPath();
    ctx.arc(12, 0, 6, -Math.PI / 2, Math.PI / 2);
    ctx.fill();

    ctx.restore();
  }

  function drawBeams(ctx, t) {
    const segs = mirrorSystem.beamSegments;
    const shimmer = 0.85 + Math.sin(t * 8.5) * 0.15;

    ctx.save();
    ctx.lineCap = "round";

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const beamColor = mirrorSystem.allLit
        ? `rgba(255, 224, 128, ${0.24 * shimmer})`
        : `rgba(98, 232, 248, ${0.22 * shimmer})`;
      const midColor = mirrorSystem.allLit
        ? `rgba(255, 236, 160, ${0.65 * shimmer})`
        : `rgba(148, 244, 255, ${0.58 * shimmer})`;
      const coreColor = mirrorSystem.allLit
        ? "rgba(255, 252, 220, 0.96)"
        : "rgba(235, 254, 255, 0.94)";

      // Outer atmospheric bloom
      ctx.strokeStyle = beamColor;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      // Middle glowing shaft
      ctx.strokeStyle = midColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      // Crisp optical core
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      // Traveling glowing light pulses streaming along each reflected beam segment
      const segLen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (segLen > 32) {
        const pulseCount = Math.max(1, Math.min(4, Math.floor(segLen / 110)));
        for (let p = 0; p < pulseCount; p += 1) {
          const frac = ((t * 0.85 + p / pulseCount + s.bounce * 0.19) % 1);
          const px = s.x1 + (s.x2 - s.x1) * frac;
          const py = s.y1 + (s.y2 - s.y1) * frac;
          const pGlow = ctx.createRadialGradient(px, py, 0.5, px, py, 10);
          pGlow.addColorStop(0, "rgba(255, 255, 232, 0.92)");
          pGlow.addColorStop(
            1,
            mirrorSystem.allLit
              ? "rgba(255, 224, 128, 0)"
              : "rgba(127, 238, 250, 0)"
          );
          ctx.fillStyle = pGlow;
          ctx.beginPath();
          ctx.arc(px, py, 10, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Sparkling reflection flare stars at hit points (with gentle rotating glint)
    for (let i = 0; i < mirrorSystem.hitPoints.length; i += 1) {
      const h = mirrorSystem.hitPoints[i];
      const glowR = h.kind === "receiver" ? 22 : h.kind === "mirror" ? 18 : 10;
      const g = ctx.createRadialGradient(h.x, h.y, 1, h.x, h.y, glowR);
      if (h.kind === "receiver") {
        g.addColorStop(0, "rgba(190, 255, 218, 0.95)");
        g.addColorStop(1, "rgba(110, 231, 168, 0)");
      } else if (h.kind === "mirror") {
        g.addColorStop(0, "rgba(255, 252, 214, 0.95)");
        g.addColorStop(1, "rgba(127, 224, 234, 0)");
      } else {
        g.addColorStop(0, "rgba(255, 210, 140, 0.65)");
        g.addColorStop(1, "rgba(255, 190, 100, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(h.x, h.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      if (h.kind === "mirror" || h.kind === "receiver") {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(t * 2.2 + i);
        ctx.strokeStyle =
          h.kind === "receiver"
            ? "rgba(210, 255, 225, 0.85)"
            : "rgba(255, 250, 215, 0.85)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
        ctx.moveTo(0, -9);
        ctx.lineTo(0, 9);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawMirrors(ctx) {
    for (let i = 0; i < mirrorSystem.mirrors.length; i += 1) {
      const m = mirrorSystem.mirrors[i];
      const isActive =
        i === mirrorSystem.hoveredMirrorIdx ||
        i === mirrorSystem.draggingMirrorIdx;
      const isNear = i === mirrorSystem.nearestMirrorIdx;

      ctx.save();
      ctx.translate(m.x, m.y);

      // Subtle anchor gimbal ring
      ctx.strokeStyle =
        isActive || isNear
          ? "rgba(247, 223, 148, 0.52)"
          : "rgba(127, 224, 234, 0.16)";
      ctx.lineWidth = isActive ? 1.8 : 1;
      ctx.setLineDash(isActive ? [] : [4, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, m.halfLen + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rotate smoothly to interpolated brass gimbal orientation
      ctx.rotate(m.displayAngle !== undefined ? m.displayAngle : m.angle);

      // Brass mirror backing frame
      ctx.strokeStyle = isActive
        ? "#fff0b2"
        : m.hitGlow > 0.2
        ? "#f2d274"
        : "#c99b3c";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-m.halfLen, 0);
      ctx.lineTo(m.halfLen, 0);
      ctx.stroke();

      // Reflective silver-cyan optical glass strip
      ctx.strokeStyle =
        m.hitGlow > 0.2 ? "#e6ffff" : "#8be6f2";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-m.halfLen + 3, 0);
      ctx.lineTo(m.halfLen - 3, 0);
      ctx.stroke();

      // End-cap brass rotation knobs
      ctx.fillStyle = isActive ? "#ffe99e" : "#b88a32";
      ctx.strokeStyle = "#162d3c";
      ctx.lineWidth = 1.4;
      [-m.halfLen, m.halfLen].forEach((ex) => {
        ctx.beginPath();
        ctx.arc(ex, 0, isActive ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Center brass pivot pin
      ctx.fillStyle = "#0a2a3f";
      ctx.strokeStyle = "#f2d682";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      // Tiny control hint badge when hovered or swimmer is nearby
      if (isActive || isNear) {
        ctx.save();
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(3, 18, 30, 0.78)";
        ctx.beginPath();
        ctx.roundRect(m.x - 42, m.y - m.halfLen - 26, 84, 17, 999);
        ctx.fill();
        ctx.fillStyle = "#f7df94";
        ctx.fillText(
          isActive ? "DRAG / G·H" : `M${m.id} [G / H]`,
          m.x,
          m.y - m.halfLen - 14.5
        );
        ctx.restore();
      }
    }
  }

  function drawRelayLinks(ctx, t) {
    ctx.save();
    for (let i = 0; i < mirrorSystem.receivers.length; i += 1) {
      const target = mirrorSystem.receivers[i];
      if (!target.requires) continue;
      const source = mirrorSystem.receivers.find((r) => r.label === target.requires);
      if (!source) continue;

      ctx.strokeStyle = target.unlocked
        ? "rgba(110, 238, 200, 0.52)"
        : "rgba(224, 178, 108, 0.28)";
      ctx.lineWidth = target.unlocked ? 2.4 : 1.6;
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = target.unlocked ? -t * 38 : 0;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawReceivers(ctx, t) {
    drawRelayLinks(ctx, t);
    for (let i = 0; i < mirrorSystem.receivers.length; i += 1) {
      const rec = mirrorSystem.receivers[i];
      const pulse = 0.7 + Math.sin(t * 4 + i) * 0.3;

      ctx.save();
      ctx.translate(rec.x, rec.y);

      // Shielded relay ring for locked dependent receivers
      if (!rec.unlocked) {
        ctx.strokeStyle =
          rec.shieldWarnTimer > 0
            ? "rgba(255, 162, 114, 0.85)"
            : "rgba(218, 176, 104, 0.42)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, rec.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Radiant glow when receiving or locked
      if (rec.locked || rec.charge > 0) {
        const gR = rec.locked ? 46 : 34;
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, gR);
        glow.addColorStop(
          0,
          rec.locked
            ? `rgba(255, 228, 128, ${0.55 * pulse})`
            : `rgba(110, 231, 168, ${0.42 * rec.charge})`
        );
        glow.addColorStop(1, "rgba(110, 231, 168, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, gR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer ornate brass bezel ring
      ctx.fillStyle = "rgba(5, 24, 38, 0.85)";
      ctx.strokeStyle = rec.locked ? "#ffe28a" : "#c99b3c";
      ctx.lineWidth = rec.locked ? 2.8 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, rec.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Octagonal crystal prism core
      ctx.fillStyle = rec.locked
        ? "#ffe690"
        : rec.receiving
        ? "#74f2b8"
        : "#2a6e82";
      ctx.beginPath();
      for (let s = 0; s < 6; s += 1) {
        const a = (s * Math.PI) / 3 + t * (rec.locked ? 0.6 : 0.15);
        const r = rec.radius * 0.52;
        const vx = Math.cos(a) * r;
        const vy = Math.sin(a) * r;
        if (s === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();

      // Charge progress ring arc
      if (rec.charge > 0 && !rec.locked) {
        ctx.strokeStyle = "#6ee7a8";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          rec.radius + 5,
          -Math.PI / 2,
          -Math.PI / 2 + rec.charge * Math.PI * 2
        );
        ctx.stroke();
      } else if (rec.locked) {
        ctx.strokeStyle = "rgba(255, 226, 132, 0.85)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, rec.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Label beneath receiver prism
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = rec.locked
        ? "#ffe28a"
        : !rec.unlocked
        ? "#e0a96e"
        : "#98bac9";
      ctx.fillText(
        rec.locked
          ? `RX ${rec.label} ✓`
          : !rec.unlocked
          ? `RX ${rec.label} 🔒`
          : `RX ${rec.label}`,
        0,
        rec.radius + 18
      );

      ctx.restore();
    }
  }

  function drawPopups(ctx) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "700 13px system-ui, sans-serif";
    for (let i = 0; i < mirrorSystem.floatingPopups.length; i += 1) {
      const pop = mirrorSystem.floatingPopups[i];
      const alpha = Math.min(1, pop.life / pop.maxLife * 1.6);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(3, 16, 28, 0.78)";
      const w = pop.text.length * 8 + 26;
      ctx.beginPath();
      ctx.roundRect(pop.x - w / 2, pop.y - 12, w, 24, 999);
      ctx.fill();
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y + 4);
    }
    ctx.restore();
  }

  function drawTutorialGuides(ctx, t) {
    const puzzle = getPuzzleForLevel(state.level);
    if (!puzzle.tutorialHints || mirrorSystem.allLit) {
      return;
    }
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.5));
    ctx.save();
    ctx.strokeStyle = `rgba(247, 223, 148, ${0.22 * pulse})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 9]);
    // Gentle dotted target guide showing M1 -> M2 -> RX A training path
    if (mirrorSystem.mirrors.length >= 2 && mirrorSystem.receivers.length >= 1) {
      const m1 = mirrorSystem.mirrors[0];
      const m2 = mirrorSystem.mirrors[1];
      const rx = mirrorSystem.receivers[0];
      ctx.beginPath();
      ctx.moveTo(m1.x, m1.y);
      ctx.lineTo(m2.x, m2.y);
      ctx.lineTo(rx.x, rx.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }
    const t = state.time.elapsed;
    drawTutorialGuides(ctx, t);
    drawBeams(ctx, t);
    drawEmitter(ctx, t);
    drawReceivers(ctx, t);
    drawMirrors(ctx);
    drawPopups(ctx);
  }

  function init() {
    reset();
    bindEvents();
  }

  GS.mirrors = {
    state: mirrorSystem,
    LEVEL_PUZZLES,
    init,
    reset,
    update,
    render,
    traceBeams,
    isPointerCaptured,
  };
})(window);
