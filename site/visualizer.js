// Muninn Visualizers.
//
// Every complexity point, recursion frame, Euclid division, operand slot, and
// tensor value drawn here comes directly from muninn.wasm running in a
// dedicated Web Worker. Nothing in this module imitates the language in JS.

const SVG_NS = "http://www.w3.org/2000/svg";
const FUEL_CAP = 2_000_000;

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function fmtInt(n) {
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "-";
}

function fmtCompact(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "-";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(0)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function svgEl(tag, attrs = {}, children = []) {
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

function htmlEl(tag, attrs = {}, children = []) {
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

/* Dedicated WASM Worker Bridge */

class VizWorker {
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
      this.reset(event.message || "Visualizer worker stopped.");
    };
  }

  reset(reason = "Visualizer worker restarted.") {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination failure.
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
        this.reset("Execution timed out.");
        reject(new Error("Execution timed out."));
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

/* ========================================================================== */
/* Plate 01: Big O Empirical Complexity Curves                                */
/* ========================================================================== */

const BIG_O_CURVES = [
  {
    id: "o1",
    label: "O(1)",
    name: "Closed-form sum",
    color: "#6b7280",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    return n * (n + 1) / 2;\n}`,
  },
  {
    id: "ologn",
    label: "O(log n)",
    name: "Binary halving",
    color: "#1d6468",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut x: Int = n;\n    let mut steps: Int = 0;\n    while (x > 1) {\n        x = x / 2;\n        steps = steps + 1;\n    }\n    return steps;\n}`,
  },
  {
    id: "on",
    label: "O(n)",
    name: "Iterative Fibonacci",
    color: "#355682",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut a: Int = 0;\n    let mut b: Int = 1;\n    let mut i: Int = 0;\n    while (i < n) {\n        let next: Int = a + b;\n        a = b;\n        b = next;\n        i = i + 1;\n    }\n    return a;\n}`,
  },
  {
    id: "onlogn",
    label: "O(n log n)",
    name: "Harmonic halving",
    color: "#5b4b8a",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut total: Int = 0;\n    let mut i: Int = 1;\n    while (i <= n) {\n        let mut x: Int = i;\n        while (x > 0) {\n            total = total + 1;\n            x = x / 2;\n        }\n        i = i + 1;\n    }\n    return total;\n}`,
  },
  {
    id: "on2",
    label: "O(n²)",
    name: "Nested grid loop",
    color: "#9a6714",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut total: Int = 0;\n    let mut i: Int = 0;\n    while (i < n) {\n        let mut j: Int = 0;\n        while (j < n) {\n            total = total + 1;\n            j = j + 1;\n        }\n        i = i + 1;\n    }\n    return total;\n}`,
  },
  {
    id: "o2n",
    label: "O(2ⁿ)",
    name: "Recursive Fibonacci",
    color: "#9e3434",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return solve(n - 1) + solve(n - 2);\n}`,
  },
];

