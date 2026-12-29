(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  // Shared physical material constants (tuned so core gameplay feel is preserved)
  const CONSTANTS = Object.freeze({
    maxSubsteps: 3,
    substepSpeedThreshold: 210,

    // Object masses for impulse exchange
    playerMass: 1.0,
    cannonMass: 8.0,
    pendulumMass: 10.0,
    shoalMass: 14.0,

    // Surface interaction
    woodFriction: 5.2,
    seafloorFriction: 6.4,
    rockFriction: 5.8,
    groundNormalDot: 0.62, // dot(surfaceNormal, -gravity) threshold to count as "grounded"

    // Environmental fluid properties
    baseCurrentStrength: 13,
    depthDragBonus: 0.1, // +10% thicker hydrodynamic feel at maximum depth
  });

  // Smooth ocean current vector field shared by diver, bubbles, and marine snow
  function getCurrentAt(x, y, t) {
    const levelScale = 0.85 + state.level * 0.15;
    const strength = CONSTANTS.baseCurrentStrength * levelScale;
    const nx = x / WIDTH;
    const ny = y / HEIGHT;

    // Divergence-free gentle underwater swirl
    const cx =
      Math.sin(ny * Math.PI * 2.2 + t * 0.35) * strength +
      Math.cos(nx * Math.PI * 1.4 - t * 0.22) * (strength * 0.35);
    const cy =
      Math.cos(nx * Math.PI * 2.0 - t * 0.3) * (strength * 0.45) +
      Math.sin(ny * Math.PI * 1.6 + t * 0.26) * (strength * 0.22);

    return { vx: cx, vy: cy };
  }

  // Slight hydrodynamic drag multiplier based on diver depth & level
  function getFluidDragFactor(y) {
    const depthFrac = Math.max(0, Math.min(1, y / HEIGHT));
    const levelFrac = (state.level - 1) / Math.max(1, CONFIG.levels.length - 1);
    return 1 + CONSTANTS.depthDragBonus * (depthFrac * 0.65 + levelFrac * 0.35);
  }

  // Checks if a collision normal supports the body against active gravity
  function isSupportingNormal(nx, ny) {
    const g = GS.gravity ? GS.gravity.getVector() : { gx: 0, gy: 1 };
    const dotAgainstGravity = nx * -g.gx + ny * -g.gy;
    return dotAgainstGravity >= CONSTANTS.groundNormalDot;
  }

  // Computes clean normal + tangential impulse resolution between diver and a surface/body
  function resolveImpulse(body, nx, ny, bodyVx, bodyVy, restitution, friction, invMassOther) {
    const rvx = body.vx - bodyVx;
    const rvy = body.vy - bodyVy;
    const velAlongNormal = rvx * nx + rvy * ny;

    if (velAlongNormal >= 0) {
      return 0;
    }

    const invMassA = 1 / CONSTANTS.playerMass;
    const invMassSum = invMassA + invMassOther;
    const j = (-(1 + restitution) * velAlongNormal) / invMassSum;

    body.vx += j * nx * invMassA;
    body.vy += j * ny * invMassA;

    // Tangential surface friction / relative carry
    const tx = -ny;
    const ty = nx;
    const vt = (body.vx - bodyVx) * tx + (body.vy - bodyVy) * ty;
    const jt = -vt * friction / invMassSum;
    const maxJt = Math.abs(j) * 0.85;
    const clampedJt = Math.max(-maxJt, Math.min(maxJt, jt));

    body.vx += clampedJt * tx * invMassA;
    body.vy += clampedJt * ty * invMassA;

    return -velAlongNormal; // impact speed for audio/ripple feedback
  }

  // Computes adaptive physics substeps to prevent high-speed tunneling through thin decks
  function getSubstepCount(speed, dt) {
    const travel = speed * dt;
    if (travel <= 5) return 1;
    const needed = Math.ceil(travel / 5);
    return Math.max(1, Math.min(CONSTANTS.maxSubsteps, needed));
  }

  // Surface-specific friction coefficient lookup
  function getSurfaceFriction(surfaceName) {
    if (!surfaceName) return 0;
    if (surfaceName === "seafloor") return CONSTANTS.seafloorFriction;
    if (surfaceName === "rock") return CONSTANTS.rockFriction;
    if (surfaceName === "main-deck" || surfaceName === "forecastle" || surfaceName === "quarterdeck" || surfaceName === "deck-crate" || surfaceName === "hull") {
      return CONSTANTS.woodFriction;
    }
    return 0.25;
  }

  // Lightweight silt/sand puff particles spawned on deck or seafloor touchdowns
  const siltPuffs = [];

  function emitSiltPuff(x, y, nx, ny, impactSpeed) {
    if (impactSpeed < 42) return;
    const count = Math.min(6, Math.max(2, Math.floor(impactSpeed / 38)));
    const tx = -ny;
    const ty = nx;
    for (let i = 0; i < count; i += 1) {
      if (siltPuffs.length > 48) {
        siltPuffs.shift();
      }
      const spread = (Math.random() - 0.5) * 2;
      const spd = 16 + Math.random() * 34;
      siltPuffs.push({
        x: x + tx * spread * 6,
        y: y + ty * spread * 6,
        vx: nx * (14 + Math.random() * 18) + tx * spread * spd,
        vy: ny * (14 + Math.random() * 18) + ty * spread * spd,
        r: 2.2 + Math.random() * 3.8,
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
      });
    }
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }
    const g = GS.gravity ? GS.gravity.getVector() : { gx: 0, gy: 1 };
    const t = state.time.elapsed;

    for (let i = siltPuffs.length - 1; i >= 0; i -= 1) {
      const s = siltPuffs[i];
      s.life -= dt;
      if (s.life <= 0) {
        siltPuffs.splice(i, 1);
        continue;
      }
      const cur = getCurrentAt(s.x, s.y, t);
      s.x += (s.vx + cur.vx * 0.5) * dt;
      s.y += (s.vy + cur.vy * 0.5) * dt;
      // Silt slowly settles toward active gravity and expands
      s.vx += g.gx * 16 * dt;
      s.vy += g.gy * 16 * dt;
      s.vx *= Math.max(0, 1 - dt * 2.4);
      s.vy *= Math.max(0, 1 - dt * 2.4);
      s.r += 5.5 * dt;
    }
  }

  function render(ctx) {
    if (state.mode !== "playing" || siltPuffs.length === 0) {
      return;
    }
    ctx.save();
    for (let i = 0; i < siltPuffs.length; i += 1) {
      const s = siltPuffs[i];
      const alpha = Math.max(0, s.life / s.maxLife) * 0.36;
      ctx.fillStyle = `rgba(176, 206, 198, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function reset() {
    siltPuffs.length = 0;
  }

  GS.physics = {
    CONSTANTS,
    reset,
    update,
    render,
    getCurrentAt,
    getFluidDragFactor,
    isSupportingNormal,
    resolveImpulse,
    getSubstepCount,
    getSurfaceFriction,
    emitSiltPuff,
  };
})(window);
