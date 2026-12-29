(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const state = GS.state;

  const NAV_CLASSES = [
    "status-locked",
    "status-blocked",
    "status-active",
    "status-riding",
    "status-cleared",
    "status-danger",
  ];

  // Optional countdown dive limits per level (null = untimed tutorial on Level 1)
  const LEVEL_TIME_LIMITS = Object.freeze({
    1: null,
    2: 120,
    3: 110,
    4: 100,
  });

  let els = {};
  let timerSeconds = 0;
  let introTimer = 0;
  let lastScore = -1;
  let lastFormattedTime = "";
  let lastMirrorText = "";
  let lastActionCount = -1;
  let lastGravityKey = "";
  let lastNavKey = "";

  function cacheElements() {
    els = {
      level: document.getElementById("hud-level-badge"),
      score: document.getElementById("hud-score-badge"),
      timer: document.getElementById("hud-timer-badge"),
      depth: document.getElementById("hud-depth-badge"),
      hull: document.getElementById("hud-hull-badge"),
      mirrors: document.getElementById("hud-mirrors-badge"),
      actionPips: document.querySelectorAll("#hud-action-pips .pip"),
      actionText: document.getElementById("hud-action-text"),
      gravity: document.getElementById("hud-gravity-badge"),
      navStatus: document.getElementById("hud-nav-status"),
      navText: document.getElementById("hud-nav-text"),
    };
  }

  function formatTime(totalSeconds) {
    const whole = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(whole / 60);
    const secs = whole % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function getNavigationStatus() {
    const shoals = GS.shoals ? GS.shoals.state : null;
    const lane = GS.sealanes ? GS.sealanes.state : null;
    const ballast = GS.ballast ? GS.ballast.state : null;

    if (shoals && shoals.gameOver) {
      return { text: "Hull Breached", cls: "status-danger" };
    }
    if (lane && lane.gateReached) {
      return { text: "Passage Cleared", cls: "status-cleared" };
    }
    if (lane && lane.active && lane.playerInLane) {
      return { text: "In Safe Lane", cls: "status-riding" };
    }
    if (lane && lane.active) {
      return { text: "Lane Active", cls: "status-active" };
    }
    if (ballast && ballast.blockingBeam) {
      return { text: "Beam Blocked", cls: "status-blocked" };
    }
    return { text: "Align Mirrors", cls: "status-locked" };
  }

  function reset() {
    timerSeconds = 0;
    introTimer = state.level >= 2 ? 3.2 : 0;
    lastScore = -1;
    lastFormattedTime = "";
    lastMirrorText = "";
    lastActionCount = -1;
    lastGravityKey = "";
    lastNavKey = "";
    sync(true);
  }

  function sync(force) {
    if (!els.level) {
      return;
    }

    // 1. Level badge
    if (force) {
      const lvl = GS.getSelectedLevel();
      els.level.textContent = `L${lvl.id} • ${lvl.name}`;
    }

    // 2. Score badge (with subtle pop animation on increase)
    if (force || state.score !== lastScore) {
      const increased = lastScore >= 0 && state.score > lastScore;
      lastScore = state.score;
      if (els.score) {
        els.score.textContent = `Score: ${state.score}`;
        if (increased) {
          els.score.classList.remove("hud-score-bump");
          void els.score.offsetWidth; // trigger animation replay
          els.score.classList.add("hud-score-bump");
        }
      }
    }

    // 3. Dive timer (stopwatch on Level 1, countdown with lose condition on Levels 2–4!)
    const limit = LEVEL_TIME_LIMITS[state.level] || null;
    const displayTime = limit !== null ? Math.max(0, limit - timerSeconds) : timerSeconds;
    const fmt = formatTime(displayTime);
    if (force || fmt !== lastFormattedTime) {
      lastFormattedTime = fmt;
      if (els.timer) {
        els.timer.textContent = limit !== null ? `Air ${fmt}` : fmt;
        els.timer.classList.toggle("is-low", limit !== null && displayTime <= 20);
      }
    }

    // 4. Mirror progress (locked receivers / total)
    const ms = GS.mirrors ? GS.mirrors.state : null;
    if (ms && els.mirrors) {
      const total = ms.receivers.length;
      let locked = 0;
      for (let i = 0; i < total; i += 1) {
        if (ms.receivers[i].locked) locked += 1;
      }
      const mText =
        ms.allLit && total > 0
          ? `Mirrors: ${locked}/${total} ✓`
          : `Mirrors: ${locked}/${total}`;
      if (force || mText !== lastMirrorText) {
        lastMirrorText = mText;
        els.mirrors.textContent = mText;
        els.mirrors.classList.toggle("is-complete", Boolean(ms.allLit));
      }
    }

    // 5. Action counter (0/5 pips toward 90° CW gravity shift)
    const gs = GS.gravity ? GS.gravity.state : null;
    if (gs) {
      const count = gs.actionsSinceShift;
      if (force || count !== lastActionCount) {
        lastActionCount = count;
        if (els.actionText) {
          els.actionText.textContent = `${count}/${GS.gravity.ACTIONS_PER_SHIFT}`;
        }
        if (els.actionPips && els.actionPips.length) {
          els.actionPips.forEach((pip, idx) => {
            pip.classList.toggle("is-filled", idx < count);
          });
        }
      }

      // 6. Gravity direction badge
      const dir = GS.gravity.getCurrentDirection();
      const gKey = `${dir.index}:${dir.label}`;
      if (force || gKey !== lastGravityKey) {
        lastGravityKey = gKey;
        if (els.gravity) {
          els.gravity.textContent = `Gravity: ${dir.arrow} ${dir.label}`;
          els.gravity.classList.toggle("is-shifted", dir.index !== 0);
        }
      }
    }

    // 7. Navigation status chip
    const nav = getNavigationStatus();
    const navKey = `${nav.cls}:${nav.text}`;
    if (force || navKey !== lastNavKey) {
      lastNavKey = navKey;
      if (els.navText) {
        els.navText.textContent = nav.text;
      }
      if (els.navStatus) {
        NAV_CLASSES.forEach((c) => els.navStatus.classList.remove(c));
        els.navStatus.classList.add(nav.cls);
      }
    }
  }

  function update(dt) {
    if (state.mode !== "playing") {
      return;
    }

    const stopped =
      (GS.shoals && GS.shoals.state && GS.shoals.state.gameOver) ||
      (GS.sealanes && GS.sealanes.state && GS.sealanes.state.gateReached);

    if (!stopped) {
      timerSeconds += dt;
      const limit = LEVEL_TIME_LIMITS[state.level] || null;
      if (limit !== null && timerSeconds >= limit) {
        if (GS.shoals && GS.shoals.triggerLose) {
          GS.shoals.triggerLose("time");
        }
      }
    }

    if (introTimer > 0) {
      introTimer = Math.max(0, introTimer - dt);
    }

    sync(false);
  }

  function renderIntroBanner(ctx) {
    if (state.mode !== "playing" || introTimer <= 0) {
      return;
    }
    const lvl = GS.getSelectedLevel();
    const w = GS.CONFIG.canvas.width;
    const alpha = Math.min(1, introTimer * 1.1) * Math.min(1, (3.2 - introTimer) * 4 + 0.25);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";

    ctx.fillStyle = "rgba(4, 20, 34, 0.86)";
    ctx.strokeStyle = lvl.accent || "#e0be66";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 224, 96, 448, 54, 14);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 18px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = "#fff1bc";
    ctx.fillText(`Level ${lvl.id}: ${lvl.name}`, w / 2, 118);

    ctx.font = "500 11px system-ui, sans-serif";
    ctx.fillStyle = "#a6d2e0";
    ctx.fillText(
      `Depth ${lvl.depth} • ${lvl.difficulty} — Align All Mirrors & Navigate Safe Lane`,
      w / 2,
      138
    );
    ctx.restore();
  }

  function getElapsedSeconds() {
    return timerSeconds;
  }

  function init() {
    cacheElements();
    reset();
  }

  GS.hud = {
    init,
    reset,
    update,
    sync,
    renderIntroBanner,
    formatTime,
    getNavigationStatus,
    getElapsedSeconds,
    LEVEL_TIME_LIMITS,
  };
})(window);