function createBigOPlate(ctx) {
  const local = {
    scale: "log",
    viewMode: "iso", // "iso" | "2d"
    maxN: 20,
    scrubN: 18,
    activeIds: new Set(BIG_O_CURVES.filter((c) => c.defaultOn).map((c) => c.id)),
    selectedId: "o2n",
    sources: Object.fromEntries(BIG_O_CURVES.map((c) => [c.id, c.body])),
    data: new Map(), // id -> [{ n, steps, ok, fuelTrapped, value, error, diagnostics }]
    drawerOpen: false,
    sweepToken: 0,
    rafId: null,
    sweepProgress: 1,
    diagnostics: null,
  };

  function buildCases(body, maxN) {
    const cases = [];
    for (let n = 1; n <= maxN; n += 1) {
      cases.push({ n, source: `${body}\nsolve(${n});\n` });
    }
    return cases;
  }

  async function measureCurve(id, maxN) {
    const body = local.sources[id];
    const results = await ctx.worker.sweep(buildCases(body, maxN));
    return results;
  }

  function stopAnim() {
    if (local.rafId) {
      cancelAnimationFrame(local.rafId);
      local.rafId = null;
    }
  }

  let refs = {};

  async function runFullSweep(animate = true) {
    const token = ++local.sweepToken;
    stopAnim();
    local.diagnostics = null;
    if (refs.status) refs.status.textContent = `Running n = 1..${local.maxN} in muninn.wasm...`;

    try {
      const ids = BIG_O_CURVES.map((c) => c.id);
      for (const id of ids) {
        if (token !== local.sweepToken) return;
        const results = await measureCurve(id, local.maxN);
        if (token !== local.sweepToken) return;
        local.data.set(id, results);
      }
      if (local.scrubN > local.maxN) local.scrubN = local.maxN;
      if (refs.status) {
        const totalRuns = ids.length * local.maxN;
        refs.status.textContent = `${totalRuns} real WASM runs measured · drag across chart to inspect n`;
      }
      if (animate && !prefersReducedMotion()) {
        startSweepAnim();
      } else {
        local.sweepProgress = 1;
        drawChart();
        renderReadout();
      }
    } catch (error) {
      if (token !== local.sweepToken) return;
      if (refs.status) refs.status.textContent = `Sweep error: ${error.message}`;
    }
  }

  async function measureSingleEdited(id) {
    const token = ++local.sweepToken;
    stopAnim();
    local.diagnostics = null;
    if (refs.codeError) {
      refs.codeError.hidden = true;
      refs.codeError.textContent = "";
    }
    if (refs.status) refs.status.textContent = `Sweeping edited ${id} in muninn.wasm...`;
    try {
      const results = await measureCurve(id, local.maxN);
      if (token !== local.sweepToken) return;
      const firstFail = results.find((r) => r.diagnostics && r.diagnostics.length > 0);
      if (firstFail) {
        const d = firstFail.diagnostics[0];
        local.diagnostics = `${d.phase} (line ${d.line}): ${d.message}`;
        if (refs.codeError) {
          refs.codeError.hidden = false;
          refs.codeError.textContent = local.diagnostics;
        }
        if (refs.status) refs.status.textContent = "Edit did not compile. Fix the diagnostic below.";
        return;
      }
      local.data.set(id, results);
      local.activeIds.add(id);
      if (refs.status) refs.status.textContent = `Updated live curve from muninn.wasm (n = 1..${local.maxN})`;
      if (!prefersReducedMotion()) startSweepAnim();
      else {
        local.sweepProgress = 1;
        drawChart();
        renderReadout();
      }
    } catch (error) {
      if (refs.codeError) {
        refs.codeError.hidden = false;
        refs.codeError.textContent = error.message;
      }
    }
  }

  function startSweepAnim() {
    stopAnim();
    local.sweepProgress = 0;
    const duration = 1550;
    const t0 = performance.now();
    const tick = (now) => {
      const raw = Math.min(1, (now - t0) / duration);
      // Smooth cubic ease-out
      local.sweepProgress = 1 - Math.pow(1 - raw, 3);
      drawChart();
      renderReadout();
      if (raw < 1) {
        local.rafId = requestAnimationFrame(tick);
      } else {
        local.rafId = null;
      }
    };
    local.rafId = requestAnimationFrame(tick);
  }

  function computeYBounds() {
    let maxVal = 100;
    let minVal = 10;
    for (const c of BIG_O_CURVES) {
      if (!local.activeIds.has(c.id)) continue;
      const pts = local.data.get(c.id) || [];
      for (const p of pts) {
        if (typeof p.steps === "number" && p.steps > 0) {
          if (p.steps > maxVal) maxVal = p.steps;
          if (p.steps < minVal) minVal = p.steps;
        }
      }
    }
    if (local.scale === "log") {
      const logMin = 1; // 10^1 = 10
      const logMax = Math.max(3, Math.ceil(Math.log10(Math.max(maxVal * 1.18, 1000))));
      return { logMin, logMax, maxVal: Math.pow(10, logMax), rawMax: maxVal };
    }
    const niceMax = Math.ceil((maxVal * 1.1) / 50) * 50;
    return { logMin: 0, logMax: 1, maxVal: Math.max(niceMax, 100), rawMax: maxVal };
  }

  function drawIsoChart() {
    const svg = refs.svg;
    if (!svg) return;
    const W = 920;
    const H = 398;
    const bounds = computeYBounds();

    // Orthographic isometric projection:
    // u in [0, 1] runs left-to-right along input size n.
    // v in [0, 1] steps back-to-front across the 6 complexity lanes (O(2^n) rear -> O(1) front).
    // z in [0, 1] rises vertically for measured VM instructions.
    const ox = 250;
    const oy = 192;
    const ux = 520;
    const uy = 68;
    const vx = -170;
    const vy = 96;
    const zh = 168;

    const proj = (u, v, z) => ({
      x: ox + u * ux + v * vx,
      y: oy + u * uy + v * vy - z * zh,
    });

    const zOf = (steps) => {
      const clamped = Math.max(1, steps);
      if (local.scale === "log") {
        const lg = Math.log10(clamped);
        return Math.max(0, Math.min(1, (lg - bounds.logMin) / Math.max(0.5, bounds.logMax - bounds.logMin)));
      }
      return Math.max(0, Math.min(1, clamped / bounds.maxVal));
    };

    // Draw rear-to-front: O(2^n) at v=0 (back) down to O(1) at v=1 (front) so tall curves never occlude short ones.
    const orderedCurves = BIG_O_CURVES.slice().reverse();
    const laneCount = orderedCurves.length;
    const laneV = (idx) => (laneCount <= 1 ? 0.5 : idx / (laneCount - 1));

    const gFloor = svgEl("g");
    const f00 = proj(0, 0, 0);
    const f10 = proj(1, 0, 0);
    const f11 = proj(1, 1, 0);
    const f01 = proj(0, 1, 0);

    // Isometric floor deck + subtle 3D plinth lip
    gFloor.append(
      svgEl("polygon", {
        points: `${f00.x},${f00.y} ${f10.x},${f10.y} ${f11.x},${f11.y} ${f01.x},${f01.y}`,
        fill: "#f7f7f5",
        stroke: "#dce0e6",
        "stroke-width": 1.1,
      }),
      svgEl("polygon", {
        points: `${f01.x},${f01.y} ${f11.x},${f11.y} ${f11.x},${f11.y + 8} ${f01.x},${f01.y + 8}`,
        fill: "#eaecef",
        stroke: "#d2d7df",
        "stroke-width": 0.9,
      }),
      svgEl("polygon", {
        points: `${f11.x},${f11.y} ${f10.x},${f10.y} ${f10.x},${f10.y + 8} ${f11.x},${f11.y + 8}`,
        fill: "#e0e4ea",
        stroke: "#cdd3dc",
        "stroke-width": 0.9,
      }),
    );

    // Subtle back wall elevation lines (along v=0)
    const backWallTop0 = proj(0, 0, 1);
    const backWallTop1 = proj(1, 0, 1);
    gFloor.append(
      svgEl("polygon", {
        points: `${f00.x},${f00.y} ${f10.x},${f10.y} ${backWallTop1.x},${backWallTop1.y} ${backWallTop0.x},${backWallTop0.y}`,
        fill: "rgba(255, 255, 255, 0.58)",
        stroke: "#e5e8ee",
        "stroke-width": 1,
      }),
    );

    if (local.scale === "log") {
      for (let exp = bounds.logMin; exp <= bounds.logMax; exp += 1) {
        const val = Math.pow(10, exp);
        const z = zOf(val);
        const a = proj(0, 0, z);
        const b = proj(1, 0, z);
        gFloor.append(
          svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "viz-grid-line" }),
          svgEl("text", { x: a.x - 10, y: a.y + 4, class: "viz-axis-label", "text-anchor": "end" }, [
            fmtCompact(val),
          ]),
        );
      }
    } else {
      for (let i = 0; i <= 4; i += 1) {
        const val = (bounds.maxVal / 4) * i;
        const z = i / 4;
        const a = proj(0, 0, z);
        const b = proj(1, 0, z);
        gFloor.append(
          svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "viz-grid-line" }),
          svgEl("text", { x: a.x - 10, y: a.y + 4, class: "viz-axis-label", "text-anchor": "end" }, [
            fmtCompact(val),
          ]),
        );
      }
    }

    // Fuel ceiling line on back wall if visible
    if (bounds.maxVal >= FUEL_CAP * 0.75) {
      const zFuel = zOf(FUEL_CAP);
      const fa = proj(0, 0, zFuel);
      const fb = proj(1, 0, zFuel);
      gFloor.append(
        svgEl("line", { x1: fa.x, y1: fa.y, x2: fb.x, y2: fb.y, class: "viz-fuel-line" }),
        svgEl("text", { x: fb.x + 8, y: fb.y + 4, class: "viz-fuel-label" }, ["FUEL 2M"]),
      );
    }

    // Floor n-grid ticks along front edge (v=1)
    const stepX = local.maxN > 20 ? 5 : 4;
    for (let n = 1; n <= local.maxN; n += 1) {
      if (n === 1 || n === local.maxN || n % stepX === 0) {
        const u = (n - 1) / Math.max(1, local.maxN - 1);
        const p0 = proj(u, 0, 0);
        const p1 = proj(u, 1, 0);
        gFloor.append(
          svgEl("line", { x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y, stroke: "#e7eaef", "stroke-width": 1 }),
          svgEl("text", { x: p1.x, y: p1.y + 22, class: "viz-axis-label", "text-anchor": "middle" }, [String(n)]),
        );
      }
    }

    // Lane rails on floor
    orderedCurves.forEach((_, idx) => {
      const v = laneV(idx);
      const a = proj(0, v, 0);
      const b = proj(1, v, 0);
      gFloor.append(
        svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#eaedf2", "stroke-width": 0.9 }),
      );
    });

    // Axis titles (keeps test selector parity)
    gFloor.append(
      svgEl("text", { x: 380, y: H - 6, class: "viz-axis-title", "text-anchor": "middle" }, ["Input size (n)"]),
      svgEl(
        "text",
        { x: 18, y: 155, class: "viz-axis-title", "text-anchor": "middle", transform: "rotate(-90 18 155)" },
        [local.scale === "log" ? "VM instructions (log₁₀)" : "VM instructions"],
      ),
    );

    const sweepMaxN = 1 + local.sweepProgress * (local.maxN - 1);
    const scrubU = (local.scrubN - 1) / Math.max(1, local.maxN - 1);

    const gRibbons = svgEl("g");
    const ribbonThick = 0.022;

    orderedCurves.forEach((c, idx) => {
      if (!local.activeIds.has(c.id)) return;
      const pts = (local.data.get(c.id) || []).filter((p) => typeof p.steps === "number");
      if (pts.length === 0) return;

      const v = laneV(idx);
      const topFront = [];
      const topBack = [];
      const baseFront = [];

      for (const p of pts) {
        if (p.n <= sweepMaxN) {
          const u = (p.n - 1) / Math.max(1, local.maxN - 1);
          const z = zOf(p.steps);
          topFront.push({ ...proj(u, v, z), raw: p });
          topBack.push(proj(u, Math.max(0, v - ribbonThick), z));
          baseFront.push(proj(u, v, 0));
        } else {
          const prev = topFront[topFront.length - 1];
          if (prev && prev.raw) {
            const frac = Math.max(0, Math.min(1, (sweepMaxN - prev.raw.n) / (p.n - prev.raw.n)));
            const u = (sweepMaxN - 1) / Math.max(1, local.maxN - 1);
            const zPrev = zOf(prev.raw.steps);
            const z = zPrev + (zOf(p.steps) - zPrev) * frac;
            topFront.push({ ...proj(u, v, z), raw: null });
            topBack.push(proj(u, Math.max(0, v - ribbonThick), z));
            baseFront.push(proj(u, v, 0));
          }
          break;
        }
      }

      if (topFront.length < 2) return;
      const isSelected = c.id === local.selectedId;

      // Vertical translucent ribbon curtain wall
      const wallPts = [
        ...topFront.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
        ...baseFront
          .slice()
          .reverse()
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
      ].join(" ");
      gRibbons.append(
        svgEl("polygon", {
          points: wallPts,
          fill: c.color,
          "fill-opacity": isSelected ? 0.2 : 0.11,
          stroke: "none",
        }),
      );

      // Subtle 3D extruded top bevel rim
      const bevelPts = [
        ...topBack.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
        ...topFront
          .slice()
          .reverse()
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
      ].join(" ");
      gRibbons.append(
        svgEl("polygon", {
          points: bevelPts,
          fill: c.color,
          "fill-opacity": isSelected ? 0.42 : 0.26,
        }),
      );

      // Front ridge line
      const ridgeD = topFront
        .map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");
      gRibbons.append(
        svgEl("path", {
          d: ridgeD,
          fill: "none",
          stroke: c.color,
          "stroke-width": isSelected ? 2.4 : 1.75,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );

      // Right-end label anchored cleanly at each lane's terminal crest
      const endPt = topFront[topFront.length - 1];
      if (local.sweepProgress >= 0.98) {
        gRibbons.append(
          svgEl(
            "text",
            {
              x: endPt.x + 10,
              y: endPt.y + 4,
              fill: c.color,
              class: "viz-curve-tag",
            },
            [c.label],
          ),
        );
      }

      // Scrubbed node dot on each active ribbon
      if (local.sweepProgress >= 1) {
        const pt = pts.find((p) => p.n === local.scrubN);
        if (pt) {
          const pos = proj(scrubU, v, zOf(pt.steps));
          const floorPos = proj(scrubU, v, 0);
          gRibbons.append(
            svgEl("line", {
              x1: floorPos.x,
              y1: floorPos.y,
              x2: pos.x,
              y2: pos.y,
              stroke: c.color,
              "stroke-opacity": 0.42,
              "stroke-width": 1,
              "stroke-dasharray": "2 2",
            }),
            svgEl("circle", {
              cx: pos.x,
              cy: pos.y,
              r: isSelected ? 5.2 : 4,
              fill: "#ffffff",
              stroke: c.color,
              "stroke-width": 2.3,
            }),
          );
          if (pt.fuelTrapped) {
            gRibbons.append(
              svgEl("path", {
                d: `M${pos.x},${pos.y - 7} L${pos.x + 7},${pos.y} L${pos.x},${pos.y + 7} L${pos.x - 7},${pos.y} Z`,
                fill: "#9e3434",
                stroke: "#ffffff",
                "stroke-width": 1.4,
              }),
            );
          }
        }
      }
    });

    // Translucent isometric scrub slice plane at n
    const gOverlay = svgEl("g");
    const activeU = local.sweepProgress < 1 ? (sweepMaxN - 1) / Math.max(1, local.maxN - 1) : scrubU;
    const s0 = proj(activeU, 0, 0);
    const s1 = proj(activeU, 1, 0);
    gOverlay.append(
      svgEl("line", {
        x1: s0.x,
        y1: s0.y,
        x2: s1.x,
        y2: s1.y,
        stroke: "rgba(23, 25, 30, 0.35)",
        "stroke-width": 1.3,
        "stroke-dasharray": "4 3",
      }),
    );
    if (local.sweepProgress >= 1) {
      gOverlay.append(
        svgEl("rect", {
          x: s1.x - 22,
          y: s1.y + 10,
          width: 44,
          height: 18,
          rx: 4,
          fill: "#17191e",
        }),
        svgEl(
          "text",
          { x: s1.x, y: s1.y + 22.5, fill: "#ffffff", class: "viz-crosshair-badge", "text-anchor": "middle" },
          [`n=${local.scrubN}`],
        ),
      );
    }

    const hit = svgEl("rect", { x: 40, y: 16, width: W - 80, height: H - 32, fill: "transparent", class: "viz-hit" });
    const scrubFromClientX = (clientX) => {
      if (local.sweepProgress < 1) return;
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const ratio = (svgX - (ox + vx * 0.5)) / ux;
      const n = Math.max(1, Math.min(local.maxN, Math.round(1 + ratio * (local.maxN - 1))));
      if (n !== local.scrubN) {
        local.scrubN = n;
        drawChart();
        renderReadout();
      }
    };
    hit.addEventListener("pointermove", (e) => scrubFromClientX(e.clientX));
    hit.addEventListener("pointerdown", (e) => scrubFromClientX(e.clientX));

    svg.replaceChildren(gFloor, gOverlay, gRibbons, hit);
  }

  function drawChart() {
    if (local.viewMode === "iso") {
      drawIsoChart();
      return;
    }
    const svg = refs.svg;
    if (!svg) return;
    const W = 920;
    const H = 398;
    const pad = { l: 68, r: 108, t: 26, b: 48 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    const bounds = computeYBounds();
    const xOf = (n) => pad.l + ((n - 1) / Math.max(1, local.maxN - 1)) * plotW;
    const yOf = (steps) => {
      const clamped = Math.max(1, steps);
      if (local.scale === "log") {
        const lg = Math.log10(clamped);
        const t = (lg - bounds.logMin) / Math.max(0.5, bounds.logMax - bounds.logMin);
        return pad.t + plotH - Math.max(0, Math.min(1, t)) * plotH;
      }
      const t = clamped / bounds.maxVal;
      return pad.t + plotH - Math.max(0, Math.min(1, t)) * plotH;
    };

    const gGrid = svgEl("g", { class: "viz-grid" });
    if (local.scale === "log") {
      for (let exp = bounds.logMin; exp <= bounds.logMax; exp += 1) {
        const val = Math.pow(10, exp);
        const y = yOf(val);
        gGrid.append(
          svgEl("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, class: "viz-grid-line" }),
          svgEl("text", { x: pad.l - 10, y: y + 4, class: "viz-axis-label", "text-anchor": "end" }, [
            fmtCompact(val),
          ]),
        );
      }
    } else {
      const ticks = 5;
      for (let i = 0; i <= ticks; i += 1) {
        const val = (bounds.maxVal / ticks) * i;
        const y = pad.t + plotH - (i / ticks) * plotH;
        gGrid.append(
          svgEl("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, class: "viz-grid-line" }),
          svgEl("text", { x: pad.l - 10, y: y + 4, class: "viz-axis-label", "text-anchor": "end" }, [
            fmtCompact(val),
          ]),
        );
      }
    }

    // X-axis ticks
    const stepX = local.maxN > 20 ? 4 : local.maxN > 14 ? 2 : 1;
    for (let n = 1; n <= local.maxN; n += 1) {
      if (n === 1 || n === local.maxN || n % stepX === 0) {
        const x = xOf(n);
        gGrid.append(
          svgEl("line", { x1: x, y1: pad.t + plotH, x2: x, y2: pad.t + plotH + 5, class: "viz-axis-tick" }),
          svgEl("text", { x, y: H - 22, class: "viz-axis-label", "text-anchor": "middle" }, [String(n)]),
        );
      }
    }

    gGrid.append(
      svgEl("text", { x: pad.l + plotW / 2, y: H - 5, class: "viz-axis-title", "text-anchor": "middle" }, [
        "Input size (n)",
      ]),
      svgEl(
        "text",
        {
          x: 15,
          y: pad.t + plotH / 2,
          class: "viz-axis-title",
          "text-anchor": "middle",
          transform: `rotate(-90 15 ${pad.t + plotH / 2})`,
        },
        [local.scale === "log" ? "VM instructions (log₁₀)" : "VM instructions"],
      ),
    );

    // Fuel ceiling line if within view
    if (bounds.maxVal >= FUEL_CAP * 0.75) {
      const yFuel = yOf(FUEL_CAP);
      if (yFuel >= pad.t - 4 && yFuel <= pad.t + plotH) {
        gGrid.append(
          svgEl("line", {
            x1: pad.l,
            y1: yFuel,
            x2: W - pad.r,
            y2: yFuel,
            class: "viz-fuel-line",
          }),
          svgEl("text", { x: W - pad.r + 8, y: yFuel + 4, class: "viz-fuel-label" }, ["FUEL 2M"]),
        );
      }
    }

    // Progressive clipping X for sweep animation
    const sweepMaxN = 1 + local.sweepProgress * (local.maxN - 1);
    const sweepX = xOf(sweepMaxN);

    const gCurves = svgEl("g");
    const endLabels = [];

    for (const c of BIG_O_CURVES) {
      if (!local.activeIds.has(c.id)) continue;
      const pts = (local.data.get(c.id) || []).filter((p) => typeof p.steps === "number");
      if (pts.length === 0) continue;

      const visiblePts = [];
      for (const p of pts) {
        if (p.n <= sweepMaxN) {
          visiblePts.push({ x: xOf(p.n), y: yOf(p.steps), raw: p });
        } else {
          // Interpolate smooth leading tip between previous and current n
          const prev = visiblePts[visiblePts.length - 1];
          if (prev) {
            const frac = (sweepMaxN - prev.raw.n) / (p.n - prev.raw.n);
            const yNext = yOf(p.steps);
            visiblePts.push({
              x: sweepX,
              y: prev.y + (yNext - prev.y) * Math.max(0, Math.min(1, frac)),
              raw: null,
            });
          }
          break;
        }
      }

      if (visiblePts.length === 0) continue;
      const d = visiblePts
        .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
        .join(" ");

      const isSelected = c.id === local.selectedId;
      gCurves.append(
        svgEl("path", {
          d,
          fill: "none",
          stroke: c.color,
          "stroke-width": isSelected ? 2.6 : 1.9,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          opacity: isSelected ? 1 : 0.86,
        }),
      );

      // Fuel trap diamond marker
      for (const pt of visiblePts) {
        if (pt.raw && pt.raw.fuelTrapped) {
          gCurves.append(
            svgEl("path", {
              d: `M${pt.x},${pt.y - 6} L${pt.x + 6},${pt.y} L${pt.x},${pt.y + 6} L${pt.x - 6},${pt.y} Z`,
              fill: "#9e3434",
              stroke: "#ffffff",
              "stroke-width": 1.5,
            }),
          );
        }
      }

      const last = visiblePts[visiblePts.length - 1];
      if (local.sweepProgress < 1) {
        gCurves.append(
          svgEl("circle", {
            cx: last.x,
            cy: last.y,
            r: 4,
            fill: c.color,
            stroke: "#ffffff",
            "stroke-width": 1.5,
          }),
        );
      } else {
        endLabels.push({ id: c.id, label: c.label, color: c.color, y: last.y, x: last.x });
      }
    }

    // Resolve overlapping right-side curve labels cleanly
    endLabels.sort((a, b) => a.y - b.y);
    const minGap = 15;
    for (let i = 1; i < endLabels.length; i += 1) {
      if (endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i].y = endLabels[i - 1].y + minGap;
      }
    }
    for (const item of endLabels) {
      const clampedY = Math.min(pad.t + plotH, Math.max(pad.t + 8, item.y));
      gCurves.append(
        svgEl(
          "text",
          {
            x: W - pad.r + 10,
            y: clampedY + 4,
            fill: item.color,
            class: "viz-curve-tag",
          },
          [item.label],
        ),
      );
    }

    // Active sweep scanline OR interactive crosshair
    const gOverlay = svgEl("g");
    if (local.sweepProgress < 1) {
      gOverlay.append(
        svgEl("line", {
          x1: sweepX,
          y1: pad.t,
          x2: sweepX,
          y2: pad.t + plotH,
          class: "viz-scanline",
        }),
      );
    } else {
      const cx = xOf(local.scrubN);
      gOverlay.append(
        svgEl("line", {
          x1: cx,
          y1: pad.t,
          x2: cx,
          y2: pad.t + plotH,
          class: "viz-crosshair",
        }),
        svgEl("rect", {
          x: cx - 22,
          y: pad.t - 20,
          width: 44,
          height: 18,
          rx: 4,
          fill: "#17191e",
        }),
        svgEl(
          "text",
          {
            x: cx,
            y: pad.t - 7.5,
            fill: "#ffffff",
            class: "viz-crosshair-badge",
            "text-anchor": "middle",
          },
          [`n=${local.scrubN}`],
        ),
      );
      for (const c of BIG_O_CURVES) {
        if (!local.activeIds.has(c.id)) continue;
        const pts = local.data.get(c.id) || [];
        const pt = pts.find((p) => p.n === local.scrubN);
        if (!pt || typeof pt.steps !== "number") continue;
        const cy = yOf(pt.steps);
        gOverlay.append(
          svgEl("circle", {
            cx,
            cy,
            r: c.id === local.selectedId ? 5.5 : 4.2,
            fill: "#ffffff",
            stroke: c.color,
            "stroke-width": 2.4,
          }),
        );
      }
    }

    // Transparent pointer hit surface
    const hit = svgEl("rect", {
      x: pad.l,
      y: pad.t,
      width: plotW,
      height: plotH,
      fill: "transparent",
      class: "viz-hit",
    });

    const scrubFromClientX = (clientX) => {
      if (local.sweepProgress < 1) return;
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const ratio = (svgX - pad.l) / plotW;
      const n = Math.max(1, Math.min(local.maxN, Math.round(1 + ratio * (local.maxN - 1))));
      if (n !== local.scrubN) {
        local.scrubN = n;
        drawChart();
        renderReadout();
      }
    };

    hit.addEventListener("pointermove", (e) => scrubFromClientX(e.clientX));
    hit.addEventListener("pointerdown", (e) => scrubFromClientX(e.clientX));

    svg.replaceChildren(gGrid, gCurves, gOverlay, hit);
  }

  function renderReadout() {
    if (!refs.cards) return;
    const inspectN =
      local.sweepProgress < 1
        ? Math.max(1, Math.round(1 + local.sweepProgress * (local.maxN - 1)))
        : local.scrubN;
    const basePts = local.data.get("o1") || [];
    const baseStep = basePts.find((p) => p.n === inspectN)?.steps || 14;

    refs.cards.replaceChildren(
      ...BIG_O_CURVES.map((c) => {
        const active = local.activeIds.has(c.id);
        const selected = local.selectedId === c.id;
        const pts = local.data.get(c.id) || [];
        const pt = pts.find((p) => p.n === inspectN);
        const steps = pt && typeof pt.steps === "number" ? pt.steps : null;
        const ratio = steps && baseStep ? steps / baseStep : null;
        const trap = pt && pt.fuelTrapped;

        const card = htmlEl(
          "button",
          {
            type: "button",
            class: `viz-curve-card${active ? " is-on" : ""}${selected ? " is-selected" : ""}`,
            "aria-pressed": String(active),
            onClick: (e) => {
              if (e.altKey || e.shiftKey) {
                local.selectedId = c.id;
                syncDrawer();
                drawChart();
                renderReadout();
                return;
              }
              if (local.activeIds.has(c.id) && local.activeIds.size > 1) {
                local.activeIds.delete(c.id);
              } else {
                local.activeIds.add(c.id);
                local.selectedId = c.id;
              }
              syncDrawer();
              drawChart();
              renderReadout();
            },
          },
          [
            htmlEl("span", { class: "viz-curve-head" }, [
              htmlEl("span", { class: "viz-swatch", style: `background:${c.color}` }),
              htmlEl("span", { class: "viz-curve-big", text: c.label }),
              htmlEl("span", {
                class: "viz-curve-ratio",
                text: trap ? "TRAP" : ratio && ratio >= 1.5 ? `${fmtCompact(ratio)}x` : "1x",
              }),
            ]),
            htmlEl("span", { class: "viz-curve-name", text: c.name }),
            htmlEl("span", {
              class: `viz-curve-steps${trap ? " is-trap" : ""}`,
              text: steps !== null ? `${fmtInt(steps)} ops` : "...",
            }),
          ],
        );
        return card;
      }),
    );
  }

  function syncDrawer() {
    if (!refs.codeEditor) return;
    const curve = BIG_O_CURVES.find((c) => c.id === local.selectedId) || BIG_O_CURVES[0];
    refs.codeEditor.value = local.sources[curve.id];
    if (refs.codeLabel) {
      refs.codeLabel.textContent = `${curve.label} · ${curve.name} (n = 1..${local.maxN})`;
    }
    if (refs.drawerTabs) {
      for (const btn of refs.drawerTabs.children) {
        btn.classList.toggle("is-active", btn.dataset.curve === curve.id);
      }
    }
  }

  function mount(root) {
    const scaleLog = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.scale === "log" ? " is-active" : ""}`,
      text: "Log₁₀",
      onClick: () => {
        local.scale = "log";
        scaleLog.classList.add("is-active");
        scaleLin.classList.remove("is-active");
        drawChart();
      },
    });
    const scaleLin = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.scale === "linear" ? " is-active" : ""}`,
      text: "Linear",
      onClick: () => {
        local.scale = "linear";
        scaleLin.classList.add("is-active");
        scaleLog.classList.remove("is-active");
        drawChart();
      },
    });

    const rangeButtons = [16, 20, 25].map((maxVal) => {
      const btn = htmlEl("button", {
        type: "button",
        class: `viz-seg-btn${local.maxN === maxVal ? " is-active" : ""}`,
        text: maxVal === 25 ? "n <= 25 (fuel)" : `n <= ${maxVal}`,
        onClick: () => {
          local.maxN = maxVal;
          for (const b of rangeButtons) b.classList.toggle("is-active", b === btn);
          runFullSweep(true);
        },
      });
      return btn;
    });

    const status = htmlEl("p", { class: "viz-meta-line", text: "Measuring in muninn.wasm..." });
    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 920 398",
      role: "img",
      "aria-label": "Measured Muninn VM instructions plotted against input size n",
    });
    const cards = htmlEl("div", { class: "viz-curve-grid" });

    const codeLabel = htmlEl("span", { class: "viz-drawer-label" });
    const codeEditor = htmlEl("textarea", {
      class: "viz-code-area",
      rows: "9",
      spellcheck: "false",
      "aria-label": "Muninn complexity program",
    });
    const codeError = htmlEl("p", { class: "viz-code-error", hidden: true });
    const drawerTabs = htmlEl(
      "div",
      { class: "viz-drawer-tabs" },
      BIG_O_CURVES.map((c) =>
        htmlEl("button", {
          type: "button",
          class: "viz-chip-sm",
          "data-curve": c.id,
          text: c.label,
          onClick: () => {
            local.selectedId = c.id;
            syncDrawer();
            drawChart();
            renderReadout();
          },
        }),
      ),
    );

    const drawerBody = htmlEl("div", { class: "viz-drawer-body", hidden: !local.drawerOpen }, [
      htmlEl("div", { class: "viz-drawer-head" }, [
        drawerTabs,
        htmlEl("div", { class: "viz-btn-row" }, [
          htmlEl("button", {
            type: "button",
            class: "viz-btn primary",
            text: "Measure edit",
            onClick: () => {
              local.sources[local.selectedId] = codeEditor.value;
              measureSingleEdited(local.selectedId);
            },
          }),
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Reset",
            onClick: () => {
              const orig = BIG_O_CURVES.find((c) => c.id === local.selectedId);
              if (!orig) return;
              local.sources[local.selectedId] = orig.body;
              codeEditor.value = orig.body;
              measureSingleEdited(local.selectedId);
            },
          }),
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Open in Playground ↗",
            onClick: () => {
              const src = `${local.sources[local.selectedId]}\nprint(solve(${local.scrubN}));\nsolve(${local.scrubN});\n`;
              ctx.openInPlayground(src, `${local.selectedId}.mun`);
            },
          }),
        ]),
      ]),
      codeLabel,
      codeEditor,
      codeError,
    ]);

    const toggleDrawerBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: local.drawerOpen ? "Hide source" : "Edit Muninn",
      onClick: () => {
        local.drawerOpen = !local.drawerOpen;
        drawerBody.hidden = !local.drawerOpen;
        toggleDrawerBtn.textContent = local.drawerOpen ? "Hide source" : "Edit Muninn";
      },
    });

    const viewIso = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.viewMode === "iso" ? " is-active" : ""}`,
      text: "3D Iso",
      onClick: () => {
        local.viewMode = "iso";
        viewIso.classList.add("is-active");
        view2d.classList.remove("is-active");
        drawChart();
      },
    });
    const view2d = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.viewMode === "2d" ? " is-active" : ""}`,
      text: "2D Plot",
      onClick: () => {
        local.viewMode = "2d";
        view2d.classList.add("is-active");
        viewIso.classList.remove("is-active");
        drawChart();
      },
    });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "View" }),
        htmlEl("div", { class: "viz-seg" }, [viewIso, view2d]),
      ]),
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "Y-Axis" }),
        htmlEl("div", { class: "viz-seg" }, [scaleLog, scaleLin]),
      ]),
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "Sweep" }),
        htmlEl("div", { class: "viz-seg" }, rangeButtons),
      ]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Replay",
          onClick: () => startSweepAnim(),
        }),
        toggleDrawerBtn,
      ]),
    ]);

    refs = { svg, cards, status, codeEditor, codeLabel, codeError, drawerTabs };
    syncDrawer();

    const frame = htmlEl("div", { class: "viz-card" }, [
      toolbar,
      htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
      status,
      cards,
      drawerBody,
    ]);

    root.replaceChildren(frame);
    runFullSweep(true);
  }

  return {
    title: "Big O Complexity",
    subtitle: "Measured VM instructions executed on muninn.wasm across sweeping input sizes.",
    mount,
    unmount() {
      local.sweepToken += 1;
      stopAnim();
    },
  };
}

