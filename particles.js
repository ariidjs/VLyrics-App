/* Interactive Particle Lyric Morph engine for VLyrics.
   Samples real typography via exact text measurement and 2x supersampling on
   mobile screens, renders pre-cached anti-aliased luminous circular sprites
   batched by palette bucket, runs adaptive FPS pacing (60fps active / 24fps
   settled), culls offscreen canvases, and respects Pause Motion / reduced motion. */
(function () {
  "use strict";

  const PALETTES = {
    horizon: ["#ffffff", "#fff2ec", "#f7c2ab", "#e6a3ab", "#a8ccf0"],
    afterglow: ["#ffffff", "#eaf6ff", "#88dcff", "#7eb8ff", "#bda7ff"],
    kaze: ["#ffffff", "#f5eeff", "#d4b8f5", "#86d8ff", "#b5a3f0"],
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

  // Pre-render 5 tiny anti-aliased luminous dot sprites per palette so every
  // particle renders as a smooth optical light dot (never jagged pixel blocks)
  // without per-particle arc() tessellation cost.
  function buildDotSprites(palette) {
    return palette.map((hex) => {
      const size = 20;
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d");
      if (!g) return null;
      const half = size * 0.5;
      const grad = g.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.32, hex);
      grad.addColorStop(0.68, hex);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(half, half, half, 0, Math.PI * 2);
      g.fill();
      return c;
    });
  }

  function createHeroMorph(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    let width = 800;
    let height = 320;
    let dpr = 1;
    let lastFontSize = 140;
    let particles = [];
    let buckets = [[], [], [], [], []];
    let ambient = [];
    let rings = [];
    let currentWord = HERO_CHAPTERS[0].word;
    let currentPalette = PALETTES.horizon;
    let dotSprites = buildDotSprites(currentPalette);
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
      const count = width < 600 ? 18 : 34;
      ambient = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.24,
        vy: -0.12 - Math.random() * 0.22,
        sz: (width < 600 ? 2.2 : 2.8) + Math.random() * 1.8,
        a: 0.2 + Math.random() * 0.34,
        ci: i % 5,
      }));
    }

    function sampleTargets(word) {
      const trimmed = (word || "VLYRICS").trim();
      // Supersample 2x on mobile/tablet so thin letter stems & CJK strokes resolve cleanly
      const sScale = width < 760 ? 2 : 1;
      const ow = Math.round(width * sScale);
      const oh = Math.round(height * sScale);
      const off = document.createElement("canvas");
      off.width = ow;
      off.height = oh;
      const octx = off.getContext("2d");
      if (!octx) return { targets: [], fontSize: 80, minX: 0, maxX: width };

      const family = '"SF Pro Rounded", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      const refSize = 100 * sScale;
      octx.font = `800 ${refSize}px ${family}`;
      const measured = Math.max(1, octx.measureText(trimmed).width);
      const maxWidthRatio = width < 520 ? 0.91 : 0.86;
      const maxHeightRatio = width < 520 ? 0.66 : 0.70;
      const fitW = (ow * maxWidthRatio / measured) * refSize;
      const fitH = oh * maxHeightRatio;
      const fontPx = Math.max(38 * sScale, Math.min(196 * sScale, fitW, fitH));
      const cssFontSize = fontPx / sScale;

      octx.fillStyle = "#ffffff";
      octx.font = `800 ${fontPx}px ${family}`;
      octx.textAlign = "center";
      octx.textBaseline = "middle";
      octx.fillText(trimmed, ow * 0.5, oh * 0.50);

      const data = octx.getImageData(0, 0, ow, oh).data;

      // Scan at fine base resolution first, then stride evenly if above budget so
      // thin mobile letters and kanji get high-density subpixel fidelity without lag.
      const baseStep = width < 520 ? 4 : (width < 760 ? 5 : (width < 1040 ? 6 : 8));
      const raw = [];
      let minX = width;
      let maxX = 0;

      for (let y = 0; y < oh; y += baseStep) {
        const row = y * ow;
        for (let x = 0; x < ow; x += baseStep) {
          if (data[(row + x) * 4 + 3] > 120) {
            const cx = x / sScale;
            const cy = y / sScale;
            raw.push({ x: cx, y: cy });
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
          }
        }
      }

      const maxPts = width < 520 ? 1180 : (width < 960 ? 1220 : 1280);
      let targets = raw;
      if (raw.length > maxPts) {
        targets = [];
        const stride = raw.length / maxPts;
        for (let i = 0; i < maxPts; i++) {
          targets.push(raw[Math.floor(i * stride)]);
        }
      }
      return { targets, fontSize: cssFontSize, minX, maxX: Math.max(minX + 1, maxX) };
    }

    function morphTo(word, explode) {
      currentWord = (word || "VLYRICS").trim();
      const sampled = sampleTargets(currentWord);
      const targets = sampled.targets;
      if (!targets.length) return;
      lastFontSize = sampled.fontSize;
      settled = false;

      // Compute smooth horizontal color gradient indices BEFORE shuffling positions,
      // keeping letter silhouettes bright and cohesive instead of random speckled noise.
      const spanX = sampled.maxX - sampled.minX;
      const coloredTargets = targets.map((t) => {
        const u = (t.x - sampled.minX) / spanX;
        const jitter = (Math.random() - 0.5) * 0.24;
        const idx = Math.max(0, Math.min(4, Math.floor((u + jitter) * 5)));
        // Boost bright core readability on compact mobile letters
        const ci = (width < 560 && Math.random() < 0.28) ? 0 : idx;
        return { x: t.x, y: t.y, ci };
      });

      for (let i = coloredTargets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = coloredTargets[i];
        coloredTargets[i] = coloredTargets[j];
        coloredTargets[j] = tmp;
      }

      // Scale particle sprite diameter proportionally to real font height
      const dotBase = Math.max(2.15, Math.min(4.6, lastFontSize * (width < 560 ? 0.036 : 0.025)));
      const dotVar = dotBase * 0.32;

      while (particles.length < coloredTargets.length) {
        const idx = particles.length;
        const t = coloredTargets[idx];
        particles.push({
          x: paused ? t.x : width * 0.5 + (Math.random() - 0.5) * width * 0.5,
          y: paused ? t.y : height * 0.5 + (Math.random() - 0.5) * height * 0.55,
          vx: 0,
          vy: 0,
          tx: t.x,
          ty: t.y,
          sz: dotBase + Math.random() * dotVar,
          phase: Math.random() * Math.PI * 2,
          ci: t.ci,
        });
      }
      if (particles.length > coloredTargets.length) {
        particles.length = coloredTargets.length;
      }

      for (let i = 0; i < coloredTargets.length; i++) {
        const pt = particles[i];
        pt.tx = coloredTargets[i].x;
        pt.ty = coloredTargets[i].y;
        pt.ci = coloredTargets[i].ci;
        pt.sz = dotBase + (pt.phase / (Math.PI * 2)) * dotVar;
        if (paused) {
          pt.x = pt.tx;
          pt.y = pt.ty;
          pt.vx = 0;
          pt.vy = 0;
        } else if (explode) {
          const ang = Math.atan2(pt.y - height * 0.5, pt.x - width * 0.5) + (Math.random() - 0.5) * 0.8;
          const spd = (width < 560 ? 3.2 : 4.5) + Math.random() * (width < 560 ? 6.5 : 10);
          pt.vx += Math.cos(ang) * spd;
          pt.vy += Math.sin(ang) * spd;
        }
      }

      rebuildBuckets();
      if (!paused && explode) {
        rings.push({ x: width * 0.5, y: height * 0.5, r: 14, maxR: Math.min(width, height) * 0.62, a: 0.5 });
      }
      if (paused) drawStatic();
    }

    function pulseAt(x, y) {
      if (paused) return;
      settled = false;
      rings.push({ x, y, r: 10, maxR: Math.min(width, height) * 0.72, a: 0.72 });
      const radius = width < 560 ? 170 : 280;
      const strength = width < 560 ? 18 : 25;
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const dx = pt.x - x;
        const dy = pt.y - y;
        const d = Math.max(10, Math.hypot(dx, dy));
        if (d < radius) {
          const force = ((radius - d) / radius) * strength;
          pt.vx += (dx / d) * force;
          pt.vy += (dy / d) * force;
        }
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(280, Math.round(rect.width));
      const nh = Math.max(168, Math.round(rect.height));
      // Full 2x Retina DPR on mobile/tablet (<760px is still <= 280K px, smaller than 1x desktop!)
      const nextDpr = nw < 760 ? Math.min(2, window.devicePixelRatio || 1) : 1;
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

    function drawDot(sprite, x, y, sz) {
      const half = sz * 0.5;
      if (sprite) {
        ctx.drawImage(sprite, x - half, y - half, sz, sz);
      } else {
        ctx.fillRect(x - half * 0.7, y - half * 0.7, sz * 0.7, sz * 0.7);
      }
    }

    function drawStatic() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        ctx.globalAlpha = a.a;
        drawDot(dotSprites[a.ci], a.x, a.y, a.sz);
      }
      ctx.globalAlpha = 1;
      for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        const sprite = dotSprites[c];
        if (!list.length) continue;
        ctx.fillStyle = currentPalette[c];
        for (let i = 0; i < list.length; i++) {
          const pt = list[i];
          drawDot(sprite, pt.tx, pt.ty, pt.sz);
        }
      }
    }

    function step(nowMs) {
      if (!visible || paused) return;

      // 60fps during active morph/interaction, throttled to 24fps when settled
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
        drawDot(dotSprites[a.ci], a.x, a.y, a.sz);
      }
      ctx.globalAlpha = 1;

      // Expanding acoustic shockwave rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.r += dt * (width < 560 ? 300 : 420);
        rg.a -= dt * 1.15;
        if (rg.a <= 0 || rg.r >= rg.maxR) {
          rings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = currentPalette[2];
        ctx.globalAlpha = Math.max(0, rg.a);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Spring physics + batched luminous sprite drawing
      const repulseR = width < 600 ? 64 : 112;
      const damp = Math.pow(0.81, stepScale);
      const spring = 0.078 * stepScale;
      const breathAmp = Math.max(0.4, Math.min(1.25, lastFontSize * 0.0072));
      let maxEnergy = 0;

      for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        const sprite = dotSprites[c];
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
              const push = ((repulseR - d) / repulseR) * (width < 600 ? 8.0 : 10.5);
              pt.vx += (dx / d) * push - (dy / d) * push * 0.28 + pointer.vx * 0.12;
              pt.vy += (dy / d) * push + (dx / d) * push * 0.28 + pointer.vy * 0.12;
            }
          }

          const breathY = Math.sin(nowSec * 2.1 + pt.phase + pt.tx * 0.018) * breathAmp;
          pt.vx += (pt.tx - pt.x) * spring;
          pt.vy += (pt.ty + breathY - pt.y) * spring;
          pt.vx *= damp;
          pt.vy *= damp;
          pt.x += pt.vx * stepScale;
          pt.y += pt.vy * stepScale;

          const spd = Math.abs(pt.vx) + Math.abs(pt.vy);
          if (spd > maxEnergy) maxEnergy = spd;

          drawDot(sprite, pt.x, pt.y, pt.sz);
          if (spd > 2.4) {
            ctx.globalAlpha = 0.34;
            drawDot(sprite, pt.x - pt.vx * 1.05, pt.y - pt.vy * 1.05, pt.sz * 0.82);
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

    canvas.addEventListener("pointerup", () => {
      if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
        pointer.active = false;
      }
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
        dotSprites = buildDotSprites(currentPalette);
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
        return { word: currentWord, count: particles.length, width, height, dpr, fontSize: Math.round(lastFontSize) };
      },
    };
  }

  // Lightweight ambient constellation field for the closing download stage (28fps)
  function createFinaleConstellation(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let width = 800;
    let height = 420;
    let dpr = 1;
    let dots = [];
    let palette = PALETTES.horizon;
    let sprites = buildDotSprites(palette);
    let paused = false;
    let visible = false;
    let lastDrawTs = 0;
    const pointer = { x: -999, y: -999, active: false };

    function seed() {
      const count = width < 600 ? 34 : 60;
      dots = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.44,
        vy: -0.2 - Math.random() * 0.34,
        sz: (width < 600 ? 2.6 : 3.2) + Math.random() * 2.4,
        a: 0.28 + Math.random() * 0.52,
        ci: i % 5,
      }));
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(300, Math.round(rect.width));
      height = Math.max(260, Math.round(rect.height));
      dpr = width < 760 ? Math.min(2, window.devicePixelRatio || 1) : 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      draw();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const sp = sprites[d.ci];
        ctx.globalAlpha = d.a;
        const half = d.sz * 0.5;
        if (sp) ctx.drawImage(sp, d.x - half, d.y - half, d.sz, d.sz);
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
        sprites = buildDotSprites(palette);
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
      hero.pulseAt(s.width * 0.5, s.height * 0.5);
    },
    onChapterChange(fn) {
      if (hero) hero.setOnChapterChange(fn);
    },
    getStats() {
      return hero ? hero.getStats() : null;
    },
  };
})();
