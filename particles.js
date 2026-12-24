/* Interactive Particle Lyric Morph engine for VLyrics.
   Samples real typography onto an even architectural 2D dot lattice (zero
   scanline-stride moire), draws crisp anti-aliased circular light sprites with
   clean inter-dot spacing, uses an unconditionally stable exponential spring
   (zero oscillation or explosion at any framerate), protects mobile scroll from
   accidental swirl, and respects Pause Motion / prefers-reduced-motion. */
(function () {
  "use strict";

  const PALETTES = {
    horizon: ["#ffffff", "#fcece4", "#f4b99d", "#e09ca6", "#9dc2e8"],
    afterglow: ["#ffffff", "#e6f5ff", "#7cd4ff", "#7eb4ff", "#b59eff"],
    kaze: ["#ffffff", "#f3ebff", "#cfb0f2", "#7ed4ff", "#ab97eb"],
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

  // Crisp anti-aliased circular dot sprites (solid luminous core + clean 1px edge)
  function buildDotSprites(palette) {
    return palette.map((hex) => {
      const size = 24;
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d");
      if (!g) return null;
      const half = size * 0.5;
      const grad = g.createRadialGradient(half, half, 0, half, half, half * 0.92);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.28, hex);
      grad.addColorStop(0.76, hex);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(half, half, half * 0.94, 0, Math.PI * 2);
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
    let lastStepCss = 6;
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
      const count = width < 600 ? 14 : 28;
      ambient = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 14,
        sz: (width < 600 ? 1.6 : 2.2) + Math.random() * 1.4,
        a: 0.16 + Math.random() * 0.28,
        ci: i % 5,
      }));
    }

    function sampleTargets(word) {
      const trimmed = (word || "VLYRICS").trim();
      const sScale = width < 760 ? 2 : 1;
      const ow = Math.round(width * sScale);
      const oh = Math.round(height * sScale);
      const off = document.createElement("canvas");
      off.width = ow;
      off.height = oh;
      const octx = off.getContext("2d");
      if (!octx) return { targets: [], fontSize: 80, stepCss: 4, minX: 0, maxX: width };

      const family = '"SF Pro Rounded", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      const refSize = 100 * sScale;
      octx.font = `800 ${refSize}px ${family}`;
      const measured = Math.max(1, octx.measureText(trimmed).width);
      const maxWidthRatio = width < 520 ? 0.90 : 0.85;
      const maxHeightRatio = width < 520 ? 0.62 : 0.68;
      const fitW = (ow * maxWidthRatio / measured) * refSize;
      const fitH = oh * maxHeightRatio;
      const fontPx = Math.max(36 * sScale, Math.min(192 * sScale, fitW, fitH));
      const cssFontSize = fontPx / sScale;

      octx.fillStyle = "#ffffff";
      octx.font = `800 ${fontPx}px ${family}`;
      octx.textAlign = "center";
      octx.textBaseline = "middle";
      octx.fillText(trimmed, ow * 0.5, oh * 0.49);

      const data = octx.getImageData(0, 0, ow, oh).data;

      // Pick a clean uniform 2D lattice step (no irregular scanline striding or moire!)
      const maxPts = width < 520 ? 920 : (width < 960 ? 1050 : 1200);
      let stepPx = width < 520 ? 6 : (width < 760 ? 8 : (width < 1040 ? 6 : 8));
      let targets = [];
      let minX = width;
      let maxX = 0;

      for (let attempt = 0; attempt < 5; attempt++) {
        targets = [];
        minX = width;
        maxX = 0;
        for (let y = Math.floor(stepPx * 0.5); y < oh; y += stepPx) {
          const row = y * ow;
          for (let x = Math.floor(stepPx * 0.5); x < ow; x += stepPx) {
            if (data[(row + x) * 4 + 3] > 145) {
              const cx = x / sScale;
              const cy = y / sScale;
              targets.push({ x: cx, y: cy });
              if (cx < minX) minX = cx;
              if (cx > maxX) maxX = cx;
            }
          }
        }
        if (targets.length <= maxPts) break;
        stepPx += sScale === 2 ? 1 : 1;
      }

      return {
        targets,
        fontSize: cssFontSize,
        stepCss: stepPx / sScale,
        minX,
        maxX: Math.max(minX + 1, maxX),
      };
    }

    function morphTo(word, wave) {
      currentWord = (word || "VLYRICS").trim();
      const sampled = sampleTargets(currentWord);
      const targets = sampled.targets;
      if (!targets.length) return;
      lastFontSize = sampled.fontSize;
      lastStepCss = sampled.stepCss;
      settled = false;

      // Smooth horizontal palette assignment for cohesive, calm letter readability
      const spanX = sampled.maxX - sampled.minX;
      const ordered = targets.map((t) => {
        const u = (t.x - sampled.minX) / spanX;
        const ci = Math.max(0, Math.min(4, Math.floor(u * 4.999)));
        return { x: t.x, y: t.y, ci, u };
      });

      // Sort both existing particles and new targets left-to-right so particles
      // glide cleanly into nearby letter positions instead of crossing chaotically.
      ordered.sort((a, b) => (a.x - b.x) || (a.y - b.y));
      if (particles.length > 1) {
        particles.sort((a, b) => (a.x - b.x) || (a.y - b.y));
      }

      // Dot diameter stays ~64% of lattice step -> clean separation, zero blobby clumping!
      const dotSz = Math.max(1.8, Math.min(4.8, lastStepCss * 0.66));

      while (particles.length < ordered.length) {
        const idx = particles.length;
        const t = ordered[idx];
        particles.push({
          x: paused ? t.x : t.x + (Math.random() - 0.5) * (width < 560 ? 28 : 64),
          y: paused ? t.y : t.y + (Math.random() - 0.5) * (width < 560 ? 28 : 56),
          vx: 0,
          vy: 0,
          tx: t.x,
          ty: t.y,
          sz: dotSz,
          phase: t.u * Math.PI * 2,
          ci: t.ci,
        });
      }
      if (particles.length > ordered.length) {
        particles.length = ordered.length;
      }

      for (let i = 0; i < ordered.length; i++) {
        const pt = particles[i];
        const t = ordered[i];
        pt.tx = t.x;
        pt.ty = t.y;
        pt.ci = t.ci;
        pt.sz = dotSz;
        pt.phase = t.u * Math.PI * 2.2;
        if (paused) {
          pt.x = pt.tx;
          pt.y = pt.ty;
          pt.vx = 0;
          pt.vy = 0;
        } else if (wave) {
          // Graceful sweeping ribbon impulse instead of chaotic random explosion
          const amp = width < 560 ? 110 : 190;
          pt.vx += Math.cos(t.u * Math.PI * 2) * (amp * 0.35);
          pt.vy += Math.sin(t.u * Math.PI * 3.0) * amp;
        }
      }

      rebuildBuckets();
      if (!paused && wave) {
        rings.push({ x: width * 0.5, y: height * 0.49, r: 14, maxR: Math.min(width, height) * 0.6, a: 0.42 });
      }
      if (paused) drawStatic();
    }

    function pulseAt(x, y) {
      if (paused) return;
      settled = false;
      rings.push({ x, y, r: 10, maxR: Math.min(width, height) * 0.68, a: 0.68 });
      const radius = width < 560 ? 120 : 220;
      const strength = width < 560 ? 220 : 380;
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const dx = pt.x - x;
        const dy = pt.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < radius * radius && d2 > 4) {
          const d = Math.sqrt(d2);
          const force = ((radius - d) / radius) * strength;
          pt.vx += (dx / d) * force;
          pt.vy += (dy / d) * force;
        }
      }
    }

    function resize(force) {
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(280, Math.round(rect.width));
      const nh = Math.max(168, Math.round(rect.height));
      const nextDpr = nw < 760 ? Math.min(2, window.devicePixelRatio || 1) : 1;
      // Ignore mobile browser URL-bar height jitter so scrolling never resets the sculpture
      if (!force && Math.abs(nw - width) < 4 && Math.abs(nh - height) < 44 && nextDpr === dpr && canvas.width > 0) {
        return;
      }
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
        for (let i = 0; i < list.length; i++) {
          const pt = list[i];
          drawDot(sprite, pt.tx, pt.ty, pt.sz);
        }
      }
    }

    function step(nowMs) {
      if (!visible || paused) return;

      // 60fps during active morph/interaction, 28fps when smoothly settled
      const minInterval = (pointer.active || rings.length > 0 || !settled) ? 16 : 35;
      if (lastDrawTs && nowMs - lastDrawTs < minInterval) return;
      const dt = lastDrawTs ? Math.min(0.05, Math.max(0.008, (nowMs - lastDrawTs) / 1000)) : 0.016;
      lastDrawTs = nowMs;
      const nowSec = nowMs / 1000;

      if (autoCycle) {
        cycleTimer += dt;
        if (cycleTimer >= 5.5) {
          cycleTimer = 0;
          chapterIdx = (chapterIdx + 1) % HERO_CHAPTERS.length;
          const ch = HERO_CHAPTERS[chapterIdx];
          morphTo(ch.word, true);
          if (onChapterChange) onChapterChange(chapterIdx, ch);
        }
      }

      ctx.clearRect(0, 0, width, height);

      // Ambient drifting stardust (units: CSS px/sec)
      for (let i = 0; i < ambient.length; i++) {
        const a = ambient[i];
        a.x += a.vx * dt;
        a.y += a.vy * dt;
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
        rg.r += dt * (width < 560 ? 280 : 400);
        rg.a -= dt * 1.25;
        if (rg.a <= 0 || rg.r >= rg.maxR) {
          rings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = currentPalette[2];
        ctx.globalAlpha = Math.max(0, rg.a);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Unconditionally stable exponential spring (CSS px/sec velocity):
      // pull in (0, 1) and decay in (0, 1) guarantee zero overshoot or chaos at any dt!
      const pull = 1 - Math.exp(-9.0 * dt);
      const decay = Math.exp(-7.5 * dt);
      const repulseR = width < 600 ? 58 : 108;
      const repulseR2 = repulseR * repulseR;
      const repulseForce = width < 600 ? 180 : 310;
      const breathAmp = Math.max(0.35, Math.min(1.15, lastFontSize * 0.006));
      let maxDisp = 0;

      for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        const sprite = dotSprites[c];
        if (!list.length) continue;

        for (let i = 0; i < list.length; i++) {
          const pt = list[i];
          if (pointer.active) {
            const dx = pt.x - pointer.x;
            const dy = pt.y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < repulseR2 && d2 > 1) {
              const d = Math.sqrt(d2);
              const f = ((repulseR - d) / repulseR) * repulseForce * dt * 18;
              pt.vx += (dx / d) * f - (dy / d) * f * 0.25 + pointer.vx * 3.0;
              pt.vy += (dy / d) * f + (dx / d) * f * 0.25 + pointer.vy * 3.0;
            }
          }

          const breathY = Math.sin(nowSec * 1.9 + pt.phase) * breathAmp;
          const targetY = pt.ty + breathY;
          pt.vx *= decay;
          pt.vy *= decay;
          // Clamp peak impulse velocity so particles never rocket offscreen
          if (pt.vx > 680) pt.vx = 680; else if (pt.vx < -680) pt.vx = -680;
          if (pt.vy > 680) pt.vy = 680; else if (pt.vy < -680) pt.vy = -680;

          pt.x += (pt.tx - pt.x) * pull + pt.vx * dt;
          pt.y += (targetY - pt.y) * pull + pt.vy * dt;

          const disp = Math.abs(pt.tx - pt.x) + Math.abs(targetY - pt.y) + (Math.abs(pt.vx) + Math.abs(pt.vy)) * 0.04;
          if (disp > maxDisp) maxDisp = disp;

          drawDot(sprite, pt.x, pt.y, pt.sz);
        }
      }

      settled = maxDisp < 1.2 && !pointer.active && rings.length === 0;
      pointer.vx *= 0.72;
      pointer.vy *= 0.72;
    }

    // Track touch origin so vertical page scrolling on mobile never scrambles particles
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMoved = false;

    canvas.addEventListener("pointerdown", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      if (ev.pointerType === "touch") {
        touchStartX = x;
        touchStartY = y;
        touchMoved = false;
        return;
      }
      pulseAt(x, y);
    });

    canvas.addEventListener("pointermove", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ev.clientX - rect.left;
      const ny = ev.clientY - rect.top;
      if (ev.pointerType === "touch") {
        const dx = nx - touchStartX;
        const dy = ny - touchStartY;
        // Ignore vertical scroll drags; only swirl on deliberate horizontal touch sweeps
        if (Math.abs(dy) > Math.abs(dx) * 1.1 && Math.abs(dy) > 8) {
          pointer.active = false;
          touchMoved = true;
          return;
        }
        if (Math.hypot(dx, dy) > 8) touchMoved = true;
      }
      pointer.vx = Math.max(-18, Math.min(18, nx - pointer.x));
      pointer.vy = Math.max(-18, Math.min(18, ny - pointer.y));
      pointer.x = nx;
      pointer.y = ny;
      pointer.active = true;
      settled = false;
    });

    canvas.addEventListener("pointerup", (ev) => {
      if (ev.pointerType === "touch") {
        pointer.active = false;
        if (!touchMoved) {
          const rect = canvas.getBoundingClientRect();
          pulseAt(ev.clientX - rect.left, ev.clientY - rect.top);
        }
      }
    });

    canvas.addEventListener("pointercancel", () => {
      pointer.active = false;
    });

    canvas.addEventListener("pointerleave", () => {
      pointer.active = false;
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
        return {
          word: currentWord,
          count: particles.length,
          width,
          height,
          dpr,
          fontSize: Math.round(lastFontSize),
          stepCss: lastStepCss,
        };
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
      const count = width < 600 ? 30 : 56;
      dots = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 18,
        vy: -10 - Math.random() * 18,
        sz: (width < 600 ? 2.2 : 2.8) + Math.random() * 2.0,
        a: 0.25 + Math.random() * 0.48,
        ci: i % 5,
      }));
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(300, Math.round(rect.width));
      const nh = Math.max(260, Math.round(rect.height));
      const nextDpr = nw < 760 ? Math.min(2, window.devicePixelRatio || 1) : 1;
      if (Math.abs(nw - width) < 4 && Math.abs(nh - height) < 44 && nextDpr === dpr && canvas.width > 0) return;
      width = nw;
      height = nh;
      dpr = nextDpr;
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
      if (lastDrawTs && nowMs - lastDrawTs < 35) return;
      const dt = lastDrawTs ? Math.min(0.06, (nowMs - lastDrawTs) / 1000) : 0.035;
      lastDrawTs = nowMs;

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (pointer.active) {
          const dx = d.x - pointer.x;
          const dy = d.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 110 * 110 && d2 > 1) {
            const dist = Math.sqrt(d2);
            d.x += (dx / dist) * 60 * dt;
            d.y += (dy / dist) * 60 * dt;
          }
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y < -8) { d.y = height + 8; d.x = Math.random() * width; }
        if (d.x < -8) d.x = width + 8;
        if (d.x > width + 8) d.x = -8;
      }
      draw();
    }

    const hoverHost = canvas.closest("section") || canvas.parentElement;
    if (hoverHost) {
      hoverHost.addEventListener("pointermove", (ev) => {
        if (ev.pointerType === "touch") return;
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

    if (hero) hero.resize(true);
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
        if (hero) hero.resize(false);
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
      hero.pulseAt(s.width * 0.5, s.height * 0.49);
    },
    onChapterChange(fn) {
      if (hero) hero.setOnChapterChange(fn);
    },
    getStats() {
      return hero ? hero.getStats() : null;
    },
  };
})();