/* ========================================================================== */
/* Plate 02: Live Recursion Call Tree & Redundant Work                        */
/* ========================================================================== */

const RECURSION_PRESETS = [
  {
    id: "fib6",
    label: "fib(6)",
    note: "25 calls, 7 unique subproblems",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(6);`,
  },
  {
    id: "fib5",
    label: "fib(5)",
    note: "15 calls, easier to step",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(5);`,
  },
  {
    id: "fib7",
    label: "fib(7)",
    note: "41 calls, exponential fan-out",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(7);`,
  },
  {
    id: "trib5",
    label: "trib(5)",
    note: "3-way branching tree",
    source: `fn trib(n: Int) -> Int {\n    if (n < 2) {\n        return 0;\n    }\n    if (n == 2) {\n        return 1;\n    }\n    return trib(n - 1) + trib(n - 2) + trib(n - 3);\n}\n\ntrib(5);`,
  },
  {
    id: "pow",
    label: "pow(2, 13)",
    note: "O(log n) chain, zero repeats",
    source: `fn fast_pow(base: Int, exp: Int) -> Int {\n    if (exp == 0) {\n        return 1;\n    }\n    let half: Int = fast_pow(base, exp / 2);\n    let rem: Int = exp - (exp / 2) * 2;\n    if (rem == 0) {\n        return half * half;\n    }\n    return half * half * base;\n}\n\nfast_pow(2, 13);`,
  },
];

function extractCallTree(traceResult) {
  const functions = (traceResult.init && traceResult.init.functions) || [];
  const arityById = new Map(functions.map((f) => [f.id, f.arity || 0]));
  const snapshots = traceResult.snapshots || [];

  const nodes = [];
  const events = [];
  const openStack = []; // node ids
  const seenCounts = new Map();
  let peakDepth = 0;

  function parseArg(slotText) {
    const idx = slotText.indexOf(": ");
    return idx >= 0 ? slotText.slice(idx + 2) : slotText;
  }

  for (let i = 0; i < snapshots.length; i += 1) {
    const snap = snapshots[i];
    const prev = i > 0 ? snapshots[i - 1] : null;
    const userFrames = (snap.frames || []).filter((f) => f.function !== "<entry>");

    // Handle frame pops (returns)
    while (openStack.length > userFrames.length) {
      const poppedId = openStack.pop();
      const node = nodes[poppedId];
      const prevOps = (prev && prev.operands) || [];
      const currOps = snap.operands || [];
      const retVal =
        (prevOps.length > 0 ? prevOps[prevOps.length - 1] : null) ??
        (currOps.length > 0 ? currOps[currOps.length - 1] : null) ??
        snap.value ??
        "";
      node.exitEvent = events.length;
      node.exitSteps = snap.steps;
      node.returnValue = String(retVal);
      events.push({
        kind: "return",
        nodeId: poppedId,
        parentId: node.parentId,
        returnValue: node.returnValue,
        steps: snap.steps,
        stack: [...openStack],
        op: prev && prev.next ? `${prev.next.name}` : "return",
      });
    }

    // Handle frame pushes (calls)
    while (openStack.length < userFrames.length) {
      const frame = userFrames[openStack.length];
      const arity = arityById.get(frame.id) ?? 1;
      const args = (frame.locals || []).slice(0, arity).map(parseArg);
      const callKey = `${frame.function}(${args.join(", ")})`;
      const occurrence = (seenCounts.get(callKey) || 0) + 1;
      seenCounts.set(callKey, occurrence);

      const id = nodes.length;
      const parentId = openStack.length > 0 ? openStack[openStack.length - 1] : null;
      const node = {
        id,
        parentId,
        children: [],
        fnName: frame.function,
        args,
        callKey,
        occurrence,
        depth: openStack.length,
        enterEvent: events.length,
        exitEvent: Infinity,
        enterSteps: snap.steps,
        exitSteps: snap.steps,
        returnValue: null,
      };
      nodes.push(node);
      if (parentId !== null) nodes[parentId].children.push(id);
      openStack.push(id);
      if (openStack.length > peakDepth) peakDepth = openStack.length;

      events.push({
        kind: "call",
        nodeId: id,
        parentId,
        steps: snap.steps,
        stack: [...openStack],
        op: prev && prev.next ? `${prev.next.name} ${prev.next.operand || ""}`.trim() : "call",
      });
    }
  }

  const finalSnap = snapshots[snapshots.length - 1];
  const uniqueCount = seenCounts.size;
  const redundantCount = Math.max(0, nodes.length - uniqueCount);

  return {
    nodes,
    events,
    peakDepth,
    uniqueCount,
    redundantCount,
    totalSteps: finalSnap ? finalSnap.steps : 0,
    finalValue: finalSnap ? finalSnap.value : null,
  };
}

function layoutCallTree(nodes, width, height) {
  if (nodes.length === 0) return new Map();
  const roots = nodes.filter((n) => n.parentId === null);
  let leafX = 0;
  let maxDepth = 0;
  const rawPos = new Map();

  function walk(id) {
    const node = nodes[id];
    if (node.depth > maxDepth) maxDepth = node.depth;
    if (node.children.length === 0) {
      rawPos.set(id, { x: leafX, y: node.depth });
      leafX += 1;
      return;
    }
    for (const cid of node.children) walk(cid);
    const first = rawPos.get(node.children[0]).x;
    const last = rawPos.get(node.children[node.children.length - 1]).x;
    rawPos.set(id, { x: (first + last) / 2, y: node.depth });
  }

  for (const r of roots) walk(r.id);

  const padX = 58;
  const padY = 44;
  const spanX = Math.max(1, leafX - 1);
  const spanY = Math.max(1, maxDepth);
  const coords = new Map();

  for (const [id, p] of rawPos) {
    const nx = leafX <= 1 ? width / 2 : padX + (p.x / spanX) * (width - padX * 2);
    const ny = maxDepth === 0 ? height / 2 : padY + (p.y / spanY) * (height - padY * 2);
    coords.set(id, { x: nx, y: ny });
  }
  return coords;
}

function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function createRecursionPlate(ctx) {
  const local = {
    presetId: "fib6",
    tree: null,
    coords: new Map(),
    cursor: 0,
    playing: true,
    speed: 1,
    highlightRepeats: true,
    timerId: null,
    pulseRaf: null,
    loadToken: 0,
  };

  let refs = {};

  function stopTimers() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    if (local.pulseRaf) {
      cancelAnimationFrame(local.pulseRaf);
      local.pulseRaf = null;
    }
  }

  function scheduleNext() {
    if (local.timerId) clearTimeout(local.timerId);
    if (!local.playing || !local.tree) return;
    if (local.cursor >= local.tree.events.length - 1) {
      local.playing = false;
      syncControls();
      return;
    }
    const baseMs = Math.round(740 / local.speed);
    local.timerId = setTimeout(() => {
      local.cursor += 1;
      renderStep(true);
      scheduleNext();
    }, baseMs);
  }

  function syncControls() {
    if (!refs.playBtn || !local.tree) return;
    const atEnd = local.cursor >= local.tree.events.length - 1;
    refs.playBtn.textContent = local.playing ? "Pause" : atEnd ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(Math.max(0, local.tree.events.length - 1));
      refs.scrubber.value = String(local.cursor);
    }
  }

  function animateEdgePulse(from, to, color, label) {
    if (prefersReducedMotion() || !refs.pulseLayer) return;
    if (local.pulseRaf) cancelAnimationFrame(local.pulseRaf);
    const midY = (from.y + to.y) / 2;
    const p1 = { x: from.x, y: midY };
    const p2 = { x: to.x, y: midY };

    const group = svgEl("g");
    const dot = svgEl("circle", { r: 5, fill: color, stroke: "#ffffff", "stroke-width": 1.6 });
    group.append(dot);
    if (label) {
      const tagBg = svgEl("rect", {
        x: -16,
        y: -22,
        width: 32,
        height: 16,
        rx: 4,
        fill: color,
      });
      const tagText = svgEl(
        "text",
        { x: 0, y: -11, fill: "#ffffff", "text-anchor": "middle", class: "viz-pulse-label" },
        [label],
      );
      group.append(tagBg, tagText);
    }
    refs.pulseLayer.replaceChildren(group);

    const dur = Math.min(580, Math.round(540 / local.speed));
    const t0 = performance.now();
    const tick = (now) => {
      const raw = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - raw, 3);
      const pt = evalCubicBezier(from, p1, p2, to, eased);
      group.setAttribute("transform", `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
      group.setAttribute("opacity", raw > 0.85 ? String((1 - raw) / 0.15) : "1");
      if (raw < 1) {
        local.pulseRaf = requestAnimationFrame(tick);
      } else {
        refs.pulseLayer.replaceChildren();
        local.pulseRaf = null;
      }
    };
    local.pulseRaf = requestAnimationFrame(tick);
  }

  function renderStep(animatePulse = false) {
    if (!local.tree || !refs.svg) return;
    const { nodes, events } = local.tree;
    const ev = events[local.cursor] || events[0];
    const activeNodeId = ev ? ev.nodeId : null;
    const dense = nodes.length > 26;
    const nodeR = dense ? 14 : 18;

    const gStrata = svgEl("g");
    const gEdges = svgEl("g");
    const gNodes = svgEl("g");
    const pulseLayer = svgEl("g");
    refs.pulseLayer = pulseLayer;

    // Subtle isometric elevation strata for each call-stack depth
    const depthYs = new Map();
    for (const node of nodes) {
      const p = local.coords.get(node.id);
      if (p && !depthYs.has(node.depth)) depthYs.set(node.depth, p.y);
    }
    for (const [depth, dy] of [...depthYs.entries()].sort((a, b) => a[0] - b[0])) {
      const isCurDepth = ev && ev.stack.length - 1 === depth;
      gStrata.append(
        svgEl("polygon", {
          points: `46,${dy - 4} 776,${dy - 4} 758,${dy + 12} 28,${dy + 12}`,
          fill: isCurDepth ? "rgba(53, 86, 130, 0.055)" : "rgba(23, 25, 30, 0.018)",
          stroke: isCurDepth ? "rgba(53, 86, 130, 0.24)" : "#eceef2",
          "stroke-width": isCurDepth ? 1 : 0.8,
        }),
        svgEl(
          "text",
          {
            x: 16,
            y: dy + 4,
            class: "viz-axis-label",
            fill: isCurDepth ? "#355682" : "#98a0ac",
          },
          [`D${depth + 1}`],
        ),
      );
    }

    // Edges
    for (const node of nodes) {
      if (node.parentId === null) continue;
      const entered = node.enterEvent <= local.cursor;
      const pPos = local.coords.get(node.parentId);
      const cPos = local.coords.get(node.id);
      if (!pPos || !cPos) continue;
      const midY = (pPos.y + cPos.y) / 2;
      const d = `M${pPos.x.toFixed(1)},${pPos.y.toFixed(1)} C${pPos.x.toFixed(1)},${midY.toFixed(1)} ${cPos.x.toFixed(1)},${midY.toFixed(1)} ${cPos.x.toFixed(1)},${cPos.y.toFixed(1)}`;
      const onActiveEdge =
        ev && ((ev.kind === "call" && ev.nodeId === node.id) || (ev.kind === "return" && ev.nodeId === node.id));
      const returned = node.exitEvent <= local.cursor;
      const isRepeat = local.highlightRepeats && node.occurrence > 1;
      gEdges.append(
        svgEl("path", {
          d,
          fill: "none",
          stroke: !entered
            ? "#eceef2"
            : onActiveEdge
              ? ev.kind === "return"
                ? "#1d6468"
                : "#355682"
              : isRepeat
                ? "#e4bcbc"
                : returned
                  ? "#b8c9dc"
                  : "#96aec9",
          "stroke-width": onActiveEdge ? 2.4 : entered ? 1.5 : 1,
          "stroke-dasharray": entered ? null : "3 3",
        }),
      );
    }

    // Nodes
    for (const node of nodes) {
      const pos = local.coords.get(node.id);
      if (!pos) continue;
      const entered = node.enterEvent <= local.cursor;
      const returned = node.exitEvent <= local.cursor;
      const isActive = node.id === activeNodeId;
      const onStack = ev && ev.stack.includes(node.id);
      const isRepeat = local.highlightRepeats && node.occurrence > 1;

      const g = svgEl("g", {
        transform: `translate(${pos.x.toFixed(1)},${pos.y.toFixed(1)})`,
        class: `viz-tree-node${entered ? " is-live" : " is-pending"}${isActive ? " is-active" : ""}`,
      });

      if (isActive) {
        g.append(
          svgEl("circle", {
            r: nodeR + 6,
            fill: ev.kind === "return" ? "rgba(29, 100, 104, 0.14)" : "rgba(53, 86, 130, 0.14)",
            class: "viz-node-halo",
          }),
        );
      }

      let fill = "#ffffff";
      let stroke = "#d6dae2";
      let textFill = "#9aa2b0";

      if (entered) {
        if (isActive) {
          fill = ev.kind === "return" ? "#e9f5f5" : "#eef3f9";
          stroke = ev.kind === "return" ? "#1d6468" : "#355682";
          textFill = "#17191e";
        } else if (isRepeat) {
          fill = "#fdf2f2";
          stroke = returned ? "#c46868" : "#9e3434";
          textFill = "#7f2727";
        } else if (onStack) {
          fill = "#eef3f9";
          stroke = "#355682";
          textFill = "#17191e";
        } else if (returned) {
          fill = "#f5faf9";
          stroke = "#8cb8b6";
          textFill = "#1d4a4c";
        }
      }

      // Subtle 3D coin underside thickness + soft drop shadow
      g.append(
        svgEl("ellipse", {
          cx: 0,
          cy: nodeR * 0.22 + 4.5,
          rx: nodeR * 0.96,
          ry: nodeR * 0.88,
          fill: entered ? (isRepeat ? "#e8c4c4" : isActive ? "#bfd0e5" : "#dce1e8") : "#f0f2f5",
          stroke: entered ? stroke : "#e2e5eb",
          "stroke-width": 0.9,
        }),
        svgEl("circle", {
          r: nodeR,
          fill,
          stroke,
          "stroke-width": isActive ? 2.2 : 1.4,
        }),
      );

      const shortArg = node.args.join(",");
      g.append(
        svgEl(
          "text",
          {
            y: returned && !dense ? -1 : 4,
            "text-anchor": "middle",
            fill: textFill,
            class: dense ? "viz-node-arg-sm" : "viz-node-arg",
          },
          [shortArg],
        ),
      );

      if (returned && node.returnValue !== null && !dense) {
        g.append(
          svgEl(
            "text",
            {
              y: 11,
              "text-anchor": "middle",
              fill: isRepeat ? "#9e3434" : "#1d6468",
              class: "viz-node-ret",
            },
            [`=${node.returnValue}`],
          ),
        );
      }

      if (entered && isRepeat && !dense) {
        g.append(
          svgEl(
            "text",
            {
              x: nodeR - 2,
              y: -nodeR + 5,
              fill: "#9e3434",
              class: "viz-repeat-tag",
            },
            [`x${node.occurrence}`],
          ),
        );
      }

      gNodes.append(g);
    }

    refs.svg.replaceChildren(gStrata, gEdges, gNodes, pulseLayer);

    // Animate edge particle for live call/return transition
    if (animatePulse && ev && ev.parentId !== null) {
      const pPos = local.coords.get(ev.parentId);
      const cPos = local.coords.get(ev.nodeId);
      if (pPos && cPos) {
        if (ev.kind === "call") {
          animateEdgePulse(pPos, cPos, "#355682", null);
        } else {
          animateEdgePulse(cPos, pPos, "#1d6468", ev.returnValue);
        }
      }
    }

    // Update live call stack rail & telemetry
    const seenSoFar = new Set();
    let callsSoFar = 0;
    let repeatsSoFar = 0;
    for (const node of nodes) {
      if (node.enterEvent <= local.cursor) {
        callsSoFar += 1;
        if (seenSoFar.has(node.callKey)) repeatsSoFar += 1;
        seenSoFar.add(node.callKey);
      }
    }

    if (refs.stats) {
      const repeatPct = callsSoFar > 0 ? Math.round((repeatsSoFar / callsSoFar) * 100) : 0;
      refs.stats.replaceChildren(
        statPill("Calls", `${callsSoFar} / ${nodes.length}`),
        statPill("Redundant", `${repeatsSoFar} (${repeatPct}%)`, repeatsSoFar > 0 ? "warn" : ""),
        statPill("Stack depth", `${ev ? ev.stack.length : 0} / ${local.tree.peakDepth}`),
        statPill("VM steps", fmtInt(ev ? ev.steps : 0)),
      );
    }

    if (refs.stackList && ev) {
      const activeFrames = ev.stack.map((id) => nodes[id]);
      if (activeFrames.length === 0) {
        refs.stackList.replaceChildren(
          htmlEl("li", {
            class: "viz-stack-empty",
            text: `Returned ${local.tree.finalValue ?? ""}`,
          }),
        );
      } else {
        refs.stackList.replaceChildren(
          ...activeFrames
            .slice()
            .reverse()
            .map((node, idx) =>
              htmlEl(
                "li",
                {
                  class: `viz-stack-frame${idx === 0 ? " is-top" : ""}${local.highlightRepeats && node.occurrence > 1 ? " is-repeat" : ""}`,
                },
                [
                  htmlEl("span", { class: "viz-frame-call", text: node.callKey }),
                  htmlEl("span", {
                    class: "viz-frame-meta",
                    text: node.occurrence > 1 ? `repeat #${node.occurrence}` : `depth ${node.depth + 1}`,
                  }),
                ],
              ),
            ),
        );
      }
    }

    if (refs.eventCaption && ev) {
      const node = nodes[ev.nodeId];
      refs.eventCaption.textContent =
        ev.kind === "call"
          ? `call ${node.callKey}${node.occurrence > 1 ? ` (duplicate #${node.occurrence})` : ""}`
          : `return ${node.returnValue} from ${node.callKey}`;
    }

    syncControls();
  }

  async function loadPreset(presetId) {
    const preset = RECURSION_PRESETS.find((p) => p.id === presetId) || RECURSION_PRESETS[0];
    local.presetId = preset.id;
    const token = ++local.loadToken;
    stopTimers();

    if (refs.presetBar) {
      for (const b of refs.presetBar.children) {
        b.classList.toggle("is-active", b.dataset.preset === preset.id);
      }
    }
    if (refs.eventCaption) refs.eventCaption.textContent = `Tracing ${preset.label} in muninn.wasm...`;

    const res = await ctx.worker.trace(preset.source, 3600);
    if (token !== local.loadToken) return;
    local.tree = extractCallTree(res);
    local.coords = layoutCallTree(local.tree.nodes, 800, 380);
    local.cursor = 0;
    local.playing = !prefersReducedMotion();
    renderStep(false);
    if (local.playing) scheduleNext();
  }

  function mount(root) {
    const presetBar = htmlEl(
      "div",
      { class: "viz-seg" },
      RECURSION_PRESETS.map((p) =>
        htmlEl("button", {
          type: "button",
          class: `viz-seg-btn${p.id === local.presetId ? " is-active" : ""}`,
          "data-preset": p.id,
          text: p.label,
          onClick: () => loadPreset(p.id),
        }),
      ),
    );

    const playBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn primary",
      text: "Pause",
      onClick: () => {
        if (!local.tree) return;
        if (local.playing) {
          local.playing = false;
          stopTimers();
          syncControls();
        } else {
          if (local.cursor >= local.tree.events.length - 1) local.cursor = 0;
          local.playing = true;
          renderStep(false);
          scheduleNext();
          syncControls();
        }
      },
    });

    const stepBack = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Prev",
      onClick: () => {
        if (!local.tree) return;
        local.playing = false;
        stopTimers();
        local.cursor = Math.max(0, local.cursor - 1);
        renderStep(false);
      },
    });

    const stepFwd = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Step",
      onClick: () => {
        if (!local.tree) return;
        local.playing = false;
        stopTimers();
        local.cursor = Math.min(local.tree.events.length - 1, local.cursor + 1);
        renderStep(true);
      },
    });

    const speeds = [0.5, 1, 2];
    const speedBtns = speeds.map((sp) => {
      const btn = htmlEl("button", {
        type: "button",
        class: `viz-seg-btn${local.speed === sp ? " is-active" : ""}`,
        text: `${sp}x`,
        onClick: () => {
          local.speed = sp;
          for (const b of speedBtns) b.classList.toggle("is-active", b === btn);
        },
      });
      return btn;
    });

    const repeatToggle = htmlEl("label", { class: "viz-check" }, [
      htmlEl("input", {
        type: "checkbox",
        checked: local.highlightRepeats,
        onChange: (e) => {
          local.highlightRepeats = e.target.checked;
          renderStep(false);
        },
      }),
      "Highlight duplicates",
    ]);

    const scrubber = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "0",
      max: "1",
      value: "0",
      "aria-label": "Call trace timeline",
      onInput: (e) => {
        local.playing = false;
        stopTimers();
        local.cursor = Number(e.target.value);
        renderStep(false);
      },
    });

    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 800 380",
      role: "img",
      "aria-label": "Animated recursion call tree generated from Muninn VM stack frames",
    });

    const stats = htmlEl("div", { class: "viz-stat-strip" });
    const stackList = htmlEl("ol", { class: "viz-stack-list" });
    const eventCaption = htmlEl("p", { class: "viz-event-caption", text: "Loading trace..." });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [presetBar]),
      htmlEl("div", { class: "viz-toolbar-group" }, [
        repeatToggle,
        htmlEl("div", { class: "viz-seg" }, speedBtns),
      ]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Open in Playground ↗",
          onClick: () => {
            const preset = RECURSION_PRESETS.find((p) => p.id === local.presetId) || RECURSION_PRESETS[0];
            ctx.openInPlayground(preset.source, `${preset.id}.mun`);
          },
        }),
      ]),
    ]);

    const transport = htmlEl("div", { class: "viz-transport-bar" }, [
      htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBack, stepFwd]),
      scrubber,
      eventCaption,
    ]);

    const layout = htmlEl("div", { class: "viz-split-stage" }, [
      htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
      htmlEl("aside", { class: "viz-side-rail" }, [
        htmlEl("h3", { class: "viz-rail-title", text: "Live VM Call Stack" }),
        stackList,
      ]),
    ]);

    refs = { svg, playBtn, scrubber, stats, stackList, eventCaption, presetBar };
    root.replaceChildren(htmlEl("div", { class: "viz-card" }, [toolbar, stats, layout, transport]));
    loadPreset(local.presetId);
  }

  return {
    title: "Recursion & Call Stack",
    subtitle: "Call tree, duplicate subproblems, and stack frames built directly from Muninn VM stepping.",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimers();
    },
  };
}

