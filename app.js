/* VLyrics Particle Lyric Morph edition controller:
   - Hero interactive Particle Lyric Morph chapters + custom word morph + mood sync
   - Living Dynamic Island mini-player & 3-mood BaseWarp shader switcher
   - 3D perspective hero stage, pinned depth-of-field lyric story, pinned 3-surface monitor
   - Draggable Liquid Glass floating pill, 4 real syllable renderers + Compare All 4 mode
   - 40-bar spectrum canvas, embedded 34s demo film, Settings switcher, accessible controls */
(function () {
  "use strict";

  const ENGLISH_LINES = [
    "City lights begin to fade",
    "Every word right on cue",
    "Hold the rhythm through the night",
    "Chasing echoes in the glow",
  ];

  const JAPANESE_LINES = [
    { primary: "静かな風が吹く", romanized: "Shizuka na kaze ga fuku", translation: "A quiet breeze blows by" },
    { primary: "星が降る夜に歌おう", romanized: "Hoshi ga furu yoru ni utaou", translation: "Singing beneath the falling stars" },
    { primary: "朝が来るまでずっと", romanized: "Asa ga kuru made zutto", translation: "All the way until morning light" },
  ];

  const MOODS = {
    horizon: {
      title: "Midnight Horizon",
      artist: "Sample Track",
      art: "img/v16-art-horizon.jpg",
      primary: [0.557, 0.357, 0.384],
      secondary: [0.094, 0.118, 0.176],
      highlight: [0.68, 0.48, 0.44],
      specColor: "rgba(240, 168, 138, 0.82)",
    },
    afterglow: {
      title: "Midnight City",
      artist: "Sample Track",
      art: "img/vlyrics-app-icon.png",
      primary: [0.122, 0.373, 0.545],
      secondary: [0.047, 0.078, 0.141],
      highlight: [0.294, 0.651, 0.831],
      specColor: "rgba(92, 200, 255, 0.82)",
    },
    kaze: {
      title: "Kaze no Yoru",
      artist: "Sample Track",
      art: "img/vlyrics-app-icon.png",
      primary: [0.365, 0.243, 0.427],
      secondary: [0.063, 0.106, 0.18],
      highlight: [0.533, 0.4, 0.639],
      specColor: "rgba(195, 166, 230, 0.82)",
    },
  };

  const CHAPTERS = [
    {
      key: "island",
      desc: "Morphs out of your MacBook notch (M1 to M5 Pro, M2 to M5 Air) or top menu bar with the real-time Metal fluid artwork shader, inline offset stepper, shuffle and repeat, and optional lock-screen display.",
      shot: "img/v16-island-expanded.jpg",
      alt: "Expanded Music Island running natively on macOS 26",
      caption: "Expanded Music Island on macOS 26 with real-time Metal fluid artwork shader.",
    },
    {
      key: "floating",
      desc: "A draggable translucent pill floating above your active apps. Choose macOS 26 Liquid Glass, Clean Black, or Text Only, tune opacity, and let it step aside when your cursor passes over it.",
      shot: "img/v16-floating-glass.jpg",
      alt: "Floating Lyrics pill using macOS 26 Liquid Glass translucency",
      caption: "Floating Lyrics in macOS 26 Liquid Glass mode hovering over the desktop.",
    },
    {
      key: "window",
      desc: "A resizable dedicated lyrics stage that remembers its size, position, and display across launches. Includes always-on-top pinning, native fullscreen, click-to-seek, and Static, Animated, or Audio-Reactive backgrounds.",
      shot: "img/v16-window-mode.jpg",
      alt: "Window Mode showing album art and synced lyrics over an animated mesh gradient",
      caption: "Window Mode on macOS 26 with an artwork-reactive 3x3 mesh gradient.",
    },
  ];

  const STYLE_DESC = {
    spicy: "Spicy: character wave with soft luminous bloom on each active word.",
    sweep: "Sweep: continuous feathered horizontal fill gliding across each syllable (up to 120 Hz ProMotion).",
    spotlight: "Spotlight: focuses on the active word while past and upcoming words recede.",
    minimal: "Minimal: clean word highlight with no glow, blur, or vertical movement.",
  };

  const SETTINGS_SHOTS = {
    window: {
      src: "img/v16-settings-window.jpg",
      w: 1080,
      h: 980,
      alt: "VLyrics Settings showing Window View controls and a live Animated Mesh preview",
      caption: "Native macOS Settings window showing Window View with its live preview.",
    },
    island: {
      src: "img/v16-settings-island.jpg",
      w: 1080,
      h: 920,
      alt: "VLyrics Settings showing Music Island height, auto-hide timeout, and live preview",
      caption: "Native macOS Settings window showing Music Island with its live collapsed/expanded preview.",
    },
  };

  const LINE_DURATION = 3.1;
  const TOTAL_DURATION = LINE_DURATION * ENGLISH_LINES.length;
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(pointer: fine)");
  const desktopMQ = window.matchMedia("(min-width: 60rem)");

  const root = document.documentElement;
  root.classList.add("has-reveal");

  const state = {
    motionPaused: prefersReduced.matches,
    playing: !prefersReduced.matches,
    elapsed: LINE_DURATION + 1.45,
    offset: 0,
    mood: "horizon",
    chapter: 0,
    style: "spicy",
    compareAll: false,
    studioClean: false,
    interlude: false,
    langMode: "romanized",
    jpIndex: 0,
    renderedLine: -1,
    renderedStyle: "",
    dragX: 0,
    dragY: 0,
    islandShaderClean: false,
  };

  if (state.motionPaused) root.dataset.motion = "paused";

  if (window.VLyricsShaders) {
    window.VLyricsShaders.init();
    window.VLyricsShaders.setPaused(state.motionPaused);
  }
  if (window.VLyricsParticles) {
    window.VLyricsParticles.init();
    window.VLyricsParticles.setPaused(state.motionPaused);
  }

  // --- Hero Particle Lyric Morph controls ---
  const morphBtns = Array.from(document.querySelectorAll("[data-morph-idx]"));
  const morphForm = document.getElementById("morph-form");
  const morphInput = document.getElementById("morph-input");
  const particleCaption = document.getElementById("particle-caption");

  function highlightMorphBtn(idx) {
    morphBtns.forEach((b) => {
      const active = Number(b.dataset.morphIdx) === idx;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  if (window.VLyricsParticles) {
    window.VLyricsParticles.onChapterChange((idx, ch) => {
      highlightMorphBtn(idx);
      if (particleCaption && ch) particleCaption.textContent = ch.caption;
    });
  }

  morphBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.morphIdx);
      if (Number.isNaN(idx) || !window.VLyricsParticles) return;
      const ch = window.VLyricsParticles.selectChapter(idx);
      highlightMorphBtn(idx);
      if (particleCaption && ch) particleCaption.textContent = ch.caption;
    });
  });

  if (morphForm && morphInput) {
    morphForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const val = morphInput.value.trim();
      if (!val || !window.VLyricsParticles) return;
      highlightMorphBtn(-1);
      window.VLyricsParticles.morphCustom(val);
      if (particleCaption) {
        particleCaption.textContent = `Custom particle morph: "${val}". Sweep your cursor across the letters or click for a beat pulse.`;
      }
    });
  }

  // --- Helper for arrow-key ARIA tablists ---
  function wireTablist(selector, orientation, onSelect) {
    const tabs = Array.from(document.querySelectorAll(selector));
    tabs.forEach((tab, idx) => {
      tab.addEventListener("click", () => onSelect(tab, tabs));
      tab.addEventListener("keydown", (ev) => {
        const prev = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
        const next = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
        let t = idx;
        if (ev.key === next) t = (idx + 1) % tabs.length;
        else if (ev.key === prev) t = (idx - 1 + tabs.length) % tabs.length;
        else if (ev.key === "Home") t = 0;
        else if (ev.key === "End") t = tabs.length - 1;
        else return;
        ev.preventDefault();
        tabs[t].focus();
        onSelect(tabs[t], tabs);
      });
    });
  }

  // --- Top Dynamic Island expand/collapse ---
  const topIsland = document.getElementById("top-island");
  const topIslandTrigger = document.getElementById("top-island-trigger");
  const topIslandPanel = document.getElementById("top-island-panel");

  function setIslandOpen(open) {
    if (!topIsland || !topIslandTrigger || !topIslandPanel) return;
    topIsland.dataset.expanded = String(open);
    topIslandTrigger.setAttribute("aria-expanded", String(open));
    topIslandPanel.hidden = !open;
  }

  if (topIslandTrigger) {
    topIslandTrigger.addEventListener("click", () => {
      setIslandOpen(topIsland.dataset.expanded !== "true");
    });
    document.addEventListener("click", (ev) => {
      if (topIsland && topIsland.dataset.expanded === "true" && !topIsland.contains(ev.target)) {
        setIslandOpen(false);
      }
    });
  }

  // --- Mobile drawer ---
  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");

  function setMenuOpen(open) {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute("aria-expanded", String(open));
    mobileNav.hidden = !open;
  }

  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", () => setMenuOpen(mobileNav.hidden));
    mobileNav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenuOpen(false)));
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (topIsland && topIsland.dataset.expanded === "true") {
      setIslandOpen(false);
      topIslandTrigger.focus();
    }
    if (mobileNav && !mobileNav.hidden) {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });

  // --- Global mood / Particle + BaseWarp palette switcher ---
  const moodBtns = Array.from(document.querySelectorAll("[data-mood-pick]"));
  const navArt = document.getElementById("nav-art");
  const navPanelArt = document.getElementById("nav-panel-art");
  const navPanelTitle = document.getElementById("nav-panel-title");
  const moodArtEls = Array.from(document.querySelectorAll("[data-mood-art]"));
  const moodTitleEls = Array.from(document.querySelectorAll("[data-mood-title]"));
  const moodArtistEls = Array.from(document.querySelectorAll("[data-mood-artist]"));

  function applyMood(key) {
    const m = MOODS[key];
    if (!m) return;
    state.mood = key;
    document.body.dataset.mood = key;
    moodBtns.forEach((b) => {
      const active = b.dataset.moodPick === key;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    if (navArt) navArt.src = m.art;
    if (navPanelArt) navPanelArt.src = m.art;
    if (navPanelTitle) navPanelTitle.textContent = m.title;
    moodArtEls.forEach((el) => { el.src = m.art; });
    moodTitleEls.forEach((el) => { el.textContent = m.title; });
    moodArtistEls.forEach((el) => { el.textContent = m.artist; });
    if (window.VLyricsShaders) window.VLyricsShaders.setPalette(m.primary, m.secondary, m.highlight);
    if (window.VLyricsParticles) {
      window.VLyricsParticles.setPalette(key);
      window.VLyricsParticles.pulseCenter();
    }
  }

  moodBtns.forEach((b) => b.addEventListener("click", () => applyMood(b.dataset.moodPick)));

  // --- Surface chapters ---
  const macMonitor = document.getElementById("mac-monitor");
  const chapterTabs = Array.from(document.querySelectorAll(".chapter-tab"));
  const surfacesDesc = document.getElementById("surfaces-desc");
  const captureBtn = document.getElementById("surface-capture-btn");
  const toolGroups = [
    document.getElementById("tools-island"),
    document.getElementById("tools-floating"),
    document.getElementById("tools-window"),
  ];

  function setChapter(idx) {
    const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    if (clamped === state.chapter && macMonitor && macMonitor.dataset.activeSurface === CHAPTERS[clamped].key) return;
    state.chapter = clamped;
    const ch = CHAPTERS[clamped];
    if (macMonitor) macMonitor.dataset.activeSurface = ch.key;
    chapterTabs.forEach((tab, i) => {
      const sel = i === clamped;
      tab.setAttribute("aria-selected", String(sel));
      tab.tabIndex = sel ? 0 : -1;
    });
    toolGroups.forEach((g, i) => { if (g) g.hidden = i !== clamped; });
    if (surfacesDesc) surfacesDesc.textContent = ch.desc;
    if (captureBtn) {
      captureBtn.dataset.lightboxSrc = ch.shot;
      captureBtn.dataset.lightboxAlt = ch.alt;
      captureBtn.dataset.lightboxCaption = ch.caption;
    }
    if (window.VLyricsShaders) {
      window.VLyricsShaders.setActiveSurface(ch.key);
    }
  }

  const surfacesTrack = document.getElementById("surfaces");
  wireTablist(".chapter-tab", "horizontal", (tab) => {
    const idx = Number(tab.dataset.chapter);
    if (Number.isNaN(idx)) return;
    setChapter(idx);
    if (desktopMQ.matches && !state.motionPaused && !prefersReduced.matches && surfacesTrack) {
      const top = surfacesTrack.offsetTop;
      const span = Math.max(1, surfacesTrack.offsetHeight - window.innerHeight);
      const targetY = top + (idx / CHAPTERS.length) * span + 12;
      window.scrollTo({ top: targetY, behavior: "smooth" });
    }
  });

  // --- Island, Floating, Window demo controls ---
  const demoIsland = document.getElementById("demo-island");
  const toggleIslandSize = document.getElementById("toggle-island-size");
  const toggleIslandShader = document.getElementById("toggle-island-shader");

  if (toggleIslandSize && demoIsland) {
    toggleIslandSize.addEventListener("click", () => {
      const exp = demoIsland.classList.toggle("is-expanded");
      toggleIslandSize.setAttribute("aria-pressed", String(exp));
      toggleIslandSize.textContent = exp ? "Collapse to notch" : "Expand Music Island";
      if (window.VLyricsShaders) window.VLyricsShaders.refresh();
    });
  }

  if (toggleIslandShader) {
    toggleIslandShader.addEventListener("click", () => {
      state.islandShaderClean = !state.islandShaderClean;
      toggleIslandShader.setAttribute("aria-pressed", String(!state.islandShaderClean));
      toggleIslandShader.textContent = state.islandShaderClean ? "Metal shader: Off" : "Metal shader: On";
      if (window.VLyricsShaders) window.VLyricsShaders.setClean("warp-island", state.islandShaderClean);
    });
  }

  // Draggable Liquid Glass floating pill
  const floatingPill = document.getElementById("floating-pill");
  const fpHint = document.getElementById("fp-hint");
  if (floatingPill) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    floatingPill.addEventListener("pointerdown", (ev) => {
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
      originX = state.dragX;
      originY = state.dragY;
      floatingPill.classList.add("is-dragging");
      floatingPill.setPointerCapture(ev.pointerId);
    });

    floatingPill.addEventListener("pointermove", (ev) => {
      if (!dragging) return;
      state.dragX = Math.max(-180, Math.min(180, originX + (ev.clientX - startX)));
      state.dragY = Math.max(-120, Math.min(120, originY + (ev.clientY - startY)));
      floatingPill.style.transform = `translate3d(${state.dragX}px, ${state.dragY}px, 0)`;
      if (fpHint) fpHint.textContent = "Double-click to center";
    });

    const endDrag = () => {
      dragging = false;
      floatingPill.classList.remove("is-dragging");
    };
    floatingPill.addEventListener("pointerup", endDrag);
    floatingPill.addEventListener("pointercancel", endDrag);
    floatingPill.addEventListener("dblclick", () => {
      state.dragX = 0;
      state.dragY = 0;
      floatingPill.style.transform = "";
      if (fpHint) fpHint.textContent = "Drag me anywhere on screen";
    });
  }

  const floatBgBtns = Array.from(document.querySelectorAll("[data-float-bg]"));
  floatBgBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.floatBg;
      floatBgBtns.forEach((b) => {
        const a = b === btn;
        b.classList.toggle("is-active", a);
        b.setAttribute("aria-pressed", String(a));
      });
      if (floatingPill) {
        floatingPill.classList.remove("is-glass", "is-black", "is-text");
        floatingPill.classList.add(`is-${m}`);
      }
    });
  });

  const toggleFloatHide = document.getElementById("toggle-float-hide");
  if (toggleFloatHide && floatingPill) {
    toggleFloatHide.addEventListener("click", () => {
      const faded = floatingPill.classList.toggle("is-faded");
      toggleFloatHide.setAttribute("aria-pressed", String(faded));
      toggleFloatHide.textContent = faded ? "Show floating pill" : "Test hover auto-hide";
    });
  }

  const winBgBtns = Array.from(document.querySelectorAll("[data-win-bg]"));
  winBgBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.winBg;
      winBgBtns.forEach((b) => {
        const a = b === btn;
        b.classList.toggle("is-active", a);
        b.setAttribute("aria-pressed", String(a));
      });
      if (window.VLyricsShaders) {
        window.VLyricsShaders.setMode("warp-window", m);
        window.VLyricsShaders.setClean("warp-window", m === "static");
      }
    });
  });

  // --- Syllable Studio controls + Compare All 4 ---
  const syllableStage = document.getElementById("syllable-stage");
  const syllableInner = document.getElementById("syllable-stage-inner");
  const compareLanes = document.getElementById("compare-lanes");
  const laneEls = {
    spicy: document.querySelector('[data-lane="spicy"]'),
    sweep: document.querySelector('[data-lane="sweep"]'),
    spotlight: document.querySelector('[data-lane="spotlight"]'),
    minimal: document.querySelector('[data-lane="minimal"]'),
  };
  const interludeCue = document.getElementById("interlude-cue");
  const sylActiveLine = document.getElementById("syl-active-line");
  const sylPrev = document.getElementById("syl-prev");
  const sylNext = document.getElementById("syl-next");
  const sylDesc = document.getElementById("syl-desc");
  const toggleCompare = document.getElementById("toggle-compare");
  const toggleInterlude = document.getElementById("toggle-interlude");

  function syncStudioPanels() {
    if (syllableInner) syllableInner.hidden = state.interlude || state.compareAll;
    if (compareLanes) compareLanes.hidden = state.interlude || !state.compareAll;
    if (interludeCue) interludeCue.hidden = !state.interlude;
    if (toggleCompare) toggleCompare.setAttribute("aria-pressed", String(state.compareAll));
    if (toggleInterlude) toggleInterlude.setAttribute("aria-pressed", String(state.interlude));
    if (sylDesc) {
      sylDesc.textContent = state.compareAll
        ? "All four renderers (Spicy, Sweep, Spotlight, Minimal) running on the exact same beat."
        : STYLE_DESC[state.style];
    }
  }

  wireTablist("[data-syl]", "horizontal", (tab, tabs) => {
    const s = tab.dataset.syl;
    if (!s) return;
    state.style = s;
    state.compareAll = false;
    state.interlude = false;
    tabs.forEach((t) => {
      const sel = t === tab;
      t.setAttribute("aria-selected", String(sel));
      t.classList.toggle("is-active", sel);
      t.tabIndex = sel ? 0 : -1;
    });
    if (syllableStage) syllableStage.dataset.style = s;
    syncStudioPanels();
    renderLyricFrame(true);
  });

  if (toggleCompare) {
    toggleCompare.addEventListener("click", () => {
      state.compareAll = !state.compareAll;
      if (state.compareAll) state.interlude = false;
      syncStudioPanels();
      renderLyricFrame(true);
    });
  }

  const toggleStudioClean = document.getElementById("toggle-studio-clean");
  if (toggleStudioClean) {
    toggleStudioClean.addEventListener("click", () => {
      state.studioClean = !state.studioClean;
      toggleStudioClean.setAttribute("aria-pressed", String(state.studioClean));
      if (window.VLyricsShaders) window.VLyricsShaders.setClean("warp-studio", state.studioClean);
    });
  }

  const offsetDec = document.getElementById("offset-dec");
  const offsetInc = document.getElementById("offset-inc");
  const offsetVal = document.getElementById("offset-value");

  function setOffset(next) {
    const c = Math.round(Math.min(0.5, Math.max(-0.5, next)) * 10) / 10;
    state.offset = c;
    if (offsetVal) offsetVal.textContent = `${c > 0 ? "+" : ""}${c.toFixed(1)}s`;
    if (offsetDec) offsetDec.disabled = c <= -0.5;
    if (offsetInc) offsetInc.disabled = c >= 0.5;
    renderLyricFrame(true);
  }
  if (offsetDec) offsetDec.addEventListener("click", () => setOffset(state.offset - 0.1));
  if (offsetInc) offsetInc.addEventListener("click", () => setOffset(state.offset + 0.1));

  if (toggleInterlude) {
    toggleInterlude.addEventListener("click", () => {
      state.interlude = !state.interlude;
      if (state.interlude) state.compareAll = false;
      syncStudioPanels();
    });
  }

  // --- Shared sample playback & live token rendering ---
  const navTicker = document.getElementById("nav-ticker");
  const liveCurrEls = Array.from(document.querySelectorAll("[data-live-curr]"));
  const liveNextEls = Array.from(document.querySelectorAll("[data-live-next]"));
  const liveScrubEls = Array.from(document.querySelectorAll("[data-live-scrub]"));
  const seekLines = Array.from(document.querySelectorAll(".seek-line"));
  const playToggles = Array.from(document.querySelectorAll("[data-play-toggle]"));

  function jumpToLine(idx) {
    const w = ((idx % ENGLISH_LINES.length) + ENGLISH_LINES.length) % ENGLISH_LINES.length;
    state.elapsed = w * LINE_DURATION + 0.06;
    renderLyricFrame(true);
  }

  seekLines.forEach((btn) => {
    btn.addEventListener("click", () => jumpToLine(Number(btn.dataset.line) || 0));
  });

  document.querySelectorAll("[data-seek]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cur = Math.floor(state.elapsed / LINE_DURATION);
      jumpToLine(btn.dataset.seek === "prev" ? cur - 1 : cur + 1);
    });
  });

  function populateContainerTokens(container, text, style) {
    if (!container) return;
    container.innerHTML = "";
    text.split(" ").forEach((word) => {
      const span = document.createElement("span");
      span.className = "tok is-future";
      if (style === "spicy") {
        Array.from(word).forEach((ch) => {
          const c = document.createElement("span");
          c.className = "ch";
          c.textContent = ch;
          span.appendChild(c);
        });
      } else {
        span.textContent = word;
      }
      container.appendChild(span);
    });
  }

  function animateContainerTokens(container, style, progress, holding) {
    if (!container) return;
    const tokens = Array.from(container.children);
    const count = tokens.length;
    if (!count) return;
    const exact = progress * count;
    const activeW = Math.min(count - 1, Math.floor(exact));

    tokens.forEach((tok, i) => {
      if (style === "sweep") {
        const fill = Math.min(1, Math.max(0, exact - i));
        tok.style.setProperty("--fill", fill.toFixed(3));
        tok.classList.remove("is-past", "is-active", "is-future");
        return;
      }
      const isPast = holding || i < activeW;
      const isActive = !holding && i === activeW;
      tok.classList.toggle("is-past", isPast);
      tok.classList.toggle("is-active", isActive);
      tok.classList.toggle("is-future", !isPast && !isActive);

      if (style === "spicy") {
        const chars = Array.from(tok.children);
        const wf = exact - i;
        chars.forEach((ch, ci) => {
          const pos = (ci + 0.3) / Math.max(1, chars.length);
          ch.classList.toggle("is-lifted", isActive && wf >= pos && wf < pos + 0.44);
          ch.classList.toggle("is-done", isPast || (isActive && wf >= pos + 0.44));
        });
      }
    });
  }

  let surfacesVisible = false;
  let studioVisible = false;
  let tabHidden = document.hidden;

  if ("IntersectionObserver" in window) {
    const studioSection = document.getElementById("styles");
    const visIO = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (surfacesTrack && entry.target === surfacesTrack) surfacesVisible = entry.isIntersecting;
        if (studioSection && entry.target === studioSection) studioVisible = entry.isIntersecting;
      });
    }, { rootMargin: "120px 0px" });
    if (surfacesTrack) visIO.observe(surfacesTrack);
    if (studioSection) visIO.observe(studioSection);
  } else {
    surfacesVisible = true;
    studioVisible = true;
  }

  document.addEventListener("visibilitychange", () => {
    tabHidden = document.hidden;
  });

  function renderLyricFrame(force) {
    const shifted = ((state.elapsed + state.offset) % TOTAL_DURATION + TOTAL_DURATION) % TOTAL_DURATION;
    const idx = Math.floor(shifted / LINE_DURATION) % ENGLISH_LINES.length;
    const prevIdx = (idx - 1 + ENGLISH_LINES.length) % ENGLISH_LINES.length;
    const nextIdx = (idx + 1) % ENGLISH_LINES.length;
    const local = shifted % LINE_DURATION;
    const activeSpan = LINE_DURATION * 0.82;
    const prog = Math.min(1, Math.max(0, local / activeSpan));
    const holding = local >= activeSpan;

    if (force || idx !== state.renderedLine || state.style !== state.renderedStyle) {
      state.renderedLine = idx;
      state.renderedStyle = state.style;
      const curr = ENGLISH_LINES[idx];
      const prev = ENGLISH_LINES[prevIdx];
      const next = ENGLISH_LINES[nextIdx];

      if (navTicker) navTicker.textContent = curr;
      liveCurrEls.forEach((e) => { e.textContent = curr; });
      liveNextEls.forEach((e) => { e.textContent = next; });
      if (sylPrev) sylPrev.textContent = prev;
      if (sylNext) sylNext.textContent = next;

      seekLines.forEach((b) => {
        b.classList.toggle("is-current", Number(b.dataset.line) === idx);
      });
      populateContainerTokens(sylActiveLine, curr, state.style);
      Object.entries(laneEls).forEach(([k, el]) => populateContainerTokens(el, curr, k));
    }

    if (force || surfacesVisible) {
      const ratio = (shifted / TOTAL_DURATION).toFixed(4);
      liveScrubEls.forEach((e) => { e.style.transform = `scaleX(${ratio})`; });
    }

    if (force || studioVisible) {
      if (state.compareAll) {
        Object.entries(laneEls).forEach(([k, el]) => animateContainerTokens(el, k, prog, holding));
      } else {
        animateContainerTokens(sylActiveLine, state.style, prog, holding);
      }
    }
  }

  // --- 40-bar studio audio spectrum canvas ---
  const specCanvas = document.getElementById("spectrum-canvas");
  const specCtx = specCanvas ? specCanvas.getContext("2d") : null;
  function drawSpectrum(t) {
    if (!specCtx || !specCanvas) return;
    const w = specCanvas.width;
    const h = specCanvas.height;
    specCtx.clearRect(0, 0, w, h);
    const bars = 40;
    const gap = 10;
    const bw = (w - gap * (bars - 1)) / bars;
    specCtx.fillStyle = MOODS[state.mood].specColor;
    for (let i = 0; i < bars; i++) {
      const center = 1 - Math.abs((i / (bars - 1)) * 2 - 1);
      const wave = state.motionPaused || !state.playing
        ? 0.25 + center * 0.35 * Math.abs(Math.sin(i * 0.7))
        : 0.16 + center * (0.45 + 0.39 * Math.sin(t * 4.2 + i * 0.55) * Math.cos(t * 1.9 - i * 0.25));
      const bh = Math.max(4, wave * h);
      const x = i * (bw + gap);
      const y = (h - bh) / 2;
      specCtx.beginPath();
      specCtx.roundRect(x, y, bw, bh, 4);
      specCtx.fill();
    }
  }

  // --- Global Pause / Play motion toggle (R-39) ---
  const motionToggle = document.getElementById("motion-toggle");
  const reelVideo = document.getElementById("reel-video");

  function syncMotionUI() {
    root.dataset.motion = state.motionPaused ? "paused" : "running";
    if (motionToggle) {
      motionToggle.setAttribute("aria-pressed", String(state.motionPaused));
      motionToggle.setAttribute("aria-label", state.motionPaused ? "Play preview motion" : "Pause preview motion");
    }
    const pausedPlay = state.motionPaused || !state.playing;
    playToggles.forEach((b) => {
      b.setAttribute("aria-pressed", String(pausedPlay));
      b.setAttribute("aria-label", pausedPlay ? "Play sample playback" : "Pause sample playback");
    });
    if (window.VLyricsShaders) window.VLyricsShaders.setPaused(state.motionPaused);
    if (window.VLyricsParticles) window.VLyricsParticles.setPaused(state.motionPaused);
    if (state.motionPaused && reelVideo && !reelVideo.paused) reelVideo.pause();
    renderLyricFrame(true);
    drawSpectrum(state.elapsed);
    updateScroll();
  }

  if (motionToggle) {
    motionToggle.addEventListener("click", () => {
      state.motionPaused = !state.motionPaused;
      if (!state.motionPaused) state.playing = true;
      syncMotionUI();
    });
  }

  playToggles.forEach((b) => {
    b.addEventListener("click", () => {
      if (state.motionPaused) {
        state.motionPaused = false;
        state.playing = true;
      } else {
        state.playing = !state.playing;
      }
      syncMotionUI();
    });
  });

  prefersReduced.addEventListener("change", (ev) => {
    state.motionPaused = ev.matches;
    if (ev.matches) state.playing = false;
    syncMotionUI();
  });

  // --- Scroll choreography ---
  const scrollBar = document.getElementById("scroll-bar");
  const heroStage = document.querySelector(".hero-bezel");
  const storyTrack = document.getElementById("story");
  const storyLines = Array.from(document.querySelectorAll(".story-line"));
  const storyMeterFill = document.getElementById("story-meter-fill");
  const storyTime = document.getElementById("story-time");

  let scrollQueued = false;
  function updateScroll() {
    scrollQueued = false;
    const y = window.scrollY || 0;
    const vh = window.innerHeight || 900;
    const maxY = Math.max(1, document.documentElement.scrollHeight - vh);
    if (scrollBar) scrollBar.style.transform = `scaleX(${Math.min(1, Math.max(0, y / maxY)).toFixed(4)})`;

    const animateScroll = !state.motionPaused && !prefersReduced.matches;

    if (heroStage) {
      if (!animateScroll) {
        heroStage.style.transform = "";
      } else {
        const rect = heroStage.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * 0.92 - rect.top) / (vh * 0.72)));
        const rx = (1 - p) * 7.5;
        const sc = 0.92 + p * 0.08;
        heroStage.style.transform = `rotateX(${rx.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
      }
    }

    if (storyTrack && storyLines.length) {
      if (!animateScroll || !desktopMQ.matches) {
        const anchor = vh * 0.55;
        let best = 0;
        let bd = Infinity;
        storyLines.forEach((l, i) => {
          const d = Math.abs(l.getBoundingClientRect().top - anchor);
          if (d < bd) { bd = d; best = i; }
        });
        storyLines.forEach((l, i) => {
          l.classList.toggle("is-active", i === best);
          l.style.filter = "";
          l.style.transform = "";
        });
      } else {
        const rect = storyTrack.getBoundingClientRect();
        const span = Math.max(1, storyTrack.offsetHeight - vh);
        const p = Math.min(1, Math.max(0, -rect.top / span));
        const activeFloat = p * (storyLines.length - 1);
        storyLines.forEach((l, i) => {
          const dist = Math.abs(i - activeFloat);
          l.classList.toggle("is-active", dist < 0.45);
          const blur = Math.min(4.2, Math.max(0, (dist - 0.15) * 2.2));
          const scale = 1.03 - Math.min(0.08, dist * 0.04);
          l.style.filter = `blur(${blur.toFixed(2)}px)`;
          l.style.transform = `scale(${scale.toFixed(3)})`;
        });
        if (storyMeterFill) storyMeterFill.style.transform = `scaleX(${p.toFixed(4)})`;
        if (storyTime) storyTime.textContent = `0:${String(Math.round(p * 12)).padStart(2, "0")}`;
      }
    }

    if (surfacesTrack && animateScroll && desktopMQ.matches) {
      const rect = surfacesTrack.getBoundingClientRect();
      const span = Math.max(1, surfacesTrack.offsetHeight - vh);
      if (rect.top <= 40 && rect.bottom >= vh - 40) {
        const p = Math.min(0.999, Math.max(0, -rect.top / span));
        setChapter(Math.floor(p * CHAPTERS.length));
      }
    }
  }

  window.addEventListener("scroll", () => {
    if (!scrollQueued) {
      scrollQueued = true;
      requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  window.addEventListener("resize", () => requestAnimationFrame(updateScroll), { passive: true });

  // Intersection reveal
  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !state.motionPaused) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("is-visible");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add("is-visible"));
  }

  // --- Magnetic primary CTA & subtle 3D tilt (fine pointers only) ---
  if (finePointer.matches) {
    document.querySelectorAll(".magnetic").forEach((el) => {
      el.addEventListener("pointermove", (ev) => {
        if (state.motionPaused || prefersReduced.matches) return;
        const r = el.getBoundingClientRect();
        const dx = ((ev.clientX - r.left) / r.width - 0.5) * 8;
        const dy = ((ev.clientY - r.top) / r.height - 0.5) * 6;
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      });
      el.addEventListener("pointerleave", () => { el.style.transform = ""; });
    });

    document.querySelectorAll(".tilt-card").forEach((card) => {
      card.addEventListener("pointermove", (ev) => {
        if (state.motionPaused || prefersReduced.matches) return;
        const r = card.getBoundingClientRect();
        const rx = ((ev.clientY - r.top) / r.height - 0.5) * -4.5;
        const ry = ((ev.clientX - r.left) / r.width - 0.5) * 4.5;
        card.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      });
      card.addEventListener("pointerleave", () => { card.style.transform = ""; });
    });
  }

  // --- Embedded 34s demo film player ---
  const reelPlayer = document.getElementById("reel-player");
  const reelBigPlay = document.getElementById("reel-big-play");
  const reelToggle = document.getElementById("reel-toggle");
  const reelScrub = document.getElementById("reel-scrub");
  const reelTime = document.getElementById("reel-time");
  const watchFilmBtn = document.getElementById("watch-film-btn");

  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function syncReelUI() {
    if (!reelVideo || !reelPlayer) return;
    const playing = !reelVideo.paused && !reelVideo.ended;
    reelPlayer.classList.toggle("is-playing", playing);
    if (reelToggle) {
      reelToggle.setAttribute("aria-pressed", String(!playing));
      reelToggle.setAttribute("aria-label", playing ? "Pause demo video" : "Play demo video");
    }
  }

  function toggleReel() {
    if (!reelVideo) return;
    if (reelVideo.paused) reelVideo.play().catch(() => {});
    else reelVideo.pause();
  }

  if (reelBigPlay) reelBigPlay.addEventListener("click", toggleReel);
  if (reelToggle) reelToggle.addEventListener("click", toggleReel);
  if (reelVideo) {
    reelVideo.addEventListener("click", toggleReel);
    reelVideo.addEventListener("play", syncReelUI);
    reelVideo.addEventListener("pause", syncReelUI);
    reelVideo.addEventListener("timeupdate", () => {
      const d = reelVideo.duration || 34;
      if (reelScrub) reelScrub.value = String((reelVideo.currentTime / d) * 100);
      if (reelTime) reelTime.textContent = `${fmt(reelVideo.currentTime)} / ${fmt(d)}`;
    });
    syncReelUI();
  }
  if (reelScrub && reelVideo) {
    reelScrub.addEventListener("input", () => {
      const d = reelVideo.duration || 34;
      reelVideo.currentTime = (Number(reelScrub.value) / 100) * d;
    });
  }
  if (watchFilmBtn && reelPlayer) {
    watchFilmBtn.addEventListener("click", () => {
      document.getElementById("reel").scrollIntoView({ behavior: state.motionPaused ? "auto" : "smooth" });
      if (reelVideo && !state.motionPaused) reelVideo.play().catch(() => {});
    });
  }

  // --- International lyrics preview ---
  const langStage = document.getElementById("lang-stage");
  const langPrimary = document.getElementById("lang-primary");
  const langSecondary = document.getElementById("lang-secondary");
  const jpBtns = Array.from(document.querySelectorAll("[data-jp]"));

  function renderLang(animate) {
    const item = JAPANESE_LINES[state.jpIndex];
    if (!item || !langStage || !langPrimary || !langSecondary) return;
    const apply = () => {
      langStage.dataset.mode = state.langMode;
      langPrimary.textContent = item.primary;
      langSecondary.textContent = state.langMode === "original"
        ? "Only the original lyric line is shown"
        : (state.langMode === "romanized" ? item.romanized : item.translation);
    };
    if (animate && !state.motionPaused && !prefersReduced.matches) {
      langStage.classList.add("is-swapping");
      window.setTimeout(() => { apply(); langStage.classList.remove("is-swapping"); }, 170);
    } else {
      apply();
    }
  }

  wireTablist("[data-lang-mode]", "vertical", (tab, tabs) => {
    state.langMode = tab.dataset.langMode || "romanized";
    tabs.forEach((t) => {
      const sel = t === tab;
      t.setAttribute("aria-selected", String(sel));
      t.tabIndex = sel ? 0 : -1;
    });
    renderLang(true);
  });

  jpBtns.forEach((b) => {
    b.addEventListener("click", () => {
      state.jpIndex = Number(b.dataset.jp) || 0;
      jpBtns.forEach((x) => {
        const a = x === b;
        x.classList.toggle("is-active", a);
        x.setAttribute("aria-pressed", String(a));
      });
      renderLang(true);
    });
  });

  // --- Settings screenshot switcher ---
  const setBtns = Array.from(document.querySelectorAll("[data-set-shot]"));
  const setImg = document.getElementById("settings-shot-img");
  const setZoom = document.getElementById("settings-zoom-btn");
  setBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const d = SETTINGS_SHOTS[btn.dataset.setShot];
      if (!d) return;
      setBtns.forEach((b) => {
        const a = b === btn;
        b.classList.toggle("is-active", a);
        b.setAttribute("aria-pressed", String(a));
      });
      if (setImg) { setImg.src = d.src; setImg.width = d.w; setImg.height = d.h; setImg.alt = d.alt; }
      if (setZoom) {
        setZoom.dataset.lightboxSrc = d.src;
        setZoom.dataset.lightboxAlt = d.alt;
        setZoom.dataset.lightboxCaption = d.caption;
      }
    });
  });

  // --- Copy Gatekeeper xattr command ---
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (!target) return;
      const text = target.textContent.trim();
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(target);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        btn.textContent = "Selected";
      }
      window.setTimeout(() => { btn.textContent = "Copy"; }, 1800);
    });
  });

  // --- Troubleshooting filter with honest empty state ---
  const search = document.getElementById("trouble-search");
  const faqs = Array.from(document.querySelectorAll(".faq"));
  const empty = document.getElementById("trouble-empty");
  const querySpan = document.getElementById("trouble-query");

  if (search && faqs.length) {
    search.addEventListener("input", () => {
      const raw = search.value.trim();
      const q = raw.toLowerCase();
      let shown = 0;
      faqs.forEach((f) => {
        const m = !q || f.textContent.toLowerCase().includes(q);
        f.hidden = !m;
        if (m) shown += 1;
      });
      if (empty) empty.hidden = shown > 0;
      if (querySpan) querySpan.textContent = raw;
    });
  }

  // --- Native <dialog> lightbox ---
  const lb = document.getElementById("lightbox");
  const lbImg = document.getElementById("lightbox-img");
  const lbCap = document.getElementById("lightbox-caption");
  const lbClose = document.getElementById("lightbox-close");
  let lastTrigger = null;

  document.querySelectorAll("[data-lightbox-src]").forEach((tr) => {
    tr.addEventListener("click", () => {
      if (!lb || !lbImg) return;
      lastTrigger = tr;
      lbImg.src = tr.dataset.lightboxSrc;
      lbImg.alt = tr.dataset.lightboxAlt || "";
      if (lbCap) lbCap.textContent = tr.dataset.lightboxCaption || "";
      if (typeof lb.showModal === "function") lb.showModal();
      else lb.setAttribute("open", "");
    });
  });

  function closeLb() {
    if (!lb) return;
    if (typeof lb.close === "function") lb.close();
    else lb.removeAttribute("open");
    if (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }
  if (lbClose) lbClose.addEventListener("click", closeLb);
  if (lb) lb.addEventListener("click", (ev) => { if (ev.target === lb) closeLb(); });

  // --- Unified 30fps animation loop (culls offscreen spectrum & studio tokens) ---
  let lastTs = performance.now();
  let lastFrameTs = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (tabHidden) {
      lastTs = now;
      return;
    }
    if (now - lastFrameTs < 32) return; // ~30fps cap eliminates 120Hz ProMotion churn
    lastFrameTs = now;

    const dt = Math.min(0.1, (now - lastTs) / 1000);
    lastTs = now;
    if (!state.motionPaused && state.playing) {
      state.elapsed = (state.elapsed + dt) % TOTAL_DURATION;
      const energy = 0.25 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(state.elapsed * 4.1), 2);
      if (window.VLyricsShaders) window.VLyricsShaders.setEnergy(energy);
      renderLyricFrame(false);
      if (studioVisible) drawSpectrum(state.elapsed);
    }
  }

  syncMotionUI();
  requestAnimationFrame(tick);
})();
