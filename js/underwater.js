(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  const WIDTH = CONFIG.canvas.width;
  const HEIGHT = CONFIG.canvas.height;

  // Seeded pseudo-random helper for deterministic scenery layout
  function createRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const rng = createRng(1729);

  // Volumetric sun shafts
  const rays = Array.from({ length: 7 }, (_, i) => ({
    x: 100 + i * 185 + (rng() - 0.5) * 80,
    topWidth: 42 + rng() * 58,
    bottomWidth: 120 + rng() * 140,
    skew: -90 + rng() * 180,
    speed: 0.2 + rng() * 0.25,
    phase: rng() * Math.PI * 2,
    alpha: 0.04 + rng() * 0.055,
  }));

  // Rising bubbles
  const bubbles = Array.from({ length: 46 }, () => ({
    x: rng() * WIDTH,
    y: rng() * HEIGHT,
    radius: 2 + rng() * 9.5,
    speedY: 16 + rng() * 38,
    wobbleAmp: 6 + rng() * 16,
    wobbleFreq: 0.6 + rng() * 1.4,
    phase: rng() * Math.PI * 2,
    alpha: 0.25 + rng() * 0.45,
  }));

  // Drifting bioluminescent plankton / marine snow
  const motes = Array.from({ length: 72 }, () => ({
    x: rng() * WIDTH,
    y: rng() * HEIGHT,
    radius: 0.8 + rng() * 2.1,
    speedX: -6 + rng() * 12,
    speedY: -5 + rng() * 10,
    phase: rng() * Math.PI * 2,
    hue: rng() > 0.7 ? "gold" : "cyan",
  }));

  // Foreground kelp strands framing the left and right edges
  const kelpStrands = [
    { x: 48, height: 290, width: 16, phase: 0.3, speed: 0.85, side: "left" },
    { x: 86, height: 370, width: 18, phase: 1.4, speed: 0.72, side: "left" },
    { x: 132, height: 235, width: 13, phase: 2.2, speed: 0.95, side: "left" },
    { x: 176, height: 185, width: 11, phase: 3.1, speed: 1.05, side: "left" },
    { x: WIDTH - 52, height: 330, width: 17, phase: 0.9, speed: 0.8, side: "right" },
    { x: WIDTH - 94, height: 410, width: 19, phase: 2.0, speed: 0.68, side: "right" },
    { x: WIDTH - 144, height: 250, width: 14, phase: 2.9, speed: 0.92, side: "right" },
    { x: WIDTH - 188, height: 175, width: 11, phase: 0.2, speed: 1.1, side: "right" },
  ];

  // Distant fish silhouettes drifting across the mid-water
  const fishSchool = Array.from({ length: 9 }, (_, i) => ({
    x: rng() * WIDTH,
    y: 170 + rng() * 250,
    scale: 0.55 + rng() * 0.55,
    speed: 14 + rng() * 18,
    dir: i % 3 === 0 ? -1 : 1,
    phase: rng() * Math.PI * 2,
  }));

  const parallax = { x: 0, y: 0 };

  function update(dt) {
    const targetPx = (state.input.pointer.x / WIDTH - 0.5) * 2;
    const targetPy = (state.input.pointer.y / HEIGHT - 0.5) * 2;
    const smooth = Math.min(1, dt * 3.5);
    parallax.x += (targetPx - parallax.x) * smooth;
    parallax.y += (targetPy - parallax.y) * smooth;

    for (let i = 0; i < bubbles.length; i += 1) {
      const b = bubbles[i];
      b.y -= b.speedY * dt;
      if (b.y < -b.radius * 2) {
        b.y = HEIGHT + b.radius * 2;
        b.x = (b.x + 173 + i * 29) % WIDTH;
      }
    }

    for (let i = 0; i < motes.length; i += 1) {
      const m = motes[i];
      m.x += m.speedX * dt;
      m.y += m.speedY * dt;
      if (m.x < -10) m.x = WIDTH + 10;
      if (m.x > WIDTH + 10) m.x = -10;
      if (m.y < -10) m.y = HEIGHT + 10;
      if (m.y > HEIGHT + 10) m.y = -10;
    }

    for (let i = 0; i < fishSchool.length; i += 1) {
      const f = fishSchool[i];
      f.x += f.speed * f.dir * dt;
      if (f.dir > 0 && f.x > WIDTH + 70) f.x = -70;
      if (f.dir < 0 && f.x < -70) f.x = WIDTH + 70;
    }
  }

  function drawBackdrop(ctx, tint) {
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, tint.top);
    bg.addColorStop(0.48, tint.mid);
    bg.addColorStop(1, tint.bottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Soft surface caustic glow from above
    const glow = ctx.createRadialGradient(
      WIDTH * 0.5 + parallax.x * -18,
      -80,
      30,
      WIDTH * 0.5,
      90,
      WIDTH * 0.62
    );
    glow.addColorStop(0, "rgba(116, 224, 242, 0.34)");
    glow.addColorStop(0.45, "rgba(38, 134, 166, 0.14)");
    glow.addColorStop(1, "rgba(3, 14, 25, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function drawGodRays(ctx, t) {
    ctx.save();
    for (let i = 0; i < rays.length; i += 1) {
      const r = rays[i];
      const sway = Math.sin(t * r.speed + r.phase) * 34;
      const topX = r.x + sway + parallax.x * -14;
      const bottomX = topX + r.skew + Math.cos(t * r.speed * 0.8 + r.phase) * 45;
      const pulse = 0.72 + Math.sin(t * r.speed * 1.3 + r.phase) * 0.28;

      const grad = ctx.createLinearGradient(topX, 0, bottomX, HEIGHT * 0.88);
      grad.addColorStop(0, `rgba(165, 238, 250, ${r.alpha * pulse * 1.6})`);
      grad.addColorStop(0.55, `rgba(110, 210, 232, ${r.alpha * pulse * 0.7})`);
      grad.addColorStop(1, "rgba(10, 48, 68, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topX - r.topWidth / 2, -20);
      ctx.lineTo(topX + r.topWidth / 2, -20);
      ctx.lineTo(bottomX + r.bottomWidth / 2, HEIGHT * 0.92);
      ctx.lineTo(bottomX - r.bottomWidth / 2, HEIGHT * 0.92);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFish(ctx, t) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 30, 48, 0.42)";
    for (let i = 0; i < fishSchool.length; i += 1) {
      const f = fishSchool[i];
      const bob = Math.sin(t * 1.6 + f.phase) * 7;
      ctx.save();
      ctx.translate(f.x + parallax.x * -10, f.y + bob + parallax.y * -4);
      ctx.scale(f.dir * f.scale, f.scale);

      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const tailWag = Math.sin(t * 6 + f.phase) * 2.5;
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(-27, -7 + tailWag);
      ctx.lineTo(-24, tailWag * 0.3);
      ctx.lineTo(-27, 7 + tailWag);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  function drawSunkenGalleon(ctx, t) {
    ctx.save();
    const ox = WIDTH * 0.23 + parallax.x * -8;
    const oy = HEIGHT - 122 + parallax.y * -3;

    ctx.translate(ox, oy);
    ctx.rotate(-0.11); // Tilted hull resting on seafloor

    ctx.fillStyle = "rgba(3, 15, 26, 0.74)";
    ctx.strokeStyle = "rgba(108, 178, 198, 0.14)";
    ctx.lineWidth = 1.5;

    // Hull silhouette
    ctx.beginPath();
    ctx.moveTo(-135, -18);
    ctx.lineTo(-105, 42);
    ctx.lineTo(118, 42);
    ctx.lineTo(148, -28);
    ctx.lineTo(128, -56);
    ctx.lineTo(74, -44);
    ctx.lineTo(66, -16);
    ctx.lineTo(-78, -14);
    ctx.lineTo(-102, -32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bowsprit
    ctx.beginPath();
    ctx.moveTo(-130, -14);
    ctx.lineTo(-195, -52);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(3, 15, 26, 0.75)";
    ctx.stroke();

    // Broken main mast & fore mast
    ctx.fillStyle = "rgba(3, 15, 26, 0.72)";
    ctx.fillRect(-14, -148, 9, 136);
    ctx.fillRect(46, -118, 7, 106);

    // Yardarms
    ctx.save();
    ctx.translate(-9, -112);
    ctx.rotate(0.14);
    ctx.fillRect(-52, -3, 104, 6);
    // Tattered sail silhouette swaying gently
    const sailSway = Math.sin(t * 0.7) * 6;
    ctx.fillStyle = "rgba(18, 56, 78, 0.32)";
    ctx.beginPath();
    ctx.moveTo(-46, 3);
    ctx.lineTo(44, 3);
    ctx.quadraticCurveTo(32 + sailSway, 34, 24, 52);
    ctx.lineTo(-6 + sailSway * 0.5, 40);
    ctx.lineTo(-32, 58);
    ctx.quadraticCurveTo(-48 + sailSway * 0.4, 32, -46, 3);
    ctx.fill();
    ctx.restore();

    // Subtle warm lantern flicker in stern cabin
    const flicker = 0.25 + Math.sin(t * 2.8) * 0.08 + Math.sin(t * 7.1) * 0.04;
    const lanGrad = ctx.createRadialGradient(108, -28, 2, 108, -28, 34);
    lanGrad.addColorStop(0, `rgba(240, 198, 96, ${flicker * 1.4})`);
    lanGrad.addColorStop(1, "rgba(240, 198, 96, 0)");
    ctx.fillStyle = lanGrad;
    ctx.beginPath();
    ctx.arc(108, -28, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawSeafloor(ctx) {
    ctx.save();

    // Far ridge
    ctx.fillStyle = "rgba(4, 22, 36, 0.72)";
    ctx.beginPath();
    ctx.moveTo(-40, HEIGHT);
    ctx.lineTo(-40, HEIGHT - 120 + parallax.y * -2);
    ctx.bezierCurveTo(
      WIDTH * 0.22,
      HEIGHT - 165 + parallax.y * -2,
      WIDTH * 0.36,
      HEIGHT - 96 + parallax.y * -2,
      WIDTH * 0.58,
      HEIGHT - 128 + parallax.y * -2
    );
    ctx.bezierCurveTo(
      WIDTH * 0.78,
      HEIGHT - 156 + parallax.y * -2,
      WIDTH * 0.9,
      HEIGHT - 102 + parallax.y * -2,
      WIDTH + 40,
      HEIGHT - 134 + parallax.y * -2
    );
    ctx.lineTo(WIDTH + 40, HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Near seabed
    const nearGrad = ctx.createLinearGradient(0, HEIGHT - 110, 0, HEIGHT);
    nearGrad.addColorStop(0, "#041625");
    nearGrad.addColorStop(1, "#01070d");
    ctx.fillStyle = nearGrad;
    ctx.beginPath();
    ctx.moveTo(-40, HEIGHT);
    ctx.lineTo(-40, HEIGHT - 68 + parallax.y * -4);
    ctx.bezierCurveTo(
      WIDTH * 0.18,
      HEIGHT - 102 + parallax.y * -4,
      WIDTH * 0.42,
      HEIGHT - 44 + parallax.y * -4,
      WIDTH * 0.65,
      HEIGHT - 74 + parallax.y * -4
    );
    ctx.bezierCurveTo(
      WIDTH * 0.84,
      HEIGHT - 98 + parallax.y * -4,
      WIDTH * 0.94,
      HEIGHT - 56 + parallax.y * -4,
      WIDTH + 40,
      HEIGHT - 78 + parallax.y * -4
    );
    ctx.lineTo(WIDTH + 40, HEIGHT);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawKelp(ctx, t) {
    ctx.save();
    for (let i = 0; i < kelpStrands.length; i += 1) {
      const k = kelpStrands[i];
      const baseX = k.x + parallax.x * -16;
      const baseY = HEIGHT + 14;
      const segments = 9;
      const segH = k.height / segments;

      ctx.strokeStyle = i % 2 === 0 ? "rgba(6, 42, 48, 0.86)" : "rgba(4, 30, 38, 0.78)";
      ctx.lineWidth = k.width * 0.45;
      ctx.lineCap = "round";

      ctx.beginPath();
      ctx.moveTo(baseX, baseY);

      let prevX = baseX;
      let prevY = baseY;
      for (let s = 1; s <= segments; s += 1) {
        const frac = s / segments;
        const sway = Math.sin(t * k.speed + k.phase + frac * 2.4) * (24 * frac);
        const nx = baseX + sway;
        const ny = baseY - s * segH;
        const cx = (prevX + nx) * 0.5;
        const cy = (prevY + ny) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, cx, cy);

        // Delicate leaf fronds along the stem
        if (s > 1 && s < segments) {
          ctx.save();
          ctx.fillStyle = "rgba(12, 74, 82, 0.48)";
          const dir = s % 2 === 0 ? 1 : -1;
          ctx.translate(nx, ny);
          ctx.rotate(dir * (0.45 + Math.sin(t * 1.1 + s + k.phase) * 0.14));
          ctx.beginPath();
          ctx.ellipse(dir * (k.width * 0.9), 0, k.width * 1.1, k.width * 0.34, 0, 0, Math.PI * 2);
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

  function drawAstrolabeHalo(ctx, t, accent) {
    ctx.save();
    const cx = WIDTH * 0.5 + parallax.x * 10;
    const cy = HEIGHT * 0.42 + parallax.y * 8;

    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(224, 190, 102, 0.14)";
    ctx.lineWidth = 1.2;

    // Outer static graduated ring
    ctx.beginPath();
    ctx.arc(0, 0, 265, 0, Math.PI * 2);
    ctx.stroke();

    // Slowly rotating compass/sextant degree ticks
    ctx.save();
    ctx.rotate(t * 0.035);
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 10) {
      const rad = (deg * Math.PI) / 180;
      const inner = deg % 30 === 0 ? 248 : 257;
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * 265, Math.sin(rad) * 265);
    }
    ctx.stroke();
    ctx.restore();

    // Counter-rotating inner ring
    ctx.save();
    ctx.rotate(-t * 0.022);
    ctx.strokeStyle = accent + "24";
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 224, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawMotes(ctx, t) {
    ctx.save();
    for (let i = 0; i < motes.length; i += 1) {
      const m = motes[i];
      const twinkle = 0.28 + 0.52 * (0.5 + 0.5 * Math.sin(t * 1.9 + m.phase));
      ctx.fillStyle =
        m.hue === "gold"
          ? `rgba(242, 212, 128, ${twinkle * 0.58})`
          : `rgba(148, 232, 246, ${twinkle * 0.52})`;
      ctx.beginPath();
      ctx.arc(m.x + parallax.x * 12, m.y + parallax.y * 8, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBubbles(ctx, t) {
    ctx.save();
    for (let i = 0; i < bubbles.length; i += 1) {
      const b = bubbles[i];
      const bx =
        b.x +
        Math.sin(t * b.wobbleFreq + b.phase) * b.wobbleAmp +
        parallax.x * (b.radius * 1.8);
      const by = b.y + parallax.y * (b.radius * 0.7);

      ctx.beginPath();
      ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(165, 232, 248, ${b.alpha * 0.14})`;
      ctx.fill();
      ctx.lineWidth = Math.max(0.8, b.radius * 0.14);
      ctx.strokeStyle = `rgba(204, 244, 252, ${b.alpha * 0.65})`;
      ctx.stroke();

      // Tiny specular highlight dot
      if (b.radius >= 3.5) {
        ctx.beginPath();
        ctx.arc(
          bx - b.radius * 0.34,
          by - b.radius * 0.34,
          b.radius * 0.22,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = `rgba(255, 255, 255, ${b.alpha * 0.72})`;
        ctx.fill();
      }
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
      WIDTH * 0.68
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(1, 8, 16, 0.56)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function render(ctx) {
    const t = state.time.elapsed;
    const selectedLevel = GS.getSelectedLevel();

    drawBackdrop(ctx, selectedLevel.waterTint);
    drawGodRays(ctx, t);
    drawFish(ctx, t);
    drawSunkenGalleon(ctx, t);
    if (state.mode === "menu") {
      drawAstrolabeHalo(ctx, t, selectedLevel.accent);
    }
    drawSeafloor(ctx);
    drawMotes(ctx, t);
    drawKelp(ctx, t);
    drawBubbles(ctx, t);
    drawVignette(ctx);
  }

  GS.underwater = {
    update,
    render,
  };
})(window);