function statPill(label, value, tone = "") {
  return htmlEl("div", { class: `viz-stat-pill${tone ? ` tone-${tone}` : ""}` }, [
    htmlEl("span", { class: "viz-stat-k", text: label }),
    htmlEl("span", { class: "viz-stat-v", text: value }),
  ]);
}

/* ========================================================================== */
/* Plate 03: Euclid's GCD Geometric Tiling                                    */
/* ========================================================================== */

const EUCLID_PRESETS = [
  { id: "classic", a: 1071, b: 462, label: "1071, 462", note: "3 divisions" },
  { id: "fib89", a: 89, b: 55, label: "89, 55 (Fib worst case)", note: "9 divisions, O(log n) ceiling" },
  { id: "fib144", a: 144, b: 89, label: "144, 89 (Golden spiral)", note: "10 divisions" },
  { id: "muninn", a: 84, b: 30, label: "84, 30 (euclid.mun)", note: "3 divisions" },
];

function makeEuclidSource(a, b) {
  return `fn gcd(a: Int, b: Int) -> Int {\n    let mut x: Int = a;\n    let mut y: Int = b;\n    while (y != 0) {\n        let quotient: Int = x / y;\n        let remainder: Int = x - quotient * y;\n        print(x);\n        print(y);\n        print(quotient);\n        print(remainder);\n        x = y;\n        y = remainder;\n    }\n    return x;\n}\n\ngcd(${a}, ${b});\n`;
}

