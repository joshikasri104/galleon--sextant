(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  // Deterministic PRNG so scenery stays cohesive on every reload
  function createRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const rng = createRng(1729);

  // Volumetric sun shafts from surface
  const rays = Array.from({ length: 8 }, (_, i) => ({
    x: 70 + i * 168 + (rng() - 0.5) * 65,
    topWidth: 38 + rng() * 56,
    bottomWidth: 120 + rng() * 145,
    skew: -95 + rng() * 190,
    speed: 0.18 + rng() * 0.24,
    phase: rng() * Math.PI * 2,
    alpha: 0.036 + rng() * 0.052,
  }));

  // Surface wave caustic shimmer ribbons
  const caustics = Array.from({ length: 18 }, (_, i) => ({
    x: (i / 18) * (WIDTH + 160) - 80,
    width: 55 + rng() * 85,
    speed: 0.4 + rng() * 0.5,
    phase: rng() * Math.PI * 2,
  }));

  // Ambient ocean bubbles (far small + near lush bubbles)
  const bubbles = Array.from({ length: 58 }, (_, i) => {
    const isNear = i > 34;
    return {
      x: rng() * WIDTH,
      y: rng() * HEIGHT,
      radius: isNear ? 4 + rng() * 8.5 : 1.6 + rng() * 3.4,
      speedY: isNear ? 20 + rng() * 36 : 10 + rng() * 20,
      wobbleAmp: isNear ? 8 + rng() * 18 : 3 + rng() * 8,
      wobbleFreq: 0.65 + rng() * 1.45,
      phase: rng() * Math.PI * 2,
      alpha: isNear ? 0.34 + rng() * 0.42 : 0.18 + rng() * 0.28,
      layer: isNear ? 1 : 0,
    };
  });

  // Fixed bubble vents anchored to the galleon hull, cargo grate, and lantern
  const ventDefs = [
    { x: 470, y: 540, rate: 0.36, spread: 10 }, // Forward cannon port
    { x: 642, y: 546, rate: 0.24, spread: 18 }, // Lower cargo deck crack
    { x: 896, y: 444, rate: 0.42, spread: 8 },  // Stern lantern vent
    { x: 288, y: 622, rate: 0.48, spread: 12 }, // Buried anchor rocks
  ];
  const ventBubbles = [];
  ventDefs.forEach((v, idx) => {
    for (let j = 0; j < 7; j += 1) {
      ventBubbles.push({
        originX: v.x,
        originY: v.y,
        spread: v.spread,
        x: v.x + (rng() - 0.5) * v.spread,
        y: v.y - rng() * 260,
        radius: 1.5 + rng() * 4.2,
        speedY: 28 + rng() * 34,
        wobbleFreq: 1.4 + rng() * 1.8,
        phase: rng() * Math.PI * 2 + idx,
        maxRise: 210 + rng() * 240,
      });
    }
  });

  // Multi-depth ocean particles (marine snow, bioluminescent motes, bokeh specks)
  const motes = Array.from({ length: 92 }, (_, i) => {
    const isBokeh = i > 78;
    return {
      x: rng() * WIDTH,
      y: rng() * HEIGHT,
      radius: isBokeh ? 3.5 + rng() * 4.5 : 0.7 + rng() * 2.1,
      speedX: (isBokeh ? 4 : -4) + rng() * 14,
      speedY: -5 + rng() * 10,
      phase: rng() * Math.PI * 2,
      hue: rng() > 0.72 ? "gold" : rng() > 0.25 ? "cyan" : "emerald",
      isBokeh,
    };
  });

  // Soft horizontal current streaks showing subtle underwater drift
  const currentStreaks = Array.from({ length: 14 }, () => ({
    x: rng() * WIDTH,
    y: 90 + rng() * (HEIGHT - 190),
    length: 45 + rng() * 90,
    speed: 24 + rng() * 38,
    alpha: 0.04 + rng() * 0.055,
    phase: rng() * Math.PI * 2,
  }));

  // Layered kelp forests (far muted depth + foreground lush strands)
  const kelpBack = [
    { x: 112, height: 320, width: 13, phase: 0.6, speed: 0.68 },
    { x: 158, height: 270, width: 12, phase: 1.8, speed: 0.74 },
    { x: 242, height: 210, width: 10, phase: 2.9, speed: 0.8 },
    { x: 998, height: 255, width: 11, phase: 0.3, speed: 0.7 },
    { x: 1068, height: 340, width: 14, phase: 1.5, speed: 0.66 },
    { x: 1128, height: 295, width: 13, phase: 2.4, speed: 0.76 },
  ];

  const kelpFront = [
    { x: 34, height: 330, width: 16, phase: 0.2, speed: 0.82 },
    { x: 74, height: 420, width: 19, phase: 1.3, speed: 0.7 },
    { x: 122, height: 245, width: 13, phase: 2.5, speed: 0.94 },
    { x: 1152, height: 255, width: 14, phase: 0.9, speed: 0.9 },
    { x: 1204, height: 410, width: 19, phase: 2.0, speed: 0.68 },
    { x: 1246, height: 315, width: 16, phase: 3.0, speed: 0.85 },
  ];

  // Coral clusters tucked along seafloor ridges & hull base
  const corals = [
    { x: 195, y: 632, type: "fan", scale: 1.05, color: "#cf6f6a", phase: 0.4 },
    { x: 294, y: 626, type: "stag", scale: 0.95, color: "#d9a259", phase: 1.1 },
    { x: 356, y: 634, type: "anemone", scale: 0.85, color: "#4ac7be", phase: 2.0 },
    { x: 540, y: 626, type: "anemone", scale: 0.72, color: "#e58c73", phase: 0.8 },
    { x: 778, y: 626, type: "stag", scale: 0.82, color: "#54b8a6", phase: 1.9 },
    { x: 924, y: 616, type: "fan", scale: 1.15, color: "#c9768d", phase: 2.7 },
    { x: 980, y: 628, type: "stag", scale: 1.0, color: "#d99a4e", phase: 0.5 },
    { x: 1088, y: 636, type: "anemone", scale: 0.92, color: "#5ad4c8", phase: 1.6 },
  ];

  // Seagrass tufts along the sandy floor
  const seaGrass = Array.from({ length: 26 }, (_, i) => ({
    x: 90 + (i / 25) * (WIDTH - 180) + (rng() - 0.5) * 28,
    blades: 3 + Math.floor(rng() * 3),
    height: 22 + rng() * 32,
    phase: rng() * Math.PI * 2,
    speed: 1.1 + rng() * 0.7,
    hue: rng() > 0.45 ? "rgba(24, 114, 108, 0.72)" : "rgba(18, 92, 96, 0.68)",
  }));

  // Distant fish schools + slow gliding manta ray
  const fishSchool = Array.from({ length: 14 }, (_, i) => {
    const isFar = i < 6;
    return {
      x: rng() * WIDTH,
      y: isFar ? 140 + rng() * 190 : 220 + rng() * 220,
      scale: isFar ? 0.36 + rng() * 0.25 : 0.58 + rng() * 0.44,
      speed: isFar ? 10 + rng() * 12 : 18 + rng() * 22,
      dir: i % 3 === 0 ? -1 : 1,
      phase: rng() * Math.PI * 2,
      isFar,
    };
  });

  const manta = {
    x: WIDTH * 0.76,
    y: 192,
    speed: 16,
    dir: -1,
    scale: 0.85,
  };

  // Floor rocks and shells
  const rocks = [
    { x: 164, y: 656, rx: 64, ry: 28, shade: "#082233" },
    { x: 248, y: 668, rx: 46, ry: 22, shade: "#0a2a3c" },
    { x: 382, y: 670, rx: 38, ry: 18, shade: "#071f2f" },
    { x: 896, y: 664, rx: 58, ry: 26, shade: "#082334" },
    { x: 968, y: 674, rx: 42, ry: 20, shade: "#0a2b3d" },
    { x: 1094, y: 666, rx: 68, ry: 28, shade: "#072030" },
  ];

  const parallax = { x: 0, y: 0 };

  // Single source of truth for galleon placement & solid collision boxes
  const GALLEON_TRANSFORM = Object.freeze({
    x: WIDTH * 0.5,
    y: 520,
    angle: -0.045,
  });

  // Oriented rectangles in galleon local space (matches drawSunkenGalleon 1:1)
  const GALLEON_COLLIDERS = Object.freeze([
    { name: "hull", x: -214, y: -24, w: 454, h: 120 },
    { name: "main-deck", x: -158, y: -36, w: 270, h: 14 },
    { name: "forecastle", x: -246, y: -68, w: 80, h: 46 },
    { name: "quarterdeck", x: 112, y: -90, w: 140, h: 68 },
    { name: "deck-crate", x: -124, y: -56, w: 26, h: 20 },
  ]);

  function getWorldParallax(factor) {
    return state.mode === "playing" ? 0 : parallax.x * factor;
  }

  function getWorldParallaxY(factor) {
    return state.mode === "playing" ? 0 : parallax.y * factor;
  }

  // Approximate cubic bezier seabed surface height matching drawNearSeafloor
  function getSeafloorY(x) {
    const clampedX = Math.max(0, Math.min(WIDTH, x));
    const u = clampedX / WIDTH;
    // Matches contour flowing gently across HEIGHT - 110 .. HEIGHT - 90
    const ridge1 = Math.sin(u * Math.PI * 2.1 + 0.35) * 14;
    const ridge2 = Math.cos(u * Math.PI * 4.2 - 0.5) * 5;
    return HEIGHT - 102 - ridge1 + ridge2;
  }

  function update(dt) {
    const targetPx = (state.input.pointer.x / WIDTH - 0.5) * 2;
    const targetPy = (state.input.pointer.y / HEIGHT - 0.5) * 2;
    const smooth = Math.min(1, dt * 3.2);
    parallax.x += (targetPx - parallax.x) * smooth;
    parallax.y += (targetPy - parallax.y) * smooth;

    const g =
      state.mode === "playing" && GS.gravity
        ? GS.gravity.getVector()
        : { gx: 0, gy: 1 };

    for (let i = 0; i < bubbles.length; i += 1) {
      const b = bubbles[i];
      // Ambient bubbles rise strictly opposite to active gravity direction
      b.x -= g.gx * b.speedY * dt;
      b.y -= g.gy * b.speedY * dt;
      if (b.y < -b.radius * 2) {
        b.y = HEIGHT + b.radius * 2;
        b.x = (b.x + 173 + i * 29) % WIDTH;
      } else if (b.y > HEIGHT + b.radius * 2) {
        b.y = -b.radius * 2;
        b.x = (b.x + 173 + i * 29) % WIDTH;
      }
      if (b.x < -b.radius * 2) {
        b.x = WIDTH + b.radius * 2;
        b.y = (b.y + 137 + i * 19) % HEIGHT;
      } else if (b.x > WIDTH + b.radius * 2) {
        b.x = -b.radius * 2;
        b.y = (b.y + 137 + i * 19) % HEIGHT;
      }
    }

    for (let i = 0; i < ventBubbles.length; i += 1) {
      const vb = ventBubbles[i];
      vb.y -= vb.speedY * dt;
      if (vb.originY - vb.y > vb.maxRise) {
        vb.y = vb.originY;
        vb.x = vb.originX + Math.sin(state.time.elapsed * 2.1 + i) * vb.spread;
      }
    }

    for (let i = 0; i < motes.length; i += 1) {
      const m = motes[i];
      const cur =
        state.mode === "playing" && GS.physics
          ? GS.physics.getCurrentAt(m.x, m.y, state.time.elapsed)
          : { vx: 0, vy: 0 };
      m.x += (m.speedX + cur.vx * 0.45) * dt;
      m.y += (m.speedY + cur.vy * 0.45) * dt;
      if (m.x < -12) m.x = WIDTH + 12;
      if (m.x > WIDTH + 12) m.x = -12;
      if (m.y < -12) m.y = HEIGHT + 12;
      if (m.y > HEIGHT + 12) m.y = -12;
    }

    for (let i = 0; i < currentStreaks.length; i += 1) {
      const cs = currentStreaks[i];
      cs.x += cs.speed * dt;
      if (cs.x - cs.length > WIDTH + 40) {
        cs.x = -cs.length - 40;
        cs.y = 85 + ((i * 53 + state.time.elapsed * 11) % (HEIGHT - 190));
      }
    }

    for (let i = 0; i < fishSchool.length; i += 1) {
      const f = fishSchool[i];
      f.x += f.speed * f.dir * dt;
      if (f.dir > 0 && f.x > WIDTH + 80) f.x = -80;
      if (f.dir < 0 && f.x < -80) f.x = WIDTH + 80;
    }

    manta.x += manta.speed * manta.dir * dt;
    if (manta.dir < 0 && manta.x < -140) {
      manta.x = WIDTH + 140;
    } else if (manta.dir > 0 && manta.x > WIDTH + 140) {
      manta.x = -140;
    }
  }

  function drawBackdrop(ctx, tint, t) {
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, tint.top);
    bg.addColorStop(0.46, tint.mid);
    bg.addColorStop(1, tint.bottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Sunlit surface caustic glow from above
    const glow = ctx.createRadialGradient(
      WIDTH * 0.5 + parallax.x * -18,
      -90,
      30,
      WIDTH * 0.5,
      90,
      WIDTH * 0.65
    );
    glow.addColorStop(0, "rgba(128, 232, 248, 0.36)");
    glow.addColorStop(0.42, "rgba(38, 134, 166, 0.14)");
    glow.addColorStop(1, "rgba(3, 14, 25, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Animated shimmering ocean surface band at top edge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= WIDTH; x += 32) {
      const waveY =
        16 +
        Math.sin(x * 0.012 + t * 1.1) * 6 +
        Math.cos(x * 0.025 - t * 0.7) * 3;
      ctx.lineTo(x, waveY);
    }
    ctx.lineTo(WIDTH, 0);
    ctx.closePath();
    const surfGrad = ctx.createLinearGradient(0, 0, 0, 32);
    surfGrad.addColorStop(0, "rgba(182, 246, 255, 0.34)");
    surfGrad.addColorStop(1, "rgba(76, 188, 212, 0)");
    ctx.fillStyle = surfGrad;
    ctx.fill();
    ctx.restore();
  }

  function drawNauticalChartWatermark(ctx, t) {
    ctx.save();
    const cx = WIDTH * 0.5 + parallax.x * -4;
    const cy = HEIGHT * 0.44 + parallax.y * -4;
    ctx.strokeStyle = "rgba(127, 224, 234, 0.045)";
    ctx.lineWidth = 1;

    // Subtle latitude/longitude arcs in the distant water
    ctx.beginPath();
    ctx.arc(cx, cy, 420, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([6, 12]);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(WIDTH, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);

    // Faint compass rose in upper-right distance (navigation decor)
    const rx = WIDTH - 148 + parallax.x * -6;
    const ry = 152 + parallax.y * -5;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(Math.sin(t * 0.12) * 0.04);
    ctx.strokeStyle = "rgba(224, 190, 102, 0.14)";
    ctx.fillStyle = "rgba(224, 190, 102, 0.09)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const len = i % 2 === 0 ? 44 : 28;
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = "rgba(247, 223, 148, 0.22)";
    ctx.font = '600 10px "Palatino Linotype", Georgia, serif';
    ctx.textAlign = "center";
    ctx.fillText("N", 0, -54);
    ctx.fillText("S", 0, 62);
    ctx.fillText("E", 58, 4);
    ctx.fillText("W", -58, 4);
    ctx.restore();

    ctx.restore();
  }

  function drawGodRays(ctx, t) {
    ctx.save();
    for (let i = 0; i < rays.length; i += 1) {
      const r = rays[i];
      const sway = Math.sin(t * r.speed + r.phase) * 32;
      const topX = r.x + sway + parallax.x * -14;
      const bottomX =
        topX + r.skew + Math.cos(t * r.speed * 0.8 + r.phase) * 44;
      const pulse = 0.72 + Math.sin(t * r.speed * 1.3 + r.phase) * 0.28;
      const breath = 0.88 + Math.sin(t * 0.45 + i * 0.8) * 0.12;

      const grad = ctx.createLinearGradient(topX, 0, bottomX, HEIGHT * 0.92);
      grad.addColorStop(0, `rgba(176, 244, 255, ${r.alpha * pulse * breath * 1.8})`);
      grad.addColorStop(0.55, `rgba(110, 214, 236, ${r.alpha * pulse * breath * 0.82})`);
      grad.addColorStop(1, "rgba(10, 48, 68, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topX - r.topWidth / 2, -20);
      ctx.lineTo(topX + r.topWidth / 2, -20);
      ctx.lineTo(bottomX + r.bottomWidth / 2, HEIGHT * 0.94);
      ctx.lineTo(bottomX - r.bottomWidth / 2, HEIGHT * 0.94);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMantaRay(ctx, t) {
    ctx.save();
    const bob = Math.sin(t * 0.9) * 14;
    const flap = Math.sin(t * 2.1) * 12;
    ctx.translate(manta.x + parallax.x * -9, manta.y + bob + parallax.y * -4);
    ctx.scale(manta.dir * manta.scale, manta.scale);
    ctx.fillStyle = "rgba(6, 26, 44, 0.36)";

    ctx.beginPath();
    ctx.moveTo(42, 0); // head
    ctx.quadraticCurveTo(10, -28 + flap * 0.5, -24, -46 + flap);
    ctx.quadraticCurveTo(-8, -8, -46, 0);
    ctx.quadraticCurveTo(-8, 8, -24, 34 - flap * 0.45);
    ctx.quadraticCurveTo(12, 24 - flap * 0.35, 42, 0);
    ctx.fill();

    // Long slender tail
    ctx.strokeStyle = "rgba(6, 26, 44, 0.32)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-44, 0);
    ctx.quadraticCurveTo(-78, Math.sin(t * 2.4) * 6, -110, Math.sin(t * 2.4 + 1) * 9);
    ctx.stroke();

    ctx.restore();
  }

  function drawFish(ctx, t, farLayer) {
    ctx.save();
    ctx.fillStyle = farLayer ? "rgba(8, 32, 50, 0.28)" : "rgba(10, 42, 62, 0.5)";
    for (let i = 0; i < fishSchool.length; i += 1) {
      const f = fishSchool[i];
      if (f.isFar !== farLayer) continue;
      const bob = Math.sin(t * 1.5 + f.phase) * 7;
      const pFactor = farLayer ? -6 : -11;
      ctx.save();
      ctx.translate(f.x + parallax.x * pFactor, f.y + bob + parallax.y * -4);
      ctx.scale(f.dir * f.scale, f.scale);

      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const tailWag = Math.sin(t * 6.5 + f.phase) * 2.8;
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(-27, -7 + tailWag);
      ctx.lineTo(-23, tailWag * 0.3);
      ctx.lineTo(-27, 7 + tailWag);
      ctx.closePath();
      ctx.fill();

      // Tiny dorsal fin
      ctx.beginPath();
      ctx.moveTo(-4, -5);
      ctx.lineTo(3, -11);
      ctx.lineTo(7, -5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  function drawFarSeafloor(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(4, 24, 38, 0.68)";
    ctx.beginPath();
    ctx.moveTo(-40, HEIGHT);
    ctx.lineTo(-40, HEIGHT - 142 + parallax.y * -2);
    ctx.bezierCurveTo(
      WIDTH * 0.18,
      HEIGHT - 196 + parallax.y * -2,
      WIDTH * 0.36,
      HEIGHT - 118 + parallax.y * -2,
      WIDTH * 0.56,
      HEIGHT - 146 + parallax.y * -2
    );
    ctx.bezierCurveTo(
      WIDTH * 0.78,
      HEIGHT - 178 + parallax.y * -2,
      WIDTH * 0.9,
      HEIGHT - 114 + parallax.y * -2,
      WIDTH + 40,
      HEIGHT - 152 + parallax.y * -2
    );
    ctx.lineTo(WIDTH + 40, HEIGHT);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawKelpLayer(ctx, strands, t, colorMain, colorLeaf, pFactor) {
    ctx.save();
    for (let i = 0; i < strands.length; i += 1) {
      const k = strands[i];
      const baseX = k.x + parallax.x * pFactor;
      const baseY = HEIGHT + 14;
      const segments = 10;
      const segH = k.height / segments;

      ctx.strokeStyle = colorMain;
      ctx.lineWidth = k.width * 0.42;
      ctx.lineCap = "round";

      ctx.beginPath();
      ctx.moveTo(baseX, baseY);

      let prevX = baseX;
      let prevY = baseY;
      for (let s = 1; s <= segments; s += 1) {
        const frac = s / segments;
        const sway = Math.sin(t * k.speed + k.phase + frac * 2.5) * (24 * frac);
        const nx = baseX + sway;
        const ny = baseY - s * segH;
        const cx = (prevX + nx) * 0.5;
        const cy = (prevY + ny) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, cx, cy);

        // Leaf fronds & tiny buoyant air bladders
        if (s > 1 && s < segments) {
          ctx.save();
          const dir = s % 2 === 0 ? 1 : -1;
          ctx.translate(nx, ny);
          ctx.rotate(dir * (0.42 + Math.sin(t * 1.15 + s + k.phase) * 0.14));
          ctx.fillStyle = colorLeaf;
          ctx.beginPath();
          ctx.ellipse(
            dir * (k.width * 0.92),
            0,
            k.width * 1.15,
            k.width * 0.34,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();

          // Float bladder at frond base
          ctx.fillStyle = "rgba(92, 184, 174, 0.34)";
          ctx.beginPath();
          ctx.arc(dir * 3.5, 0, Math.max(2, k.width * 0.18), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        prevX = nx;
        prevY = ny;
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWoodPlankRect(ctx, x, y, w, h, rows, baseColor, seamColor, highlight) {
    ctx.save();
    ctx.fillStyle = baseColor;
    ctx.fillRect(x, y, w, h);

    // Subtle sunlit top bevel
    if (highlight) {
      ctx.fillStyle = highlight;
      ctx.fillRect(x, y, w, Math.min(3.5, h * 0.25));
    }

    // Horizontal plank seams & staggered vertical joints
    const rowH = h / rows;
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = 1;
    for (let r = 1; r < rows; r += 1) {
      const py = y + r * rowH;
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x + w, py);
      ctx.stroke();
    }
    for (let r = 0; r < rows; r += 1) {
      const py = y + r * rowH;
      const offset = (r % 2) * 34;
      for (let px = x + 38 + offset; px < x + w - 12; px += 72) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + rowH);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawRailing(ctx, x1, y, x2, postStep, brokenIndex) {
    ctx.save();
    const h = 18;
    ctx.strokeStyle = "rgba(116, 86, 52, 0.9)";
    ctx.lineWidth = 3;

    // Posts
    let idx = 0;
    for (let px = x1; px <= x2; px += postStep) {
      if (idx === brokenIndex) {
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + 2, y - 9);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px, y - h);
        ctx.stroke();
      }
      idx += 1;
    }

    // Top rail broken gracefully at brokenIndex
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(148, 110, 68, 0.88)";
    const breakX = x1 + brokenIndex * postStep;
    if (brokenIndex >= 0 && breakX > x1 && breakX < x2) {
      ctx.beginPath();
      ctx.moveTo(x1, y - h);
      ctx.lineTo(breakX - postStep * 0.4, y - h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(breakX + postStep * 0.45, y - h + 2);
      ctx.lineTo(x2, y - h);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(x1, y - h);
      ctx.lineTo(x2, y - h);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShipsWheel(ctx, cx, cy, r, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = "#b98a4a";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r + 5.5), Math.sin(a) * (r + 5.5));
      ctx.stroke();
    }
    ctx.fillStyle = "#e0be66";
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSunkenGalleon(ctx, t) {
    const isPlaying = state.mode === "playing";
    const px = getWorldParallax(-7);
    const py = getWorldParallaxY(-3);

    ctx.save();
    // Centered grand sunken galleon resting gently across the seabed
    ctx.translate(GALLEON_TRANSFORM.x + px, GALLEON_TRANSFORM.y + py);
    ctx.rotate(GALLEON_TRANSFORM.angle);

    const woodBody = isPlaying ? "#3c2a1d" : "#2f2118";
    const woodDeck = isPlaying ? "#60442d" : "#4a3524";
    const seam = "rgba(12, 8, 5, 0.55)";
    const rimLight = "rgba(148, 224, 236, 0.2)";

    // === Masts & Rigging (behind hull lip) ===
    // Main mast
    ctx.fillStyle = "#2b1d14";
    ctx.fillRect(-16, -245, 16, 225);
    // Fore mast
    ctx.fillRect(-142, -198, 13, 178);
    // Mizzen mast (shorter snapped stern mast)
    ctx.fillRect(156, -155, 11, 130);

    // Subtle wood plank highlight down masts
    ctx.fillStyle = "rgba(148, 198, 210, 0.14)";
    ctx.fillRect(-15, -245, 3, 225);
    ctx.fillRect(-141, -198, 2.5, 178);

    // Crow's nest on main mast
    drawWoodPlankRect(ctx, -34, -184, 52, 14, 2, "#3f2b1c", seam, rimLight);

    // Ratline shrouds (angled rigging lines)
    ctx.strokeStyle = "rgba(114, 152, 164, 0.22)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    // Main shrouds
    ctx.moveTo(-8, -222);
    ctx.lineTo(-76, -12);
    ctx.moveTo(-8, -222);
    ctx.lineTo(62, -12);
    // Fore shrouds
    ctx.moveTo(-136, -176);
    ctx.lineTo(-194, -12);
    ctx.moveTo(-136, -176);
    ctx.lineTo(-88, -12);
    // Stay lines connecting masts
    ctx.moveTo(-136, -188);
    ctx.lineTo(-10, -238);
    ctx.moveTo(-136, -168);
    ctx.lineTo(-278, -86);
    ctx.moveTo(160, -142);
    ctx.lineTo(-2, -198);
    ctx.stroke();

    // Yardarms + gently billowing tattered canvas sails
    const sailSway = Math.sin(t * 0.72) * 9;
    // Main yardarm & sail
    ctx.save();
    ctx.translate(-8, -146);
    ctx.rotate(0.08);
    ctx.fillStyle = "#3a271a";
    ctx.fillRect(-94, -4, 188, 8);
    ctx.fillStyle = isPlaying
      ? "rgba(130, 154, 158, 0.24)"
      : "rgba(98, 136, 152, 0.19)";
    ctx.beginPath();
    ctx.moveTo(-82, 4);
    ctx.lineTo(80, 4);
    ctx.quadraticCurveTo(64 + sailSway, 56, 48, 82);
    ctx.lineTo(8 + sailSway * 0.6, 56);
    ctx.lineTo(-18 + sailSway * 0.3, 92);
    ctx.quadraticCurveTo(-68 + sailSway * 0.4, 52, -82, 4);
    ctx.fill();
    ctx.restore();

    // Fore yardarm & sail
    ctx.save();
    ctx.translate(-135, -122);
    ctx.rotate(-0.07);
    ctx.fillStyle = "#362418";
    ctx.fillRect(-68, -3.5, 136, 7);
    ctx.fillStyle = isPlaying
      ? "rgba(126, 152, 158, 0.22)"
      : "rgba(92, 130, 146, 0.17)";
    ctx.beginPath();
    ctx.moveTo(-58, 3.5);
    ctx.lineTo(56, 3.5);
    ctx.quadraticCurveTo(42 + sailSway * 0.8, 38, 28, 60);
    ctx.lineTo(-14 + sailSway * 0.5, 42);
    ctx.quadraticCurveTo(-48 + sailSway * 0.4, 34, -58, 3.5);
    ctx.fill();
    ctx.restore();

    // Bowsprit jutting forward-left
    ctx.save();
    ctx.strokeStyle = "#352418";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-212, -24);
    ctx.lineTo(-332, -96);
    ctx.stroke();
    ctx.strokeStyle = "rgba(148, 214, 228, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-214, -27);
    ctx.lineTo(-330, -98);
    ctx.stroke();
    ctx.restore();

    // === Main Curved Galleon Hull ===
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-258, -38); // bow tip
    ctx.quadraticCurveTo(-228, 62, -162, 108);
    ctx.lineTo(192, 108);
    ctx.quadraticCurveTo(256, 72, 276, -54); // stern transom
    ctx.lineTo(246, -86); // poop deck lip
    ctx.lineTo(118, -86);
    ctx.lineTo(106, -32);
    ctx.lineTo(-152, -32);
    ctx.lineTo(-174, -64); // forecastle lip
    ctx.lineTo(-244, -62);
    ctx.closePath();

    ctx.fillStyle = woodBody;
    ctx.fill();

    // Clip horizontal oak hull planking inside the curved hull shape
    ctx.clip();
    drawWoodPlankRect(ctx, -280, -90, 580, 210, 14, woodBody, seam, null);

    // Deeper ambient hull shadow near keel
    const keelShadow = ctx.createLinearGradient(0, -10, 0, 112);
    keelShadow.addColorStop(0, "rgba(0, 0, 0, 0)");
    keelShadow.addColorStop(1, "rgba(2, 10, 18, 0.68)");
    ctx.fillStyle = keelShadow;
    ctx.fillRect(-280, -10, 580, 130);

    // Subtle sunlit underwater rim across upper hull flank
    const hullGlow = ctx.createLinearGradient(0, -86, 0, 10);
    hullGlow.addColorStop(0, "rgba(128, 224, 240, 0.16)");
    hullGlow.addColorStop(1, "rgba(128, 224, 240, 0)");
    ctx.fillStyle = hullGlow;
    ctx.fillRect(-280, -86, 580, 96);

    // Wooden decorative brass/gold hull trim stripes
    ctx.strokeStyle = "rgba(218, 178, 86, 0.42)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-260, -18);
    ctx.quadraticCurveTo(0, 2, 276, -24);
    ctx.stroke();
    ctx.strokeStyle = "rgba(218, 178, 86, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-250, 14);
    ctx.quadraticCurveTo(0, 32, 268, 8);
    ctx.stroke();

    // Exposed cutaway lower cargo deck interior
    ctx.fillStyle = "#160f0a";
    ctx.fillRect(-62, 12, 132, 54);
    ctx.strokeStyle = "#4d3522";
    ctx.lineWidth = 3;
    ctx.strokeRect(-62, 12, 132, 54);
    // Wooden cargo floor planks
    drawWoodPlankRect(ctx, -60, 52, 128, 12, 2, "#4b3321", seam, rimLight);
    // Vertical hull timber ribs inside cutaway
    ctx.fillStyle = "rgba(74, 52, 34, 0.52)";
    for (let rx = -46; rx <= 56; rx += 24) {
      ctx.fillRect(rx, 14, 5, 38);
    }
    // Cargo crate & barrel nestled inside lower deck
    ctx.fillStyle = "#5c4028";
    ctx.fillRect(-42, 32, 24, 20);
    ctx.strokeStyle = "#2b1c11";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-42, 32, 24, 20);
    ctx.beginPath();
    ctx.moveTo(-42, 32);
    ctx.lineTo(-18, 52);
    ctx.stroke();
    // Wooden barrel
    ctx.fillStyle = "#66462b";
    ctx.beginPath();
    ctx.ellipse(22, 42, 10, 12, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#241911";
    ctx.stroke();

    // Brass-rimmed gun ports with two subtle cannon muzzles
    for (let i = 0; i < 6; i += 1) {
      const gx = -176 + i * 64;
      if (gx > -70 && gx < 76) continue; // skip cutaway window
      const gy = 30;
      ctx.fillStyle = "#0b0806";
      ctx.fillRect(gx - 11, gy - 10, 22, 20);
      ctx.strokeStyle = "rgba(186, 146, 72, 0.38)";
      ctx.lineWidth = 2;
      ctx.strokeRect(gx - 11, gy - 10, 22, 20);
      if (i === 1 || i === 4) {
        // Iron cannon barrel peeking outward
        ctx.fillStyle = "#2e353d";
        ctx.beginPath();
        ctx.arc(gx, gy + 1, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(180, 206, 218, 0.25)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Draping moss patches clinging to the hull
    ctx.fillStyle = "rgba(26, 92, 74, 0.42)";
    ctx.beginPath();
    ctx.ellipse(-188, -14, 34, 9, -0.1, 0, Math.PI * 2);
    ctx.ellipse(-44, 68, 42, 11, 0.08, 0, Math.PI * 2);
    ctx.ellipse(158, 52, 38, 12, -0.12, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore(); // end hull clip

    // Outer hull contour outline
    ctx.strokeStyle = "rgba(14, 24, 32, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-258, -38);
    ctx.quadraticCurveTo(-228, 62, -162, 108);
    ctx.lineTo(192, 108);
    ctx.quadraticCurveTo(256, 72, 276, -54);
    ctx.lineTo(246, -86);
    ctx.lineTo(118, -86);
    ctx.lineTo(106, -32);
    ctx.lineTo(-152, -32);
    ctx.lineTo(-174, -64);
    ctx.lineTo(-244, -62);
    ctx.closePath();
    ctx.stroke();

    // === Walkable / Prominent Wooden Deck Tiers ===
    // Main weather deck surface
    drawWoodPlankRect(ctx, -158, -36, 270, 12, 2, woodDeck, seam, rimLight);
    drawRailing(ctx, -148, -36, 98, 22, 5);

    // Forecastle wooden deck (bow elevated tier)
    drawWoodPlankRect(ctx, -246, -68, 80, 11, 2, woodDeck, seam, rimLight);
    drawRailing(ctx, -238, -68, -172, 18, 2);

    // Raised quarterdeck / stern castle deck
    drawWoodPlankRect(ctx, 112, -90, 140, 12, 2, woodDeck, seam, rimLight);
    drawRailing(ctx, 120, -90, 242, 20, 4);

    // Slanted wooden companionway stairs connecting main deck to quarterdeck
    ctx.strokeStyle = "#6c4c32";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(86, -36);
    ctx.lineTo(118, -88);
    ctx.moveTo(100, -36);
    ctx.lineTo(132, -88);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let s = 1; s < 5; s += 1) {
      const f = s / 5;
      ctx.beginPath();
      ctx.moveTo(86 + f * 32, -36 - f * 52);
      ctx.lineTo(100 + f * 32, -36 - f * 52);
      ctx.stroke();
    }

    // Wooden props on Main Deck: coiled rope, navigation crate, leaning barrel
    // Navigation crate
    drawWoodPlankRect(ctx, -124, -56, 26, 20, 2, "#6a4a30", seam, rimLight);
    // Coiled mooring rope
    ctx.strokeStyle = "#9d8058";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(-68, -40, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Wooden ship's wheel (helm) mounted on raised quarterdeck
    drawShipsWheel(ctx, 152, -108, 16, Math.sin(t * 0.25) * 0.14);
    ctx.fillStyle = "#4b3321";
    ctx.fillRect(149, -104, 6, 15);

    // Ornate Stern Cabin Windows with warm flickering amber lantern light
    const flicker = 0.62 + Math.sin(t * 2.9) * 0.14 + Math.sin(t * 7.3) * 0.08;
    for (let w = 0; w < 3; w += 1) {
      const wx = 186 + w * 22;
      const wy = -66;
      const winGrad = ctx.createRadialGradient(wx + 7, wy + 10, 1, wx + 7, wy + 10, 18);
      winGrad.addColorStop(0, `rgba(255, 214, 118, ${flicker * 0.92})`);
      winGrad.addColorStop(0.55, `rgba(218, 152, 54, ${flicker * 0.34})`);
      winGrad.addColorStop(1, "rgba(218, 152, 54, 0)");
      ctx.fillStyle = winGrad;
      ctx.fillRect(wx - 8, wy - 8, 30, 36);

      ctx.fillStyle = `rgba(248, 206, 108, ${flicker * 0.72})`;
      ctx.fillRect(wx, wy, 14, 20);
      ctx.strokeStyle = "#d4ad4d";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(wx, wy, 14, 20);
      ctx.beginPath();
      ctx.moveTo(wx + 7, wy);
      ctx.lineTo(wx + 7, wy + 20);
      ctx.moveTo(wx, wy + 10);
      ctx.lineTo(wx + 14, wy + 10);
      ctx.stroke();
    }

    // Hanging Brass Stern Lantern swaying gently in current
    const lanternSway = Math.sin(t * 1.15) * 0.14;
    ctx.save();
    ctx.translate(262, -74);
    ctx.rotate(lanternSway);
    ctx.strokeStyle = "#b88c2f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(0, 10);
    ctx.stroke();
    // Lantern halo
    const lanGlow = ctx.createRadialGradient(0, 18, 2, 0, 18, 44);
    lanGlow.addColorStop(0, `rgba(255, 224, 128, ${flicker * 0.75})`);
    lanGlow.addColorStop(1, "rgba(255, 200, 90, 0)");
    ctx.fillStyle = lanGlow;
    ctx.beginPath();
    ctx.arc(0, 18, 44, 0, Math.PI * 2);
    ctx.fill();
    // Brass cage
    ctx.fillStyle = "#ffe28a";
    ctx.fillRect(-5, 11, 10, 12);
    ctx.strokeStyle = "#9c7228";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-5, 11, 10, 12);
    ctx.restore();

    // Small deck tufts of moss/seagrass growing from aged wood cracks
    ctx.strokeStyle = "rgba(38, 128, 112, 0.75)";
    ctx.lineWidth = 1.6;
    [-112, -22, 62, 198].forEach((tx, idx) => {
      const ty = idx === 3 ? -90 : -36;
      const sw = Math.sin(t * 1.3 + idx) * 3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + sw, ty - 10, tx + sw * 1.4, ty - 16);
      ctx.moveTo(tx + 4, ty);
      ctx.quadraticCurveTo(tx + 6 + sw, ty - 8, tx + 9 + sw * 1.2, ty - 13);
      ctx.stroke();
    });

    // Hawsehole iron anchor chain drooping down toward seabed anchor
    ctx.strokeStyle = "#48545e";
    ctx.lineWidth = 3.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(-228, -4);
    ctx.quadraticCurveTo(-278, 76, -328, 114);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  function drawNavigationProps(ctx, t) {
    const px = getWorldParallax(-10);
    const py = getWorldParallaxY(-4);

    ctx.save();

    // Heavy iron anchor lodged into the sandy seabed (left of galleon bow)
    ctx.save();
    ctx.translate(292 + px, 636 + py);
    ctx.rotate(-0.42);
    ctx.strokeStyle = "#3f4c57";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    // Shank
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 26);
    ctx.stroke();
    // Cross stock
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-18, -22);
    ctx.lineTo(18, -22);
    ctx.stroke();
    // Fluke arc
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 6, 22, 0.25, Math.PI - 0.25);
    ctx.stroke();
    // Top ring
    ctx.strokeStyle = "#7a8c99";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -40, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Tethered Brass Depth Marker Buoy (right side, gently bobbing!)
    const bx = 1018 + px;
    const baseY = 626 + py;
    const buoyY = 398 + Math.sin(t * 1.15) * 9 + py;
    const buoyX = bx + Math.sin(t * 0.85) * 14;
    ctx.strokeStyle = "rgba(162, 146, 116, 0.48)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, baseY);
    ctx.quadraticCurveTo(bx + Math.sin(t * 0.9) * 20, (baseY + buoyY) * 0.5, buoyX, buoyY + 18);
    ctx.stroke();

    // Buoy body
    ctx.save();
    ctx.translate(buoyX, buoyY);
    ctx.rotate(Math.sin(t * 0.85) * 0.12);
    // Beacon pulse glow
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6));
    const bGlow = ctx.createRadialGradient(0, -14, 2, 0, -14, 34);
    bGlow.addColorStop(0, `rgba(127, 224, 234, ${pulse * 0.72})`);
    bGlow.addColorStop(1, "rgba(127, 224, 234, 0)");
    ctx.fillStyle = bGlow;
    ctx.beginPath();
    ctx.arc(0, -14, 34, 0, Math.PI * 2);
    ctx.fill();

    // Brass collar & glass float dome
    ctx.fillStyle = "#b88e36";
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d9c27a";
    ctx.fillRect(-15, -3, 30, 5);
    ctx.fillStyle = `rgba(160, 240, 250, ${0.55 + pulse * 0.4})`;
    ctx.beginPath();
    ctx.arc(0, -12, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Discarded brass ship's bell resting beside seafloor rock (lower right)
    ctx.save();
    ctx.translate(868 + px, 646 + py);
    ctx.rotate(0.55);
    ctx.fillStyle = "#b89038";
    ctx.beginPath();
    ctx.moveTo(-8, -10);
    ctx.quadraticCurveTo(-12, 8, -16, 12);
    ctx.lineTo(16, 12);
    ctx.quadraticCurveTo(12, 8, 8, -10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#f2d682";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-14, 10);
    ctx.lineTo(14, 10);
    ctx.stroke();
    ctx.restore();

    // Subtle message bottle / scroll lying on seabed near center-left
    ctx.save();
    ctx.translate(454 + px, 650 + py);
    ctx.rotate(-0.22);
    ctx.fillStyle = "rgba(130, 206, 198, 0.36)";
    ctx.strokeStyle = "rgba(196, 240, 236, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-14, -5, 22, 10, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(8, -2.5, 6, 5);
    ctx.fillStyle = "rgba(226, 204, 152, 0.72)";
    ctx.fillRect(-10, -2, 13, 4);
    ctx.restore();

    ctx.restore();
  }

  function drawNearSeafloor(ctx, t) {
    const px = getWorldParallax(-10);
    const py = getWorldParallaxY(-4);
    ctx.save();

    // Smooth undulating sandy seabed matching getSeafloorY()
    const nearGrad = ctx.createLinearGradient(0, HEIGHT - 125, 0, HEIGHT);
    nearGrad.addColorStop(0, "#0b2c3d");
    nearGrad.addColorStop(0.32, "#061d2b");
    nearGrad.addColorStop(1, "#020911");
    ctx.fillStyle = nearGrad;
    ctx.beginPath();
    ctx.moveTo(-40, HEIGHT);
    ctx.lineTo(-40, getSeafloorY(0) + py);
    for (let x = 0; x <= WIDTH; x += 24) {
      ctx.lineTo(x, getSeafloorY(x) + py);
    }
    ctx.lineTo(WIDTH + 40, getSeafloorY(WIDTH) + py);
    ctx.lineTo(WIDTH + 40, HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Subtle sunlit sandy ridge rim
    ctx.strokeStyle = "rgba(128, 214, 228, 0.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= WIDTH; x += 24) {
      const sy = getSeafloorY(x) + py;
      if (x === 0) ctx.moveTo(x, sy);
      else ctx.lineTo(x, sy);
    }
    ctx.stroke();

    // Dancing caustic light ribbons along the seabed crest
    ctx.save();
    for (let i = 0; i < caustics.length; i += 1) {
      const c = caustics[i];
      const cx = c.x + Math.sin(t * c.speed + c.phase) * 26 + px * 0.8;
      const alpha = 0.05 + 0.045 * Math.sin(t * c.speed * 1.4 + c.phase);
      ctx.fillStyle = `rgba(140, 232, 246, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, getSeafloorY(cx) + 22 + py, c.width * 0.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Foreground rounded seafloor boulders
    for (let i = 0; i < rocks.length; i += 1) {
      const r = rocks[i];
      ctx.fillStyle = r.shade;
      ctx.beginPath();
      ctx.ellipse(r.x + px, r.y + py, r.rx, r.ry, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      // Soft top sheen
      ctx.fillStyle = "rgba(116, 198, 214, 0.1)";
      ctx.beginPath();
      ctx.ellipse(
        r.x - r.rx * 0.14 + px,
        r.y - r.ry * 0.6 + py,
        r.rx * 0.62,
        r.ry * 0.28,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    ctx.restore();
  }

  function drawCoralsAndGrass(ctx, t) {
    const px = parallax.x * -11;
    const py = parallax.y * -4;

    ctx.save();

    // Swaying seagrass tufts
    for (let i = 0; i < seaGrass.length; i += 1) {
      const g = seaGrass[i];
      ctx.strokeStyle = g.hue;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      for (let b = 0; b < g.blades; b += 1) {
        const bx = g.x + (b - g.blades / 2) * 5 + px;
        const by = 648 + py;
        const sway = Math.sin(t * g.speed + g.phase + b * 0.6) * 8;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + sway * 0.6, by - g.height * 0.55, bx + sway, by - g.height);
        ctx.stroke();
      }
    }

    // Branching coral fans, staghorns, and glowing anemones
    for (let i = 0; i < corals.length; i += 1) {
      const c = corals[i];
      ctx.save();
      ctx.translate(c.x + px, c.y + py);
      ctx.scale(c.scale, c.scale);
      const sway = Math.sin(t * 0.9 + c.phase) * 0.06;
      ctx.rotate(sway);

      if (c.type === "fan") {
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.72;
        for (let a = -3; a <= 3; a += 1) {
          const ang = -Math.PI / 2 + a * 0.22;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(
            Math.cos(ang) * 18,
            Math.sin(ang) * 20,
            Math.cos(ang) * 34,
            Math.sin(ang) * 38
          );
          ctx.stroke();
        }
      } else if (c.type === "stag") {
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 4.2;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.76;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -28);
        ctx.moveTo(0, -14);
        ctx.lineTo(-14, -28);
        ctx.moveTo(0, -18);
        ctx.lineTo(14, -32);
        ctx.moveTo(-8, -22);
        ctx.lineTo(-18, -14);
        ctx.stroke();
      } else {
        // Sea anemone with gently swaying tentacles
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.74;
        for (let k = -3; k <= 3; k += 1) {
          const tx = k * 5;
          const wig = Math.sin(t * 2.2 + c.phase + k * 0.7) * 4;
          ctx.beginPath();
          ctx.moveTo(tx * 0.5, 0);
          ctx.quadraticCurveTo(tx + wig, -12, tx * 1.1 + wig, -22);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function drawCurrentStreaks(ctx) {
    ctx.save();
    for (let i = 0; i < currentStreaks.length; i += 1) {
      const cs = currentStreaks[i];
      const grad = ctx.createLinearGradient(cs.x - cs.length, cs.y, cs.x, cs.y);
      grad.addColorStop(0, "rgba(170, 238, 250, 0)");
      grad.addColorStop(0.5, `rgba(170, 238, 250, ${cs.alpha})`);
      grad.addColorStop(1, "rgba(170, 238, 250, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cs.x - cs.length, cs.y);
      ctx.lineTo(cs.x, cs.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAstrolabeHalo(ctx, t, accent) {
    ctx.save();
    const cx = WIDTH * 0.5 + parallax.x * 10;
    const cy = HEIGHT * 0.36 + parallax.y * 7;

    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(224, 190, 102, 0.14)";
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.arc(0, 0, 240, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(t * 0.035);
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 10) {
      const rad = (deg * Math.PI) / 180;
      const inner = deg % 30 === 0 ? 224 : 232;
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * 240, Math.sin(rad) * 240);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(-t * 0.022);
    ctx.strokeStyle = accent + "24";
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 204, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawMotes(ctx, t) {
    ctx.save();
    for (let i = 0; i < motes.length; i += 1) {
      const m = motes[i];
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.85 + m.phase));
      const pFactor = m.isBokeh ? 16 : 9;
      if (m.hue === "gold") {
        ctx.fillStyle = `rgba(244, 214, 128, ${twinkle * (m.isBokeh ? 0.14 : 0.62)})`;
      } else if (m.hue === "emerald") {
        ctx.fillStyle = `rgba(116, 232, 198, ${twinkle * (m.isBokeh ? 0.12 : 0.48)})`;
      } else {
        ctx.fillStyle = `rgba(156, 234, 248, ${twinkle * (m.isBokeh ? 0.14 : 0.54)})`;
      }
      ctx.beginPath();
      ctx.arc(m.x + parallax.x * pFactor, m.y + parallax.y * 8, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSingleBubble(ctx, x, y, r, alpha) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(165, 232, 248, ${alpha * 0.14})`;
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, r * 0.13);
    ctx.strokeStyle = `rgba(210, 246, 255, ${alpha * 0.7})`;
    ctx.stroke();

    if (r >= 3.0) {
      ctx.beginPath();
      ctx.arc(x - r * 0.34, y - r * 0.34, r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.78})`;
      ctx.fill();
    }
  }

  function drawBubbles(ctx, t, layer) {
    ctx.save();
    // Vent bubbles rise from the galleon hull in front layer
    if (layer === 1) {
      for (let i = 0; i < ventBubbles.length; i += 1) {
        const vb = ventBubbles[i];
        const rise = vb.originY - vb.y;
        const fade = Math.max(0, 1 - rise / vb.maxRise);
        const bx =
          vb.x +
          Math.sin(t * vb.wobbleFreq + vb.phase) * 7 +
          parallax.x * -7;
        const by = vb.y + parallax.y * -3;
        drawSingleBubble(ctx, bx, by, vb.radius, fade * 0.62);
      }
    }

    for (let i = 0; i < bubbles.length; i += 1) {
      const b = bubbles[i];
      if (b.layer !== layer) continue;
      const bx =
        b.x +
        Math.sin(t * b.wobbleFreq + b.phase) * b.wobbleAmp +
        parallax.x * (b.radius * (layer === 1 ? 1.8 : 0.7));
      const by = b.y + parallax.y * (b.radius * 0.6);
      drawSingleBubble(ctx, bx, by, b.radius, b.alpha);
    }
    ctx.restore();
  }

  function drawVignette(ctx) {
    const vig = ctx.createRadialGradient(
      WIDTH / 2,
      HEIGHT / 2,
      HEIGHT * 0.36,
      WIDTH / 2,
      HEIGHT / 2,
      WIDTH * 0.7
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(1, 8, 16, 0.56)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function render(ctx) {
    const t = state.time.elapsed;
    const selectedLevel = GS.getSelectedLevel();

    // 1. Ocean depth gradient & surface wave shimmer
    drawBackdrop(ctx, selectedLevel.waterTint, t);
    drawNauticalChartWatermark(ctx, t);
    drawGodRays(ctx, t);

    // 2. Distant marine life & far scenery
    drawMantaRay(ctx, t);
    drawFish(ctx, t, true);
    drawBubbles(ctx, t, 0);
    drawFarSeafloor(ctx);
    drawKelpLayer(
      ctx,
      kelpBack,
      t,
      "rgba(7, 46, 54, 0.58)",
      "rgba(12, 74, 80, 0.36)",
      -10
    );

    // 3. Hero sunken galleon with detailed wooden decks & navigation details
    drawSunkenGalleon(ctx, t);
    drawFish(ctx, t, false);
    if (state.mode === "menu") {
      drawAstrolabeHalo(ctx, t, selectedLevel.accent);
    }

    // 4. Foreground seabed, navigation props, corals, seagrass & kelp
    drawNearSeafloor(ctx, t);
    drawNavigationProps(ctx, t);
    drawCoralsAndGrass(ctx, t);
    drawKelpLayer(
      ctx,
      kelpFront,
      t,
      "rgba(5, 38, 44, 0.88)",
      "rgba(14, 84, 86, 0.52)",
      -17
    );

    // 5. Atmosphere, drifting current streaks, ocean particles, bubbles & vignette
    drawCurrentStreaks(ctx);
    drawMotes(ctx, t);
    drawBubbles(ctx, t, 1);
    drawVignette(ctx);
  }

  GS.underwater = {
    update,
    render,
    GALLEON_TRANSFORM,
    GALLEON_COLLIDERS,
    ROCKS: rocks,
    getSeafloorY,
  };
})(window);
