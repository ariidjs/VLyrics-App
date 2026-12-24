/* Interactive Particle Lyric Morph engine for VLyrics.
   Samples real typography (including CJK & custom user phrases) into glowing
   spring-physics particles with cursor vortex repulsion, click shockwaves,
   mood-synced palettes, color-batched drawing, adaptive FPS pacing (60fps
   active / 24fps settled), IntersectionObserver culling, and full Pause Motion
   and prefers-reduced-motion support. */
(function () {
  "use strict";

  const PALETTES = {
    horizon: ["#ffffff", "#f5e9e4", "#f0a88a", "#d68d95", "#8fb6d9"],
    afterglow: ["#ffffff", "#e5f4ff", "#5cc8ff", "#88b4ff", "#a78bfa"],
    kaze: ["#ffffff", "#f0e8ff", "#c3a6e6", "#5cc8ff", "#9b89d9"],
  };

  const HERO_CHAPTERS = [
    {
      word: "VLYRICS",
      caption: "Word-by-word lyrics in your MacBook notch, floating in Liquid Glass, or filling a dedicated stage.",
    },
    {
      word: "NOTCH",
      caption: "Music Island matches real MacBook Air (M2 to M5) and Pro (M1 to M5) notches with a live Metal shader.",
    },
    {
      word: "120 HZ",
      caption: "Four syllable styles including continuous feathered Sweep running up to 120 Hz ProMotion.",
    },
    {
      word: "静かな風",
      caption: "Adds phonetic romanization and private on-device Apple Translation beneath international tracks.",
    },
    {
      word: "100% FREE",
      caption: "You already pay for the stream. No paywalls, no account, and automatic Sparkle updates.",
    },
  ];

  function createHeroMorph(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    let width = 800;
    let height = 320;
    let dpr = 1;
    let particles = [];
    let buckets = [[], [], [], [], []];
    let ambient = [];
    let rings = [];
    let currentWord = HERO_CHAPTERS[0].word;
    let currentPalette = PALETTES.horizon;
    let paused = false;
    let visible = true;
    let autoCycle = true;
    let cycleTimer = 0;
    let chapterIdx = 0;
    let onChapterChange = null;
    let lastDrawTs = 0;
    let settled = false;

    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };

    function rebuildBuckets() {
      buckets = [[], [], [], [], []];
      for (let i = 0; i < particles.length; i++) {
        buckets[particles[i].ci].push(particles[i]);
      }
    }

    function initAmbient() {
      const count = width < 600 ? 20 : 38;
      ambient = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -0.14 - Math.random() * 0.24,
        r: 1.0 + Math.random() * 1.3,
        a: 0.18 + Math.random() * 0.3,
        ci: i % 5,
      }));
    }

    function sampleTargets(word) {
      const off = document.createElement("canvas");
      off.width = width;
      off.height = height;
      const octx = off.getContext("2d");
      if (!octx) return [];

      const trimmed = (word || "VLYRICS").trim();
      const len = Math.max(1, Array.from(trimmed).length);
      const isWideScript = /[\u3000-\u9fff\uac00-\ud7af]/.test(trimmed);
      const widthFactor = isWideScript ? 1.18 : 0.72;
      const maxByWidth = (width * 0.86) / (len * widthFactor);
      const maxByHeight = height * 0.7;
      const fontSize = Math.max(40, Math.min(196, maxByWidth, maxByHeight));

      octx.fillStyle = "#ffffff";
      octx.font = `800 ${fontSize}px "SF Pro Rounded", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
      octx.textAlign = "center";
      octx.textBaseline = "middle";
      octx.fillText(trimmed, width / 2, height * 0.52);

      const data = octx.getImageData(0, 0, width, height).data;
      const targets = [];
      // Balanced sampling step (~650-1050 crisp dots) keeps typography sharp at low GPU/CPU cost
      const gap = width < 520 ? 5 : width < 960 ? 6 : 8;

      for (let y = 0; y < height; y += gap) {
        for (let x = 0; x < width; x += gap) {
          if (data[(y * width + x) * 4 + 3] > 135) {
            targets.push({ x, y });
          }
        }
      }
      return targets;
    }

    function morphTo(word, explode) {
      currentWord = (word || "VLYRICS").trim();
      const targets = sampleTargets(currentWord);
      if (!targets.length) return;
      settled = false;

      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = targets[i];
        targets[i] = targets[j];
        targets[j] = tmp;
      }

      const baseSz = width < 520 ? 2.0 : width < 960 ? 2.3 : 2.75;
      while (particles.length < targets.length) {
        const idx = particles.length;
        const t = targets[idx];
        particles.push({
          x: paused ? t.x : width * 0.5 + (Math.random() - 0.5) * width * 0.55,
          y: paused ? t.y : height * 0.5 + (Math.random() - 0.5) * height * 0.6,
          vx: 0,
          vy: 0,
          tx: t.x,
          ty: t.y,
          sz: baseSz + Math.random() * 1.15,
          phase: Math.random() * Math.PI * 2,
          ci: idx % 5,
        });
      }
      if (particles.length > targets.length) {
        particles.length = targets.length;
      }

      for (let i = 0; i < targets.length; i++) {
        const pt = particles[i];
        pt.tx = targets[i].x;
        pt.ty = targets[i].y;
        pt.ci = i % 5;
        if (paused) {
          pt.x = pt.tx;
          pt.y = pt.ty;
          pt.vx = 0;
          pt.vy = 0;
        } else if (explode) {
          const ang = Math.atan2(pt.y - height * 0.5, pt.x - width * 0.5) + (Math.random() - 0.5) * 0.8;
          const spd = 4.5 + Math.random() * 10;
          pt.vx += Math.cos(ang) * spd;
          pt.vy += Math.sin(ang) * spd;
        }
      }

      rebuildBuckets();
      if (!paused && explode) {
        rings.push({ x: width * 0.5, y: height * 0.52, r: 16, maxR: Math.min(width, height) * 0.62, a: 0.5 });
      }
      if (paused) drawStatic();
    }

    function pulseAt(x, y) {
      if (paused) return;
      settled = false;
      rings.push({ x, y, r: 10, maxR: Math.min(width, height) * 0.72, a: 0.72 });
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const dx = pt.x - x;
        const dy = pt.y - y;
        const d = Math.max(12, Math.hypot(dx, dy));
        if (d < 280) {
          const force = ((280 - d) / 280) * 25;
          pt.vx += (dx / d) * force;
          pt.vy += (dy / d) * force;
        }
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(300, Math.round(rect.width));
      const nh = Math.max(200, Math.round(rect.height));
      // 1x backing store on wide displays cuts GPU fill/upload bandwidth 4x while keeping particle squares crisp
      const nextDpr = nw > 700 ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      if (nw === width && nh === height && nextDpr === dpr && canvas.width === Math.round(nw * nextDpr)) return;
      width = nw;
      height = nh;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initAmbient();
      morphTo(currentWord, false);
    }

    function drawStatic() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        ctx.globalAlpha = a.a;
        ctx.fillStyle = currentPalette[a.ci];
        ctx.fillRect(a.x, a.y, a.r * 1.6, a.r * 1.6);
      }
      ctx.globalAlpha = 1;
      for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        if (!list.length) continue;
        ctx.fillStyle = currentPalette[c];
        for (let i = 0; i < list.length; i++) {
          const pt = list[i];
          ctx.fillRect(pt.tx - pt.sz * 0.5, pt.ty - pt.sz * 0.5, pt.sz, pt.sz);
        }
      }
    }

    function step(nowMs) {
      if (!visible || paused) return;

      // Cap at 60fps during active interaction/morphs, throttle to 24fps when settled
      const minInterval = (pointer.active || rings.length > 0 || !settled) ? 16 : 41;
      if (nowMs - lastDrawTs < minInterval) return;
      const dt = Math.min(0.05, Math.max(0.008, (nowMs - (lastDrawTs || nowMs)) / 1000));
      lastDrawTs = nowMs;
      const nowSec = nowMs / 1000;

      if (autoCycle) {
        cycleTimer += dt;
        if (cycleTimer >= 4.6) {
          cycleTimer = 0;
          chapterIdx = (chapterIdx + 1) % HERO_CHAPTERS.length;
          const ch = HERO_CHAPTERS[chapterIdx];
          morphTo(ch.word, true);
          if (onChapterChange) onChapterChange(chapterIdx, ch);
        }
      }

      // Fast GPU clearRect avoids expensive full-canvas destination-out readback
      ctx.clearRect(0, 0, width, height);

      // Ambient drifting stardust
      const stepScale = dt * 60;
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        a.x += a.vx * stepScale;
        a.y += a.vy * stepScale;
        if (a.y < -6) { a.y = height + 6; a.x = Math.random() * width; }
        if (a.x < -6) a.x = width + 6;
        if (a.x > width + 6) a.x = -6;
        ctx.globalAlpha = a.a;
        ctx.fillStyle = currentPalette[a.ci];
        ctx.fillRect(a.x, a.y, a.r * 1.6, a.r * 1.6);
      }
      ctx.globalAlpha = 1;

      // Expanding acoustic shockwave rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.r += dt * 420;
        rg.a -= dt * 1.15;
        if (rg.a <= 0 || rg.r >= rg.maxR) {
          rings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = currentPalette[2];
        ctx.globalAlpha = Math.max(0, rg.a);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Spring physics + batched color drawing (5 fillStyle calls per frame instead of 1000+)
      const repulseR = width < 600 ? 78 : 112;
      const damp = Math.pow(0.81, stepScale);
      const spring = 0.072 * stepScale;
      let maxEnergy = 0;

      for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        if (!list.length) continue;
        ctx.fillStyle = currentPalette[c];

        for (let i = 0; i < list.length; i++) {
          const pt = list[i];
          if (pointer.active) {
            const dx = pt.x - pointer.x;
            const dy = pt.y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < repulseR * repulseR && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const push = ((repulseR - d) / repulseR) * 10.5;
              pt.vx += (dx / d) * push - (dy / d) * push * 0.28 + pointer.vx * 0.12;
              pt.vy += (dy / d) * push + (dx / d) * push * 0.28 + pointer.vy * 0.12;
            }
          }

          const breathY = Math.sin(nowSec * 2.1 + pt.phase + pt.tx * 0.015) * 1.3;
          pt.vx += (pt.tx - pt.x) * spring;
          pt.vy += (pt.ty + breathY - pt.y) * spring;
          pt.vx *= damp;
          pt.vy *= damp;
          pt.x += pt.vx * stepScale;
          pt.y += pt.vy * stepScale;

          const spd = Math.abs(pt.vx) + Math.abs(pt.vy);
          if (spd > maxEnergy) maxEnergy = spd;

          const half = pt.sz * 0.5;
          ctx.fillRect(pt.x - half, pt.y - half, pt.sz, pt.sz);
          // Lightweight motion tail only when particle is flying fast during morph or swirl
          if (spd > 2.4) {
            ctx.globalAlpha = 0.36;
            ctx.fillRect(pt.x - pt.vx * 1.1 - half, pt.y - pt.vy * 1.1 - half, pt.sz * 0.85, pt.sz * 0.85);
            ctx.globalAlpha = 1;
          }
        }
      }

      settled = maxEnergy < 0.35 && !pointer.active && rings.length === 0;
      pointer.vx *= 0.8;
      pointer.vy *= 0.8;
    }

    canvas.addEventListener("pointermove", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ev.clientX - rect.left;
      const ny = ev.clientY - rect.top;
      pointer.vx = Math.max(-24, Math.min(24, nx - pointer.x));
      pointer.vy = Math.max(-24, Math.min(24, ny - pointer.y));
      pointer.x = nx;
      pointer.y = ny;
      pointer.active = true;
      settled = false;
    });

    canvas.addEventListener("pointerleave", () => {
      pointer.active = false;
    });

    canvas.addEventListener("pointerdown", (ev) => {
      const rect = canvas.getBoundingClientRect();
      pulseAt(ev.clientX - rect.left, ev.clientY - rect.top);
    });

    return {
      resize,
      step,
      morphTo,
      pulseAt,
      setVisible(v) {
        visible = v;
        if (visible && paused) drawStatic();
      },
      setPaused(p) {
        paused = p;
        if (paused) {
          particles.forEach((pt) => { pt.x = pt.tx; pt.y = pt.ty; pt.vx = 0; pt.vy = 0; });
          rings = [];
          drawStatic();
        }
      },
      setPalette(key) {
        currentPalette = PALETTES[key] || PALETTES.horizon;
        if (paused) drawStatic();
      },
      selectChapter(idx) {
        autoCycle = false;
        cycleTimer = 0;
        chapterIdx = ((idx % HERO_CHAPTERS.length) + HERO_CHAPTERS.length) % HERO_CHAPTERS.length;
        morphTo(HERO_CHAPTERS[chapterIdx].word, true);
        return HERO_CHAPTERS[chapterIdx];
      },
      setCustomWord(word) {
        autoCycle = false;
        cycleTimer = 0;
        morphTo(word, true);
      },
      setOnChapterChange(fn) {
        onChapterChange = fn;
      },
      getStats() {
        return { word: currentWord, count: particles.length, width, height };
      },
    };
  }

  // Lightweight ambient constellation field for the closing download stage (28fps, 1x DPR)
  function createFinaleConstellation(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let width = 800;
    let height = 420;
    let dots = [];
    let palette = PALETTES.horizon;
    let paused = false;
    let visible = false;
    let lastDrawTs = 0;
    const pointer = { x: -999, y: -999, active: false };

    function seed() {
      const count = width < 600 ? 36 : 64;
      dots = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.48,
        vy: -0.22 - Math.random() * 0.36,
        sz: 1.8 + Math.random() * 1.8,
        a: 0.28 + Math.random() * 0.52,
        ci: i % 5,
      }));
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(300, Math.round(rect.width));
      height = Math.max(260, Math.round(rect.height));
      canvas.width = width;
      canvas.height = height;
      seed();
      draw();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        ctx.globalAlpha = d.a;
        ctx.fillStyle = palette[d.ci];
        ctx.fillRect(d.x, d.y, d.sz, d.sz);
      }
      ctx.globalAlpha = 1;
    }

    function step(nowMs) {
      if (!visible || paused) return;
      if (nowMs - lastDrawTs < 35) return; // ~28fps
      const scale = Math.min(2.5, (nowMs - (lastDrawTs || nowMs)) / 16.6);
      lastDrawTs = nowMs;

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (pointer.active) {
          const dx = d.x - pointer.x;
          const dy = d.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 110 * 110 && d2 > 0.01) {
            const dist = Math.sqrt(d2);
            d.x += (dx / dist) * 2.2;
            d.y += (dy / dist) * 2.2;
          }
        }
        d.x += d.vx * scale;
        d.y += d.vy * scale;
        if (d.y < -8) { d.y = height + 8; d.x = Math.random() * width; }
        if (d.x < -8) d.x = width + 8;
        if (d.x > width + 8) d.x = -8;
      }
      draw();
    }

    const hoverHost = canvas.closest("section") || canvas.parentElement;
    if (hoverHost) {
      hoverHost.addEventListener("pointermove", (ev) => {
        const r = canvas.getBoundingClientRect();
        pointer.x = ev.clientX - r.left;
        pointer.y = ev.clientY - r.top;
        pointer.active = true;
      });
      hoverHost.addEventListener("pointerleave", () => { pointer.active = false; });
    }

    return {
      resize,
      step,
      setVisible(v) { visible = v; if (v) draw(); },
      setPaused(p) { paused = p; if (p) draw(); },
      setPalette(key) {
        palette = PALETTES[key] || PALETTES.horizon;
        draw();
      },
    };
  }

  let hero = null;
  let finale = null;
  let tabHidden = document.hidden;

  function init() {
    const heroCanvas = document.getElementById("particle-hero-canvas");
    const finaleCanvas = document.getElementById("particle-finale-canvas");
    if (heroCanvas) hero = createHeroMorph(heroCanvas);
    if (finaleCanvas) finale = createFinaleConstellation(finaleCanvas);

    if (hero) hero.resize();
    if (finale) finale.resize();

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (heroCanvas && entry.target === heroCanvas && hero) hero.setVisible(entry.isIntersecting);
          if (finaleCanvas && entry.target === finaleCanvas && finale) finale.setVisible(entry.isIntersecting);
        });
      }, { rootMargin: "80px 0px" });
      if (heroCanvas) io.observe(heroCanvas);
      if (finaleCanvas) io.observe(finaleCanvas);
    }

    document.addEventListener("visibilitychange", () => {
      tabHidden = document.hidden;
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (hero) hero.resize();
        if (finale) finale.resize();
      }, 160);
    }, { passive: true });

    function loop(now) {
      requestAnimationFrame(loop);
      if (tabHidden) return;
      if (hero) hero.step(now);
      if (finale) finale.step(now);
    }
    requestAnimationFrame(loop);
  }

  window.VLyricsParticles = {
    init,
    chapters: HERO_CHAPTERS,
    setPaused(p) {
      if (hero) hero.setPaused(p);
      if (finale) finale.setPaused(p);
    },
    setPalette(key) {
      if (hero) hero.setPalette(key);
      if (finale) finale.setPalette(key);
    },
    selectChapter(idx) {
      return hero ? hero.selectChapter(idx) : null;
    },
    morphCustom(word) {
      if (hero) hero.setCustomWord(word);
    },
    pulseCenter() {
      if (!hero) return;
      const s = hero.getStats();
      hero.pulseAt(s.width * 0.5, s.height * 0.52);
    },
    onChapterChange(fn) {
      if (hero) hero.setOnChapterChange(fn);
    },
    getStats() {
      return hero ? hero.getStats() : null;
    },
  };
})();