function buildEuclidGeometry(a, b, phases, viewW, viewH) {
  const pad = 28;
  const maxW = viewW - pad * 2;
  const maxH = viewH - pad * 2;
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  const scale = Math.min(maxW / big, maxH / small);
  const rectW = big * scale;
  const rectH = small * scale;
  const originX = (viewW - rectW) / 2;
  const originY = (viewH - rectH) / 2;

  let rx = originX;
  let ry = originY;
  let rw = rectW;
  let rh = rectH;

  const squares = [];
  const phaseRects = [];

  for (let pIdx = 0; pIdx < phases.length; pIdx += 1) {
    const phase = phases[pIdx];
    const side = phase.y * scale;
    const horizontal = rw >= rh;
    phaseRects.push({ x: rx, y: ry, w: rw, h: rh, phaseIndex: pIdx });

    const capIndividual = phase.q <= 24;
    if (capIndividual) {
      for (let k = 0; k < phase.q; k += 1) {
        squares.push({
          phaseIndex: pIdx,
          indexInPhase: k,
          sideVal: phase.y,
          count: 1,
          x: rx,
          y: ry,
          w: side,
          h: side,
          size: side,
          isFinal: phase.r === 0,
        });
        if (horizontal) {
          rx += side;
          rw -= side;
        } else {
          ry += side;
          rh -= side;
        }
      }
    } else {
      const span = side * phase.q;
      squares.push({
        phaseIndex: pIdx,
        indexInPhase: 0,
        sideVal: phase.y,
        count: phase.q,
        x: rx,
        y: ry,
        w: horizontal ? span : side,
        h: horizontal ? side : span,
        size: side,
        isFinal: phase.r === 0,
      });
      if (horizontal) {
        rx += span;
        rw -= span;
      } else {
        ry += span;
        rh -= span;
      }
    }
  }

  return {
    outer: { x: originX, y: originY, w: rectW, h: rectH },
    squares,
    phaseRects,
  };
}

