(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  const PLAYER_CONFIG = Object.freeze({
    spawnX: 290,
    spawnY: 280,
    radius: 20,
    topBoundary: 44,
    sideMargin: 26,

    // Smooth underwater movement tuning
    accel: 680,
    maxSpeed: 235,
    drag: 3.1,
    buoyancyFreq: 1.9,
    buoyancyStrength: 18,

    // Swim boost (Space / Shift)
    boostImpulse: 440,
    boostDuration: 0.24,
    boostCooldown: 1.25,
    boostMaxSpeed: 420,
  });

  const player = {
    x: PLAYER_CONFIG.spawnX,
    y: PLAYER_CONFIG.spawnY,
    vx: 0,
    vy: 0,
    radius: PLAYER_CONFIG.radius,
    facing: 1, // 1 = right, -1 = left
    aimAngle: 0,
    swimPhase: 0,
    speed: 0,

    // Boost state
    boostTimer: 0,
    boostCooldownTimer: 0,

    // Collision feedback
    hitFlash: 0,
    lastBumpTime: 0,
    collidingSurface: null,
    isGrounded: false,
    groundNormal: { x: 0, y: -1 },
  };

  // Exhaust bubbles & collision bump ripples
  const trailBubbles = [];
  const bumpRipples = [];
  let bubbleSpawnAccum = 0;

  function reset() {
    player.x = PLAYER_CONFIG.spawnX;
    player.y = PLAYER_CONFIG.spawnY;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.aimAngle = 0;
    player.swimPhase = 0;
    player.speed = 0;
    player.boostTimer = 0;
    player.boostCooldownTimer = 0;
    player.hitFlash = 0;
    player.collidingSurface = null;
    player.isGrounded = false;
    player.groundNormal = { x: 0, y: -1 };

    trailBubbles.length = 0;
    bumpRipples.length = 0;
    bubbleSpawnAccum = 0;

    state.entities.player = player;
  }

  function spawnBubble(x, y, radius, vx, vy, life) {
    if (trailBubbles.length > 64) {
      trailBubbles.shift();
    }
    trailBubbles.push({ x, y, r: radius, vx, vy, life, maxLife: life });
  }

  function emitBumpFeedback(nx, ny, speed) {
    if (speed < 55) {
      return;
    }
    const now = state.time.elapsed;
    if (now - player.lastBumpTime < 0.16) {
      return;
    }
    player.lastBumpTime = now;
    player.hitFlash = Math.min(1, speed / 240);

    bumpRipples.push({
      x: player.x - nx * player.radius,
      y: player.y - ny * player.radius,
      r: 4,
      maxR: 26 + Math.min(18, speed * 0.08),
      alpha: 0.72,
    });

    // Subtle soft collision water-tap if audio unlocked
    if (GS.audio && !state.audio.muted && state.audio.sfxVolume > 0 && speed > 90) {
      GS.audio.playHover();
    }
  }

  function triggerBoost(dirX, dirY) {
    if (player.boostCooldownTimer > 0) {
      return;
    }

    let bx = dirX;
    let by = dirY;
    const len = Math.hypot(bx, by);
    if (len < 0.05) {
      // Boost along current aim direction when no directional input is held
      bx = Math.cos(player.aimAngle);
      by = Math.sin(player.aimAngle);
    } else {
      bx /= len;
      by /= len;
    }

    player.vx = bx * PLAYER_CONFIG.boostImpulse;
    player.vy = by * PLAYER_CONFIG.boostImpulse;
    player.boostTimer = PLAYER_CONFIG.boostDuration;
    player.boostCooldownTimer = PLAYER_CONFIG.boostCooldown;

    for (let i = 0; i < 10; i += 1) {
      const spread = (Math.random() - 0.5) * 0.9;
      const spd = 40 + Math.random() * 85;
      const ang = Math.atan2(-by, -bx) + spread;
      spawnBubble(
        player.x - bx * 16 + (Math.random() - 0.5) * 10,
        player.y - by * 12 + (Math.random() - 0.5) * 10,
        2.2 + Math.random() * 3.8,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 20,
        0.55 + Math.random() * 0.45
      );
    }

    if (GS.audio) {
      GS.audio.playClick();
    }
  }

  // Exact circle-vs-oriented-AABB resolution in the sunken galleon's local space
  function resolveGalleonCollisions() {
    const uw = GS.underwater;
    if (!uw || !uw.GALLEON_TRANSFORM || !uw.GALLEON_COLLIDERS) {
      return;
    }

    const { x: gx, y: gy, angle } = uw.GALLEON_TRANSFORM;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const invCos = Math.cos(angle);
    const invSin = Math.sin(angle);

    for (let i = 0; i < uw.GALLEON_COLLIDERS.length; i += 1) {
      const box = uw.GALLEON_COLLIDERS[i];

      // Transform player center into galleon local frame
      const dx = player.x - gx;
      const dy = player.y - gy;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;

      // Closest point on axis-aligned local box
      const cx = Math.max(box.x, Math.min(lx, box.x + box.w));
      const cy = Math.max(box.y, Math.min(ly, box.y + box.h));

      let distX = lx - cx;
      let distY = ly - cy;
      let distSq = distX * distX + distY * distY;

      if (distSq >= player.radius * player.radius) {
        continue;
      }

      let pushX = 0;
      let pushY = 0;
      let pen = 0;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        pushX = distX / dist;
        pushY = distY / dist;
        pen = player.radius - dist;
      } else {
        // Center is inside the box; eject along nearest face
        const dLeft = Math.abs(lx - box.x);
        const dRight = Math.abs(box.x + box.w - lx);
        const dTop = Math.abs(ly - box.y);
        const dBottom = Math.abs(box.y + box.h - ly);
        const minD = Math.min(dLeft, dRight, dTop, dBottom);
        if (minD === dTop) {
          pushX = 0;
          pushY = -1;
          pen = dTop + player.radius;
        } else if (minD === dBottom) {
          pushX = 0;
          pushY = 1;
          pen = dBottom + player.radius;
        } else if (minD === dLeft) {
          pushX = -1;
          pushY = 0;
          pen = dLeft + player.radius;
        } else {
          pushX = 1;
          pushY = 0;
          pen = dRight + player.radius;
        }
      }

      // Rotate push normal back to world space
      const wxN = pushX * invCos - pushY * invSin;
      const wyN = pushX * invSin + pushY * invCos;

      player.x += wxN * pen;
      player.y += wyN * pen;

      // Remove inward velocity component with unified impulse & wood friction
      const impact = GS.physics
        ? GS.physics.resolveImpulse(player, wxN, wyN, 0, 0, 0.14, 0.22, 0)
        : -(player.vx * wxN + player.vy * wyN);
      if (impact > 0) {
        emitBumpFeedback(wxN, wyN, impact);
        if (GS.physics) {
          GS.physics.emitSiltPuff(
            player.x - wxN * player.radius,
            player.y - wyN * player.radius,
            wxN,
            wyN,
            impact
          );
        }
      }

      if (GS.physics && GS.physics.isSupportingNormal(wxN, wyN)) {
        player.isGrounded = true;
        player.groundNormal = { x: wxN, y: wyN };
      }
      player.collidingSurface = box.name;
    }
  }

  // Smooth collision against rounded seabed rocks
  function resolveRockCollisions() {
    const uw = GS.underwater;
    if (!uw || !uw.ROCKS) {
      return;
    }

    for (let i = 0; i < uw.ROCKS.length; i += 1) {
      const r = uw.ROCKS[i];
      // Treat top half-ellipse crown as a solid boulder collider
      const rx = r.rx + player.radius * 0.72;
      const ry = r.ry + player.radius * 0.72;
      const dx = player.x - r.x;
      const dy = player.y - r.y;

      if (dy > 8) continue;

      const normDist = Math.hypot(dx / rx, dy / ry);
      if (normDist < 1 && normDist > 0.0001) {
        const pushFactor = 1 / normDist;
        const targetX = r.x + dx * pushFactor;
        const targetY = r.y + dy * pushFactor;
        const nx = (targetX - player.x) / Math.hypot(targetX - player.x, targetY - player.y || 1);
        const ny = (targetY - player.y) / Math.hypot(targetX - player.x, targetY - player.y || 1);

        player.x = targetX;
        player.y = targetY;

        const impact = GS.physics
          ? GS.physics.resolveImpulse(player, nx, ny, 0, 0, 0.12, 0.24, 0)
          : -(player.vx * nx + player.vy * ny);
        if (impact > 0) {
          emitBumpFeedback(nx, ny, impact);
          if (GS.physics) {
            GS.physics.emitSiltPuff(
              player.x - nx * player.radius,
              player.y - ny * player.radius,
              nx,
              ny,
              impact
            );
          }
        }
        if (GS.physics && GS.physics.isSupportingNormal(nx, ny)) {
          player.isGrounded = true;
          player.groundNormal = { x: nx, y: ny };
        }
        player.collidingSurface = "rock";
      }
    }
  }

  function resolveWorldBoundaries() {
    const minX = PLAYER_CONFIG.sideMargin + player.radius;
    const maxX = WIDTH - PLAYER_CONFIG.sideMargin - player.radius;
    const minY = PLAYER_CONFIG.topBoundary + player.radius;

    if (player.x < minX) {
      player.x = minX;
      if (player.vx < 0) {
        emitBumpFeedback(1, 0, -player.vx);
        player.vx *= -0.18;
      }
      if (GS.physics && GS.physics.isSupportingNormal(1, 0)) {
        player.isGrounded = true;
        player.groundNormal = { x: 1, y: 0 };
      }
      player.collidingSurface = "boundary";
    } else if (player.x > maxX) {
      player.x = maxX;
      if (player.vx > 0) {
        emitBumpFeedback(-1, 0, player.vx);
        player.vx *= -0.18;
      }
      if (GS.physics && GS.physics.isSupportingNormal(-1, 0)) {
        player.isGrounded = true;
        player.groundNormal = { x: -1, y: 0 };
      }
      player.collidingSurface = "boundary";
    }

    if (player.y < minY) {
      player.y = minY;
      if (player.vy < 0) {
        emitBumpFeedback(0, 1, -player.vy);
        player.vy *= -0.18;
      }
      if (GS.physics && GS.physics.isSupportingNormal(0, 1)) {
        player.isGrounded = true;
        player.groundNormal = { x: 0, y: 1 };
      }
      player.collidingSurface = "surface";
    }

    // Curved seafloor contour boundary matching the visual seabed
    const floorY = GS.underwater
      ? GS.underwater.getSeafloorY(player.x) - player.radius * 0.72
      : HEIGHT - 102;
    if (player.y > floorY) {
      player.y = floorY;
      const impact = GS.physics
        ? GS.physics.resolveImpulse(player, 0, -1, 0, 0, 0.1, 0.28, 0)
        : Math.max(0, player.vy);
      if (impact > 0) {
        emitBumpFeedback(0, -1, impact);
        if (GS.physics) {
          GS.physics.emitSiltPuff(player.x, floorY + player.radius * 0.7, 0, -1, impact);
        }
      }
      if (GS.physics && GS.physics.isSupportingNormal(0, -1)) {
        player.isGrounded = true;
        player.groundNormal = { x: 0, y: -1 };
      }
      player.collidingSurface = "seafloor";
    }
  }

  function updateEffects(dt) {
    for (let i = trailBubbles.length - 1; i >= 0; i -= 1) {
      const b = trailBubbles[i];
      b.life -= dt;
      if (b.life <= 0) {
        trailBubbles.splice(i, 1);
        continue;
      }
      const g = GS.gravity ? GS.gravity.getVector() : { gx: 0, gy: 1 };
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // Exhaled bubbles rise strictly opposite to active gravity direction
      b.vx -= g.gx * 52 * dt;
      b.vy -= g.gy * 52 * dt;
      b.vx *= Math.max(0, 1 - dt * 1.8);
      b.vy *= Math.max(0, 1 - dt * 0.4);
    }

    for (let i = bumpRipples.length - 1; i >= 0; i -= 1) {
      const rp = bumpRipples[i];
      rp.r += 78 * dt;
      rp.alpha -= 2.1 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        bumpRipples.splice(i, 1);
      }
    }

    if (player.hitFlash > 0) {
      player.hitFlash = Math.max(0, player.hitFlash - dt * 4.5);
    }
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    const keys = state.input.keys;
    const pointer = state.input.pointer;

    // 1. Gather keyboard directional thrust
    let inputX = 0;
    let inputY = 0;
    if (keys.KeyA || keys.ArrowLeft) inputX -= 1;
    if (keys.KeyD || keys.ArrowRight) inputX += 1;
    if (keys.KeyW || keys.ArrowUp) inputY -= 1;
    if (keys.KeyS || keys.ArrowDown) inputY += 1;

    // 2. Normalize keyboard input so diagonals aren't faster
    const kbMag = Math.hypot(inputX, inputY);
    if (kbMag > 1) {
      inputX /= kbMag;
      inputY /= kbMag;
    }

    // 3. Mouse-hold swim toward cursor (disabled while operating sextant or mirror)
    const sextantBusy =
      (GS.sextant && GS.sextant.isPointerCaptured()) ||
      (GS.mirrors && GS.mirrors.isPointerCaptured());
    if (pointer.isDown && pointer.inside && !sextantBusy) {
      const mdx = pointer.x - player.x;
      const mdy = pointer.y - player.y;
      const dist = Math.hypot(mdx, mdy);
      if (dist > 14) {
        const weight = Math.min(1, dist / 65);
        inputX += (mdx / dist) * weight;
        inputY += (mdy / dist) * weight;
        const sumMag = Math.hypot(inputX, inputY);
        if (sumMag > 1) {
          inputX /= sumMag;
          inputY /= sumMag;
        }
      }
    }

    // 4. Smooth aim angle toward pointer cursor (fallback to movement vector)
    const adx = pointer.x - player.x;
    const ady = pointer.y - player.y;
    if (pointer.inside && !sextantBusy && Math.hypot(adx, ady) > 8) {
      player.aimAngle = Math.atan2(ady, adx);
    } else if (Math.hypot(player.vx, player.vy) > 12) {
      player.aimAngle = Math.atan2(player.vy, player.vx);
    }

    // Smooth facing direction with slight hysteresis so diver never flickers
    const cosAim = Math.cos(player.aimAngle);
    if (cosAim > 0.14) {
      player.facing = 1;
    } else if (cosAim < -0.14) {
      player.facing = -1;
    }

    // 5. Timers & Boost activation (Space / Shift)
    if (player.boostCooldownTimer > 0) {
      player.boostCooldownTimer = Math.max(0, player.boostCooldownTimer - dt);
    }
    if (player.boostTimer > 0) {
      player.boostTimer = Math.max(0, player.boostTimer - dt);
    }
    if (keys.Space || keys.ShiftLeft || keys.ShiftRight) {
      triggerBoost(inputX, inputY);
    }

    // 6. Apply underwater thrust, gravity, subtle ocean current, buoyancy, and drag
    const g = GS.gravity ? GS.gravity.getVector() : { gx: 0, gy: 1 };
    const gAccel = GS.gravity ? GS.gravity.GRAVITY_ACCEL : 0;
    const inSafeLane = GS.sealanes && GS.sealanes.isPlayerInSafeLane();
    const laneMult = inSafeLane ? 1.35 : 1;

    // Gentle environmental ocean current drift (calmer when grounded or in safe lane)
    if (GS.physics && !player.isGrounded) {
      const cur = GS.physics.getCurrentAt(player.x, player.y, state.time.elapsed);
      const curScale = inSafeLane ? 0.3 : 1;
      player.vx += cur.vx * curScale * dt;
      player.vy += cur.vy * curScale * dt;
    }

    // Slight gravity-aware push-off impulse when boosting off a surface
    const boostReady = player.boostCooldownTimer <= 0;
    if (keys.Space && boostReady && player.isGrounded) {
      player.vx += player.groundNormal.x * 95;
      player.vy += player.groundNormal.y * 95;
    }

    player.vx += (inputX * PLAYER_CONFIG.accel * laneMult + g.gx * gAccel) * dt;
    player.vy += (inputY * PLAYER_CONFIG.accel * laneMult + g.gy * gAccel) * dt;

    if (Math.hypot(inputX, inputY) < 0.05 && player.boostTimer <= 0) {
      const bob = Math.sin(state.time.elapsed * PLAYER_CONFIG.buoyancyFreq);
      player.vx -= g.gx * bob * PLAYER_CONFIG.buoyancyStrength * dt;
      player.vy -= g.gy * bob * PLAYER_CONFIG.buoyancyStrength * dt;
    }

    const dragMult = GS.physics ? GS.physics.getFluidDragFactor(player.y) : 1;
    const damping = Math.exp(-PLAYER_CONFIG.drag * dragMult * dt);
    player.vx *= damping;
    player.vy *= damping;

    // Speed clamp (higher allowance during active boost or inside safe sea lane)
    const speedCap =
      player.boostTimer > 0
        ? PLAYER_CONFIG.boostMaxSpeed
        : PLAYER_CONFIG.maxSpeed * laneMult;
    const curSpeed = Math.hypot(player.vx, player.vy);
    if (curSpeed > speedCap) {
      const scale = speedCap / curSpeed;
      player.vx *= scale;
      player.vy *= scale;
    }

    // 7 & 8. Adaptive sub-stepped integration + collision resolution (zero tunneling)
    const substeps = GS.physics ? GS.physics.getSubstepCount(curSpeed, dt) : 1;
    const subDt = dt / substeps;
    player.collidingSurface = null;
    player.isGrounded = false;
    for (let step = 0; step < substeps; step += 1) {
      player.x += player.vx * subDt;
      player.y += player.vy * subDt;
      resolveGalleonCollisions();
      resolveRockCollisions();
      resolveWorldBoundaries();
    }

    player.speed = Math.hypot(player.vx, player.vy);
    player.swimPhase += dt * (2.6 + player.speed * 0.048);

    // 9. Spawn exhaled bubbles rising opposite to current gravity vector
    const bg = GS.gravity ? GS.gravity.getVector() : { gx: 0, gy: 1 };
    bubbleSpawnAccum += dt * (player.boostTimer > 0 ? 18 : 2.6 + player.speed * 0.032);
    while (bubbleSpawnAccum >= 1) {
      bubbleSpawnAccum -= 1;
      spawnBubble(
        player.x + player.facing * 6 + (Math.random() - 0.5) * 4,
        player.y - 12 + (Math.random() - 0.5) * 4,
        1.5 + Math.random() * 2.8,
        -player.vx * 0.14 - bg.gx * 26 + (Math.random() - 0.5) * 14,
        -bg.gy * (24 + Math.random() * 26),
        0.6 + Math.random() * 0.65
      );
    }

    updateEffects(dt);
  }

  function drawSpotlightBeam(ctx) {
    ctx.save();
    ctx.translate(player.x, player.y - 4);
    ctx.rotate(player.aimAngle);

    const beamLen = 270;
    const spread = 0.28;
    const beamGrad = ctx.createRadialGradient(12, 0, 8, 12, 0, beamLen);
    beamGrad.addColorStop(0, "rgba(255, 238, 178, 0.34)");
    beamGrad.addColorStop(0.45, "rgba(150, 234, 246, 0.14)");
    beamGrad.addColorStop(1, "rgba(120, 220, 240, 0)");

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.arc(10, 0, beamLen, -spread, spread);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawDiver(ctx) {
    const tilt = Math.max(-0.42, Math.min(0.42, player.vy * 0.0018));
    const finKick = Math.sin(player.swimPhase) * (4 + Math.min(6, player.speed * 0.025));

    ctx.save();
    ctx.translate(player.x, player.y);

    // Subtle blink shimmer during brief post-collision invulnerability
    if (GS.shoals && GS.shoals.state && GS.shoals.state.invulnTimer > 0) {
      ctx.globalAlpha = Math.sin(state.time.elapsed * 26) > 0 ? 0.52 : 0.95;
    }

    // Subtle soft aura behind diver for crisp figure-ground readability
    const inSafeLane = GS.sealanes && GS.sealanes.isPlayerInSafeLane();
    const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 38);
    aura.addColorStop(
      0,
      player.boostTimer > 0
        ? "rgba(127, 224, 234, 0.36)"
        : inSafeLane
        ? "rgba(255, 228, 128, 0.34)"
        : "rgba(127, 224, 234, 0.16)"
    );
    aura.addColorStop(1, "rgba(127, 224, 234, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();

    // Flip horizontally based on aim direction
    ctx.scale(player.facing, 1);
    ctx.rotate(tilt * player.facing);

    // Trailing swim fins (back & front)
    ctx.fillStyle = "#1c4a5c";
    ctx.beginPath();
    ctx.moveTo(-10, 8);
    ctx.quadraticCurveTo(-22, 10 + finKick, -30, 14 + finKick * 1.15);
    ctx.lineTo(-27, 6 + finKick * 0.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#29697d";
    ctx.beginPath();
    ctx.moveTo(-8, 12);
    ctx.quadraticCurveTo(-20, 16 - finKick, -28, 20 - finKick * 1.15);
    ctx.lineTo(-25, 11 - finKick * 0.8);
    ctx.closePath();
    ctx.fill();

    // Pressurized brass air tank on diver's back
    ctx.fillStyle = "#8a6726";
    ctx.strokeStyle = "#e0be66";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-16, -5, 10, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Canvas deep-sea diving suit torso
    ctx.fillStyle = "#2e5466";
    ctx.strokeStyle = "#102836";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8, -2, 18, 19, 6);
    ctx.fill();
    ctx.stroke();

    // Weighted brass belt
    ctx.fillStyle = "#c99b3c";
    ctx.fillRect(-8, 10, 18, 4);
    ctx.fillStyle = "#ffe596";
    ctx.fillRect(0, 9.5, 4, 5);

    // Shoulder brass corselet
    ctx.fillStyle = "#b88a32";
    ctx.beginPath();
    ctx.ellipse(1, -1, 11, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Classic spherical vintage brass diving helmet
    const helmGrad = ctx.createRadialGradient(-2, -14, 2, 1, -10, 13);
    helmGrad.addColorStop(0, "#fae298");
    helmGrad.addColorStop(0.55, "#d4a644");
    helmGrad.addColorStop(1, "#7c5618");
    ctx.fillStyle = helmGrad;
    ctx.strokeStyle = "#3d280b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(1, -10, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing cyan glass faceplate porthole
    ctx.fillStyle = "#5ee3f0";
    ctx.strokeStyle = "#7a5315";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(6.5, -10, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glass specular glint
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.beginPath();
    ctx.arc(5, -12, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Brass arm holding mini sextant arc ahead of chest
    ctx.strokeStyle = "#3f6a7d";
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(6, 4);
    ctx.lineTo(15, 3);
    ctx.stroke();
    ctx.strokeStyle = "#f2d27a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(17, 2, 5.5, -0.8, 1.2);
    ctx.stroke();

    // Subtle impact flash ring when bumping hull or rocks
    if (player.hitFlash > 0) {
      ctx.strokeStyle = `rgba(255, 232, 160, ${player.hitFlash * 0.75})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    // Boost cooldown arc beneath the diver when recharging
    if (player.boostCooldownTimer > 0) {
      const pct = 1 - player.boostCooldownTimer / PLAYER_CONFIG.boostCooldown;
      ctx.save();
      ctx.strokeStyle = "rgba(127, 224, 234, 0.65)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(player.x, player.y + 30, 8, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawAimReticle(ctx) {
    const pointer = state.input.pointer;
    if (
      !pointer.inside ||
      (GS.sextant && GS.sextant.isPointerCaptured()) ||
      (GS.mirrors && GS.mirrors.isPointerCaptured())
    ) {
      return;
    }

    ctx.save();
    ctx.translate(pointer.x, pointer.y);
    ctx.strokeStyle = pointer.isDown
      ? "rgba(247, 223, 148, 0.88)"
      : "rgba(127, 224, 234, 0.62)";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.arc(0, 0, pointer.isDown ? 10 : 13, 0, Math.PI * 2);
    ctx.stroke();

    // Sextant crosshair ticks
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0);
    ctx.lineTo(17, 0);
    ctx.moveTo(0, -17);
    ctx.lineTo(0, -8);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 17);
    ctx.stroke();

    ctx.fillStyle = "rgba(247, 223, 148, 0.9)";
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawEffects(ctx) {
    ctx.save();

    // Exhaled bubble trail
    for (let i = 0; i < trailBubbles.length; i += 1) {
      const b = trailBubbles[i];
      const alpha = Math.max(0, b.life / b.maxLife) * 0.72;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(170, 236, 250, ${alpha * 0.22})`;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(218, 248, 255, ${alpha})`;
      ctx.stroke();
    }

    // Soft collision ripples
    for (let i = 0; i < bumpRipples.length; i += 1) {
      const rp = bumpRipples[i];
      ctx.strokeStyle = `rgba(247, 223, 148, ${Math.max(0, rp.alpha)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function getCurrentDepthMeters() {
    const level = GS.getSelectedLevel();
    const baseDepth = parseInt(level.depth, 10) || 25;
    const normalizedY = Math.max(
      0,
      Math.min(1, (player.y - PLAYER_CONFIG.topBoundary) / (HEIGHT - 140))
    );
    return Math.max(1, Math.round(baseDepth * 0.4 + normalizedY * baseDepth * 0.6));
  }

  function render(ctx) {
    if (state.mode !== "playing") {
      return;
    }

    drawSpotlightBeam(ctx);
    drawEffects(ctx);
    drawDiver(ctx);
    drawAimReticle(ctx);
  }

  reset();

  GS.player = {
    state: player,
    CONFIG: PLAYER_CONFIG,
    reset,
    update,
    render,
    getCurrentDepthMeters,
  };
})(window);
