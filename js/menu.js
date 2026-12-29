(function (global) {
  "use strict";

  const GS = (global.GalleonSextant = global.GalleonSextant || {});
  const CONFIG = GS.CONFIG;
  const state = GS.state;

  let els = {};

  function cacheElements() {
    els = {
      gameFrame: document.getElementById("game-frame"),
      mainMenu: document.getElementById("main-menu"),
      playingHud: document.getElementById("playing-hud"),
      playingHint: document.getElementById("playing-hint"),
      selectedLevelPill: document.getElementById("selected-level-pill"),
      hudLevelBadge: document.getElementById("hud-level-badge"),
      hudDepthBadge: document.getElementById("hud-depth-badge"),
      hudScoreBadge: document.getElementById("hud-score-badge"),

      btnStartGame: document.getElementById("btn-start-game"),
      btnLevels: document.getElementById("btn-levels"),
      btnInstructions: document.getElementById("btn-instructions"),
      btnSound: document.getElementById("btn-sound"),
      btnLaunchSelected: document.getElementById("btn-launch-selected"),
      btnReturnMenu: document.getElementById("btn-return-menu"),
      btnQuickMute: document.getElementById("btn-quick-mute"),
      btnPassageMenu: document.getElementById("btn-passage-menu"),
      btnReplayLevel: document.getElementById("btn-replay-level"),
      btnNextLevel: document.getElementById("btn-next-level"),
      btnGameoverMenu: document.getElementById("btn-gameover-menu"),
      btnRetryLevel: document.getElementById("btn-retry-level"),

      panelLevels: document.getElementById("panel-levels"),
      panelInstructions: document.getElementById("panel-instructions"),
      panelSound: document.getElementById("panel-sound"),
      levelGrid: document.getElementById("level-grid"),

      btnMuteToggle: document.getElementById("btn-mute-toggle"),
      sliderMusic: document.getElementById("slider-music"),
      sliderSfx: document.getElementById("slider-sfx"),
      valMusic: document.getElementById("val-music"),
      valSfx: document.getElementById("val-sfx"),
      btnTestSound: document.getElementById("btn-test-sound"),
    };
  }

  function renderLevelCards() {
    if (!els.levelGrid) {
      return;
    }

    els.levelGrid.innerHTML = "";
    CONFIG.levels.forEach((level) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      card.dataset.levelId = String(level.id);
      card.style.setProperty("--level-accent", level.accent);

      if (level.id === state.level) {
        card.classList.add("is-selected");
        card.setAttribute("aria-pressed", "true");
      } else {
        card.setAttribute("aria-pressed", "false");
      }

      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">Level ${level.id}</span>
          <span class="level-badge">${level.difficulty}</span>
        </div>
        <div class="level-name">${level.name}</div>
        <div class="level-depth">Depth: ${level.depth}</div>
        <p class="level-desc">${level.description}</p>
        <span class="level-selected-tag">Selected &#10003;</span>
      `;

      card.addEventListener("mouseenter", () => GS.audio.playHover());
      card.addEventListener("click", () => selectLevel(level.id));
      els.levelGrid.appendChild(card);
    });
  }

  function updateLevelUI() {
    const selected = GS.getSelectedLevel();
    if (els.selectedLevelPill) {
      els.selectedLevelPill.textContent = `Level ${selected.id} • ${selected.name} (${selected.depth})`;
    }
    if (els.hudLevelBadge) {
      els.hudLevelBadge.textContent = `L${selected.id} • ${selected.name}`;
    }
    if (els.hudScoreBadge) {
      els.hudScoreBadge.textContent = `Score: ${state.score}`;
    }
    if (GS.hud && GS.hud.sync) {
      GS.hud.sync(true);
    }

    if (els.levelGrid) {
      const cards = els.levelGrid.querySelectorAll(".level-card");
      cards.forEach((card) => {
        const isSelected = Number(card.dataset.levelId) === state.level;
        card.classList.toggle("is-selected", isSelected);
        card.setAttribute("aria-pressed", String(isSelected));
      });
    }
  }

  function updateAudioUI() {
    const soundEnabled = !state.audio.muted;
    const musicPct = Math.round(state.audio.musicVolume * 100);
    const sfxPct = Math.round(state.audio.sfxVolume * 100);

    if (els.btnQuickMute) {
      els.btnQuickMute.classList.toggle("is-muted", state.audio.muted);
      els.btnQuickMute.setAttribute("aria-pressed", String(state.audio.muted));
      els.btnQuickMute.title = state.audio.muted ? "Unmute Sound" : "Mute Sound";
    }

    if (els.btnMuteToggle) {
      els.btnMuteToggle.setAttribute("aria-checked", String(soundEnabled));
    }

    if (els.sliderMusic) {
      els.sliderMusic.value = String(musicPct);
    }
    if (els.valMusic) {
      els.valMusic.textContent = `${musicPct}%`;
    }

    if (els.sliderSfx) {
      els.sliderSfx.value = String(sfxPct);
    }
    if (els.valSfx) {
      els.valSfx.textContent = `${sfxPct}%`;
    }
  }

  function setActivePanel(panelName) {
    state.menu.activePanel = panelName;

    const map = {
      levels: els.panelLevels,
      instructions: els.panelInstructions,
      sound: els.panelSound,
    };

    Object.keys(map).forEach((key) => {
      const el = map[key];
      if (!el) return;
      const shouldShow = panelName === key;
      el.hidden = !shouldShow;
    });

    if (els.mainMenu) {
      const hideMenu = state.mode !== "menu" || panelName !== null;
      els.mainMenu.classList.toggle("is-hidden", hideMenu);
    }
  }

  function updateDepthUI(depthMeters) {
    if (els.hudDepthBadge) {
      els.hudDepthBadge.textContent = `Depth: ${depthMeters} m`;
    }
  }

  function syncModeUI() {
    const isMenu = state.mode === "menu";
    if (els.gameFrame) {
      els.gameFrame.classList.toggle("is-playing", !isMenu);
    }
    if (els.playingHud) {
      els.playingHud.hidden = isMenu;
    }
    if (els.playingHint) {
      els.playingHint.hidden = isMenu;
    }
    if (els.mainMenu) {
      els.mainMenu.classList.toggle("is-hidden", !isMenu || state.menu.activePanel !== null);
    }
    if (!isMenu) {
      setActivePanel(null);
    }
    updateLevelUI();
    if (!isMenu && GS.player) {
      updateDepthUI(GS.player.getCurrentDepthMeters());
    }
  }

  function selectLevel(levelId) {
    const exists = CONFIG.levels.some((lvl) => lvl.id === levelId);
    if (!exists) return;
    state.level = levelId;
    updateLevelUI();
    GS.audio.playSelect();
  }

  function startSelectedGame() {
    GS.audio.unlock();
    GS.audio.playStartGame();
    state.score = 0;
    state.mode = "playing";
    state.menu.activePanel = null;
    if (GS.player) {
      GS.player.reset();
    }
    if (GS.sextant) {
      GS.sextant.reset();
    }
    if (GS.mirrors) {
      GS.mirrors.reset();
    }
    if (GS.sealanes) {
      GS.sealanes.reset();
    }
    if (GS.shoals) {
      GS.shoals.reset();
    }
    if (GS.ballast) {
      GS.ballast.reset();
    }
    if (GS.gravity) {
      GS.gravity.reset();
    }
    if (GS.physics) {
      GS.physics.reset();
    }
    if (GS.hud) {
      GS.hud.reset();
    }
    if (GS.tutorial) {
      GS.tutorial.reset();
    }
    syncModeUI();
  }

  function returnToMenu() {
    GS.audio.playClick();
    state.mode = "menu";
    state.menu.activePanel = null;
    if (GS.sealanes && GS.sealanes.hidePassageBanner) {
      GS.sealanes.hidePassageBanner();
    }
    if (GS.shoals && GS.shoals.hideGameOverBanner) {
      GS.shoals.hideGameOverBanner();
    }
    if (GS.tutorial && GS.tutorial.syncDOM) {
      GS.tutorial.syncDOM();
    }
    syncModeUI();
  }

  function bindEvents() {
    // Unlock Web Audio on first user interaction anywhere in the document
    const unlockOnce = () => {
      GS.audio.unlock();
      window.removeEventListener("pointerdown", unlockOnce);
      window.removeEventListener("keydown", unlockOnce);
    };
    window.addEventListener("pointerdown", unlockOnce);
    window.addEventListener("keydown", unlockOnce);

    // Subtle hover SFX on menu buttons
    document.querySelectorAll(".menu-btn, .icon-pill").forEach((btn) => {
      btn.addEventListener("mouseenter", () => GS.audio.playHover());
    });

    if (els.btnStartGame) {
      els.btnStartGame.addEventListener("click", startSelectedGame);
    }

    if (els.btnLaunchSelected) {
      els.btnLaunchSelected.addEventListener("click", startSelectedGame);
    }

    if (els.btnLevels) {
      els.btnLevels.addEventListener("click", () => {
        GS.audio.playClick();
        updateLevelUI();
        setActivePanel("levels");
      });
    }

    if (els.btnInstructions) {
      els.btnInstructions.addEventListener("click", () => {
        GS.audio.playClick();
        setActivePanel("instructions");
      });
    }

    if (els.btnSound) {
      els.btnSound.addEventListener("click", () => {
        GS.audio.playClick();
        updateAudioUI();
        setActivePanel("sound");
      });
    }

    if (els.btnReturnMenu) {
      els.btnReturnMenu.addEventListener("click", returnToMenu);
    }

    if (els.btnPassageMenu) {
      els.btnPassageMenu.addEventListener("click", returnToMenu);
    }

    if (els.btnReplayLevel) {
      els.btnReplayLevel.addEventListener("click", startSelectedGame);
    }

    if (els.btnNextLevel) {
      els.btnNextLevel.addEventListener("click", () => {
        if (state.level < CONFIG.levels.length) {
          state.level += 1;
        }
        startSelectedGame();
      });
    }

    if (els.btnGameoverMenu) {
      els.btnGameoverMenu.addEventListener("click", returnToMenu);
    }

    if (els.btnRetryLevel) {
      els.btnRetryLevel.addEventListener("click", startSelectedGame);
    }

    // Close panel buttons
    document.querySelectorAll("[data-close-panel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        GS.audio.playClick();
        setActivePanel(null);
      });
    });

    // Clicking backdrop outside the modal card closes the active panel
    [els.panelLevels, els.panelInstructions, els.panelSound].forEach((backdrop) => {
      if (!backdrop) return;
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) {
          GS.audio.playClick();
          setActivePanel(null);
        }
      });
    });

    // Quick mute icon button
    if (els.btnQuickMute) {
      els.btnQuickMute.addEventListener("click", () => {
        GS.audio.toggleMute();
        updateAudioUI();
        if (!state.audio.muted) {
          GS.audio.playClick();
        }
      });
    }

    // Sound Settings controls
    if (els.btnMuteToggle) {
      els.btnMuteToggle.addEventListener("click", () => {
        GS.audio.toggleMute();
        updateAudioUI();
        if (!state.audio.muted) {
          GS.audio.playClick();
        }
      });
    }

    if (els.sliderMusic) {
      els.sliderMusic.addEventListener("input", (event) => {
        const val = Number(event.target.value) / 100;
        GS.audio.setMusicVolume(val);
        updateAudioUI();
      });
    }

    if (els.sliderSfx) {
      els.sliderSfx.addEventListener("input", (event) => {
        const val = Number(event.target.value) / 100;
        GS.audio.setSfxVolume(val);
        updateAudioUI();
      });
    }

    if (els.btnTestSound) {
      els.btnTestSound.addEventListener("click", () => {
        GS.audio.playTestChime();
      });
    }

    // Escape closes active modal panel or returns to main menu from gameplay
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") {
        return;
      }
      if (state.menu.activePanel !== null) {
        GS.audio.playClick();
        setActivePanel(null);
      } else if (state.mode === "playing" && GS.sextant && GS.sextant.state.expanded) {
        GS.sextant.toggleExpanded();
      } else if (state.mode === "playing") {
        returnToMenu();
      }
    });
  }

  function init() {
    cacheElements();
    renderLevelCards();
    updateLevelUI();
    updateAudioUI();
    syncModeUI();
    bindEvents();
  }

  GS.menu = {
    init,
    setActivePanel,
    syncModeUI,
    updateLevelUI,
    updateDepthUI,
    updateAudioUI,
    startSelectedGame,
    returnToMenu,
  };
})(window);