function createEuclidPlate(ctx) {
  const local = {
    a: 1071,
    b: 462,
    viewMode: "iso", // "iso" | "2d"
    phases: [],
    totalSteps: 0,
    gcd: 0,
    geom: null,
    shownSquares: 0,
    playing: true,
    timerId: null,
    loadToken: 0,
  };

  let refs = {};

  function stopTimer() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
  }

  function scheduleNext() {
    stopTimer();
    if (!local.playing || !local.geom) return;
    if (local.shownSquares >= local.geom.squares.length) {
      local.playing = false;
      syncControls();
      return;
    }
    local.timerId = setTimeout(() => {
      local.shownSquares += 1;
      renderTiling();
      scheduleNext();
    }, 600);
  }

  function syncControls() {
    if (!refs.playBtn || !local.geom) return;
    const done = local.shownSquares >= local.geom.squares.length;
    refs.playBtn.textContent = local.playing ? "Pause" : done ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(local.geom.squares.length);
      refs.scrubber.value = String(local.shownSquares);
    }
  }

  function activePhaseIndex() {
    if (!local.geom || local.geom.squares.length === 0) return 0;
    if (local.shownSquares === 0) return 0;
    const idx = Math.min(local.shownSquares - 1, local.geom.squares.length - 1);
    return local.geom.squares[idx].phaseIndex;
  }

  function renderTiling() {
    if (!local.geom || !refs.svg) return;
    const { outer, squares, phaseRects } = local.geom;
    const activePhase = activePhaseIndex();
    const isComplete = local.shownSquares >= squares.length;

    const palette = [
      { fill: "#eef3f9", left: "#dfe9f5", right: "#c7d8ec", stroke: "#355682", text: "#254063" },
      { fill: "#f6f6f4", left: "#ecece8", right: "#dcdcd6", stroke: "#666e7b", text: "#363c46" },
      { fill: "#ebf6f6", left: "#d7ecec", right: "#bcdada", stroke: "#1d6468", text: "#154b4e" },
      { fill: "#fbf4e6", left: "#f4e6cc", right: "#e6d0a8", stroke: "#9a6714", text: "#6e490d" },
    ];

    const g = svgEl("g");

    if (local.viewMode === "iso") {
      // Project outer rectangle (outer.w x outer.h) onto a centered orthographic isometric tray.
      const maxLog = Math.max(1, Math.log2(Math.max(local.a, local.b) + 1));
      const isoW = 410;
      const isoH = Math.max(175, Math.min(290, isoW * (outer.h / Math.max(1, outer.w))));
      const cx = 440;
      const cy = 205;
      const cos30 = 0.866;
      const sin30 = 0.45;
      const normX = (px) => ((px - outer.x) / Math.max(1, outer.w) - 0.5) * isoW;
      const normY = (py) => ((py - outer.y) / Math.max(1, outer.h) - 0.5) * isoH;
      const proj = (px, py, z = 0) => {
        const u = normX(px);
        const v = normY(py);
        return {
          x: cx + (u - v) * cos30,
          y: cy + (u + v) * sin30 - z,
        };
      };

      // Isometric recessed tray plinth
      const t00 = proj(outer.x, outer.y, 0);
      const t10 = proj(outer.x + outer.w, outer.y, 0);
      const t11 = proj(outer.x + outer.w, outer.y + outer.h, 0);
      const t01 = proj(outer.x, outer.y + outer.h, 0);
      const trayDepth = 10;

      g.append(
        svgEl("polygon", {
          points: `${t00.x},${t00.y} ${t10.x},${t10.y} ${t11.x},${t11.y} ${t01.x},${t01.y}`,
          fill: "#f8f8f6",
          stroke: "#cfd5de",
          "stroke-width": 1.3,
        }),
        svgEl("polygon", {
          points: `${t01.x},${t01.y} ${t11.x},${t11.y} ${t11.x},${t11.y + trayDepth} ${t01.x},${t01.y + trayDepth}`,
          fill: "#ebedf1",
          stroke: "#c9cfd9",
          "stroke-width": 1,
        }),
        svgEl("polygon", {
          points: `${t11.x},${t11.y} ${t10.x},${t10.y} ${t10.x},${t10.y + trayDepth} ${t11.x},${t11.y + trayDepth}`,
          fill: "#dfe3ea",
          stroke: "#c2c9d4",
          "stroke-width": 1,
        }),
        svgEl(
          "text",
          {
            x: (t00.x + t10.x) / 2 + 10,
            y: (t00.y + t10.y) / 2 - 12,
            class: "viz-dim-label",
            "text-anchor": "middle",
          },
          [String(Math.max(local.a, local.b))],
        ),
        svgEl(
          "text",
          {
            x: (t00.x + t01.x) / 2 - 18,
            y: (t00.y + t01.y) / 2 - 6,
            class: "viz-dim-label",
            "text-anchor": "end",
          },
          [String(Math.min(local.a, local.b))],
        ),
      );

      // Sort drawn tiles back-to-front by (x + y) so closer isometric blocks cleanly occlude rear ones
      const visibleTiles = squares
        .slice(0, local.shownSquares)
        .map((sq, origIdx) => ({ sq, origIdx }))
        .sort((m, n) => m.sq.x + m.sq.y - (n.sq.x + n.sq.y));

      for (const { sq, origIdx } of visibleTiles) {
        const isNewest = origIdx === local.shownSquares - 1;
        const style =
          sq.isFinal && isComplete
            ? { fill: "#e4f2f2", left: "#cee7e7", right: "#b0d5d5", stroke: "#1d6468", text: "#14494c" }
            : palette[sq.phaseIndex % palette.length];
        const sqW = sq.w ?? sq.size;
        const sqH = sq.h ?? sq.size;
        const inset = Math.min(1.2, sqW * 0.04, sqH * 0.04);
        const x0 = sq.x + inset;
        const y0 = sq.y + inset;
        const x1 = sq.x + sqW - inset;
        const y1 = sq.y + sqH - inset;
        const h3d = 10 + (Math.log2(sq.sideVal + 1) / maxLog) * 34;

        const b01 = proj(x0, y1, 0);
        const b11 = proj(x1, y1, 0);
        const b10 = proj(x1, y0, 0);
        const p00 = proj(x0, y0, h3d);
        const p10 = proj(x1, y0, h3d);
        const p11 = proj(x1, y1, h3d);
        const p01 = proj(x0, y1, h3d);

        const sqGroup = svgEl("g", { class: isNewest ? "viz-iso-drop" : "viz-tile" });
        const strokeCol = isNewest ? "#17191e" : style.stroke;
        const strokeW = isNewest ? 1.7 : 1.05;

        sqGroup.append(
          // Left-front face
          svgEl("polygon", {
            points: `${p01.x},${p01.y} ${p11.x},${p11.y} ${b11.x},${b11.y} ${b01.x},${b01.y}`,
            fill: style.left,
            stroke: strokeCol,
            "stroke-width": strokeW,
            "stroke-linejoin": "round",
          }),
          // Right-front face
          svgEl("polygon", {
            points: `${p11.x},${p11.y} ${p10.x},${p10.y} ${b10.x},${b10.y} ${b11.x},${b11.y}`,
            fill: style.right,
            stroke: strokeCol,
            "stroke-width": strokeW,
            "stroke-linejoin": "round",
          }),
          // Top face
          svgEl("polygon", {
            points: `${p00.x},${p00.y} ${p10.x},${p10.y} ${p11.x},${p11.y} ${p01.x},${p01.y}`,
            fill: style.fill,
            stroke: strokeCol,
            "stroke-width": strokeW,
            "stroke-linejoin": "round",
          }),
        );

        const topCenter = proj((x0 + x1) / 2, (y0 + y1) / 2, h3d);
        if (Math.min(sqW, sqH) >= 34 || (sq.count > 1 && sqW >= 64)) {
          const textLabel =
            sq.count > 1
              ? `${sq.count}x${sq.sideVal}`
              : Math.min(sqW, sqH) >= 84
                ? `${sq.sideVal}x${sq.sideVal}`
                : String(sq.sideVal);
          sqGroup.append(
            svgEl(
              "text",
              {
                x: topCenter.x,
                y: topCenter.y + 4,
                "text-anchor": "middle",
                fill: style.text,
                class: Math.min(sqW, sqH) >= 72 ? "viz-tile-label" : "viz-tile-label-sm",
              },
              [textLabel],
            ),
          );
        }
        g.append(sqGroup);
      }

      // Highlight next remaining strip on isometric floor
      if (!isComplete) {
        const nextSq = squares[local.shownSquares];
        const remPhase = phaseRects[nextSq.phaseIndex];
        if (remPhase) {
          const r00 = proj(remPhase.x, remPhase.y, 1);
          const r10 = proj(remPhase.x + remPhase.w, remPhase.y, 1);
          const r11 = proj(remPhase.x + remPhase.w, remPhase.y + remPhase.h, 1);
          const r01 = proj(remPhase.x, remPhase.y + remPhase.h, 1);
          g.append(
            svgEl("polygon", {
              points: `${r00.x},${r00.y} ${r10.x},${r10.y} ${r11.x},${r11.y} ${r01.x},${r01.y}`,
              fill: "rgba(53, 86, 130, 0.08)",
              stroke: "#355682",
              "stroke-width": 1.5,
              "stroke-dasharray": "5 4",
            }),
          );
        }
      }
    } else {
      // Top-down 2D plan view
      g.append(
        svgEl("rect", {
          x: outer.x,
          y: outer.y,
          width: outer.w,
          height: outer.h,
          fill: "#fcfcfb",
          stroke: "#cdd2da",
          "stroke-width": 1.5,
        }),
        svgEl("text", { x: outer.x + outer.w / 2, y: outer.y - 10, class: "viz-dim-label", "text-anchor": "middle" }, [
          String(Math.max(local.a, local.b)),
        ]),
        svgEl(
          "text",
          {
            x: outer.x - 12,
            y: outer.y + outer.h / 2 + 4,
            class: "viz-dim-label",
            "text-anchor": "end",
          },
          [String(Math.min(local.a, local.b))],
        ),
      );

      for (let i = 0; i < local.shownSquares; i += 1) {
        const sq = squares[i];
        const isNewest = i === local.shownSquares - 1;
        const style = sq.isFinal && isComplete
          ? { fill: "#e4f2f2", stroke: "#1d6468", text: "#14494c" }
          : palette[sq.phaseIndex % palette.length];

        const sqGroup = svgEl("g", {
          class: isNewest ? "viz-tile-pop" : "viz-tile",
        });
        const sqW = sq.w ?? sq.size;
        const sqH = sq.h ?? sq.size;
        sqGroup.append(
          svgEl("rect", {
            x: sq.x + 0.75,
            y: sq.y + 0.75,
            width: Math.max(1, sqW - 1.5),
            height: Math.max(1, sqH - 1.5),
            fill: style.fill,
            stroke: isNewest ? "#17191e" : style.stroke,
            "stroke-width": isNewest ? 2 : 1.25,
            rx: 2,
          }),
        );
        if (Math.min(sqW, sqH) >= 34 || (sq.count > 1 && sqW >= 64 && sqH >= 20)) {
          const textLabel =
            sq.count > 1
              ? `${sq.count} x ${sq.sideVal}`
              : Math.min(sqW, sqH) >= 82
                ? `${sq.sideVal}x${sq.sideVal}`
                : String(sq.sideVal);
          sqGroup.append(
            svgEl(
              "text",
              {
                x: sq.x + sqW / 2,
                y: sq.y + sqH / 2 + 4,
                "text-anchor": "middle",
                fill: style.text,
                class: Math.min(sqW, sqH) >= 68 ? "viz-tile-label" : "viz-tile-label-sm",
              },
              [textLabel],
            ),
          );
        }
        g.append(sqGroup);
      }

      if (!isComplete) {
        const nextSq = squares[local.shownSquares];
        const remPhase = phaseRects[nextSq.phaseIndex];
        if (remPhase) {
          g.append(
            svgEl("rect", {
              x: remPhase.x,
              y: remPhase.y,
              width: remPhase.w,
              height: remPhase.h,
              fill: "none",
              stroke: "#355682",
              "stroke-width": 1.6,
              "stroke-dasharray": "5 4",
            }),
          );
        }
      }
    }

    refs.svg.replaceChildren(g);

    // Update phase equation rail
    if (refs.phaseRail) {
      let sqOffset = 0;
      refs.phaseRail.replaceChildren(
        ...local.phases.map((ph, idx) => {
          const endCount = sqOffset + ph.q;
          sqOffset = endCount;
          const isCurrent = idx === activePhase && local.shownSquares > 0;
          const isDone = local.shownSquares >= endCount;
          return htmlEl(
            "button",
            {
              type: "button",
              class: `viz-eq-step${isCurrent ? " is-active" : ""}${isDone ? " is-done" : ""}`,
              onClick: () => {
                local.playing = false;
                stopTimer();
                local.shownSquares = endCount;
                renderTiling();
              },
            },
            [
              htmlEl("span", { class: "viz-eq-idx", text: `0${idx + 1}`.slice(-2) }),
              htmlEl("span", {
                class: "viz-eq-math",
                text: `${ph.x} = ${ph.q} * ${ph.y} + ${ph.r}`,
              }),
            ],
          );
        }),
      );
    }

    if (refs.stats) {
      const curPh = local.phases[activePhase];
      refs.stats.replaceChildren(
        statPill("Divisions", `${local.phases.length}`),
        statPill("Current", curPh ? `${curPh.x} mod ${curPh.y} = ${curPh.r}` : "-"),
        statPill("GCD", isComplete ? String(local.gcd) : "...", isComplete ? "teal" : ""),
        statPill("VM steps", fmtInt(local.totalSteps)),
      );
    }

    syncControls();
  }

  async function runPair(a, b) {
    const cleanA = Math.max(1, Math.min(9999, Math.round(Number(a) || 84)));
    const cleanB = Math.max(1, Math.min(9999, Math.round(Number(b) || 30)));
    local.a = Math.max(cleanA, cleanB);
    local.b = Math.min(cleanA, cleanB);
    if (refs.inputA) refs.inputA.value = String(local.a);
    if (refs.inputB) refs.inputB.value = String(local.b);

    const token = ++local.loadToken;
    stopTimer();
    const res = await ctx.worker.run(makeEuclidSource(local.a, local.b));
    if (token !== local.loadToken) return;

    const nums = (res.output || "")
      .trim()
      .split("\n")
      .map((line) => Number(line.trim()))
      .filter((n) => Number.isFinite(n));
    const phases = [];
    for (let i = 0; i + 3 < nums.length; i += 4) {
      phases.push({ x: nums[i], y: nums[i + 1], q: nums[i + 2], r: nums[i + 3] });
    }
    local.phases = phases;
    local.totalSteps = res.steps || 0;
    local.gcd = Number(res.value) || 1;
    local.geom = buildEuclidGeometry(local.a, local.b, phases, 880, 360);
    local.shownSquares = prefersReducedMotion() ? local.geom.squares.length : 0;
    local.playing = !prefersReducedMotion();

    if (refs.presetBar) {
      for (const btn of refs.presetBar.children) {
        btn.classList.toggle(
          "is-active",
          Number(btn.dataset.a) === local.a && Number(btn.dataset.b) === local.b,
        );
      }
    }

    renderTiling();
    if (local.playing) scheduleNext();
  }

  function mount(root) {
    const presetBar = htmlEl(
      "div",
      { class: "viz-seg" },
      EUCLID_PRESETS.map((p) =>
        htmlEl("button", {
          type: "button",
          class: `viz-seg-btn${p.a === local.a && p.b === local.b ? " is-active" : ""}`,
          "data-a": p.a,
          "data-b": p.b,
          text: p.label,
          onClick: () => runPair(p.a, p.b),
        }),
      ),
    );

    const inputA = htmlEl("input", {
      type: "number",
      class: "viz-num-input",
      min: "1",
      max: "9999",
      value: String(local.a),
      "aria-label": "First integer a",
    });
    const inputB = htmlEl("input", {
      type: "number",
      class: "viz-num-input",
      min: "1",
      max: "9999",
      value: String(local.b),
      "aria-label": "Second integer b",
    });

    const applyCustom = () => runPair(inputA.value, inputB.value);
    inputA.addEventListener("change", applyCustom);
    inputB.addEventListener("change", applyCustom);

    const playBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn primary",
      text: "Pause",
      onClick: () => {
        if (!local.geom) return;
        if (local.playing) {
          local.playing = false;
          stopTimer();
          syncControls();
        } else {
          if (local.shownSquares >= local.geom.squares.length) local.shownSquares = 0;
          local.playing = true;
          renderTiling();
          scheduleNext();
        }
      },
    });

    const stepBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Next tile",
      onClick: () => {
        if (!local.geom) return;
        local.playing = false;
        stopTimer();
        local.shownSquares = Math.min(local.geom.squares.length, local.shownSquares + 1);
        renderTiling();
      },
    });

    const scrubber = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "0",
      max: "1",
      value: "0",
      "aria-label": "Euclid tiling step",
      onInput: (e) => {
        local.playing = false;
        stopTimer();
        local.shownSquares = Number(e.target.value);
        renderTiling();
      },
    });

    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 880 360",
      role: "img",
      "aria-label": "Euclidean rectangle tiling generated from Muninn gcd execution",
    });

    const stats = htmlEl("div", { class: "viz-stat-strip" });
    const phaseRail = htmlEl("div", { class: "viz-eq-rail" });

    const eucIso = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.viewMode === "iso" ? " is-active" : ""}`,
      text: "3D Iso",
      onClick: () => {
        local.viewMode = "iso";
        eucIso.classList.add("is-active");
        euc2d.classList.remove("is-active");
        renderTiling();
      },
    });
    const euc2d = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.viewMode === "2d" ? " is-active" : ""}`,
      text: "2D Plan",
      onClick: () => {
        local.viewMode = "2d";
        euc2d.classList.add("is-active");
        eucIso.classList.remove("is-active");
        renderTiling();
      },
    });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("div", { class: "viz-seg" }, [eucIso, euc2d]),
        presetBar,
      ]),
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "a, b" }),
        inputA,
        inputB,
      ]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Open in Playground ↗",
          onClick: () => ctx.openInPlayground(makeEuclidSource(local.a, local.b), "euclid.mun"),
        }),
      ]),
    ]);

    const transport = htmlEl("div", { class: "viz-transport-bar" }, [
      htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBtn]),
      scrubber,
    ]);

    refs = { svg, stats, phaseRail, playBtn, scrubber, presetBar, inputA, inputB };
    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        stats,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
        phaseRail,
        transport,
      ]),
    );
    runPair(local.a, local.b);
  }

  return {
    title: "Euclid's GCD Tiling",
    subtitle: "Each division in Muninn slices squares off the rectangle until the exact gcd tiles it cleanly.",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimer();
    },
  };
}

/* ========================================================================== */
/* Plate 04: Stack VM & Tensor Broadcast Motion                               */
/* ========================================================================== */

const STACK_PRESETS = [
  {
    id: "record",
    label: "Record & Call",
    source: `record Point { x: Int, y: Int }\n\nfn scale(p: Point, k: Int) -> Point {\n    return Point { x: p.x * k, y: p.y * k };\n}\n\nlet a: Point = Point { x: 3, y: 4 };\nlet b: Point = scale(a, 2 + 1);\nb.x + b.y;`,
  },
  {
    id: "expr",
    label: "LIFO Expression",
    source: `let left: Int = (4 + 5) * 3;\nlet right: Int = (18 - 6) / 2;\nleft + right;`,
  },
  {
    id: "loop",
    label: "Loop Mutation",
    source: `let mut sum: Int = 0;\nlet mut i: Int = 1;\nwhile (i <= 4) {\n    sum = sum + i * i;\n    i = i + 1;\n}\nsum;`,
  },
];

const TENSOR_PRESETS = [
  {
    id: "broadcast-2x3",
    label: "2x3 + 1x3 -> 2x2",
    trap: false,
    source: `let base: Tensor = tensor_fill(2, 3, 1.5);\nlet bias: Tensor = tensor_fill(1, 3, 0.5);\nlet weights: Tensor = tensor_fill(3, 2, 2.0);\nlet shifted: Tensor = base + bias;\nlet out: Tensor = tensor_matmul(shifted, weights);\nprint(base);\nprint(bias);\nprint(shifted);\nprint(weights);\nprint(out);\ntensor_sum(out);`,
  },
  {
    id: "broadcast-3x2",
    label: "3x2 + 1x2 -> 3x3",
    trap: false,
    source: `let base: Tensor = tensor_fill(3, 2, 2.0);\nlet bias: Tensor = tensor_fill(1, 2, 1.0);\nlet weights: Tensor = tensor_fill(2, 3, 1.5);\nlet shifted: Tensor = base + bias;\nlet out: Tensor = tensor_matmul(shifted, weights);\nprint(base);\nprint(bias);\nprint(shifted);\nprint(weights);\nprint(out);\ntensor_sum(out);`,
  },
  {
    id: "shape-trap",
    label: "Shape Mismatch Trap",
    trap: true,
    source: `let matrix: Tensor = tensor_fill(2, 2, 1.0);\nlet bad_row: Tensor = tensor_fill(1, 3, 10.0);\nprint(matrix);\nprint(bad_row);\nprint(matrix + bad_row);`,
  },
];

function parseTensorText(line) {
  const prefix = "tensor(shape=[";
  const middle = "], data=[";
  const suffix = "])";
  if (!line || !line.startsWith(prefix) || !line.endsWith(suffix)) return null;
  const shapeEnd = line.indexOf(middle);
  if (shapeEnd === -1) return null;
  const shape = line
    .slice(prefix.length, shapeEnd)
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  const data = line
    .slice(shapeEnd + middle.length, line.length - suffix.length)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (shape.length !== 2 || shape[0] * shape[1] !== data.length) return null;
  return { rows: shape[0], cols: shape[1], data };
}

function classifyOperand(text) {
  if (text.startsWith("{")) return "record";
  if (text === "<fn>") return "fn";
  if (text === "true" || text === "false") return "bool";
  if (/^-?\d+(\.\d+)?$/.test(text)) return "num";
  return "str";
}

function describeOpcode(next) {
  if (!next) return "Program halted.";
  const op = next.name;
  const arg = next.operand ? ` ${next.operand}` : "";
  if (op === "constant") return `Push constant${arg} onto the operand stack`;
  if (op === "build_record") return `Pop key/value pairs and construct immutable record (${next.operand})`;
  if (op === "add" || op === "subtract" || op === "multiply" || op === "divide") {
    return `Pop top 2 operands, compute ${op}, push result`;
  }
  if (op === "call") return `Pop callee and args (${next.operand}), open new call frame`;
  if (op === "return") return "Pop return value and unwind top call frame";
  if (op === "get_local" || op === "set_local") return `${op.replace("_", " ")} (${next.operand})`;
  if (op === "get_field") return `Read record field${arg}`;
  return `${op}${arg}`;
}

function consumedCountForOp(next) {
  if (!next) return 0;
  const op = next.name;
  if (["add", "subtract", "multiply", "divide", "less", "less_equal", "greater", "equal"].includes(op)) {
    return 2;
  }
  if (op === "build_record") {
    const m = next.operand && next.operand.match(/(\d+)/);
    return m ? Number(m[1]) * 2 : 0;
  }
  if (op === "call") {
    const m = next.operand && next.operand.match(/(\d+)/);
    return m ? Number(m[1]) + 1 : 0;
  }
  if (op === "define_global" || op === "set_local" || op === "get_field" || op === "return" || op === "pop") {
    return 1;
  }
  return 0;
}

