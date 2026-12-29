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

  const L2_TIPS = Object.freeze({
    rxA: "Tip: Align M1 → M2 → M3 into Receiver A to unlock Relay B!",
    rxB: "Tip: Obstacles shifted! Time the ballast swing to charge RX B.",
    sextant: "Tip: Lock 2 bearings (Q/R, Z/X, F) to adapt through gravity shifts.",
    gate: "Tip: Ride the lit Safe Sea Lane to the Exit Gate before Air hits 00:00!",
    done: "Passage mastered, Captain!",
  });

  function isActive() {
    return state.mode === "playing" && (state.level === 1 || state.level === 2);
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

    const titleEl = els.card.querySelector(".tutorial-title");
    if (state.level === 2) {
      if (titleEl) titleEl.textContent = "Passage Objectives";
      const rxA = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "A") : null;
      const rxB = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "B") : null;
      const l2Items = [
        { key: "rxA", el: els.stepMove, label: "Power Relay <strong>Receiver A</strong>", done: Boolean(rxA && rxA.locked) },
        { key: "rxB", el: els.stepMirror, label: "Charge unlocked <strong>Receiver B</strong>", done: Boolean(rxB && rxB.locked) },
        { key: "sextant", el: els.stepAlign, label: "Lock <strong>2 Sextant Bearings</strong>", done: Boolean(GS.sextant && GS.sextant.state.bearingsLocked >= 2) },
        { key: "gate", el: els.stepSextant, label: "Reach <strong>Safe Passage Gate</strong>", done: Boolean(GS.sealanes && GS.sealanes.state.gateReached) },
      ];
      if (els.stepGate) els.stepGate.hidden = true;
      let foundCurr = false;
      let doneN = 0;
      let activeK = "done";
      for (let i = 0; i < l2Items.length; i += 1) {
        const it = l2Items[i];
        if (it.done) doneN += 1;
        if (!it.el) continue;
        const textSpan = it.el.querySelector("span:last-child");
        if (textSpan) textSpan.innerHTML = it.label;
        it.el.classList.toggle("is-done", it.done);
        const isCurr = !it.done && !foundCurr;
        it.el.classList.toggle("is-current", isCurr);
        if (isCurr) {
          foundCurr = true;
          activeK = it.key;
        }
      }
      if (els.progressText) els.progressText.textContent = `${doneN}/4`;
      if (els.progressFill) els.progressFill.style.width = `${(doneN / 4) * 100}%`;
      if (els.tipText) els.tipText.textContent = L2_TIPS[activeK] || L2_TIPS.done;
      return;
    }

    // Level 1 default labels
    if (titleEl) titleEl.textContent = "Training Objectives";
    if (els.stepGate) els.stepGate.hidden = false;
    const l1Labels = [
      "Swim with <strong>WASD</strong> or Hold Click",
      "Rotate a Mirror (<strong>Drag</strong> / <strong>G&middot;H</strong>)",
      "Reflect Beam into <strong>Receiver A</strong>",
      "Lock Bearing (<strong>Q/R</strong>, <strong>Z/X</strong>, <strong>F</strong>)",
      "Enter Glowing <strong>Safe Passage Gate</strong>",
    ];
    [els.stepMove, els.stepMirror, els.stepAlign, els.stepSextant, els.stepGate].forEach((el, idx) => {
      if (!el) return;
      const textSpan = el.querySelector("span:last-child");
      if (textSpan) textSpan.innerHTML = l1Labels[idx];
    });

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

    if (state.level === 2) {
      const rxA = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "A") : null;
      const rxB = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "B") : null;
      const c =
        (rxA && rxA.locked ? 1 : 0) +
        (rxB && rxB.locked ? 1 : 0) +
        (GS.sextant && GS.sextant.state.bearingsLocked >= 2 ? 1 : 0) +
        (GS.sealanes && GS.sealanes.state.gateReached ? 1 : 0);
      if (c !== tut.lastCompleteCount) {
        tut.lastCompleteCount = c;
        syncDOM();
      }
      return;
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

    // Guide eye smoothly to the next immediate objective
    if (state.level === 2) {
      if (GS.mirrors && GS.mirrors.state && !GS.mirrors.state.allLit) {
        const rxA = GS.mirrors.state.receivers.find((r) => r.label === "A");
        const rxB = GS.mirrors.state.receivers.find((r) => r.label === "B");
        if (rxA && !rxA.locked) {
          drawWorldPointer(ctx, rxA.x, rxA.y, "1. POWER RX A", t);
        } else if (rxB && !rxB.locked) {
          drawWorldPointer(ctx, rxB.x, rxB.y, "2. CHARGE RX B", t);
        }
      } else if (GS.sealanes && GS.sealanes.state && !GS.sealanes.state.gateReached) {
        const wps = GS.sealanes.state.waypoints;
        const gate = wps[wps.length - 1];
        if (gate) drawWorldPointer(ctx, gate.x, gate.y, "ESCAPE TO GATE", t);
      }
      return;
    }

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
    if (state.level === 2) {
      const rxA = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "A") : null;
      const rxB = GS.mirrors && GS.mirrors.state ? GS.mirrors.state.receivers.find((r) => r.label === "B") : null;
      const done =
        (rxA && rxA.locked ? 1 : 0) +
        (rxB && rxB.locked ? 1 : 0) +
        (GS.sextant && GS.sextant.state.bearingsLocked >= 2 ? 1 : 0) +
        (GS.sealanes && GS.sealanes.state.gateReached ? 1 : 0);
      return { done, total: 4 };
    }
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
