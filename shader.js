/* Low-overhead WebGL port of VLyrics/Shaders/BaseWarp.metal.
   Uses a 2-level 4-octave fBM warp at soft-fluid resolution (<= 220px),
   28 fps pacing, IntersectionObserver + active-surface culling, and tab
   visibility pausing so ambient fluid artwork stays silky at low GPU cost. */
(function () {
  "use strict";

  const VERT = `
    attribute vec2 a_pos;
    void main() {
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  // Lightweight 2-stage domain-warped fBM (8 octaves total) matching BaseWarp.metal's
  // soft organic swirl while cutting fragment ALU by >55%.
  const FRAG = `
    precision mediump float;
    uniform vec2 u_res;
    uniform float u_time;
    uniform vec3 u_primary;
    uniform vec3 u_secondary;
    uniform vec3 u_highlight;
    uniform float u_energy;
    uniform float u_clean;

    float rand(vec2 n) {
      return fract(sin(dot(n, vec2(12.9898, 4.1414))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 ip = floor(p);
      vec2 u = fract(p);
      u = u * u * (3.0 - 2.0 * u);
      float res = mix(
        mix(rand(ip), rand(ip + vec2(1.0, 0.0)), u.x),
        mix(rand(ip + vec2(0.0, 1.0)), rand(ip + vec2(1.0, 1.0)), u.x),
        u.y
      );
      return res * res;
    }

    float fbm(vec2 p, float t) {
      mat2 mtx = mat2(0.80, 0.60, -0.60, 0.80);
      float f = 0.0;
      f += 0.5000 * noise(p + t); p = mtx * p * 2.02;
      f += 0.2500 * noise(p); p = mtx * p * 2.03;
      f += 0.1250 * noise(p); p = mtx * p * 2.01;
      f += 0.0625 * noise(p + sin(t));
      return f / 0.9375;
    }

    float pattern(vec2 p, float t) {
      float q = fbm(p, t);
      return fbm(p + vec2(q * 1.15, q * 0.85 + 0.35), t);
    }

    vec3 colormap(float x) {
      if (x < 0.55) {
        return mix(u_secondary, u_primary, x / 0.55);
      }
      return mix(u_primary, u_highlight, (x - 0.55) / 0.45);
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / max(u_res.x, 1.0);
      float t = u_time * 0.28;
      float shade = pattern(uv * 1.45, t);
      float energy = clamp(u_energy, 0.0, 1.0);
      vec3 col = colormap(clamp(shade + energy * 0.14, 0.0, 1.0));
      col *= (0.78 + energy * 0.22);

      vec2 centered = (gl_FragCoord.xy / max(u_res, vec2(1.0))) - 0.5;
      float vig = 1.0 - dot(centered, centered) * 0.72;
      col *= clamp(vig, 0.42, 1.0);

      col = mix(col, vec3(0.024, 0.031, 0.047), u_clean);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createInstance(canvas) {
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    }) || canvas.getContext("experimental-webgl", { alpha: false, antialias: false, depth: false });
    if (!gl) return null;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const locPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

    const surfaceKey = canvas.id === "warp-island" ? "island"
      : (canvas.id === "warp-window" ? "window" : null);

    const inst = {
      canvas,
      gl,
      prog,
      surfaceKey,
      uRes: gl.getUniformLocation(prog, "u_res"),
      uTime: gl.getUniformLocation(prog, "u_time"),
      uPrimary: gl.getUniformLocation(prog, "u_primary"),
      uSecondary: gl.getUniformLocation(prog, "u_secondary"),
      uHighlight: gl.getUniformLocation(prog, "u_highlight"),
      uEnergy: gl.getUniformLocation(prog, "u_energy"),
      uClean: gl.getUniformLocation(prog, "u_clean"),
      visible: false,
      seed: Number(canvas.dataset.seed || 2.1),
      speed: Number(canvas.dataset.speed || 1.0),
      time: Number(canvas.dataset.seed || 2.1),
      clean: canvas.dataset.clean === "1" ? 1 : 0,
      targetClean: canvas.dataset.clean === "1" ? 1 : 0,
      mode: canvas.dataset.warpMode || "animated",
      resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const scale = 0.16;
        const w = Math.max(96, Math.min(220, Math.round(rect.width * scale)));
        const h = Math.max(64, Math.min(180, Math.round(rect.height * scale)));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
      },
      draw(colors, beatEnergy) {
        if (!canvas.width || !canvas.height) this.resize();
        gl.useProgram(prog);
        gl.uniform2f(this.uRes, canvas.width, canvas.height);
        gl.uniform1f(this.uTime, this.time);
        gl.uniform3fv(this.uPrimary, colors.primary);
        gl.uniform3fv(this.uSecondary, colors.secondary);
        gl.uniform3fv(this.uHighlight, colors.highlight);
        const energy = this.mode === "reactive" ? beatEnergy : (this.mode === "static" ? 0.1 : beatEnergy * 0.28);
        gl.uniform1f(this.uEnergy, energy);
        gl.uniform1f(this.uClean, this.clean);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
    return inst;
  }

  const targetColors = {
    primary: [0.557, 0.357, 0.384],
    secondary: [0.094, 0.118, 0.176],
    highlight: [0.68, 0.48, 0.44],
  };
  const currentColors = {
    primary: [...targetColors.primary],
    secondary: [...targetColors.secondary],
    highlight: [...targetColors.highlight],
  };

  let instances = [];
  let paused = false;
  let tabHidden = document.hidden;
  let activeSurface = "island";
  let globalEnergy = 0.3;
  let lastDrawTs = 0;
  let lastStepTs = performance.now();
  const FRAME_INTERVAL = 1000 / 28; // 28fps is silky for 0.28x fluid drift and 4x lighter on 120Hz displays

  function lerpArr(cur, tgt, k) {
    let moved = false;
    for (let i = 0; i < 3; i++) {
      const diff = tgt[i] - cur[i];
      if (Math.abs(diff) > 0.001) {
        cur[i] += diff * k;
        moved = true;
      } else {
        cur[i] = tgt[i];
      }
    }
    return moved;
  }

  function isActive(inst) {
    if (!inst.visible) return false;
    if (inst.surfaceKey && inst.surfaceKey !== activeSurface) return false;
    return true;
  }

  function renderAll(force) {
    instances.forEach((inst) => {
      if (force) inst.resize();
      if (force || isActive(inst)) {
        inst.draw(currentColors, globalEnergy);
      }
    });
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (tabHidden) {
      lastStepTs = now;
      return;
    }
    if (now - lastDrawTs < FRAME_INTERVAL) return;
    lastDrawTs = now;

    const dt = Math.min(0.08, (now - lastStepTs) / 1000);
    lastStepTs = now;

    const k = paused ? 1 : Math.min(1, dt * 3.8);
    const paletteMoving = lerpArr(currentColors.primary, targetColors.primary, k)
      | lerpArr(currentColors.secondary, targetColors.secondary, k)
      | lerpArr(currentColors.highlight, targetColors.highlight, k);

    instances.forEach((inst) => {
      if (!isActive(inst)) return;
      let instDirty = Boolean(paletteMoving);
      const cleanDiff = Math.abs(inst.clean - inst.targetClean);
      if (cleanDiff > 0.002) {
        inst.clean += (inst.targetClean - inst.clean) * Math.min(1, dt * 6);
        instDirty = true;
      } else if (inst.clean !== inst.targetClean) {
        inst.clean = inst.targetClean;
        instDirty = true;
      }
      if (!paused && inst.mode !== "static" && inst.clean < 0.99) {
        inst.time += dt * inst.speed;
        instDirty = true;
      }
      if (instDirty) {
        inst.draw(currentColors, globalEnergy);
      }
    });
  }

  function init() {
    const canvases = Array.from(document.querySelectorAll("canvas.warp-canvas"));
    instances = canvases.map(createInstance).filter(Boolean);
    instances.forEach((inst) => inst.resize());

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const inst = instances.find((i) => i.canvas === entry.target);
          if (inst) {
            inst.visible = entry.isIntersecting;
            if (isActive(inst)) inst.draw(currentColors, globalEnergy);
          }
        });
      }, { rootMargin: "80px 0px" });
      instances.forEach((inst) => io.observe(inst.canvas));
    } else {
      instances.forEach((inst) => { inst.visible = true; });
    }

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => renderAll(true), 180);
    }, { passive: true });

    document.addEventListener("visibilitychange", () => {
      tabHidden = document.hidden;
      if (!tabHidden) lastStepTs = performance.now();
    });

    // Draw one initial frame per canvas so every stage is primed before scroll
    renderAll(true);
    requestAnimationFrame(loop);
  }

  window.VLyricsShaders = {
    init,
    setPalette(primary, secondary, highlight) {
      targetColors.primary = [...primary];
      targetColors.secondary = [...secondary];
      targetColors.highlight = [...highlight];
      if (paused) {
        currentColors.primary = [...primary];
        currentColors.secondary = [...secondary];
        currentColors.highlight = [...highlight];
        renderAll(true);
      }
    },
    setPaused(isPaused) {
      paused = isPaused;
      if (paused) renderAll(true);
    },
    setEnergy(e) {
      globalEnergy = e;
    },
    setActiveSurface(name) {
      activeSurface = name || "island";
      instances.forEach((inst) => {
        if (isActive(inst)) {
          inst.resize();
          inst.draw(currentColors, globalEnergy);
        }
      });
    },
    setClean(canvasId, isClean) {
      const inst = instances.find((i) => i.canvas.id === canvasId);
      if (inst) {
        inst.targetClean = isClean ? 1 : 0;
        if (paused) {
          inst.clean = inst.targetClean;
          inst.draw(currentColors, globalEnergy);
        }
      }
    },
    setMode(canvasId, mode) {
      const inst = instances.find((i) => i.canvas.id === canvasId);
      if (inst) {
        inst.mode = mode;
        if (mode === "static") inst.draw(currentColors, globalEnergy);
      }
    },
    refresh() {
      instances.forEach((inst) => {
        if (isActive(inst)) {
          inst.resize();
          inst.draw(currentColors, globalEnergy);
        }
      });
    },
  };
})();
