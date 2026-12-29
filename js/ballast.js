(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const state = GS.state;

  // Handcrafted shifting cannon ballast per level:
  // - cannons: roll along wooden galleon decks in ship-local coordinates
  // - pendulums: swing on iron chains from rigging across navigation paths
  const LEVEL_BALLAST = Object.freeze({
    1: {
      cannons: [
        { deck: "main", minX: -82, maxX: 62, localY: -36, radius: 15, speed: 0.52, phase: 0.4 },
      ],
      pendulums: [],
    },
    2: {
      cannons: [
        { deck: "main", minX: -98, maxX: 78, localY: -36, radius: 16, speed: 0.94, phase: 0.9 },
        { deck: "quarter", minX: 132, maxX: 224, localY: -90, radius: 14, speed: 0.86, phase: 2.5 },
      ],
      pendulums: [
        { anchorX: 545, anchorY: 52, chainLen: 190, maxAngle: 0.52, radius: 21, speed: 1.02, phase: 1.35 },
        { anchorX: 790, anchorY: 52, chainLen: 180, maxAngle: 0.46, radius: 20, speed: 1.12, phase: 2.2 },
      ],
    },
    3: {
      cannons: [
        { deck: "main", minX: -98, maxX: 78, localY: -36, radius: 16, speed: 1.02, phase: 0.5 },
        { deck: "quarter", minX: 132, maxX: 226, localY: -90, radius: 14, speed: 0.95, phase: 2.4 },
      ],
      pendulums: [
        { anchorX: 510, anchorY: 50, chainLen: 220, maxAngle: 0.5, radius: 23, speed: 1.1, phase: 0.8 },
        { anchorX: 760, anchorY: 50, chainLen: 235, maxAngle: 0.46, radius: 22, speed: 1.22, phase: 2.8 },
      ],
    },
    4: {
      cannons: [
        { deck: "main", minX: -98, maxX: 78, localY: -36, radius: 16, speed: 1.15, phase: 0.3 },
        { deck: "quarter", minX: 132, maxX: 226, localY: -90, radius: 14, speed: 1.18, phase: 1.9 },
      ],
      pendulums: [
        { anchorX: 475, anchorY: 48, chainLen: 228, maxAngle: 0.52, radius: 23, speed: 1.22, phase: 0.4 },
        { anchorX: 690, anchorY: 48, chainLen: 210, maxAngle: 0.48, radius: 22, speed: 1.35, phase: 1.7 },
        { anchorX: 890, anchorY: 48, chainLen: 225, maxAngle: 0.44, radius: 21, speed: 1.18, phase: 3.1 },
      ],
    },
  });

  const ballastState = {
    cannons: [],
    pendulums: [],
    obstacles: [],      // flat list of active world-space circular colliders
    blockingBeam: false,
    blockingLane: false,
    deckTiltBias: 0,    // gentle normalized shift [-1..1] nudging sextant plumb-bob
    patternPhase: 1,
    ripples: [],
  };

  function localToWorld(lx, ly) {
    const uw = GS.underwater;
    const tf = uw && uw.GALLEON_TRANSFORM ? uw.GALLEON_TRANSFORM : { x: 640, y: 520, angle: -0.045 };
    const cos = Math.cos(tf.angle);
    const sin = Math.sin(tf.angle);
    return {
      x: tf.x + lx * cos - ly * sin,
      y: tf.y + lx * sin + ly * cos,
      angle: tf.angle,
    };
  }

  function reset() {
    const cfg = LEVEL_BALLAST[state.level] || LEVEL_BALLAST[1];

    ballastState.cannons = cfg.cannons.map((c, idx) => ({
      id: idx + 1,
      deck: c.deck,
      minX: c.minX,
      maxX: c.maxX,
      localX: (c.minX + c.maxX) * 0.5,
      localY: c.localY,
      radius: c.radius,
      speed: c.speed,
      phase: c.phase,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      wheelAngle: 0,
      hitFlash: 0,
    }));

    ballastState.pendulums = cfg.pendulums.map((p, idx) => ({
      id: idx + 1,
      anchorX: p.anchorX,
      anchorY: p.anchorY,
      chainLen: p.chainLen,
      maxAngle: p.maxAngle,
      swingAngle: 0,
      radius: p.radius,
      speed: p.speed,
      phase: p.phase,
      x: p.anchorX,
      y: p.anchorY + p.chainLen,
      vx: 0,
      vy: 0,
      hitFlash: 0,
      nearLane: false,
    }));

    ballastState.obstacles = [];
    ballastState.blockingBeam = false;
    ballastState.blockingLane = false;
    ballastState.deckTiltBias = 0;
    ballastState.patternPhase = 1;
    ballastState.ripples = [];

    updatePositions(0.016);
    state.entities.ballast = ballastState;
  }

  function updatePositions(dt) {
    const t = state.time.elapsed;
    const safeDt = Math.max(0.001, dt);
    const list = [];
    let tiltAccum = 0;
    let laneBlock = false;

    // 1. Update rolling deck cannons (exact ship-local coordinates hugging wood planks)
    for (let i = 0; i < ballastState.cannons.length; i += 1) {
      const c = ballastState.cannons[i];
      const prevWorldX = c.x;
      const prevWorldY = c.y;
      const prevLocalX = c.localX;

      const mid = (c.minX + c.maxX) * 0.5;
      const halfSpan = (c.maxX - c.minX) * 0.5;
      const wave = Math.sin(t * c.speed + c.phase);
      c.localX = mid + wave * halfSpan;
      c.wheelAngle += (c.localX - prevLocalX) / Math.max(6, c.radius * 0.55);

      // Center cannon circle vertically just above wooden deck plank top
      const worldPos = localToWorld(c.localX, c.localY - c.radius);
      c.x = worldPos.x;
      c.y = worldPos.y;
      c.vx = prevWorldX === 0 ? 0 : (c.x - prevWorldX) / safeDt;
      c.vy = prevWorldY === 0 ? 0 : (c.y - prevWorldY) / safeDt;
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 3.5);

      tiltAccum += wave;
      list.push({ x: c.x, y: c.y, vx: c.vx, vy: c.vy, radius: c.radius, kind: "cannon", ref: c });
    }

    ballastState.deckTiltBias =
      ballastState.cannons.length > 0
        ? tiltAccum / ballastState.cannons.length
        : 0;

    // 2. Update chain-swinging ballast weights crossing mid-water navigation paths
    for (let i = 0; i < ballastState.pendulums.length; i += 1) {
      const p = ballastState.pendulums[i];
      const prevX = p.x;
      const prevY = p.y;

      p.swingAngle = Math.sin(t * p.speed + p.phase) * p.maxAngle;
      p.x = p.anchorX + Math.sin(p.swingAngle) * p.chainLen;
      p.y = p.anchorY + Math.cos(p.swingAngle) * p.chainLen;
      p.vx = (p.x - prevX) / safeDt;
      p.vy = (p.y - prevY) / safeDt;
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 3.5);

      // Check if swinging ballast is currently intersecting the Safe Sea Lane path
      if (GS.sealanes && GS.sealanes.getDistanceToLane) {
        p.nearLane = GS.sealanes.getDistanceToLane(p.x, p.y) <= p.radius + 36;
        if (p.nearLane) laneBlock = true;
      } else {
        p.nearLane = false;
      }

      list.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, radius: p.radius, kind: "pendulum", ref: p });
    }

    ballastState.obstacles = list;
    ballastState.blockingLane = laneBlock;
  }

  // Exact ray-circle intersection used by mirrors.js so swinging ballast blocks navigation beams!
  function intersectRay(ox, oy, dx, dy) {
    let best = null;
    for (let i = 0; i < ballastState.obstacles.length; i += 1) {
      const obs = ballastState.obstacles[i];
      const fx = ox - obs.x;
      const fy = oy - obs.y;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - obs.radius * obs.radius;
      let disc = b * b - 4 * c;
      if (disc < 0) continue;
      disc = Math.sqrt(disc);
      const t1 = (-b - disc) / 2;
      const t2 = (-b + disc) / 2;
      const t = t1 > 1.5 ? t1 : t2 > 1.5 ? t2 : -1;
      if (t > 0 && (!best || t < best.t)) {
        best = {
          t,
          x: ox + dx * t,
          y: oy + dy * t,
          kind: obs.kind,
        };
      }
    }
    return best;
  }

  function resolvePlayerCollisions() {
    const p = GS.player ? GS.player.state : null;
    if (!p) return;

    const shoalState = GS.shoals ? GS.shoals.state : null;
    if (shoalState && shoalState.gameOver) return;
    if (GS.sealanes && GS.sealanes.state && GS.sealanes.state.gateReached) return;

    const inSafeLane = Boolean(GS.sealanes && GS.sealanes.isPlayerInSafeLane());

    for (let i = 0; i < ballastState.obstacles.length; i += 1) {
      const obs = ballastState.obstacles[i];
      const minDist = obs.radius + p.radius * 0.92;
      const dx = p.x - obs.x;
      const dy = p.y - obs.y;
      const dist = Math.hypot(dx, dy);

      if (dist >= minDist) continue;

      let nx = 0;
      let ny = -1;
      if (dist > 0.001) {
        nx = dx / dist;
        ny = dy / dist;
      }

      p.x = obs.x + nx * minDist;
      p.y = obs.y + ny * minDist;

      if (GS.physics) {
        const otherMass =
          obs.kind === "cannon"
            ? GS.physics.CONSTANTS.cannonMass
            : GS.physics.CONSTANTS.pendulumMass;
        GS.physics.resolveImpulse(
          p,
          nx,
          ny,
          obs.vx,
          obs.vy,
          inSafeLane ? 0.32 : 0.62,
          0.22,
          1 / otherMass
        );
        const minKick = inSafeLane ? 155 : 240;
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
        const knock = inSafeLane ? 175 : 295;
        p.vx = nx * knock + obs.vx * 0.35;
        p.vy = ny * knock + obs.vy * 0.35;
      }
      p.collidingSurface = `ballast-${obs.kind}`;
      obs.ref.hitFlash = 1;

      if (shoalState && shoalState.invulnTimer <= 0) {
        shoalState.invulnTimer = 1.15;
        ballastState.ripples.push({
          x: obs.x + nx * obs.radius,
          y: obs.y + ny * obs.radius,
          r: 6,
          maxR: 46,
          alpha: 0.92,
          shielded: inSafeLane,
        });

        if (inSafeLane) {
          if (GS.audio) GS.audio.playSelect();
        } else {
          p.hitFlash = 1;
          shoalState.hull = Math.max(0, shoalState.hull - 1);
          if (GS.shoals && GS.shoals.updateHullUI) {
            GS.shoals.updateHullUI();
          }
          if (GS.audio) {
            GS.audio.playWaterImpact ? GS.audio.playWaterImpact() : GS.audio.playClick();
          }
          if (shoalState.hull <= 0) {
            if (GS.shoals && GS.shoals.triggerLose) {
              GS.shoals.triggerLose("hull");
            } else {
              shoalState.gameOver = true;
            }
          }
        }
      }
    }
  }

  function shiftPatternPhase(phaseNum) {
    if (phaseNum <= ballastState.patternPhase) return;
    ballastState.patternPhase = phaseNum;
    for (let i = 0; i < ballastState.cannons.length; i += 1) {
      ballastState.cannons[i].speed *= 1.24;
      ballastState.cannons[i].hitFlash = 0.8;
    }
    for (let i = 0; i < ballastState.pendulums.length; i += 1) {
      const p = ballastState.pendulums[i];
      p.speed = (i % 2 === 0 ? -1 : 1) * Math.abs(p.speed) * 1.26;
      p.maxAngle = Math.min(0.6, p.maxAngle + 0.06);
      p.hitFlash = 0.8;
    }
  }

  function getDeckTiltBias() {
    return ballastState.deckTiltBias;
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    ballastState.blockingBeam = false;
    updatePositions(dt);
    resolvePlayerCollisions();

    for (let i = ballastState.ripples.length - 1; i >= 0; i -= 1) {
      const rp = ballastState.ripples[i];
      rp.r += 115 * dt;
      rp.alpha -= 2.3 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        ballastState.ripples.splice(i, 1);
      }
    }
  }

  function drawCannon(ctx, c) {
    const tf = GS.underwater && GS.underwater.GALLEON_TRANSFORM
      ? GS.underwater.GALLEON_TRANSFORM
      : { x: 640, y: 520, angle: -0.045 };
    const dir = c.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(tf.angle);

    // Subtle warning rim on hit
    if (c.hitFlash > 0.08) {
      ctx.strokeStyle = `rgba(255, 168, 118, ${c.hitFlash * 0.8})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Wooden naval carriage base
    ctx.fillStyle = "#5c3b22";
    ctx.strokeStyle = "#26160c";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-c.radius * 1.12, 2, c.radius * 2.24, c.radius * 0.56, 3);
    ctx.fill();
    ctx.stroke();

    // Rolling iron carriage wheels
    [-c.radius * 0.72, c.radius * 0.72].forEach((wx) => {
      ctx.save();
      ctx.translate(wx, c.radius * 0.62);
      ctx.rotate(c.wheelAngle);
      ctx.fillStyle = "#2f241c";
      ctx.strokeStyle = "#b98a4a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(5, 0);
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 5);
      ctx.stroke();
      ctx.restore();
    });

    // Heavy forged iron cannon barrel
    ctx.scale(dir, 1);
    const barrelGrad = ctx.createLinearGradient(0, -c.radius * 0.72, 0, 4);
    barrelGrad.addColorStop(0, "#687886");
    barrelGrad.addColorStop(0.45, "#36424c");
    barrelGrad.addColorStop(1, "#182026");
    ctx.fillStyle = barrelGrad;
    ctx.strokeStyle = "#11161b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-c.radius * 1.0, -c.radius * 0.68);
    ctx.lineTo(c.radius * 1.18, -c.radius * 0.44);
    ctx.lineTo(c.radius * 1.18, 2);
    ctx.lineTo(-c.radius * 1.0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass reinforcing rings & muzzle collar
    ctx.strokeStyle = "#d9b04e";
    ctx.lineWidth = 2.2;
    [-c.radius * 0.65, -c.radius * 0.1, c.radius * 1.08].forEach((bx) => {
      ctx.beginPath();
      ctx.moveTo(bx, -c.radius * 0.56);
      ctx.lineTo(bx, 3);
      ctx.stroke();
    });

    // Rear cascabel ball knob
    ctx.fillStyle = "#36424c";
    ctx.beginPath();
    ctx.arc(-c.radius * 1.1, -c.radius * 0.25, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawPendulum(ctx, p) {
    ctx.save();

    // Subtle swing-arc guide showing full travel envelope across the path
    ctx.strokeStyle = p.nearLane
      ? "rgba(248, 180, 102, 0.26)"
      : "rgba(150, 206, 220, 0.13)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.arc(
      p.anchorX,
      p.anchorY,
      p.chainLen,
      Math.PI / 2 - p.maxAngle,
      Math.PI / 2 + p.maxAngle
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // Overhead brass pulley sheave mount
    ctx.fillStyle = "#9c7228";
    ctx.strokeStyle = "#f2d682";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.anchorX, p.anchorY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Iron anchor chain descending to the heavy ballast sphere
    ctx.strokeStyle = p.nearLane ? "#d8a45c" : "#5e6e7a";
    ctx.lineWidth = 3.2;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(p.anchorX, p.anchorY + 6);
    ctx.lineTo(p.x, p.y - p.radius + 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Heavy cast-iron ballast weight sphere
    ctx.translate(p.x, p.y);
    const orbGrad = ctx.createRadialGradient(-p.radius * 0.3, -p.radius * 0.32, 3, 0, 0, p.radius);
    orbGrad.addColorStop(0, p.hitFlash > 0.1 ? "#ffb490" : "#788894");
    orbGrad.addColorStop(0.55, "#3a454f");
    orbGrad.addColorStop(1, "#161d23");
    ctx.fillStyle = orbGrad;
    ctx.strokeStyle =
      p.hitFlash > 0.1
        ? "#ffc2a0"
        : p.nearLane
        ? "#f2b862"
        : "#b89038";
    ctx.lineWidth = p.nearLane ? 2.4 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Equatorial brass ballast band & rivets
    ctx.strokeStyle = "#d4ad4d";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-p.radius + 2, 0);
    ctx.lineTo(p.radius - 2, 0);
    ctx.stroke();

    ctx.fillStyle = "#f7df94";
    [-p.radius * 0.52, 0, p.radius * 0.52].forEach((rx) => {
      ctx.beginPath();
      ctx.arc(rx, 0, 1.9, 0, Math.PI * 2);
      ctx.fill();
    });

    // Top shackle ring
    ctx.strokeStyle = "#b8c6d0";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -p.radius - 2, 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawRipples(ctx) {
    ctx.save();
    for (let i = 0; i < ballastState.ripples.length; i += 1) {
      const rp = ballastState.ripples[i];
      ctx.strokeStyle = rp.shielded
        ? `rgba(110, 238, 200, ${Math.max(0, rp.alpha)})`
        : `rgba(255, 186, 118, ${Math.max(0, rp.alpha)})`;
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

    for (let i = 0; i < ballastState.pendulums.length; i += 1) {
      drawPendulum(ctx, ballastState.pendulums[i]);
    }
    for (let i = 0; i < ballastState.cannons.length; i += 1) {
      drawCannon(ctx, ballastState.cannons[i]);
    }
    drawRipples(ctx);
  }

  function init() {
    reset();
  }

  GS.ballast = {
    state: ballastState,
    LEVEL_BALLAST,
    init,
    reset,
    update,
    render,
    intersectRay,
    shiftPatternPhase,
    getDeckTiltBias,
  };
})(window);
