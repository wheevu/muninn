// Shared primitives, WASM worker bridge, Web Audio synth, 3D orthographic camera,
// and architecturally shaded isometric SVG builders.

export const SVG_NS = "http://www.w3.org/2000/svg";
export const FUEL_CAP = 2_000_000;

export function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function fmtInt(n) {
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "-";
}

export function fmtCompact(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "-";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(0)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

export function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (typeof child === "string") node.append(document.createTextNode(child));
    else if (child) node.append(child);
  }
  return node;
}

export function htmlEl(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v === true) {
      node.setAttribute(k, "");
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of children) {
    if (typeof child === "string" || typeof child === "number") {
      node.append(document.createTextNode(String(child)));
    } else if (child) {
      node.append(child);
    }
  }
  return node;
}

export function statPill(label, value, tone = "") {
  return htmlEl("div", { class: `viz-stat-pill${tone ? ` tone-${tone}` : ""}` }, [
    htmlEl("span", { class: "viz-stat-k", text: label }),
    htmlEl("span", { class: "viz-stat-v", text: value }),
  ]);
}

export function makeSegmented(items, getActive, onSelect) {
  const buttons = items.map((item) => {
    const id = typeof item === "string" ? item : item.id;
    const label = typeof item === "string" ? item : item.label;
    return htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${getActive() === id ? " is-active" : ""}`,
      "data-id": id,
      text: label,
      onClick: () => {
        onSelect(id);
        sync();
      },
    });
  });
  function sync() {
    const active = getActive();
    for (const btn of buttons) {
      btn.classList.toggle("is-active", btn.dataset.id === String(active));
    }
  }
  const wrap = htmlEl("div", { class: "viz-seg" }, buttons);
  wrap.sync = sync;
  return wrap;
}

export function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  return {
    x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
    y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
  };
}

/* ========================================================================== */
/* Pentatonic Web Audio Acoustic Engine (opt-in, gentle marimba harmonics)    */
/* ========================================================================== */

const PENTATONIC = [
  261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66,
];

class VizAudioEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.lastTime = 0;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensure();
      this.chord([0, 2, 4], 0.045, 0.22);
    }
    return this.enabled;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  tone(norm, opts = {}) {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastTime < (opts.minGapMs ?? 38)) return;
    this.lastTime = nowMs;

    const ac = this.ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const idx = Math.max(0, Math.min(PENTATONIC.length - 1, Math.round(Math.max(0, Math.min(1, norm)) * (PENTATONIC.length - 1))));
    const freq = opts.freq || PENTATONIC[idx];
    const dur = opts.dur ?? 0.14;
    const gainPeak = opts.gain ?? 0.048;

    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = opts.type || "triangle";
    osc.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(60, opts.slideTo), t + dur);
    }

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  chord(indices, gain = 0.036, dur = 0.26) {
    if (!this.enabled) return;
    const ac = this.ensure();
    if (!ac) return;
    const t = ac.currentTime;
    indices.forEach((rawIdx, offset) => {
      const idx = Math.max(0, Math.min(PENTATONIC.length - 1, rawIdx));
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(PENTATONIC[idx], t + offset * 0.035);
      g.gain.setValueAtTime(0.0001, t + offset * 0.035);
      g.gain.exponentialRampToValueAtTime(gain, t + offset * 0.035 + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset * 0.035 + dur);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(t + offset * 0.035);
      osc.stop(t + offset * 0.035 + dur + 0.02);
    });
  }

  thud() {
    this.tone(0, { freq: 138, slideTo: 82, type: "sine", gain: 0.055, dur: 0.16, minGapMs: 50 });
  }
}

export const vizAudio = new VizAudioEngine();

/* ========================================================================== */
/* True 3D Orthographic Orbit Camera + Drag-to-Orbit Controller               */
/* ========================================================================== */

/**
 * Creates a smooth orthographic 3D camera centered at (cx, cy).
 * World coords: x, y lie on the ground plane, z rises straight up.
 * Supports true painter's depth sorting via cam.depth(x, y, z).
 */
export function createIsoCamera({
  cx = 440,
  cy = 200,
  yaw = Math.PI / 4, // +45 deg classic isometric (+x down-right, +y down-left)
  pitch = 0.54, // ~31 deg elevation
  scale = 1,
} = {}) {
  const state = {
    cx,
    cy,
    yaw,
    pitch,
    defaultYaw: yaw,
    defaultPitch: pitch,
    scale,
  };

  function proj(x, y, z = 0) {
    const cyaw = Math.cos(state.yaw);
    const syaw = Math.sin(state.yaw);
    const cpitch = Math.cos(state.pitch);
    const spitch = Math.sin(state.pitch);

    // Rotate world (x, y) around vertical Z axis by yaw
    const rx = x * cyaw - y * syaw;
    const ry = x * syaw + y * cyaw;

    return {
      x: state.cx + rx * state.scale,
      y: state.cy + (ry * spitch - z * cpitch) * state.scale,
    };
  }

  /** Higher depth = closer to viewer (draw back-to-front by ascending depth). */
  function depth(x, y, z = 0) {
    const cyaw = Math.cos(state.yaw);
    const syaw = Math.sin(state.yaw);
    const cpitch = Math.cos(state.pitch);
    const spitch = Math.sin(state.pitch);
    const ry = x * syaw + y * cyaw;
    return ry * cpitch + z * spitch;
  }

  function reset() {
    state.yaw = state.defaultYaw;
    state.pitch = state.defaultPitch;
  }

  return { state, proj, depth, reset };
}

/**
 * Attaches smooth pointer drag-to-orbit onto an SVG surface.
 * Only triggers orbit if pointer moves > 4px so clicks on child shapes still fire cleanly.
 * Double-click smoothly snaps back to the default isometric camera angle.
 */
export function attachOrbitDrag(svg, cam, onUpdate, opts = {}) {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startYaw = 0;
  let startPitch = 0;
  let horizontalSign = -1;
  let snapRaf = null;

  const minPitch = opts.minPitch ?? 0.24;
  const maxPitch = opts.maxPitch ?? 1.08;
  const minYaw = opts.minYaw ?? -Infinity;
  const maxYaw = opts.maxYaw ?? Infinity;

  const isEnabled = (e) => (opts.enabled ? opts.enabled(e) : true);

  const onSelectStart = (e) => {
    if (dragging) e.preventDefault();
  };

  const onDown = (e) => {
    if (!isEnabled(e)) return;
    if (e.button !== 0 && e.button !== 1) return;
    if (opts.requireAlt && !e.altKey && e.button !== 1) return;
    e.preventDefault();
    if (snapRaf) {
      cancelAnimationFrame(snapRaf);
      snapRaf = null;
    }
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    startYaw = cam.state.yaw;
    startPitch = cam.state.pitch;
    // Direct touch follows the finger; mouse/pen keep the original orbit direction.
    horizontalSign = e.pointerType === "touch" ? 1 : -1;
  };

  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    e.preventDefault();
    if (!moved) {
      moved = true;
      svg.classList.add("is-orbiting");
      document.body.classList.add("is-orbiting");
      window.getSelection?.()?.removeAllRanges();
    }
    const nextYaw = startYaw + horizontalSign * dx * 0.0075;
    cam.state.yaw = Math.max(minYaw, Math.min(maxYaw, nextYaw));
    cam.state.pitch = Math.max(minPitch, Math.min(maxPitch, startPitch + dy * 0.0055));
    onUpdate();
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    svg.classList.remove("is-orbiting");
    document.body.classList.remove("is-orbiting");
    if (moved) {
      // Suppress accidental click right after a drag gesture
      const swallow = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      svg.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => svg.removeEventListener("click", swallow, { capture: true }), 40);
    }
  };

  const onDblClick = (e) => {
    const canReset = opts.allowDblReset ? opts.allowDblReset(e) : isEnabled(e);
    if (!canReset) return;
    e.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    const y0 = cam.state.yaw;
    const p0 = cam.state.pitch;
    const y1 = cam.state.defaultYaw;
    const p1 = cam.state.defaultPitch;
    if (prefersReducedMotion()) {
      cam.reset();
      onUpdate();
      return;
    }
    const t0 = performance.now();
    const tick = (now) => {
      const k = easeOutCubic((now - t0) / 380);
      cam.state.yaw = lerp(y0, y1, k);
      cam.state.pitch = lerp(p0, p1, k);
      onUpdate();
      if (now - t0 < 380) snapRaf = requestAnimationFrame(tick);
      else snapRaf = null;
    };
    snapRaf = requestAnimationFrame(tick);
  };

  svg.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("blur", onUp);
  document.addEventListener("selectstart", onSelectStart);
  svg.addEventListener("dblclick", onDblClick);

  return () => {
    if (snapRaf) cancelAnimationFrame(snapRaf);
    svg.classList.remove("is-orbiting");
    document.body.classList.remove("is-orbiting");
    svg.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    window.removeEventListener("blur", onUp);
    document.removeEventListener("selectstart", onSelectStart);
    svg.removeEventListener("dblclick", onDblClick);
  };
}

/* ========================================================================== */
/* Architectural Isometric 3D Builders (with Ground Shadows & Rim Highlights) */
/* ========================================================================== */

/** Soft architectural corner drafting marks inside an SVG stage. */
export function draftingChrome(W, H, hint = "", pos = "bottom") {
  const g = svgEl("g", { class: "viz-draft-chrome", "pointer-events": "none" });
  const m = 12;
  const len = 8;
  const corners = [
    `M${m},${m + len} L${m},${m} L${m + len},${m}`,
    `M${W - m - len},${m} L${W - m},${m} L${W - m},${m + len}`,
    `M${m},${H - m - len} L${m},${H - m} L${m + len},${H - m}`,
    `M${W - m - len},${H - m} L${W - m},${H - m} L${W - m},${H - m - len}`,
  ];
  for (const d of corners) {
    g.append(svgEl("path", { d, fill: "none", stroke: "#d4d9e2", "stroke-width": 1.1 }));
  }
  if (hint) {
    g.append(
      svgEl(
        "text",
        {
          x: W - 24,
          y: pos === "top" ? 21 : H - 16,
          "text-anchor": "end",
          class: "viz-stage-hint",
        },
        [hint],
      ),
    );
  }
  return g;
}

/** Orthographic isometric prism standing on base diamond center (cx, baseY), rising height h. */
export function isoPrism(cx, baseY, rx, ry, h, colors, opts = {}) {
  const lift = opts.lift || 0;
  const drawBaseY = baseY - lift;
  const topY = drawBaseY - h;
  const sw = opts.strokeWidth ?? 1.05;
  const stroke = colors.stroke || "#8993a0";
  const g = svgEl("g", { class: opts.className || null });

  // Ground contact shadow when elevated or requested
  if (opts.shadow || lift > 1) {
    const sScale = Math.max(0.68, 1 - lift * 0.008);
    const sRx = rx * sScale;
    const sRy = ry * sScale;
    g.append(
      svgEl("polygon", {
        points: `${(cx - sRx).toFixed(1)},${(baseY + 2).toFixed(1)} ${cx.toFixed(1)},${(baseY - sRy + 2).toFixed(1)} ${(cx + sRx).toFixed(1)},${(baseY + 2).toFixed(1)} ${cx.toFixed(1)},${(baseY + sRy + 2).toFixed(1)}`,
        fill: "#17191e",
        "fill-opacity": lift > 1 ? Math.max(0.06, 0.14 - lift * 0.002) : 0.07,
      }),
    );
  }

  g.append(
    // Left face
    svgEl("polygon", {
      points: `${(cx - rx).toFixed(1)},${topY.toFixed(1)} ${cx.toFixed(1)},${(topY + ry).toFixed(1)} ${cx.toFixed(1)},${(drawBaseY + ry).toFixed(1)} ${(cx - rx).toFixed(1)},${drawBaseY.toFixed(1)}`,
      fill: colors.left,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    // Right face
    svgEl("polygon", {
      points: `${cx.toFixed(1)},${(topY + ry).toFixed(1)} ${(cx + rx).toFixed(1)},${topY.toFixed(1)} ${(cx + rx).toFixed(1)},${drawBaseY.toFixed(1)} ${cx.toFixed(1)},${(drawBaseY + ry).toFixed(1)}`,
      fill: colors.right,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    // Top face
    svgEl("polygon", {
      points: `${(cx - rx).toFixed(1)},${topY.toFixed(1)} ${cx.toFixed(1)},${(topY - ry).toFixed(1)} ${(cx + rx).toFixed(1)},${topY.toFixed(1)} ${cx.toFixed(1)},${(topY + ry).toFixed(1)}`,
      fill: colors.top,
      stroke,
      "stroke-width": opts.topStrokeWidth ?? sw,
      "stroke-linejoin": "round",
    }),
    // Crisp specular edge highlight along upper-left bevel ridge
    svgEl("path", {
      d: `M${(cx - rx + 1).toFixed(1)},${topY.toFixed(1)} L${cx.toFixed(1)},${(topY - ry + 0.8).toFixed(1)} L${(cx + rx - 1).toFixed(1)},${topY.toFixed(1)}`,
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.62,
      "stroke-width": 0.9,
      "pointer-events": "none",
    }),
  );

  if (opts.label) {
    g.append(
      svgEl(
        "text",
        {
          x: cx.toFixed(1),
          y: (topY + 3.5).toFixed(1),
          "text-anchor": "middle",
          fill: colors.text || "#17191e",
          class: opts.labelClass || "viz-iso-wafer-val",
        },
        [opts.label],
      ),
    );
  }
  return g;
}

/**
 * Full 3D box slab projected through ANY camera `proj(x, y, z)` (even full 360° orbit!).
 * Dynamically determines which 2 vertical side faces face the viewer so orbiting never turns inside out.
 */
export function isoBox3D(proj, x0, y0, x1, y1, z0, z1, colors, opts = {}) {
  const b00 = proj(x0, y0, z0);
  const b10 = proj(x1, y0, z0);
  const b11 = proj(x1, y1, z0);
  const b01 = proj(x0, y1, z0);

  const p00 = proj(x0, y0, z1);
  const p10 = proj(x1, y0, z1);
  const p11 = proj(x1, y1, z1);
  const p01 = proj(x0, y1, z1);

  const sw = opts.strokeWidth ?? 1;
  const stroke = colors.stroke || "#8993a0";
  const g = svgEl("g", { class: opts.className || null });

  // Screen-space signed area test for each of the 4 vertical faces (draw only front-facing ones).
  // Counter-clockwise / outward normal in screen space (y-down): cross product > 0 means visible.
  const faces = [
    // Front (+y): p01 -> p11 -> b11 -> b01
    { pts: [p01, p11, b11, b01], fill: colors.left },
    // Right (+x): p11 -> p10 -> b10 -> b11
    { pts: [p11, p10, b10, b11], fill: colors.right },
    // Back (-y): p10 -> p00 -> b00 -> b10
    { pts: [p10, p00, b00, b10], fill: colors.left },
    // Left (-x): p00 -> p01 -> b01 -> b00
    { pts: [p00, p01, b01, b00], fill: colors.right },
  ];

  const visibleSides = [];
  for (const f of faces) {
    const [a, b, c] = f.pts;
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (cross > 0.2) visibleSides.push(f);
  }

  for (const f of visibleSides) {
    g.append(
      svgEl("polygon", {
        points: f.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
        fill: f.fill,
        stroke,
        "stroke-width": sw,
        "stroke-linejoin": "round",
      }),
    );
  }

  // Top face
  g.append(
    svgEl("polygon", {
      points: `${p00.x.toFixed(1)},${p00.y.toFixed(1)} ${p10.x.toFixed(1)},${p10.y.toFixed(1)} ${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${p01.x.toFixed(1)},${p01.y.toFixed(1)}`,
      fill: colors.top,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    // Crisp specular edge highlight on top perimeter
    svgEl("polygon", {
      points: `${p00.x.toFixed(1)},${p00.y.toFixed(1)} ${p10.x.toFixed(1)},${p10.y.toFixed(1)} ${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${p01.x.toFixed(1)},${p01.y.toFixed(1)}`,
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.38,
      "stroke-width": 0.85,
      "pointer-events": "none",
    }),
  );
  return g;
}

/** Backwards-compatible alias using full 3D-safe isoBox3D. */
export function isoSlab(proj, x0, y0, x1, y1, z0, z1, colors, opts = {}) {
  return isoBox3D(proj, x0, y0, x1, y1, z0, z1, colors, opts);
}

/* Dedicated WASM Worker Bridge */

export class VizWorker {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  ensure() {
    if (this.worker) return;
    this.worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (event) => {
      const { id, result, error } = event.data;
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      clearTimeout(entry.timer);
      if (error) entry.reject(new Error(error));
      else entry.resolve(result);
    };
    this.worker.onerror = (event) => {
      this.reset(event.message || "Worker stopped.");
    };
  }

  reset(reason = "Worker restarted.") {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore.
      }
      this.worker = null;
    }
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  request(payload, timeoutMs = 20000) {
    this.ensure();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.reset("Timed out.");
        reject(new Error("Timed out."));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, ...payload });
    });
  }

  async sweep(cases) {
    const res = await this.request({ batch: "sweep", cases });
    return res.results || [];
  }

  async trace(source, maxSteps = 2600) {
    return this.request({ batch: "trace", source, maxSteps });
  }

  async run(source) {
    return this.request({ action: 1, source });
  }
}
