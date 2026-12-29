(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const state = GS.state;

  const MOVE_THRESHOLD = 55; // px from spawn to complete step 1

  const tut = {
    dismissed: false,
    moved: false,
    rotatedMirror: false,
    alignedBeam: false,
    lockedBearing: false,
    reachedGate: false,
    initialMirrorAngles: [],
    lastCompleteCount: -1,
  };

  let els = {};

  const TIPS = Object.freeze({
    move: "Tip: Use WASD, Arrow keys, or hold Left Click to swim.",
    mirror: "Tip: Drag Mirror M1's brass rim, scroll, or press G / H.",
    align: "Tip: Follow the dotted guide from M1 → M2 into Receiver A!",
    sextant: "Tip: Use Q/R for angle, Z/X for ballast, then press F to lock.",
    gate: "Tip: Ride the glowing Safe Sea Lane into the golden Gate!",
    done: "Well sailed, Captain! Training Chamber mastered.",
  });

  function cacheElements() {
    els = {
      card: document.getElementById("tutorial-card"),
      toggleBtn: document.getElementById("btn-toggle-tutorial"),
      reopenBtn: document.getElementById("btn-show-tutorial"),
      progressText: document.getElementById("tut-progress-text"),
      progressFill: document.getElementById("tut-progress-fill"),
      tipText: document.getElementById("tut-tip-text"),
      stepMove: document.getElementById("tut-step-move"),
      stepMirror: document.getElementById("tut-step-mirror"),
      stepAlign: document.getElementById("tut-step-align"),
      stepSextant: document.getElementById("tut-step-sextant"),
      stepGate: document.getElementById("tut-step-gate"),
    };
  }

  function isActive() {
    return state.mode === "playing" && state.level === 1;
  }

  function reset() {
    tut.dismissed = false;
    tut.moved = false;
    tut.rotatedMirror = false;
    tut.alignedBeam = false;
    tut.lockedBearing = false;
    tut.reachedGate = false;
    tut.lastCompleteCount = -1;

    if (GS.mirrors && GS.mirrors.state && GS.mirrors.state.mirrors) {
      tut.initialMirrorAngles = GS.mirrors.state.mirrors.map((m) => m.angle);
    } else {
      tut.initialMirrorAngles = [];
    }
    syncDOM();
  }

  function syncDOM() {
    if (!els.card) {
      return;
    }
    const showCard = isActive() && !tut.dismissed;
    els.card.hidden = !showCard;

    if (els.reopenBtn) {
      els.reopenBtn.hidden = !(isActive() && tut.dismissed);
    }

    if (!showCard) {
      return;
    }

    const items = [
      { key: "move", el: els.stepMove, done: tut.moved },
      { key: "mirror", el: els.stepMirror, done: tut.rotatedMirror },
      { key: "align", el: els.stepAlign, done: tut.alignedBeam },
      { key: "sextant", el: els.stepSextant, done: tut.lockedBearing },
      { key: "gate", el: els.stepGate, done: tut.reachedGate },
    ];

    let foundCurrent = false;
    let doneCount = 0;
    let activeKey = "done";

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.done) doneCount += 1;
      if (!it.el) continue;
      it.el.classList.toggle("is-done", it.done);
      const isCurrent = !it.done && !foundCurrent;
      it.el.classList.toggle("is-current", isCurrent);
      if (isCurrent) {
        foundCurrent = true;
        activeKey = it.key;
      }
    }

    if (els.progressText) {
      els.progressText.textContent = `${doneCount}/5`;
    }
    if (els.progressFill) {
      els.progressFill.style.width = `${(doneCount / 5) * 100}%`;
    }
    if (els.tipText) {
      els.tipText.textContent = TIPS[activeKey] || TIPS.done;
    }
  }

  function update() {
    if (!isActive()) {
      if (els.card && !els.card.hidden) {
        els.card.hidden = true;
      }
      return;
    }

    // Step 1: Move diver away from spawn
    if (!tut.moved && GS.player && GS.player.state && GS.player.CONFIG) {
      const p = GS.player.state;
      const dist = Math.hypot(
        p.x - GS.player.CONFIG.spawnX,
        p.y - GS.player.CONFIG.spawnY
      );
      if (dist >= MOVE_THRESHOLD) {
        tut.moved = true;
        if (GS.audio) GS.audio.playSelect();
      }
    }

    // Step 2: Rotate any Horizon Mirror
    if (!tut.rotatedMirror && GS.mirrors && GS.mirrors.state) {
      const mirrors = GS.mirrors.state.mirrors;
      for (let i = 0; i < mirrors.length; i += 1) {
        const initA = tut.initialMirrorAngles[i];
        if (initA !== undefined && Math.abs(mirrors[i].angle - initA) > 0.06) {
          tut.rotatedMirror = true;
          if (GS.audio) GS.audio.playSelect();
          break;
        }
      }
    }

    // Step 3: Align beam to energize Receiver A & ignite Safe Sea Lane
    if (!tut.alignedBeam && GS.mirrors && GS.mirrors.state && GS.mirrors.state.allLit) {
      tut.alignedBeam = true;
    }

    // Step 4: Optional Sextant Bearing Lock
    if (!tut.lockedBearing && GS.sextant && GS.sextant.state && GS.sextant.state.bearingsLocked >= 1) {
      tut.lockedBearing = true;
    }

    // Step 5: Swim into the Safe Passage Exit Gate
    if (!tut.reachedGate && GS.sealanes && GS.sealanes.state && GS.sealanes.state.gateReached) {
      tut.reachedGate = true;
    }

    const doneCount =
      (tut.moved ? 1 : 0) +
      (tut.rotatedMirror ? 1 : 0) +
      (tut.alignedBeam ? 1 : 0) +
      (tut.lockedBearing ? 1 : 0) +
      (tut.reachedGate ? 1 : 0);

    if (doneCount !== tut.lastCompleteCount) {
      tut.lastCompleteCount = doneCount;
      syncDOM();
    }
  }

  function drawWorldPointer(ctx, x, y, label, t) {
    const bob = Math.sin(t * 4.2) * 6;
    ctx.save();
    ctx.translate(x, y - 54 + bob);

    ctx.fillStyle = "rgba(4, 22, 36, 0.85)";
    ctx.strokeStyle = "#f7df94";
    ctx.lineWidth = 1.4;
    const w = Math.max(90, label.length * 7.2 + 22);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -22, w, 20, 999);
    ctx.fill();
    ctx.stroke();

    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffe89e";
    ctx.fillText(label, 0, -11.5);

    // Downward pointer triangle
    ctx.fillStyle = "#f7df94";
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-6, -2);
    ctx.lineTo(6, -2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function render(ctx) {
    if (!isActive() || tut.dismissed) {
      return;
    }
    const t = state.time.elapsed;

    // Guide eye smoothly to the next immediate training objective
    if (!tut.alignedBeam && GS.mirrors && GS.mirrors.state) {
      const m1 = GS.mirrors.state.mirrors[0];
      const rx = GS.mirrors.state.receivers[0];
      if (!tut.rotatedMirror && m1) {
        drawWorldPointer(ctx, m1.x, m1.y, "DRAG MIRROR", t);
      } else if (rx) {
        drawWorldPointer(ctx, rx.x, rx.y, "AIM BEAM → A", t);
      }
    } else if (!tut.reachedGate && GS.sealanes && GS.sealanes.state) {
      const wps = GS.sealanes.state.waypoints;
      const gate = wps[wps.length - 1];
      if (gate) {
        drawWorldPointer(ctx, gate.x, gate.y, "SWIM TO GATE", t);
      }
    }
  }

  function getProgress() {
    const done =
      (tut.moved ? 1 : 0) +
      (tut.rotatedMirror ? 1 : 0) +
      (tut.alignedBeam ? 1 : 0) +
      (tut.lockedBearing ? 1 : 0) +
      (tut.reachedGate ? 1 : 0);
    return { done, total: 5 };
  }

  function init() {
    cacheElements();
    if (els.toggleBtn) {
      els.toggleBtn.addEventListener("click", () => {
        tut.dismissed = true;
        if (GS.audio) GS.audio.playClick();
        syncDOM();
      });
    }
    if (els.reopenBtn) {
      els.reopenBtn.addEventListener("click", () => {
        tut.dismissed = false;
        if (GS.audio) GS.audio.playClick();
        syncDOM();
      });
    }
    reset();
  }

  GS.tutorial = {
    state: tut,
    init,
    reset,
    update,
    render,
    syncDOM,
    isActive,
    getProgress,
  };
})(window);