function createMachinePlate(ctx) {
  const local = {
    subMode: "stack", // "stack" | "tensor"
    stackPreset: "record",
    tensorPreset: "broadcast-2x3",
    trace: null,
    cursor: 0,
    playing: true,
    timerId: null,
    loadToken: 0,
    // Tensor state
    tensorRun: null,
    tensorPhase: 0, // 0..broadcastRows then matmul cells
    tensorTotalPhases: 0,
  };

  let refs = {};

  function stopTimer() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
  }

  function scheduleStack() {
    stopTimer();
    if (!local.playing || !local.trace) return;
    if (local.cursor >= local.trace.snapshots.length - 1) {
      local.playing = false;
      syncStackControls();
      return;
    }
    local.timerId = setTimeout(() => {
      local.cursor += 1;
      renderStackStep();
      scheduleStack();
    }, 880);
  }

  function syncStackControls() {
    if (!refs.playBtn || !local.trace) return;
    const atEnd = local.cursor >= local.trace.snapshots.length - 1;
    refs.playBtn.textContent = local.playing ? "Pause" : atEnd ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(Math.max(0, local.trace.snapshots.length - 1));
      refs.scrubber.value = String(local.cursor);
    }
  }

  function renderStackStep() {
    if (!local.trace || !refs.body) return;
    const snap = local.trace.snapshots[local.cursor];
    const prev = local.cursor > 0 ? local.trace.snapshots[local.cursor - 1] : null;
    const fns = (local.trace.init && local.trace.init.functions) || [];
    const next = snap.next;
    const activeFn = fns.find((f) => f.id === (next ? next.functionId : 0)) || fns[0];

    // 1. Bytecode list
    if (refs.opList && activeFn) {
      refs.opTitle.textContent = `Bytecode · ${activeFn.name}()`;
      refs.opList.replaceChildren(
        ...activeFn.instructions.map((ins) => {
          const isCur = next && ins.ip === next.ip;
          const isPast = next && ins.ip < next.ip;
          return htmlEl(
            "li",
            { class: `viz-bc-row${isCur ? " is-current" : isPast ? " is-past" : ""}` },
            [
              htmlEl("span", { class: "viz-bc-ip", text: String(ins.ip) }),
              htmlEl("span", { class: "viz-bc-name", text: ins.name }),
              ins.operand ? htmlEl("span", { class: "viz-bc-arg", text: ins.operand }) : null,
            ],
          );
        }),
      );
      const curRow = refs.opList.querySelector(".is-current");
      if (curRow) curRow.scrollIntoView({ block: "nearest" });
    }

    // 2. Operand LIFO Stack rendered as isometric 3D layered wafers
    if (refs.operandChamber) {
      const ops = snap.operands || [];
      const prevLen = prev ? (prev.operands || []).length : 0;
      const consumeN = consumedCountForOp(next);

      const svg = svgEl("svg", {
        class: "viz-iso-stack-svg",
        viewBox: "0 0 320 276",
        role: "img",
        "aria-label": `LIFO operand stack with ${ops.length} slots`,
      });

      // Base isometric plinth
      svg.append(
        svgEl("polygon", {
          points: "72,244 160,264 248,244 160,224",
          fill: "#f1f2f4",
          stroke: "#cbd1da",
          "stroke-width": 1.2,
        }),
        svgEl("polygon", {
          points: "72,244 160,264 160,271 72,251",
          fill: "#e3e6ec",
          stroke: "#c4cbd5",
          "stroke-width": 1,
        }),
        svgEl("polygon", {
          points: "160,264 248,244 248,251 160,271",
          fill: "#d5dae2",
          stroke: "#bcc4d0",
          "stroke-width": 1,
        }),
      );

      if (ops.length === 0) {
        svg.append(
          svgEl(
            "text",
            {
              x: 160,
              y: 148,
              "text-anchor": "middle",
              class: "viz-axis-label",
              fill: "#7f8794",
            },
            [snap.done ? `Returned ${snap.value}` : "empty stack"],
          ),
        );
      } else {
        const visibleOps = ops.slice(-6);
        const startIndex = ops.length - visibleOps.length;
        const stepY = visibleOps.length > 4 ? 33 : 38;

        visibleOps.forEach((val, localIdx) => {
          const idx = startIndex + localIdx;
          const isNew = idx >= prevLen;
          const willConsume = consumeN > 0 && idx >= ops.length - consumeN;
          const kind = classifyOperand(val);
          const cy = 224 - localIdx * stepY;

          let topFill = "#ffffff";
          let leftFill = "#f5f6f8";
          let rightFill = "#e6e9ef";
          let strokeCol = "#8993a0";

          if (willConsume) {
            topFill = "#fdf6e7";
            leftFill = "#f6e7c6";
            rightFill = "#ebd4a2";
            strokeCol = "#b87e1e";
          } else if (isNew) {
            topFill = "#eef3f9";
            leftFill = "#dce7f5";
            rightFill = "#c1d4ec";
            strokeCol = "#355682";
          } else if (kind === "record") {
            topFill = "#edf6f6";
            leftFill = "#d8ecec";
            rightFill = "#badbdb";
            strokeCol = "#1d6468";
          } else if (kind === "fn") {
            topFill = "#f3f0fa";
            leftFill = "#e3dcf3";
            rightFill = "#cfc3e9";
            strokeCol = "#5b4b8a";
          }

          const wg = svgEl("g", { class: isNew ? "viz-iso-drop" : "" });
          const halfH = 16;
          const thick = 7;
          wg.append(
            svgEl("polygon", {
              points: `84,${cy} 160,${cy + halfH} 160,${cy + halfH + thick} 84,${cy + thick}`,
              fill: leftFill,
              stroke: strokeCol,
              "stroke-width": 1.05,
              "stroke-linejoin": "round",
            }),
            svgEl("polygon", {
              points: `160,${cy + halfH} 236,${cy} 236,${cy + thick} 160,${cy + halfH + thick}`,
              fill: rightFill,
              stroke: strokeCol,
              "stroke-width": 1.05,
              "stroke-linejoin": "round",
            }),
            svgEl("polygon", {
              points: `84,${cy} 160,${cy - halfH} 236,${cy} 160,${cy + halfH}`,
              fill: topFill,
              stroke: strokeCol,
              "stroke-width": isNew || willConsume ? 1.45 : 1.05,
              "stroke-linejoin": "round",
            }),
            svgEl(
              "text",
              {
                x: 160,
                y: cy + 3.5,
                "text-anchor": "middle",
                fill: "#17191e",
                class: "viz-iso-wafer-val",
              },
              [val.length > 15 ? `${val.slice(0, 14)}…` : val],
            ),
            svgEl("line", {
              x1: 58,
              y1: cy + 2,
              x2: 81,
              y2: cy + 2,
              stroke: "#cdd2da",
              "stroke-dasharray": "2 2",
            }),
            svgEl(
              "text",
              { x: 52, y: cy + 5, "text-anchor": "end", class: "viz-axis-label", fill: "#7f8794" },
              [`#${idx}`],
            ),
            svgEl("line", {
              x1: 239,
              y1: cy + 2,
              x2: 262,
              y2: cy + 2,
              stroke: "#cdd2da",
              "stroke-dasharray": "2 2",
            }),
            svgEl(
              "text",
              { x: 268, y: cy + 5, class: "viz-axis-label", fill: strokeCol },
              [kind],
            ),
          );
          svg.append(wg);
        });
      }
      refs.operandChamber.replaceChildren(svg);
    }

    // 3. Call Frames & Locals
    if (refs.frameChamber) {
      const frames = snap.frames || [];
      if (frames.length === 0) {
        refs.frameChamber.replaceChildren(
          htmlEl("div", { class: "viz-chamber-empty", text: snap.done ? "all frames unwound" : "entry pending" }),
        );
      } else {
        refs.frameChamber.replaceChildren(
          ...frames.map((frame, fIdx) => {
            const isTop = fIdx === frames.length - 1;
            const locals = frame.locals || [];
            return htmlEl("div", { class: `viz-frame-box${isTop ? " is-top" : ""}` }, [
              htmlEl("div", { class: "viz-frame-head" }, [
                htmlEl("span", { class: "viz-frame-fn", text: `${frame.function}()` }),
                htmlEl("span", { class: "viz-frame-ip", text: `ip ${frame.ip}` }),
              ]),
              locals.length > 0
                ? htmlEl(
                    "ul",
                    { class: "viz-local-list" },
                    locals.map((loc) => htmlEl("li", { text: loc })),
                  )
                : htmlEl("p", { class: "viz-local-none", text: "no locals" }),
            ]);
          }),
        );
      }
    }

    if (refs.caption) {
      refs.caption.textContent = describeOpcode(next);
    }
    if (refs.stats) {
      refs.stats.replaceChildren(
        statPill("Step", `${snap.steps} / ${local.trace.snapshots[local.trace.snapshots.length - 1].steps}`),
        statPill("Operands", String((snap.operands || []).length)),
        statPill("Frames", String((snap.frames || []).length)),
        statPill("Result", snap.done ? String(snap.value ?? "nil") : "running", snap.done ? "teal" : ""),
      );
    }
    syncStackControls();
  }

  async function loadStackPreset(presetId) {
    local.stackPreset = presetId;
    const preset = STACK_PRESETS.find((p) => p.id === presetId) || STACK_PRESETS[0];
    const token = ++local.loadToken;
    stopTimer();

    const res = await ctx.worker.trace(preset.source, 500);
    if (token !== local.loadToken) return;
    local.trace = res;
    local.cursor = 0;
    local.playing = !prefersReducedMotion();
    renderSubBody();
    renderStackStep();
    if (local.playing) scheduleStack();
  }

  /* Tensor sub-mode */

  function scheduleTensor() {
    stopTimer();
    if (!local.playing || !local.tensorRun || local.tensorRun.trap) return;
    if (local.tensorPhase >= local.tensorTotalPhases - 1) {
      local.playing = false;
      syncTensorControls();
      return;
    }
    local.timerId = setTimeout(() => {
      local.tensorPhase += 1;
      renderTensorStage();
      scheduleTensor();
    }, 1450);
  }

  function syncTensorControls() {
    if (!refs.playBtn || !local.tensorRun || local.tensorRun.trap) return;
    const atEnd = local.tensorPhase >= local.tensorTotalPhases - 1;
    refs.playBtn.textContent = local.playing ? "Pause" : atEnd ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(Math.max(0, local.tensorTotalPhases - 1));
      refs.scrubber.value = String(local.tensorPhase);
    }
  }

  function buildMatrixBox(title, tensor, highlight = {}) {
    const grid = htmlEl("div", {
      class: "viz-mat-grid",
      style: `grid-template-columns: repeat(${tensor.cols}, minmax(44px, 1fr))`,
    });

    for (let r = 0; r < tensor.rows; r += 1) {
      for (let c = 0; c < tensor.cols; c += 1) {
        const idx = r * tensor.cols + c;
        const isRow = highlight.row === r;
        const isCol = highlight.col === c;
        const isCell = highlight.cell && highlight.cell[0] === r && highlight.cell[1] === c;
        const isDimmed = highlight.revealedRows !== undefined && r > highlight.revealedRows;
        const cellBtn = htmlEl(highlight.onCellClick ? "button" : "div", {
          type: highlight.onCellClick ? "button" : undefined,
          class: `viz-mat-cell${isRow ? " hl-row" : ""}${isCol ? " hl-col" : ""}${isCell ? " hl-cell" : ""}${isDimmed ? " is-dim" : ""}`,
          text: tensor.data[idx],
          onClick: highlight.onCellClick ? () => highlight.onCellClick(r, c) : undefined,
        });
        grid.append(cellBtn);
      }
    }

    return htmlEl("div", { class: `viz-mat-card${highlight.ghostRows ? " has-broadcast" : ""}` }, [
      htmlEl("div", { class: "viz-mat-head" }, [
        htmlEl("span", { class: "viz-mat-name", text: title }),
        htmlEl("span", { class: "viz-mat-shape", text: `[${tensor.rows}, ${tensor.cols}]` }),
      ]),
      grid,
      highlight.ghostRows
        ? htmlEl("div", {
            class: "viz-broadcast-ghost",
            text: `broadcast row 0 -> row ${highlight.ghostRows}`,
          })
        : null,
    ]);
  }

  function renderTensorStage() {
    if (!local.tensorRun || !refs.tensorCanvas) return;
    const run = local.tensorRun;

    if (run.trap) {
      const [m1, m2] = run.tensors;
      refs.tensorCanvas.replaceChildren(
        htmlEl("div", { class: "viz-tensor-row" }, [
          m1 ? buildMatrixBox("matrix", m1, { col: 1 }) : null,
          htmlEl("span", { class: "viz-tensor-op trap", text: "+ !" }),
          m2 ? buildMatrixBox("bad_row", m2, { col: 2 }) : null,
        ]),
        htmlEl("div", { class: "viz-trap-banner" }, [
          htmlEl("strong", { text: "VM Shape Mismatch Trap · " }),
          run.errorMessage || "Incompatible tensor dimensions.",
        ]),
      );
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Status", "Trapped cleanly", "warn"),
          statPill("Left shape", m1 ? `[${m1.rows}, ${m1.cols}]` : "-"),
          statPill("Right shape", m2 ? `[${m2.rows}, ${m2.cols}]` : "-"),
          statPill("VM steps", fmtInt(run.steps)),
        );
      }
      return;
    }

    const [base, bias, shifted, weights, out] = run.tensors;
    const bRows = base.rows;
    const inBroadcast = local.tensorPhase < bRows;
    const bRow = Math.min(bRows - 1, local.tensorPhase);
    const cellIdx = inBroadcast ? -1 : local.tensorPhase - bRows;
    const outR = cellIdx >= 0 ? Math.floor(cellIdx / out.cols) : -1;
    const outC = cellIdx >= 0 ? cellIdx % out.cols : -1;

    const stageA = htmlEl("div", { class: `viz-tensor-stage${inBroadcast ? " is-active" : ""}` }, [
      htmlEl("div", { class: "viz-stage-kicker", text: "Stage 1 · Row Broadcasting (base + bias)" }),
      htmlEl("div", { class: "viz-tensor-row" }, [
        buildMatrixBox("base", base, inBroadcast ? { row: bRow } : {}),
        htmlEl("span", { class: "viz-tensor-op", text: "+" }),
        buildMatrixBox(
          "bias",
          bias,
          inBroadcast ? { row: 0, ghostRows: bRow > 0 ? String(bRow) : null } : {},
        ),
        htmlEl("span", { class: "viz-tensor-op", text: "=" }),
        buildMatrixBox(
          "shifted",
          shifted,
          inBroadcast ? { row: bRow, revealedRows: bRow } : { row: outR },
        ),
      ]),
    ]);

    const dotTerms = [];
    if (!inBroadcast && outR >= 0 && outC >= 0) {
      for (let k = 0; k < shifted.cols; k += 1) {
        const aVal = shifted.data[outR * shifted.cols + k];
        const wVal = weights.data[k * weights.cols + outC];
        dotTerms.push(`${aVal}*${wVal}`);
      }
    }
    const outCellVal = !inBroadcast && outR >= 0 ? out.data[outR * out.cols + outC] : null;

    const stageB = htmlEl("div", { class: `viz-tensor-stage${!inBroadcast ? " is-active" : ""}` }, [
      htmlEl("div", {
        class: "viz-stage-kicker",
        text: "Stage 2 · Matrix Multiplication (click any output cell to inspect dot product)",
      }),
      htmlEl("div", { class: "viz-tensor-row" }, [
        buildMatrixBox("shifted", shifted, !inBroadcast ? { row: outR } : {}),
        htmlEl("span", { class: "viz-tensor-op", text: "x" }),
        buildMatrixBox("weights", weights, !inBroadcast ? { col: outC } : {}),
        htmlEl("span", { class: "viz-tensor-op", text: "=" }),
        buildMatrixBox("out", out, {
          cell: !inBroadcast ? [outR, outC] : null,
          onCellClick: (r, c) => {
            local.playing = false;
            stopTimer();
            local.tensorPhase = bRows + r * out.cols + c;
            renderTensorStage();
          },
        }),
      ]),
      htmlEl("div", {
        class: "viz-dot-bar",
        text: inBroadcast
          ? `Broadcasting bias row [1, ${bias.cols}] onto row ${bRow} of base [${base.rows}, ${base.cols}] -> ${base.data[bRow * base.cols]} + ${bias.data[0]} = ${shifted.data[bRow * shifted.cols]}`
          : `out[${outR}, ${outC}] = ${dotTerms.join(" + ")} = ${outCellVal}`,
      }),
    ]);

    refs.tensorCanvas.replaceChildren(stageA, stageB);
    if (refs.stats) {
      refs.stats.replaceChildren(
        statPill("Phase", inBroadcast ? `Broadcast row ${bRow}` : `Matmul [${outR}, ${outC}]`),
        statPill("Output shape", `[${out.rows}, ${out.cols}]`),
        statPill("tensor_sum", String(run.value ?? "-"), "teal"),
        statPill("VM steps", fmtInt(run.steps)),
      );
    }
    syncTensorControls();
  }

  async function loadTensorPreset(presetId) {
    local.tensorPreset = presetId;
    const preset = TENSOR_PRESETS.find((p) => p.id === presetId) || TENSOR_PRESETS[0];
    const token = ++local.loadToken;
    stopTimer();

    const res = await ctx.worker.run(preset.source);
    if (token !== local.loadToken) return;

    const lines = (res.output || "").split("\n");
    const marked = new Set(res.outputTensorLines || []);
    const tensors = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (marked.has(i + 1)) {
        const parsed = parseTensorText(lines[i]);
        if (parsed) tensors.push(parsed);
      }
    }

    local.tensorRun = {
      trap: Boolean(preset.trap || res.error),
      errorMessage: res.error ? res.error.message : null,
      tensors,
      steps: res.steps || 0,
      value: res.value ?? null,
    };

    if (!local.tensorRun.trap && tensors.length >= 5) {
      local.tensorTotalPhases = tensors[0].rows + tensors[4].rows * tensors[4].cols;
      local.tensorPhase = 0;
      local.playing = !prefersReducedMotion();
    } else {
      local.tensorTotalPhases = 1;
      local.tensorPhase = 0;
      local.playing = false;
    }

    renderSubBody();
    renderTensorStage();
    if (local.playing) scheduleTensor();
  }

  function renderSubBody() {
    if (!refs.body) return;
    if (local.subMode === "stack") {
      const presetBar = htmlEl(
        "div",
        { class: "viz-seg" },
        STACK_PRESETS.map((p) =>
          htmlEl("button", {
            type: "button",
            class: `viz-seg-btn${p.id === local.stackPreset ? " is-active" : ""}`,
            text: p.label,
            onClick: () => loadStackPreset(p.id),
          }),
        ),
      );
      const stats = htmlEl("div", { class: "viz-stat-strip" });
      const opTitle = htmlEl("h3", { class: "viz-rail-title", text: "Bytecode" });
      const opList = htmlEl("ol", { class: "viz-bc-list" });
      const operandChamber = htmlEl("div", { class: "viz-operand-chamber" });
      const frameChamber = htmlEl("div", { class: "viz-frame-chamber" });
      const caption = htmlEl("p", { class: "viz-event-caption" });

      const playBtn = htmlEl("button", {
        type: "button",
        class: "viz-btn primary",
        text: "Pause",
        onClick: () => {
          if (!local.trace) return;
          if (local.playing) {
            local.playing = false;
            stopTimer();
            syncStackControls();
          } else {
            if (local.cursor >= local.trace.snapshots.length - 1) local.cursor = 0;
            local.playing = true;
            renderStackStep();
            scheduleStack();
          }
        },
      });
      const stepBack = htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: "Prev",
        onClick: () => {
          local.playing = false;
          stopTimer();
          local.cursor = Math.max(0, local.cursor - 1);
          renderStackStep();
        },
      });
      const stepFwd = htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: "Step",
        onClick: () => {
          if (!local.trace) return;
          local.playing = false;
          stopTimer();
          local.cursor = Math.min(local.trace.snapshots.length - 1, local.cursor + 1);
          renderStackStep();
        },
      });
      const scrubber = htmlEl("input", {
        type: "range",
        class: "viz-scrubber",
        min: "0",
        max: "1",
        value: "0",
        "aria-label": "VM instruction timeline",
        onInput: (e) => {
          local.playing = false;
          stopTimer();
          local.cursor = Number(e.target.value);
          renderStackStep();
        },
      });

      const subBar = htmlEl("div", { class: "viz-subbar" }, [
        presetBar,
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Open in Playground ↗",
          onClick: () => {
            const p = STACK_PRESETS.find((x) => x.id === local.stackPreset) || STACK_PRESETS[0];
            ctx.openInPlayground(p.source, `${p.id}.mun`);
          },
        }),
      ]);

      const grid = htmlEl("div", { class: "viz-machine-grid" }, [
        htmlEl("div", { class: "viz-machine-col" }, [opTitle, opList]),
        htmlEl("div", { class: "viz-machine-col is-center" }, [
          htmlEl("h3", { class: "viz-rail-title", text: "LIFO Operand Stack (Top Up)" }),
          operandChamber,
        ]),
        htmlEl("div", { class: "viz-machine-col" }, [
          htmlEl("h3", { class: "viz-rail-title", text: "Call Frames & Locals" }),
          frameChamber,
        ]),
      ]);

      const transport = htmlEl("div", { class: "viz-transport-bar" }, [
        htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBack, stepFwd]),
        scrubber,
        caption,
      ]);

      refs = {
        ...refs,
        stats,
        opTitle,
        opList,
        operandChamber,
        frameChamber,
        caption,
        playBtn,
        scrubber,
      };
      refs.body.replaceChildren(subBar, stats, grid, transport);
    } else {
      const presetBar = htmlEl(
        "div",
        { class: "viz-seg" },
        TENSOR_PRESETS.map((p) =>
          htmlEl("button", {
            type: "button",
            class: `viz-seg-btn${p.id === local.tensorPreset ? " is-active" : ""}`,
            text: p.label,
            onClick: () => loadTensorPreset(p.id),
          }),
        ),
      );
      const stats = htmlEl("div", { class: "viz-stat-strip" });
      const tensorCanvas = htmlEl("div", { class: "viz-tensor-canvas" });
      const playBtn = htmlEl("button", {
        type: "button",
        class: "viz-btn primary",
        text: "Pause",
        onClick: () => {
          if (!local.tensorRun || local.tensorRun.trap) return;
          if (local.playing) {
            local.playing = false;
            stopTimer();
            syncTensorControls();
          } else {
            if (local.tensorPhase >= local.tensorTotalPhases - 1) local.tensorPhase = 0;
            local.playing = true;
            renderTensorStage();
            scheduleTensor();
          }
        },
      });
      const stepBtn = htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: "Step",
        onClick: () => {
          if (!local.tensorRun || local.tensorRun.trap) return;
          local.playing = false;
          stopTimer();
          local.tensorPhase = (local.tensorPhase + 1) % local.tensorTotalPhases;
          renderTensorStage();
        },
      });
      const scrubber = htmlEl("input", {
        type: "range",
        class: "viz-scrubber",
        min: "0",
        max: "1",
        value: "0",
        "aria-label": "Tensor pipeline phase",
        onInput: (e) => {
          local.playing = false;
          stopTimer();
          local.tensorPhase = Number(e.target.value);
          renderTensorStage();
        },
      });

      const subBar = htmlEl("div", { class: "viz-subbar" }, [
        presetBar,
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Open in Playground ↗",
          onClick: () => {
            const p = TENSOR_PRESETS.find((x) => x.id === local.tensorPreset) || TENSOR_PRESETS[0];
            ctx.openInPlayground(p.source, `${p.id}.mun`);
          },
        }),
      ]);

      const transport =
        local.tensorRun && local.tensorRun.trap
          ? null
          : htmlEl("div", { class: "viz-transport-bar" }, [
              htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBtn]),
              scrubber,
            ]);

      refs = { ...refs, stats, tensorCanvas, playBtn, scrubber };
      refs.body.replaceChildren(subBar, stats, tensorCanvas, transport);
    }
  }

  function mount(root) {
    const btnStack = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.subMode === "stack" ? " is-active" : ""}`,
      text: "LIFO Stack & Records",
      onClick: () => {
        local.subMode = "stack";
        btnStack.classList.add("is-active");
        btnTensor.classList.remove("is-active");
        loadStackPreset(local.stackPreset);
      },
    });
    const btnTensor = htmlEl("button", {
      type: "button",
      class: `viz-seg-btn${local.subMode === "tensor" ? " is-active" : ""}`,
      text: "Tensor Broadcast & Matmul",
      onClick: () => {
        local.subMode = "tensor";
        btnTensor.classList.add("is-active");
        btnStack.classList.remove("is-active");
        loadTensorPreset(local.tensorPreset);
      },
    });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "Structure" }),
        htmlEl("div", { class: "viz-seg" }, [btnStack, btnTensor]),
      ]),
    ]);

    const body = htmlEl("div", { class: "viz-machine-body" });
    refs = { body };
    root.replaceChildren(htmlEl("div", { class: "viz-card" }, [toolbar, body]));

    if (local.subMode === "stack") loadStackPreset(local.stackPreset);
    else loadTensorPreset(local.tensorPreset);
  }

  return {
    title: "Stack VM & Tensors",
    subtitle: "Watch Muninn push operands, fuse records, open call frames, and broadcast matrices.",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimer();
    },
  };
}

/* ========================================================================== */
/* Controller                                                                 */
/* ========================================================================== */

export function initVisualizers({ openInPlayground }) {
  const modePlaygroundBtn = document.querySelector("#mode-playground");
  const modeVizBtn = document.querySelector("#mode-visualizers");
  const playgroundView = document.querySelector("#playground-view");
  const studio = document.querySelector("#visualizer-studio");
  const stage = document.querySelector("#viz-stage");
  const titleEl = document.querySelector("#viz-title");
  const subtitleEl = document.querySelector("#viz-subtitle");
  const tabButtons = [...document.querySelectorAll(".viz-tab")];

  if (!modePlaygroundBtn || !modeVizBtn || !playgroundView || !studio || !stage) {
    return;
  }

  const worker = new VizWorker();
  let mode = "playground";
  let activePlateId = "big-o";
  let activePlate = null;

  const ctx = {
    worker,
    openInPlayground(source, title) {
      setMode("playground");
      openInPlayground(source, title);
    },
  };

  const factories = {
    "big-o": () => createBigOPlate(ctx),
    recursion: () => createRecursionPlate(ctx),
    euclid: () => createEuclidPlate(ctx),
    machine: () => createMachinePlate(ctx),
  };

  function mountPlate(plateId) {
    const id = factories[plateId] ? plateId : "big-o";
    if (activePlate) {
      activePlate.unmount();
      activePlate = null;
    }
    activePlateId = id;
    for (const btn of tabButtons) {
      btn.setAttribute("aria-selected", String(btn.dataset.plate === id));
    }
    const plate = factories[id]();
    activePlate = plate;
    if (titleEl) titleEl.textContent = plate.title;
    if (subtitleEl) subtitleEl.textContent = plate.subtitle;
    plate.mount(stage);
  }

  function setMode(nextMode, plateId) {
    const isViz = nextMode === "visualizers";
    mode = isViz ? "visualizers" : "playground";
    modePlaygroundBtn.setAttribute("aria-selected", String(!isViz));
    modeVizBtn.setAttribute("aria-selected", String(isViz));
    playgroundView.hidden = isViz;
    studio.hidden = !isViz;

    if (isViz) {
      const targetPlate = plateId && factories[plateId] ? plateId : activePlateId;
      mountPlate(targetPlate);
      const nextHash = targetPlate === "big-o" ? "#visualizers" : `#visualizers/${targetPlate}`;
      if (window.location.hash !== nextHash) {
        history.replaceState(null, "", nextHash);
      }
    } else {
      if (activePlate) {
        activePlate.unmount();
        activePlate = null;
      }
      if (window.location.hash.startsWith("#visualizers")) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
  }

  modePlaygroundBtn.addEventListener("click", () => setMode("playground"));
  modeVizBtn.addEventListener("click", () => setMode("visualizers"));

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => {
      const plate = btn.dataset.plate;
      if (mode !== "visualizers") {
        setMode("visualizers", plate);
      } else if (plate !== activePlateId) {
        mountPlate(plate);
        const nextHash = plate === "big-o" ? "#visualizers" : `#visualizers/${plate}`;
        history.replaceState(null, "", nextHash);
      }
    });
  }

  function syncFromHash() {
    const h = window.location.hash.replace(/^#/, "");
    if (h === "visualizers" || h.startsWith("visualizers/")) {
      const sub = h.split("/")[1] || "big-o";
      setMode("visualizers", sub);
    } else if (mode === "visualizers") {
      setMode("playground");
    }
  }

  window.addEventListener("hashchange", syncFromHash);
  syncFromHash();
}
