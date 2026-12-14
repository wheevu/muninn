// WASM-backed visualizers: every complexity point, call frame, Euclid division,
// binary search probe, bytecode wafer, and tensor value executes on muninn.wasm.

import {
  FUEL_CAP,
  attachOrbitDrag,
  createIsoCamera,
  draftingChrome,
  easeInOutCubic,
  easeOutCubic,
  evalCubicBezier,
  fmtCompact,
  fmtInt,
  htmlEl,
  isoBox3D,
  isoPrism,
  lerp,
  makeSegmented,
  prefersReducedMotion,
  statPill,
  svgEl,
  vizAudio,
} from "./viz-core.js";

/* ========================================================================== */
/* Plate 01: Big O Complexity (Orbitable 3D Ribbons + Spotlight + muninn.wasm)*/
/* ========================================================================== */

const BIG_O_CURVES = [
  {
    id: "o1",
    label: "O(1)",
    name: "Closed-form",
    color: "#6b7280",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    return n * (n + 1) / 2;\n}`,
  },
  {
    id: "ologn",
    label: "O(log n)",
    name: "Halving",
    color: "#1d6468",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut x: Int = n;\n    let mut steps: Int = 0;\n    while (x > 1) {\n        x = x / 2;\n        steps = steps + 1;\n    }\n    return steps;\n}`,
  },
  {
    id: "osqrtn",
    label: "O(√n)",
    name: "Divisor scan",
    color: "#2b7a5e",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let limit: Int = n * 49;\n    let mut i: Int = 1;\n    let mut count: Int = 0;\n    while (i * i <= limit) {\n        count = count + 1;\n        i = i + 1;\n    }\n    return count;\n}`,
  },
  {
    id: "on",
    label: "O(n)",
    name: "Iter Fib",
    color: "#355682",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut a: Int = 0;\n    let mut b: Int = 1;\n    let mut i: Int = 0;\n    while (i < n) {\n        let next: Int = a + b;\n        a = b;\n        b = next;\n        i = i + 1;\n    }\n    return a;\n}`,
  },
  {
    id: "onlogn",
    label: "O(n log n)",
    name: "Harmonic",
    color: "#5b4b8a",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut total: Int = 0;\n    let mut i: Int = 1;\n    while (i <= n) {\n        let mut x: Int = i;\n        while (x > 0) {\n            total = total + 1;\n            x = x / 2;\n        }\n        i = i + 1;\n    }\n    return total;\n}`,
  },
  {
    id: "on2",
    label: "O(n²)",
    name: "Grid loop",
    color: "#9a6714",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    let mut total: Int = 0;\n    let mut i: Int = 0;\n    while (i < n) {\n        let mut j: Int = 0;\n        while (j < n) {\n            total = total + 1;\n            j = j + 1;\n        }\n        i = i + 1;\n    }\n    return total;\n}`,
  },
  {
    id: "o2n",
    label: "O(2ⁿ)",
    name: "Rec Fib",
    color: "#9e3434",
    defaultOn: true,
    body: `fn solve(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return solve(n - 1) + solve(n - 2);\n}`,
  },
];

export function createBigOPlate(ctx) {
  const cam = createIsoCamera({ cx: 432, cy: 266, yaw: 0.28, pitch: 0.48, scale: 1 });
  const local = {
    scale: "log",
    viewMode: "iso",
    maxN: 20,
    scrubN: 18,
    activeIds: new Set(BIG_O_CURVES.filter((c) => c.defaultOn).map((c) => c.id)),
    selectedId: "o2n",
    hoveredId: null,
    sources: Object.fromEntries(BIG_O_CURVES.map((c) => [c.id, c.body])),
    data: new Map(),
    drawerOpen: false,
    sweepToken: 0,
    rafId: null,
    sweepProgress: 1,
    diagnostics: null,
    detachOrbit: null,
  };

  let refs = {};

  function buildCases(body, maxN) {
    const cases = [];
    for (let n = 1; n <= maxN; n += 1) {
      cases.push({ n, source: `${body}\nsolve(${n});\n` });
    }
    return cases;
  }

  async function measureCurve(id, maxN) {
    return ctx.worker.sweep(buildCases(local.sources[id], maxN));
  }

  function stopAnim() {
    if (local.rafId) {
      cancelAnimationFrame(local.rafId);
      local.rafId = null;
    }
  }

  function syncScrubber() {
    if (!refs.nSlider) return;
    refs.nSlider.max = String(local.maxN);
    refs.nSlider.value = String(local.scrubN);
    if (refs.nBadge) refs.nBadge.textContent = `n = ${local.scrubN}`;
  }

  function applyFocus(id) {
    local.hoveredId = id;
    if (refs.svg) {
      refs.svg.classList.toggle("has-focus", Boolean(id));
      for (const el of refs.svg.querySelectorAll("[data-curve]")) {
        el.classList.toggle("is-focused", Boolean(id && el.dataset.curve === id));
      }
    }
    if (refs.cards) {
      for (const card of refs.cards.children) {
        card.classList.toggle("is-hovered", Boolean(id && card.dataset.curve === id));
      }
    }
  }

  async function runFullSweep(animate = true) {
    const token = ++local.sweepToken;
    stopAnim();
    local.diagnostics = null;
    if (refs.status) refs.status.textContent = `Sweeping n=1..${local.maxN}`;

    try {
      const ids = BIG_O_CURVES.map((c) => c.id);
      for (const id of ids) {
        if (token !== local.sweepToken) return;
        const results = await measureCurve(id, local.maxN);
        if (token !== local.sweepToken) return;
        local.data.set(id, results);
      }
      if (local.scrubN > local.maxN) local.scrubN = local.maxN;
      syncScrubber();
      if (refs.status) refs.status.textContent = `${ids.length * local.maxN} WASM runs`;
      if (animate && !prefersReducedMotion()) {
        startSweepAnim();
      } else {
        local.sweepProgress = 1;
        drawChart();
        renderReadout();
      }
    } catch (error) {
      if (token !== local.sweepToken) return;
      if (refs.status) refs.status.textContent = `Error: ${error.message}`;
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
    if (refs.status) refs.status.textContent = `Sweeping ${id}...`;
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
        if (refs.status) refs.status.textContent = "Compile error";
        return;
      }
      local.data.set(id, results);
      local.activeIds.add(id);
      if (refs.status) refs.status.textContent = `Updated ${id} (n=1..${local.maxN})`;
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
      local.sweepProgress = easeOutCubic(raw);
      drawChart();
      renderReadout();
      if (raw < 1) local.rafId = requestAnimationFrame(tick);
      else local.rafId = null;
    };
    local.rafId = requestAnimationFrame(tick);
  }

  function computeYBounds() {
    let maxVal = 100;
    for (const c of BIG_O_CURVES) {
      if (!local.activeIds.has(c.id)) continue;
      const pts = local.data.get(c.id) || [];
      for (const p of pts) {
        if (typeof p.steps === "number" && p.steps > maxVal) maxVal = p.steps;
      }
    }
    if (local.scale === "log") {
      const logMin = 1;
      const logMax = Math.max(3, Math.ceil(Math.log10(Math.max(maxVal * 1.18, 1000))));
      return { logMin, logMax, maxVal: Math.pow(10, logMax) };
    }
    const niceMax = Math.ceil((maxVal * 1.1) / 50) * 50;
    return { logMin: 0, logMax: 1, maxVal: Math.max(niceMax, 100) };
  }

  function drawIsoChart() {
    const svg = refs.svg;
    if (!svg) return;
    const W = 920;
    const H = 398;
    const bounds = computeYBounds();

    // Orbitable 3D world space centered at (0, 0):
    // u in [0,1] -> x in [-245, +245]
    // v in [0,1] -> y in [-135, +135] (back O(2^n) to front O(1))
    // z in [0,1] -> elevation [0, 178]
    const spanX = 480;
    const spanY = 260;
    const spanZ = 180;
    const proj = (u, v, z) => cam.proj((u - 0.5) * spanX, (v - 0.5) * spanY, z * spanZ);
    const depthOf = (u, v, z) => cam.depth((u - 0.5) * spanX, (v - 0.5) * spanY, z * spanZ);

    const zOf = (steps) => {
      const clamped = Math.max(1, steps);
      if (local.scale === "log") {
        const lg = Math.log10(clamped);
        return Math.max(0, Math.min(1, (lg - bounds.logMin) / Math.max(0.5, bounds.logMax - bounds.logMin)));
      }
      return Math.max(0, Math.min(1, clamped / bounds.maxVal));
    };

    const orderedCurves = BIG_O_CURVES.slice().reverse();
    const laneCount = orderedCurves.length;
    const laneV = (idx) => (laneCount <= 1 ? 0.5 : idx / (laneCount - 1));

    const gFloor = svgEl("g");
    gFloor.append(draftingChrome(W, H, "Drag to orbit 3D · Dbl-click reset · Click ribbon to focus", "top"));

    // 3D base plinth using full backface-culled isoBox3D so orbiting never turns inside out
    gFloor.append(
      isoBox3D(
        (x, y, z) => cam.proj(x, y, z),
        -spanX / 2,
        -spanY / 2,
        spanX / 2,
        spanY / 2,
        -10,
        0,
        { top: "#f7f7f5", left: "#eaecef", right: "#dfe3ea", stroke: "#d2d7df" },
        { strokeWidth: 1.05 },
      ),
    );

    // Back elevation wall (v=0)
    const f00 = proj(0, 0, 0);
    const f10 = proj(1, 0, 0);
    const backWallTop0 = proj(0, 0, 1);
    const backWallTop1 = proj(1, 0, 1);
    gFloor.append(
      svgEl("polygon", {
        points: `${f00.x.toFixed(1)},${f00.y.toFixed(1)} ${f10.x.toFixed(1)},${f10.y.toFixed(1)} ${backWallTop1.x.toFixed(1)},${backWallTop1.y.toFixed(1)} ${backWallTop0.x.toFixed(1)},${backWallTop0.y.toFixed(1)}`,
        fill: "rgba(255, 255, 255, 0.56)",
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

    if (bounds.maxVal >= FUEL_CAP * 0.75) {
      const zFuel = zOf(FUEL_CAP);
      const fa = proj(0, 0, zFuel);
      const fb = proj(1, 0, zFuel);
      gFloor.append(
        svgEl("line", { x1: fa.x, y1: fa.y, x2: fb.x, y2: fb.y, class: "viz-fuel-line" }),
        svgEl("text", { x: fa.x + 8, y: fa.y - 5, class: "viz-fuel-label" }, ["FUEL 2M"]),
      );
    }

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

    orderedCurves.forEach((_, idx) => {
      const v = laneV(idx);
      const a = proj(0, v, 0);
      const b = proj(1, v, 0);
      gFloor.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#eaedf2", "stroke-width": 0.9 }));
    });

    gFloor.append(
      svgEl("text", { x: 355, y: H - 8, class: "viz-axis-title", "text-anchor": "middle" }, ["Input size (n)"]),
      svgEl(
        "text",
        { x: 18, y: 165, class: "viz-axis-title", "text-anchor": "middle", transform: "rotate(-90 18 165)" },
        [local.scale === "log" ? "VM instructions (log₁₀)" : "VM instructions"],
      ),
    );

    const sweepMaxN = 1 + local.sweepProgress * (local.maxN - 1);
    const scrubU = (local.scrubN - 1) / Math.max(1, local.maxN - 1);

    // Translucent vertical scrub slice curtain at activeU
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
        stroke: "rgba(23, 25, 30, 0.34)",
        "stroke-width": 1.35,
        "stroke-dasharray": "4 3",
      }),
    );
    if (local.sweepProgress >= 1) {
      const bx = Math.max(26, Math.min(W - 26, s1.x));
      const by = Math.max(12, Math.min(H - 22, s1.y + 10));
      gOverlay.append(
        svgEl("rect", { x: bx - 22, y: by, width: 44, height: 18, rx: 4, fill: "#17191e" }),
        svgEl(
          "text",
          { x: bx, y: by + 12.5, fill: "#ffffff", class: "viz-crosshair-badge", "text-anchor": "middle" },
          [`n=${local.scrubN}`],
        ),
      );
    }

    const gRibbons = svgEl("g");
    const gLabels = svgEl("g");
    const endLabels = [];
    const ribbonThick = 0.022;

    // Sort ribbons back-to-front dynamically by camera depth
    const sortedLanes = orderedCurves
      .map((c, idx) => ({ c, v: laneV(idx), d: depthOf(0.5, laneV(idx), 0) }))
      .sort((a, b) => a.d - b.d);

    for (const { c, v } of sortedLanes) {
      if (!local.activeIds.has(c.id)) continue;
      const pts = (local.data.get(c.id) || []).filter((p) => typeof p.steps === "number");
      if (pts.length === 0) continue;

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

      if (topFront.length < 2) continue;
      const isSelected = c.id === local.selectedId;
      const rg = svgEl("g", {
        class: "viz-ribbon-group",
        "data-curve": c.id,
        style: "cursor:pointer",
      });
      rg.addEventListener("click", (e) => {
        e.stopPropagation();
        local.selectedId = c.id;
        syncDrawer();
        drawChart();
        renderReadout();
      });
      rg.addEventListener("pointerenter", () => applyFocus(c.id));
      rg.addEventListener("pointerleave", () => {
        if (local.hoveredId === c.id) applyFocus(null);
      });

      const wallPts = [
        ...topFront.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
        ...baseFront.slice().reverse().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
      ].join(" ");
      rg.append(
        svgEl("polygon", {
          points: wallPts,
          fill: c.color,
          "fill-opacity": isSelected ? 0.24 : 0.11,
        }),
      );

      const bevelPts = [
        ...topBack.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
        ...topFront.slice().reverse().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
      ].join(" ");
      rg.append(
        svgEl("polygon", {
          points: bevelPts,
          fill: c.color,
          "fill-opacity": isSelected ? 0.48 : 0.26,
        }),
      );

      const ridgeD = topFront.map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      rg.append(
        svgEl("path", {
          d: ridgeD,
          fill: "none",
          stroke: c.color,
          "stroke-width": isSelected ? 2.6 : 1.75,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );

      const endPt = topFront[topFront.length - 1];
      if (local.sweepProgress >= 0.98) {
        endLabels.push({
          id: c.id,
          label: c.label,
          color: c.color,
          isSelected,
          anchorX: endPt.x,
          anchorY: endPt.y,
          y: endPt.y,
        });
      }

      if (local.sweepProgress >= 1) {
        const pt = pts.find((p) => p.n === local.scrubN);
        if (pt) {
          const pos = proj(scrubU, v, zOf(pt.steps));
          const floorPos = proj(scrubU, v, 0);
          rg.append(
            svgEl("line", {
              x1: floorPos.x,
              y1: floorPos.y,
              x2: pos.x,
              y2: pos.y,
              stroke: c.color,
              "stroke-opacity": 0.45,
              "stroke-width": 1.1,
              "stroke-dasharray": "2 2",
            }),
            svgEl("circle", {
              cx: pos.x,
              cy: pos.y,
              r: isSelected ? 5.4 : 4,
              fill: "#ffffff",
              stroke: c.color,
              "stroke-width": 2.3,
            }),
          );
          if (pt.fuelTrapped) {
            rg.append(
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

      gRibbons.append(rg);
    }

    // Collision-resolved right-column labels in a clean top layer
    if (endLabels.length > 0) {
      const maxAnchorX = Math.max(...endLabels.map((e) => e.anchorX), f10.x);
      const labelX = Math.max(24, Math.min(W - 84, maxAnchorX + 24));
      endLabels.sort((a, b) => a.y - b.y);
      const minGap = 18;
      for (let i = 1; i < endLabels.length; i += 1) {
        if (endLabels[i].y - endLabels[i - 1].y < minGap) {
          endLabels[i].y = endLabels[i - 1].y + minGap;
        }
      }
      const maxLabelY = H - 24;
      if (endLabels[endLabels.length - 1].y > maxLabelY) {
        endLabels[endLabels.length - 1].y = maxLabelY;
        for (let i = endLabels.length - 2; i >= 0; i -= 1) {
          if (endLabels[i + 1].y - endLabels[i].y < minGap) {
            endLabels[i].y = endLabels[i + 1].y - minGap;
          }
        }
      }

      for (const item of endLabels) {
        const ly = Math.max(22, Math.min(maxLabelY, item.y));
        const tag = svgEl("g", {
          class: "viz-label-tag",
          "data-curve": item.id,
          style: "cursor:pointer",
        });
        tag.addEventListener("click", (e) => {
          e.stopPropagation();
          local.selectedId = item.id;
          syncDrawer();
          drawChart();
          renderReadout();
        });
        tag.addEventListener("pointerenter", () => applyFocus(item.id));
        tag.addEventListener("pointerleave", () => {
          if (local.hoveredId === item.id) applyFocus(null);
        });
        tag.append(
          svgEl("path", {
            d: `M${item.anchorX.toFixed(1)},${item.anchorY.toFixed(1)} L${(labelX - 8).toFixed(1)},${ly.toFixed(1)} L${(labelX - 2).toFixed(1)},${ly.toFixed(1)}`,
            fill: "none",
            stroke: item.color,
            "stroke-opacity": item.isSelected ? 0.8 : 0.42,
            "stroke-width": item.isSelected ? 1.3 : 1,
          }),
          svgEl("rect", {
            x: labelX,
            y: ly - 9,
            width: 74,
            height: 17,
            rx: 4,
            fill: "#fcfcfb",
            "fill-opacity": 0.94,
            stroke: item.isSelected ? item.color : "none",
            "stroke-width": 1,
          }),
          svgEl("text", { x: labelX + 5, y: ly + 3.5, fill: item.color, class: "viz-curve-tag" }, [item.label]),
        );
        gLabels.append(tag);
      }
    }

    svg.replaceChildren(gFloor, gOverlay, gRibbons, gLabels);
    applyFocus(local.hoveredId);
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
    gGrid.append(draftingChrome(W, H, "Drag across plot to inspect n"));
    if (local.scale === "log") {
      for (let exp = bounds.logMin; exp <= bounds.logMax; exp += 1) {
        const val = Math.pow(10, exp);
        const y = yOf(val);
        gGrid.append(
          svgEl("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, class: "viz-grid-line" }),
          svgEl("text", { x: pad.l - 10, y: y + 4, class: "viz-axis-label", "text-anchor": "end" }, [fmtCompact(val)]),
        );
      }
    } else {
      for (let i = 0; i <= 5; i += 1) {
        const val = (bounds.maxVal / 5) * i;
        const y = pad.t + plotH - (i / 5) * plotH;
        gGrid.append(
          svgEl("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, class: "viz-grid-line" }),
          svgEl("text", { x: pad.l - 10, y: y + 4, class: "viz-axis-label", "text-anchor": "end" }, [fmtCompact(val)]),
        );
      }
    }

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
      svgEl("text", { x: pad.l + plotW / 2, y: H - 5, class: "viz-axis-title", "text-anchor": "middle" }, ["Input size (n)"]),
      svgEl(
        "text",
        { x: 15, y: pad.t + plotH / 2, class: "viz-axis-title", "text-anchor": "middle", transform: `rotate(-90 15 ${pad.t + plotH / 2})` },
        [local.scale === "log" ? "VM instructions (log₁₀)" : "VM instructions"],
      ),
    );

    if (bounds.maxVal >= FUEL_CAP * 0.75) {
      const yFuel = yOf(FUEL_CAP);
      if (yFuel >= pad.t - 4 && yFuel <= pad.t + plotH) {
        gGrid.append(
          svgEl("line", { x1: pad.l, y1: yFuel, x2: W - pad.r, y2: yFuel, class: "viz-fuel-line" }),
          svgEl("text", { x: pad.l + 8, y: yFuel - 5, class: "viz-fuel-label" }, ["FUEL 2M"]),
        );
      }
    }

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
          const prev = visiblePts[visiblePts.length - 1];
          if (prev) {
            const frac = (sweepMaxN - prev.raw.n) / (p.n - prev.raw.n);
            visiblePts.push({
              x: sweepX,
              y: prev.y + (yOf(p.steps) - prev.y) * Math.max(0, Math.min(1, frac)),
              raw: null,
            });
          }
          break;
        }
      }
      if (visiblePts.length === 0) continue;

      const d = visiblePts.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const isSelected = c.id === local.selectedId;
      const cg = svgEl("g", { class: "viz-ribbon-group", "data-curve": c.id });
      cg.append(
        svgEl("path", {
          d,
          fill: "none",
          stroke: c.color,
          "stroke-width": isSelected ? 2.6 : 1.9,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );

      const last = visiblePts[visiblePts.length - 1];
      if (local.sweepProgress < 1) {
        cg.append(svgEl("circle", { cx: last.x, cy: last.y, r: 4, fill: c.color, stroke: "#ffffff", "stroke-width": 1.5 }));
      } else {
        endLabels.push({ id: c.id, label: c.label, color: c.color, y: last.y });
      }
      gCurves.append(cg);
    }

    endLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < endLabels.length; i += 1) {
      if (endLabels[i].y - endLabels[i - 1].y < 16) endLabels[i].y = endLabels[i - 1].y + 16;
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
            class: "viz-curve-tag viz-label-tag",
            "data-curve": item.id,
          },
          [item.label],
        ),
      );
    }

    const gOverlay = svgEl("g");
    if (local.sweepProgress < 1) {
      gOverlay.append(svgEl("line", { x1: sweepX, y1: pad.t, x2: sweepX, y2: pad.t + plotH, class: "viz-scanline" }));
    } else {
      const cx = xOf(local.scrubN);
      gOverlay.append(
        svgEl("line", { x1: cx, y1: pad.t, x2: cx, y2: pad.t + plotH, class: "viz-crosshair" }),
        svgEl("rect", { x: cx - 22, y: pad.t - 20, width: 44, height: 18, rx: 4, fill: "#17191e" }),
        svgEl("text", { x: cx, y: pad.t - 7.5, fill: "#ffffff", class: "viz-crosshair-badge", "text-anchor": "middle" }, [
          `n=${local.scrubN}`,
        ]),
      );
      for (const c of BIG_O_CURVES) {
        if (!local.activeIds.has(c.id)) continue;
        const pts = local.data.get(c.id) || [];
        const pt = pts.find((p) => p.n === local.scrubN);
        if (!pt || typeof pt.steps !== "number") continue;
        gOverlay.append(
          svgEl("circle", {
            cx,
            cy: yOf(pt.steps),
            r: c.id === local.selectedId ? 5.5 : 4.2,
            fill: "#ffffff",
            stroke: c.color,
            "stroke-width": 2.4,
          }),
        );
      }
    }

    const hit = svgEl("rect", { x: pad.l, y: pad.t, width: plotW, height: plotH, fill: "transparent", class: "viz-hit" });
    const scrubFromClientX = (clientX) => {
      if (local.sweepProgress < 1) return;
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const ratio = (svgX - pad.l) / plotW;
      const n = Math.max(1, Math.min(local.maxN, Math.round(1 + ratio * (local.maxN - 1))));
      if (n !== local.scrubN) {
        local.scrubN = n;
        syncScrubber();
        drawChart();
        renderReadout();
      }
    };
    hit.addEventListener("pointermove", (e) => scrubFromClientX(e.clientX));
    hit.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      scrubFromClientX(e.clientX);
    });

    svg.replaceChildren(gGrid, gCurves, gOverlay, hit);
    applyFocus(local.hoveredId);
  }

  function ensureCards() {
    if (!refs.cards || refs.cardMap) return;
    const cardMap = new Map();
    const nodes = BIG_O_CURVES.map((c) => {
      const ratioEl = htmlEl("span", { class: "viz-curve-ratio", text: "1x" });
      const stepsEl = htmlEl("span", { class: "viz-curve-steps", text: "..." });
      const card = htmlEl(
        "button",
        {
          type: "button",
          class: "viz-curve-card",
          "data-curve": c.id,
          "aria-pressed": "true",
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
            ratioEl,
          ]),
          htmlEl("span", { class: "viz-curve-name", text: c.name }),
          stepsEl,
        ],
      );
      card.addEventListener("pointerenter", () => applyFocus(c.id));
      card.addEventListener("pointerleave", () => {
        if (local.hoveredId === c.id) applyFocus(null);
      });
      cardMap.set(c.id, { card, ratioEl, stepsEl });
      return card;
    });
    refs.cardMap = cardMap;
    refs.cards.replaceChildren(...nodes);
  }

  function renderReadout() {
    if (!refs.cards) return;
    ensureCards();
    const inspectN =
      local.sweepProgress < 1
        ? Math.max(1, Math.round(1 + local.sweepProgress * (local.maxN - 1)))
        : local.scrubN;
    const basePts = local.data.get("o1") || [];
    const baseStep = basePts.find((p) => p.n === inspectN)?.steps || 14;

    for (const c of BIG_O_CURVES) {
      const entry = refs.cardMap.get(c.id);
      if (!entry) continue;
      const active = local.activeIds.has(c.id);
      const selected = local.selectedId === c.id;
      const pts = local.data.get(c.id) || [];
      const pt = pts.find((p) => p.n === inspectN);
      const steps = pt && typeof pt.steps === "number" ? pt.steps : null;
      const ratio = steps && baseStep ? steps / baseStep : null;
      const trap = Boolean(pt && pt.fuelTrapped);

      entry.card.classList.toggle("is-on", active);
      entry.card.classList.toggle("is-selected", selected);
      entry.card.classList.toggle("is-hovered", local.hoveredId === c.id);
      entry.card.setAttribute("aria-pressed", String(active));
      entry.ratioEl.textContent = trap ? "TRAP" : ratio && ratio >= 1.5 ? `${fmtCompact(ratio)}x` : "1x";
      entry.stepsEl.classList.toggle("is-trap", trap);
      entry.stepsEl.textContent = steps !== null ? `${fmtInt(steps)} ops` : "...";
    }
  }

  function syncDrawer() {
    if (!refs.codeEditor) return;
    const curve = BIG_O_CURVES.find((c) => c.id === local.selectedId) || BIG_O_CURVES[0];
    refs.codeEditor.value = local.sources[curve.id];
    if (refs.drawerTabs) {
      for (const btn of refs.drawerTabs.children) btn.classList.toggle("is-active", btn.dataset.curve === curve.id);
    }
  }

  function mount(root) {
    const viewSeg = makeSegmented(
      [
        { id: "iso", label: "3D Iso" },
        { id: "2d", label: "2D Plot" },
      ],
      () => local.viewMode,
      (v) => {
        local.viewMode = v;
        drawChart();
      },
    );

    const scaleSeg = makeSegmented(
      [
        { id: "log", label: "Log₁₀" },
        { id: "linear", label: "Linear" },
      ],
      () => local.scale,
      (v) => {
        local.scale = v;
        drawChart();
      },
    );

    const rangeSeg = makeSegmented(
      [
        { id: "16", label: "n<=16" },
        { id: "20", label: "n<=20" },
        { id: "25", label: "n<=25" },
      ],
      () => String(local.maxN),
      (v) => {
        local.maxN = Number(v);
        runFullSweep(true);
      },
    );

    const svg = svgEl("svg", {
      class: "viz-svg viz-orbitable",
      viewBox: "0 0 920 398",
      role: "img",
      "aria-label": "Measured Muninn VM instructions plotted against input size n",
    });

    local.detachOrbit = attachOrbitDrag(svg, cam, drawChart, {
      enabled: () => local.viewMode === "iso",
      minPitch: 0.34,
      maxPitch: 0.72,
      minYaw: 0.06,
      maxYaw: 0.56,
    });

    const nBadge = htmlEl("span", { class: "viz-event-caption", text: `n = ${local.scrubN}` });
    const nSlider = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "1",
      max: String(local.maxN),
      value: String(local.scrubN),
      "aria-label": "Inspect input size n",
      onInput: (e) => {
        local.scrubN = Number(e.target.value);
        syncScrubber();
        const pts = local.data.get(local.selectedId) || [];
        const pt = pts.find((p) => p.n === local.scrubN);
        if (pt && pt.steps) vizAudio.tone(Math.min(1, Math.log10(Math.max(10, pt.steps)) / 6), { dur: 0.08 });
        drawChart();
        renderReadout();
      },
    });
    const status = htmlEl("span", { class: "viz-meta-line", text: "Sweeping..." });
    const cards = htmlEl("div", { class: "viz-curve-grid" });

    const codeEditor = htmlEl("textarea", {
      class: "viz-code-area",
      rows: "8",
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
            text: "Playground ↗",
            onClick: () => {
              const src = `${local.sources[local.selectedId]}\nprint(solve(${local.scrubN}));\nsolve(${local.scrubN});\n`;
              ctx.openInPlayground(src, `${local.selectedId}.mun`);
            },
          }),
        ]),
      ]),
      codeEditor,
      codeError,
    ]);

    const toggleDrawerBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: local.drawerOpen ? "Hide code" : "Edit Muninn",
      onClick: () => {
        local.drawerOpen = !local.drawerOpen;
        drawerBody.hidden = !local.drawerOpen;
        toggleDrawerBtn.textContent = local.drawerOpen ? "Hide code" : "Edit Muninn";
      },
    });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [viewSeg, scaleSeg, rangeSeg]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", { type: "button", class: "viz-btn", text: "Replay", onClick: () => startSweepAnim() }),
        toggleDrawerBtn,
      ]),
    ]);

    const scrubRow = htmlEl("div", { class: "viz-transport-bar" }, [nBadge, nSlider, status]);

    refs = { svg, cards, status, codeEditor, codeError, drawerTabs, nSlider, nBadge };
    syncDrawer();

    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
        scrubRow,
        cards,
        drawerBody,
      ]),
    );
    runFullSweep(true);
  }

  return {
    title: "Big O",
    engine: "muninn.wasm",
    mount,
    unmount() {
      local.sweepToken += 1;
      stopAnim();
      if (local.detachOrbit) local.detachOrbit();
    },
    reset() {
      cam.reset();
      startSweepAnim();
    },
  };
}

/* ========================================================================== */
/* Plate 06: Recursion & Memoization Reuse Arcs (muninn.wasm)                 */
/* ========================================================================== */

const RECURSION_PRESETS = [
  {
    id: "fib6",
    label: "fib(6)",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(6);`,
  },
  {
    id: "fib5",
    label: "fib(5)",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(5);`,
  },
  {
    id: "fib7",
    label: "fib(7)",
    source: `fn fib(n: Int) -> Int {\n    if (n < 2) {\n        return n;\n    }\n    return fib(n - 1) + fib(n - 2);\n}\n\nfib(7);`,
  },
  {
    id: "trib5",
    label: "trib(5)",
    source: `fn trib(n: Int) -> Int {\n    if (n < 2) {\n        return 0;\n    }\n    if (n == 2) {\n        return 1;\n    }\n    return trib(n - 1) + trib(n - 2) + trib(n - 3);\n}\n\ntrib(5);`,
  },
  {
    id: "ways5",
    label: "ways(5)",
    source: `fn ways(n: Int) -> Int {\n    if (n <= 1) {\n        return 1;\n    }\n    return ways(n - 1) + ways(n - 2);\n}\n\nways(5);`,
  },
  {
    id: "pow",
    label: "pow(2, 13)",
    source: `fn fast_pow(base: Int, exp: Int) -> Int {\n    if (exp == 0) {\n        return 1;\n    }\n    let half: Int = fast_pow(base, exp / 2);\n    let rem: Int = exp - (exp / 2) * 2;\n    if (rem == 0) {\n        return half * half;\n    }\n    return half * half * base;\n}\n\nfast_pow(2, 13);`,
  },
];

function extractCallTree(traceResult) {
  const functions = (traceResult.init && traceResult.init.functions) || [];
  const arityById = new Map(functions.map((f) => [f.id, f.arity || 0]));
  const snapshots = traceResult.snapshots || [];

  const nodes = [];
  const events = [];
  const openStack = [];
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
      });
    }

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
        memoState: "compute",
        memoOriginId: null,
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
      });
    }
  }

  // Track origin node ID for each memoized key so HIT nodes can arc directly back to their cache source!
  const cachedOrigin = new Map();
  function markMemo(id, ancestorPruned) {
    const node = nodes[id];
    if (ancestorPruned) {
      node.memoState = "pruned";
      for (const cid of node.children) markMemo(cid, true);
      return;
    }
    if (cachedOrigin.has(node.callKey)) {
      node.memoState = "hit";
      node.memoOriginId = cachedOrigin.get(node.callKey);
      for (const cid of node.children) markMemo(cid, true);
      return;
    }
    node.memoState = "compute";
    for (const cid of node.children) markMemo(cid, false);
    cachedOrigin.set(node.callKey, id);
  }
  for (const n of nodes) {
    if (n.parentId === null) markMemo(n.id, false);
  }

  const finalSnap = snapshots[snapshots.length - 1];
  const prunedCount = nodes.filter((n) => n.memoState === "pruned").length;

  return {
    nodes,
    events,
    peakDepth,
    uniqueCount: seenCounts.size,
    prunedCount,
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

  const padX = 64;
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

export function createRecursionPlate(ctx) {
  const local = {
    presetId: "fib6",
    tree: null,
    coords: new Map(),
    cursor: 0,
    playing: true,
    speed: 1,
    highlightRepeats: true,
    memoOverlay: false,
    hoveredKey: null,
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
      const ev = local.tree.events[local.cursor];
      if (ev) {
        const node = local.tree.nodes[ev.nodeId];
        const depthNorm = node ? Math.min(1, node.depth / Math.max(1, local.tree.peakDepth)) : 0.4;
        vizAudio.tone(ev.kind === "call" ? 0.25 + depthNorm * 0.55 : 0.75 - depthNorm * 0.4, {
          type: ev.kind === "return" ? "triangle" : "sine",
          dur: 0.11,
        });
      }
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

  function applyHoverKey(key) {
    local.hoveredKey = key;
    if (refs.svg) {
      for (const el of refs.svg.querySelectorAll("[data-call-key]")) {
        el.classList.toggle("is-key-match", Boolean(key && el.dataset.callKey === key));
      }
    }
    if (refs.memoGrid) {
      for (const chip of refs.memoGrid.children) {
        chip.classList.toggle("is-hot", Boolean(key && chip.dataset.callKey === key));
      }
    }
  }

  function animateEdgePulse(from, to, color, label) {
    if (prefersReducedMotion() || !refs.pulseLayer) return;
    if (local.pulseRaf) cancelAnimationFrame(local.pulseRaf);
    const midY = (from.y + to.y) / 2;
    const p1 = { x: from.x, y: midY };
    const p2 = { x: to.x, y: midY };

    const group = svgEl("g");
    group.append(svgEl("circle", { r: 5, fill: color, stroke: "#ffffff", "stroke-width": 1.6 }));
    if (label) {
      group.append(
        svgEl("rect", { x: -16, y: -22, width: 32, height: 16, rx: 4, fill: color }),
        svgEl("text", { x: 0, y: -11, fill: "#ffffff", "text-anchor": "middle", class: "viz-pulse-label" }, [label]),
      );
    }
    refs.pulseLayer.replaceChildren(group);

    const dur = Math.min(580, Math.round(540 / local.speed));
    const t0 = performance.now();
    const tick = (now) => {
      const raw = Math.min(1, (now - t0) / dur);
      const pt = evalCubicBezier(from, p1, p2, to, easeOutCubic(raw));
      group.setAttribute("transform", `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
      group.setAttribute("opacity", raw > 0.85 ? String((1 - raw) / 0.15) : "1");
      if (raw < 1) local.pulseRaf = requestAnimationFrame(tick);
      else {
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
    const gMemoArcs = svgEl("g");
    const gNodes = svgEl("g");
    const pulseLayer = svgEl("g");
    refs.pulseLayer = pulseLayer;

    gStrata.append(draftingChrome(800, 380, "Hover node for duplicates · Click to jump"));

    let minTreeX = Infinity;
    let maxTreeX = -Infinity;
    const depthYs = new Map();
    for (const node of nodes) {
      const p = local.coords.get(node.id);
      if (!p) continue;
      if (p.x < minTreeX) minTreeX = p.x;
      if (p.x > maxTreeX) maxTreeX = p.x;
      if (!depthYs.has(node.depth)) depthYs.set(node.depth, p.y);
    }
    const spanCenter = Number.isFinite(minTreeX) ? (minTreeX + maxTreeX) / 2 : 400;
    const halfSpan = Math.max(120, (maxTreeX - minTreeX) / 2 + 44);
    const sx0 = Math.max(46, spanCenter - halfSpan);
    const sx1 = Math.min(776, spanCenter + halfSpan);

    for (const [depth, dy] of [...depthYs.entries()].sort((a, b) => a[0] - b[0])) {
      const isCurDepth = ev && ev.stack.length - 1 === depth;
      gStrata.append(
        svgEl("polygon", {
          points: `${(sx0 + 10).toFixed(1)},${(dy - 4).toFixed(1)} ${sx1.toFixed(1)},${(dy - 4).toFixed(1)} ${(sx1 - 14).toFixed(1)},${(dy + 12).toFixed(1)} ${(sx0 - 4).toFixed(1)},${(dy + 12).toFixed(1)}`,
          fill: isCurDepth ? "rgba(53, 86, 130, 0.055)" : "rgba(23, 25, 30, 0.018)",
          stroke: isCurDepth ? "rgba(53, 86, 130, 0.24)" : "#eceef2",
          "stroke-width": isCurDepth ? 1 : 0.8,
        }),
        svgEl(
          "text",
          { x: Math.max(14, sx0 - 24).toFixed(1), y: dy + 4, class: "viz-axis-label", fill: isCurDepth ? "#355682" : "#98a0ac" },
          [`D${depth + 1}`],
        ),
      );
    }

    for (const node of nodes) {
      if (node.parentId === null) continue;
      const entered = node.enterEvent <= local.cursor;
      const pPos = local.coords.get(node.parentId);
      const cPos = local.coords.get(node.id);
      if (!pPos || !cPos) continue;
      const midY = (pPos.y + cPos.y) / 2;
      const d = `M${pPos.x.toFixed(1)},${pPos.y.toFixed(1)} C${pPos.x.toFixed(1)},${midY.toFixed(1)} ${cPos.x.toFixed(1)},${midY.toFixed(1)} ${cPos.x.toFixed(1)},${cPos.y.toFixed(1)}`;
      const onActiveEdge = ev && ev.nodeId === node.id;
      const returned = node.exitEvent <= local.cursor;
      const isPruned = local.memoOverlay && node.memoState === "pruned";
      const isCacheHit = local.memoOverlay && node.memoState === "hit";
      const isRepeat = !local.memoOverlay && local.highlightRepeats && node.occurrence > 1;

      gEdges.append(
        svgEl("path", {
          d,
          fill: "none",
          stroke: isPruned
            ? "#e6e8ee"
            : !entered
              ? "#eceef2"
              : isCacheHit
                ? "#7cb7b4"
                : onActiveEdge
                  ? ev.kind === "return"
                    ? "#1d6468"
                    : "#355682"
                  : isRepeat
                    ? "#e4bcbc"
                    : returned
                      ? "#b8c9dc"
                      : "#96aec9",
          "stroke-width": onActiveEdge && !isPruned ? 2.4 : entered && !isPruned ? 1.5 : 1,
          "stroke-dasharray": !entered || isPruned || isCacheHit ? "3 3" : null,
          opacity: isPruned ? 0.42 : 1,
        }),
      );

      // Curved teal DP cache-reuse arcs connecting HIT nodes straight back to their computed origin
      if (isCacheHit && node.memoOriginId !== null) {
        const origPos = local.coords.get(node.memoOriginId);
        if (origPos) {
          const arcMidX = (cPos.x + origPos.x) / 2;
          const arcLiftY = Math.min(cPos.y, origPos.y) - 34;
          gMemoArcs.append(
            svgEl("path", {
              class: "viz-memo-arc",
              "data-call-key": node.callKey,
              d: `M${cPos.x.toFixed(1)},${(cPos.y - nodeR).toFixed(1)} Q${arcMidX.toFixed(1)},${arcLiftY.toFixed(1)} ${origPos.x.toFixed(1)},${(origPos.y - nodeR).toFixed(1)}`,
              fill: "none",
              stroke: "#1d6468",
              "stroke-opacity": 0.36,
              "stroke-width": 1.25,
              "stroke-dasharray": "4 3",
              "pointer-events": "none",
            }),
          );
        }
      }
    }

    for (const node of nodes) {
      const pos = local.coords.get(node.id);
      if (!pos) continue;
      const entered = node.enterEvent <= local.cursor;
      const returned = node.exitEvent <= local.cursor;
      const isActive = node.id === activeNodeId;
      const onStack = ev && ev.stack.includes(node.id);
      const isPruned = local.memoOverlay && node.memoState === "pruned";
      const isCacheHit = local.memoOverlay && node.memoState === "hit";
      const isRepeat = !local.memoOverlay && local.highlightRepeats && node.occurrence > 1;

      const g = svgEl("g", {
        transform: `translate(${pos.x.toFixed(1)},${pos.y.toFixed(1)})`,
        class: `viz-tree-node${entered ? " is-live" : " is-pending"}${isActive ? " is-active" : ""}`,
        "data-call-key": node.callKey,
        "data-node-id": String(node.id),
        style: "cursor:pointer",
        opacity: isPruned ? 0.25 : 1,
      });
      g.addEventListener("click", () => {
        local.playing = false;
        stopTimers();
        local.cursor = node.enterEvent;
        renderStep(false);
      });
      g.addEventListener("pointerenter", () => applyHoverKey(node.callKey));
      g.addEventListener("pointerleave", () => {
        if (local.hoveredKey === node.callKey) applyHoverKey(null);
      });

      if (isActive && !isPruned) {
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

      if (isCacheHit) {
        fill = "#e7f6f5";
        stroke = "#1d6468";
        textFill = "#14494c";
      } else if (entered && !isPruned) {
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

      g.append(
        svgEl("ellipse", {
          class: "viz-node-rim",
          cx: 0,
          cy: nodeR * 0.22 + 4.5,
          rx: nodeR * 0.96,
          ry: nodeR * 0.88,
          fill: isCacheHit
            ? "#cbe6e5"
            : entered && !isPruned
              ? isRepeat
                ? "#e8c4c4"
                : isActive
                  ? "#bfd0e5"
                  : "#dce1e8"
              : "#f0f2f5",
          stroke: entered && !isPruned ? stroke : "#e2e5eb",
          "stroke-width": 0.9,
        }),
        svgEl("circle", {
          class: "viz-node-body",
          r: nodeR,
          fill,
          stroke,
          "stroke-width": isActive ? 2.2 : 1.4,
          "stroke-dasharray": isCacheHit ? "3 2" : null,
        }),
      );

      const shortArg = node.args.join(",");
      g.append(
        svgEl(
          "text",
          {
            y: ((returned && !isPruned) || isCacheHit) && !dense ? -1 : 4,
            "text-anchor": "middle",
            fill: textFill,
            class: dense ? "viz-node-arg-sm" : "viz-node-arg",
          },
          [shortArg],
        ),
      );

      if (isCacheHit && !dense) {
        g.append(svgEl("text", { y: 11, "text-anchor": "middle", fill: "#1d6468", class: "viz-node-ret" }, ["HIT"]));
      } else if (returned && node.returnValue !== null && !dense && !isPruned) {
        g.append(
          svgEl("text", { y: 11, "text-anchor": "middle", fill: isRepeat ? "#9e3434" : "#1d6468", class: "viz-node-ret" }, [
            `=${node.returnValue}`,
          ]),
        );
      }

      if (entered && isRepeat && !dense) {
        g.append(
          svgEl("text", { x: nodeR - 2, y: -nodeR + 5, fill: "#9e3434", class: "viz-repeat-tag" }, [`x${node.occurrence}`]),
        );
      }

      gNodes.append(g);
    }

    refs.svg.replaceChildren(gStrata, gEdges, gMemoArcs, gNodes, pulseLayer);

    if (animatePulse && ev && ev.parentId !== null) {
      const pPos = local.coords.get(ev.parentId);
      const cPos = local.coords.get(ev.nodeId);
      if (pPos && cPos) {
        if (ev.kind === "call") animateEdgePulse(pPos, cPos, "#355682", null);
        else animateEdgePulse(cPos, pPos, "#1d6468", ev.returnValue);
      }
    }

    const seenSoFar = new Set();
    let callsSoFar = 0;
    let repeatsSoFar = 0;
    const computedCache = new Map();
    for (const node of nodes) {
      if (node.enterEvent <= local.cursor) {
        callsSoFar += 1;
        if (seenSoFar.has(node.callKey)) repeatsSoFar += 1;
        seenSoFar.add(node.callKey);
      }
      if (node.exitEvent <= local.cursor && !computedCache.has(node.callKey)) {
        computedCache.set(node.callKey, node.returnValue);
      }
    }

    if (refs.stats) {
      const repeatPct = callsSoFar > 0 ? Math.round((repeatsSoFar / callsSoFar) * 100) : 0;
      refs.stats.replaceChildren(
        statPill("Calls", `${callsSoFar} / ${nodes.length}`),
        local.memoOverlay
          ? statPill("DP Pruned", `${local.tree.prunedCount} saved`, "teal")
          : statPill("Redundant", `${repeatsSoFar} (${repeatPct}%)`, repeatsSoFar > 0 ? "warn" : ""),
        statPill("Depth", `${ev ? ev.stack.length : 0} / ${local.tree.peakDepth}`),
        statPill("VM Steps", fmtInt(ev ? ev.steps : 0)),
      );
    }

    if (refs.stackList && ev) {
      const activeFrames = ev.stack.map((id) => nodes[id]);
      if (activeFrames.length === 0) {
        refs.stackList.replaceChildren(
          htmlEl("li", { class: "viz-stack-empty", text: `Return ${local.tree.finalValue ?? ""}` }),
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
                  class: `viz-stack-frame${idx === 0 ? " is-top" : ""}${local.highlightRepeats && !local.memoOverlay && node.occurrence > 1 ? " is-repeat" : ""}`,
                },
                [
                  htmlEl("span", { class: "viz-frame-call", text: node.callKey }),
                  htmlEl("span", {
                    class: "viz-frame-meta",
                    text: node.occurrence > 1 ? `x${node.occurrence}` : `D${node.depth + 1}`,
                  }),
                ],
              ),
            ),
        );
      }
    }

    if (refs.memoDock) {
      refs.memoDock.hidden = !local.memoOverlay;
      if (local.memoOverlay) {
        const entries = [...computedCache.entries()];
        refs.memoGrid.replaceChildren(
          ...(entries.length > 0
            ? entries.map(([k, v]) => {
                const chip = htmlEl("button", {
                  type: "button",
                  class: `viz-memo-chip${local.hoveredKey === k ? " is-hot" : ""}`,
                  "data-call-key": k,
                  text: `${k}=${v}`,
                  onClick: () => {
                    const target = nodes.find((n) => n.callKey === k);
                    if (!target) return;
                    local.playing = false;
                    stopTimers();
                    local.cursor = target.enterEvent;
                    renderStep(false);
                  },
                });
                chip.addEventListener("pointerenter", () => applyHoverKey(k));
                chip.addEventListener("pointerleave", () => {
                  if (local.hoveredKey === k) applyHoverKey(null);
                });
                return chip;
              })
            : [htmlEl("span", { class: "viz-local-none", text: "empty" })]),
        );
      }
    }

    if (refs.eventCaption && ev) {
      const node = nodes[ev.nodeId];
      refs.eventCaption.textContent =
        ev.kind === "call" ? `call ${node.callKey}` : `ret ${node.returnValue} <- ${node.callKey}`;
    }

    applyHoverKey(local.hoveredKey);
    syncControls();
  }

  async function loadPreset(presetId) {
    const preset = RECURSION_PRESETS.find((p) => p.id === presetId) || RECURSION_PRESETS[0];
    local.presetId = preset.id;
    local.hoveredKey = null;
    const token = ++local.loadToken;
    stopTimers();

    if (refs.presetBar) {
      for (const b of refs.presetBar.children) b.classList.toggle("is-active", b.dataset.preset === preset.id);
    }
    if (refs.eventCaption) refs.eventCaption.textContent = `Tracing ${preset.label}...`;

    const res = await ctx.worker.trace(preset.source, 3600);
    if (token !== local.loadToken) return;
    local.tree = extractCallTree(res);
    local.coords = layoutCallTree(local.tree.nodes, 800, 380);
    local.cursor = 0;
    local.playing = !prefersReducedMotion();
    renderStep(false);
    if (local.playing) scheduleNext();
  }

  function togglePlay() {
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
  }

  function stepBy(delta) {
    if (!local.tree) return;
    local.playing = false;
    stopTimers();
    local.cursor = Math.max(0, Math.min(local.tree.events.length - 1, local.cursor + delta));
    renderStep(delta > 0);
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

    const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
    const stepBack = htmlEl("button", { type: "button", class: "viz-btn", text: "Prev", onClick: () => stepBy(-1) });
    const stepFwd = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });

    const speedSeg = makeSegmented(
      [
        { id: "0.5", label: "0.5x" },
        { id: "1", label: "1x" },
        { id: "2", label: "2x" },
      ],
      () => String(local.speed),
      (v) => {
        local.speed = Number(v);
      },
    );

    const overlaySeg = makeSegmented(
      [
        { id: "repeats", label: "Repeats" },
        { id: "memo", label: "Memo DP" },
        { id: "clean", label: "Clean" },
      ],
      () => (local.memoOverlay ? "memo" : local.highlightRepeats ? "repeats" : "clean"),
      (v) => {
        local.memoOverlay = v === "memo";
        local.highlightRepeats = v === "repeats";
        renderStep(false);
      },
    );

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
    const memoGrid = htmlEl("div", { class: "viz-memo-grid" });
    const memoDock = htmlEl("div", { class: "viz-memo-dock", hidden: !local.memoOverlay }, [
      htmlEl("h3", { class: "viz-rail-title", text: "DP Memo Table" }),
      memoGrid,
    ]);
    const eventCaption = htmlEl("p", { class: "viz-event-caption", text: "Tracing..." });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [presetBar]),
      htmlEl("div", { class: "viz-toolbar-group" }, [overlaySeg, speedSeg]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Playground ↗",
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
        htmlEl("h3", { class: "viz-rail-title", text: "Call Stack" }),
        stackList,
        memoDock,
      ]),
    ]);

    refs = { svg, playBtn, scrubber, stats, stackList, memoDock, memoGrid, eventCaption, presetBar };
    root.replaceChildren(htmlEl("div", { class: "viz-card" }, [toolbar, stats, layout, transport]));
    loadPreset(local.presetId);
  }

  return {
    title: "Recursion",
    engine: "muninn.wasm",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimers();
    },
    togglePlay,
    stepBy,
    reset() {
      loadPreset(local.presetId);
    },
  };
}

/* ========================================================================== */
/* Plate 07: Orbitable Euclid GCD + Golden Spiral + Binary Search (muninn.wasm)*/
/* ========================================================================== */

const EUCLID_PRESETS = [
  { id: "classic", a: 1071, b: 462, label: "1071, 462" },
  { id: "fib89", a: 89, b: 55, label: "89, 55" },
  { id: "fib144", a: 144, b: 89, label: "144, 89" },
  { id: "muninn", a: 84, b: 30, label: "84, 30" },
];

function makeEuclidSource(a, b) {
  return `fn gcd(a: Int, b: Int) -> Int {\n    let mut x: Int = a;\n    let mut y: Int = b;\n    while (y != 0) {\n        let quotient: Int = x / y;\n        let remainder: Int = x - quotient * y;\n        print(x);\n        print(y);\n        print(quotient);\n        print(remainder);\n        x = y;\n        y = remainder;\n    }\n    return x;\n}\n\ngcd(${a}, ${b});\n`;
}

function makeBSearchSource(n, target) {
  return `fn bsearch(n: Int, target: Int) -> Int {\n    let mut lo: Int = 0;\n    let mut hi: Int = n - 1;\n    while (lo <= hi) {\n        let mid: Int = lo + (hi - lo) / 2;\n        let val: Int = mid * 3 + 2;\n        print(lo);\n        print(mid);\n        print(hi);\n        print(val);\n        if (val == target) {\n            return mid;\n        }\n        if (val < target) {\n            lo = mid + 1;\n        } else {\n            hi = mid - 1;\n        }\n    }\n    return -1;\n}\n\nbsearch(${n}, ${target});\n`;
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

  return { outer: { x: originX, y: originY, w: rectW, h: rectH }, squares, phaseRects };
}

export function createEuclidPlate(ctx) {
  const cam = createIsoCamera({ cx: 440, cy: 196, yaw: Math.PI / 4, pitch: 0.54, scale: 1 });
  const local = {
    subMode: "euclid",
    a: 1071,
    b: 462,
    viewMode: "iso",
    showSpiral: false,
    phases: [],
    totalSteps: 0,
    gcd: 0,
    geom: null,
    shownSquares: 0,
    playing: true,
    timerId: null,
    loadToken: 0,
    detachOrbit: null,
    // Binary search state + 60fps collapse transition
    bsCount: 16,
    bsTarget: 35,
    bsFrames: [],
    bsCursor: 0,
    bsPrevFrame: null,
    bsAnimT: 1,
    bsRaf: null,
    bsFound: -1,
    bsSteps: 0,
  };

  let refs = {};

  function stopTimer() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    if (local.bsRaf) {
      cancelAnimationFrame(local.bsRaf);
      local.bsRaf = null;
    }
  }

  function animateBSearchStep(prevFrame) {
    if (local.bsRaf) cancelAnimationFrame(local.bsRaf);
    if (prefersReducedMotion() || !prevFrame) {
      local.bsPrevFrame = null;
      local.bsAnimT = 1;
      renderBSearch();
      return;
    }
    local.bsPrevFrame = prevFrame;
    local.bsAnimT = 0;
    const dur = 420;
    const t0 = performance.now();
    const tick = (now) => {
      local.bsAnimT = Math.min(1, (now - t0) / dur);
      renderBSearch();
      if (local.bsAnimT < 1) local.bsRaf = requestAnimationFrame(tick);
      else {
        local.bsPrevFrame = null;
        local.bsRaf = null;
      }
    };
    local.bsRaf = requestAnimationFrame(tick);
  }

  function scheduleNext() {
    if (local.timerId) clearTimeout(local.timerId);
    if (!local.playing) return;
    if (local.subMode === "euclid") {
      if (!local.geom || local.shownSquares >= local.geom.squares.length) {
        local.playing = false;
        syncControls();
        vizAudio.chord([0, 2, 4], 0.036, 0.28);
        return;
      }
      local.timerId = setTimeout(() => {
        local.shownSquares += 1;
        vizAudio.tone(1 - local.shownSquares / Math.max(1, local.geom.squares.length), { dur: 0.14 });
        renderActive();
        scheduleNext();
      }, 620);
    } else {
      if (local.bsCursor >= local.bsFrames.length - 1) {
        local.playing = false;
        syncControls();
        return;
      }
      local.timerId = setTimeout(() => {
        const prev = local.bsFrames[local.bsCursor];
        local.bsCursor += 1;
        const cur = local.bsFrames[local.bsCursor];
        if (cur && cur.val === local.bsTarget) vizAudio.chord([0, 4, 7], 0.04, 0.3);
        else vizAudio.tone(cur ? cur.mid / Math.max(1, local.bsCount) : 0.5, { dur: 0.12 });
        animateBSearchStep(prev);
        scheduleNext();
      }, 820);
    }
  }

  function syncControls() {
    if (!refs.playBtn) return;
    if (local.subMode === "euclid") {
      const len = local.geom ? local.geom.squares.length : 0;
      const done = local.shownSquares >= len;
      refs.playBtn.textContent = local.playing ? "Pause" : done ? "Replay" : "Play";
      if (refs.scrubber) {
        refs.scrubber.max = String(len);
        refs.scrubber.value = String(local.shownSquares);
      }
    } else {
      const maxIdx = Math.max(0, local.bsFrames.length - 1);
      const done = local.bsCursor >= maxIdx;
      refs.playBtn.textContent = local.playing ? "Pause" : done ? "Replay" : "Play";
      if (refs.scrubber) {
        refs.scrubber.max = String(maxIdx);
        refs.scrubber.value = String(local.bsCursor);
      }
    }
  }

  function activePhaseIndex() {
    if (!local.geom || local.geom.squares.length === 0 || local.shownSquares === 0) return 0;
    const idx = Math.min(local.shownSquares - 1, local.geom.squares.length - 1);
    return local.geom.squares[idx].phaseIndex;
  }

  function renderEuclid() {
    if (!local.geom || !refs.svg) return;
    const { outer, squares, phaseRects } = local.geom;
    const activePhase = activePhaseIndex();
    const isComplete = local.shownSquares >= squares.length;

    const palette = [
      { top: "#eef3f9", left: "#dfe9f5", right: "#c7d8ec", stroke: "#355682", text: "#254063" },
      { top: "#f6f6f4", left: "#ecece8", right: "#dcdcd6", stroke: "#666e7b", text: "#363c46" },
      { top: "#ebf6f6", left: "#d7ecec", right: "#bcdada", stroke: "#1d6468", text: "#154b4e" },
      { top: "#fbf4e6", left: "#f4e6cc", right: "#e6d0a8", stroke: "#9a6714", text: "#6e490d" },
    ];

    const g = svgEl("g");

    if (local.viewMode === "iso") {
      g.append(draftingChrome(880, 360, "Drag to orbit 3D · Dbl-click reset · Click slab to jump"));
      const maxLog = Math.max(1, Math.log2(Math.max(local.a, local.b) + 1));
      const aspect = outer.h / Math.max(1, outer.w);
      const maxBlockH = 44;
      const trayDepth = 10;

      // Auto-fit into centered world coordinates for full 360° orbitability
      const isoSum = 530;
      const isoW = isoSum / (1 + aspect);
      const isoH = isoW * aspect;

      const worldX = (px) => ((px - outer.x) / Math.max(1, outer.w) - 0.5) * isoW;
      const worldY = (py) => ((py - outer.y) / Math.max(1, outer.h) - 0.5) * isoH;
      const proj = (px, py, z = 0) => cam.proj(worldX(px), worldY(py), z);
      const depthOf = (px, py, z = 0) => cam.depth(worldX(px), worldY(py), z);

      // 3D tray plinth
      g.append(
        isoBox3D(
          proj,
          outer.x,
          outer.y,
          outer.x + outer.w,
          outer.y + outer.h,
          -trayDepth,
          0,
          { top: "#f8f8f6", left: "#ebedf1", right: "#dfe3ea", stroke: "#c9cfd9" },
          { strokeWidth: 1.15 },
        ),
      );

      // Dynamic outward-normal dimension labels pinned cleanly outside front-facing tray edges
      const t00 = proj(outer.x, outer.y, -trayDepth);
      const t10 = proj(outer.x + outer.w, outer.y, -trayDepth);
      const t11 = proj(outer.x + outer.w, outer.y + outer.h, -trayDepth);
      const t01 = proj(outer.x, outer.y + outer.h, -trayDepth);
      const tc = proj(outer.x + outer.w / 2, outer.y + outer.h / 2, -trayDepth);

      const placeOutwardLabel = (pA, pB, text) => {
        const mx = (pA.x + pB.x) / 2;
        const my = (pA.y + pB.y) / 2;
        const vx = mx - tc.x;
        const vy = my - tc.y;
        const len = Math.hypot(vx, vy) || 1;
        const lx = Math.max(48, Math.min(832, mx + (vx / len) * 24));
        const ly = Math.max(24, Math.min(344, my + (vy / len) * 22));
        const tw = text.length * 6.5 + 12;
        g.append(
          svgEl("rect", {
            x: lx - tw / 2,
            y: ly - 10,
            width: tw,
            height: 16,
            rx: 4,
            fill: "#fcfcfb",
            "fill-opacity": 0.9,
            "pointer-events": "none",
          }),
          svgEl("text", { x: lx, y: ly + 2, class: "viz-dim-label", "text-anchor": "middle", "pointer-events": "none" }, [
            text,
          ]),
        );
      };

      // Choose whichever of the two opposing horizontal/vertical edges faces front (higher screen Y)
      const frontA = (t01.y + t11.y) >= (t00.y + t10.y) ? [t01, t11] : [t00, t10];
      const frontB = (t11.y + t10.y) >= (t00.y + t01.y) ? [t11, t10] : [t00, t01];
      placeOutwardLabel(frontA[0], frontA[1], `a = ${Math.max(local.a, local.b)}`);
      placeOutwardLabel(frontB[0], frontB[1], `b = ${Math.min(local.a, local.b)}`);

      // Dynamic painter's depth-sort for ANY camera yaw
      const visibleTiles = squares
        .slice(0, local.shownSquares)
        .map((sq, origIdx) => {
          const sqW = sq.w ?? sq.size;
          const sqH = sq.h ?? sq.size;
          return { sq, origIdx, d: depthOf(sq.x + sqW / 2, sq.y + sqH / 2, 0) };
        })
        .sort((m, n) => m.d - n.d);

      const spiralArcs = [];

      for (const { sq, origIdx } of visibleTiles) {
        const isNewest = origIdx === local.shownSquares - 1;
        const style =
          sq.isFinal && isComplete
            ? { top: "#e4f2f2", left: "#cee7e7", right: "#b0d5d5", stroke: "#1d6468", text: "#14494c" }
            : palette[sq.phaseIndex % palette.length];
        const sqW = sq.w ?? sq.size;
        const sqH = sq.h ?? sq.size;
        const inset = Math.min(1.2, sqW * 0.04, sqH * 0.04);
        const x0 = sq.x + inset;
        const y0 = sq.y + inset;
        const x1 = sq.x + sqW - inset;
        const y1 = sq.y + sqH - inset;
        const h3d = 10 + (Math.log2(sq.sideVal + 1) / maxLog) * (maxBlockH - 10);

        const slab = isoBox3D(
          proj,
          x0,
          y0,
          x1,
          y1,
          0,
          h3d,
          { ...style, stroke: isNewest ? "#17191e" : style.stroke },
          { className: isNewest ? "viz-iso-drop" : "viz-tile", strokeWidth: isNewest ? 1.7 : 1.05 },
        );
        slab.style.cursor = "pointer";
        slab.addEventListener("click", () => {
          local.playing = false;
          stopTimer();
          local.shownSquares = origIdx + 1;
          renderEuclid();
        });

        const topCenter = proj((x0 + x1) / 2, (y0 + y1) / 2, h3d);
        // Perimeter quarter-arc points hugging outer rim so spiral never crosses centered labels
        const padW = (x1 - x0) * 0.1;
        const padH = (y1 - y0) * 0.1;
        const isHorizPhase = sq.phaseIndex % 2 === 0;
        const arcZ = h3d + 1.5;
        spiralArcs.push({
          origIdx,
          start: isHorizPhase ? proj(x0 + padW, y1 - padH, arcZ) : proj(x0 + padW, y0 + padH, arcZ),
          ctrl: isHorizPhase ? proj(x0 + padW, y0 + padH, arcZ) : proj(x1 - padW, y0 + padH, arcZ),
          end: isHorizPhase ? proj(x1 - padW, y0 + padH, arcZ) : proj(x1 - padW, y1 - padH, arcZ),
        });

        if (Math.min(sqW, sqH) >= 34 || (sq.count > 1 && sqW >= 64)) {
          const textLabel =
            sq.count > 1
              ? `${sq.count}x${sq.sideVal}`
              : Math.min(sqW, sqH) >= 84
                ? `${sq.sideVal}x${sq.sideVal}`
                : String(sq.sideVal);
          slab.append(
            svgEl(
              "text",
              {
                x: topCenter.x,
                y: topCenter.y + 4,
                "text-anchor": "middle",
                fill: style.text,
                class: Math.min(sqW, sqH) >= 72 ? "viz-tile-label" : "viz-tile-label-sm",
                "pointer-events": "none",
              },
              [textLabel],
            ),
          );
        }
        g.append(slab);
      }

      // Perimeter-hugging Euclidean quarter-arcs (leaves center labels completely clear)
      if (local.showSpiral && spiralArcs.length >= 1) {
        spiralArcs.sort((a, b) => a.origIdx - b.origIdx);
        let d = "";
        for (let i = 0; i < spiralArcs.length; i += 1) {
          const seg = spiralArcs[i];
          const prevEnd = i > 0 ? spiralArcs[i - 1].end : null;
          const closeJoin = prevEnd && Math.hypot(seg.start.x - prevEnd.x, seg.start.y - prevEnd.y) < 18;
          d += closeJoin
            ? ` L${seg.start.x.toFixed(1)},${seg.start.y.toFixed(1)}`
            : `${i > 0 ? " " : ""}M${seg.start.x.toFixed(1)},${seg.start.y.toFixed(1)}`;
          d += ` Q${seg.ctrl.x.toFixed(1)},${seg.ctrl.y.toFixed(1)} ${seg.end.x.toFixed(1)},${seg.end.y.toFixed(1)}`;
        }
        g.append(
          svgEl("path", {
            d,
            fill: "none",
            stroke: "#9a6714",
            "stroke-width": 1.85,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "stroke-dasharray": "5 3",
            opacity: 0.72,
            "pointer-events": "none",
          }),
        );
      }

      if (!isComplete && squares[local.shownSquares]) {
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
      g.append(
        draftingChrome(880, 360, "Click any square to jump to its division"),
        svgEl("rect", { x: outer.x, y: outer.y, width: outer.w, height: outer.h, fill: "#fcfcfb", stroke: "#cdd2da", "stroke-width": 1.5 }),
        svgEl("text", { x: outer.x + outer.w / 2, y: outer.y - 10, class: "viz-dim-label", "text-anchor": "middle" }, [
          String(Math.max(local.a, local.b)),
        ]),
        svgEl("text", { x: outer.x - 12, y: outer.y + outer.h / 2 + 4, class: "viz-dim-label", "text-anchor": "end" }, [
          String(Math.min(local.a, local.b)),
        ]),
      );

      for (let i = 0; i < local.shownSquares; i += 1) {
        const sq = squares[i];
        const isNewest = i === local.shownSquares - 1;
        const style =
          sq.isFinal && isComplete
            ? { top: "#e4f2f2", stroke: "#1d6468", text: "#14494c" }
            : palette[sq.phaseIndex % palette.length];
        const sqGroup = svgEl("g", { class: isNewest ? "viz-tile-pop" : "viz-tile", style: "cursor:pointer" });
        sqGroup.addEventListener("click", () => {
          local.playing = false;
          stopTimer();
          local.shownSquares = i + 1;
          renderEuclid();
        });
        const sqW = sq.w ?? sq.size;
        const sqH = sq.h ?? sq.size;
        sqGroup.append(
          svgEl("rect", {
            x: sq.x + 0.75,
            y: sq.y + 0.75,
            width: Math.max(1, sqW - 1.5),
            height: Math.max(1, sqH - 1.5),
            fill: style.top,
            stroke: isNewest ? "#17191e" : style.stroke,
            "stroke-width": isNewest ? 2 : 1.25,
            rx: 2,
          }),
        );
        if (Math.min(sqW, sqH) >= 34 || (sq.count > 1 && sqW >= 64 && sqH >= 20)) {
          const textLabel =
            sq.count > 1
              ? `${sq.count}x${sq.sideVal}`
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

      if (!isComplete && squares[local.shownSquares]) {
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

    if (refs.phaseRail) {
      let sqOffset = 0;
      refs.phaseRail.replaceChildren(
        ...local.phases.map((ph, idx) => {
          const endCount = sqOffset + (ph.q <= 24 ? ph.q : 1);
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
                renderEuclid();
              },
            },
            [
              htmlEl("span", { class: "viz-eq-idx", text: `0${idx + 1}`.slice(-2) }),
              htmlEl("span", { class: "viz-eq-math", text: `${ph.x} = ${ph.q}*${ph.y} + ${ph.r}` }),
            ],
          );
        }),
      );
    }

    if (refs.stats) {
      const curPh = local.phases[activePhase];
      refs.stats.replaceChildren(
        statPill("Divisions", String(local.phases.length)),
        statPill("Step", curPh ? `${curPh.x} mod ${curPh.y} = ${curPh.r}` : "-"),
        statPill("GCD", isComplete ? String(local.gcd) : "...", isComplete ? "teal" : ""),
        statPill("VM Steps", fmtInt(local.totalSteps)),
      );
    }

    syncControls();
  }

  function renderBSearch() {
    if (!refs.svg) return;
    const frame = local.bsFrames[local.bsCursor] || { lo: 0, mid: -1, hi: local.bsCount - 1, val: 0 };
    const prevF = local.bsPrevFrame || frame;
    const animT = easeInOutCubic(local.bsAnimT);
    const n = local.bsCount;
    const isLast = local.bsCursor >= local.bsFrames.length - 1;
    const hit = frame.val === local.bsTarget;
    const isMiss = isLast && local.bsFound < 0;
    const accentStroke = hit ? "#1d6468" : isMiss ? "#9e3434" : "#355682";

    const g = svgEl("g");
    g.append(draftingChrome(880, 360, "Click any block to search in muninn.wasm"));

    const startX = 88;
    const endX = 792;
    const startY = 236;
    const endY = 278;

    g.append(
      svgEl("polygon", {
        points: `62,216 818,258 800,302 44,260`,
        fill: "#f7f7f5",
        stroke: "#dce0e6",
        "stroke-width": 1.1,
      }),
      svgEl("polygon", {
        points: `44,260 800,302 800,310 44,268`,
        fill: "#e5e8ee",
        stroke: "#cdd3dc",
        "stroke-width": 0.9,
      }),
    );

    const rx = n > 24 ? 7 : n > 16 ? 9 : 16;
    const ry = n > 24 ? 4 : n > 16 ? 5 : 8.5;
    const posOf = (idx) => {
      const t = n <= 1 ? 0.5 : idx / (n - 1);
      return { cx: startX + t * (endX - startX), baseY: startY + t * (endY - startY) };
    };

    // Animated floating 3D caliper bracket [lo .. hi] gliding smoothly inward
    const calLo = lerp(prevF.lo, frame.lo, animT);
    const calHi = lerp(prevF.hi, frame.hi, animT);
    const pLo = posOf(calLo);
    const pHi = posOf(calHi);
    const calY = 66;
    g.append(
      svgEl("path", {
        d: `M${pLo.cx.toFixed(1)},${calY + 12} L${pLo.cx.toFixed(1)},${calY} L${pHi.cx.toFixed(1)},${calY} L${pHi.cx.toFixed(1)},${calY + 12}`,
        fill: "none",
        stroke: accentStroke,
        "stroke-width": 1.7,
        "stroke-linecap": "round",
      }),
    );

    // Laser drop pin onto animated mid index
    if (frame.mid >= 0) {
      const calMid = prevF.mid >= 0 ? lerp(prevF.mid, frame.mid, animT) : frame.mid;
      const pMid = posOf(calMid);
      const midH = 14 + ((calMid + 1) / n) * 140;
      g.append(
        svgEl("line", {
          x1: pMid.cx,
          y1: calY,
          x2: pMid.cx,
          y2: pMid.baseY - midH - ry - 18,
          stroke: accentStroke,
          "stroke-width": 1.3,
          "stroke-dasharray": "3 3",
        }),
      );
    }

    for (let i = 0; i < n; i += 1) {
      const val = i * 3 + 2;
      const { cx, baseY } = posOf(i);
      const inRange = i >= frame.lo && i <= frame.hi;
      const wasInRange = i >= prevF.lo && i <= prevF.hi;
      const isMid = i === frame.mid;
      const isTarget = val === local.bsTarget;

      const fullH = 14 + ((i + 1) / n) * 140;
      const hFrom = wasInRange ? fullH : 8;
      const hTo = inRange ? fullH : 8;
      const h = lerp(hFrom, hTo, animT);

      let colors = { top: "#ffffff", left: "#f1f3f6", right: "#e0e4ec", stroke: "#8993a0", text: "#303640" };
      if (!inRange) {
        colors = { top: "#f3f4f6", left: "#eaecf0", right: "#dfe2e8", stroke: "#d4d8e0", text: "#b0b7c3" };
      } else if (isMid && hit) {
        colors = { top: "#e2f5f4", left: "#c2e7e5", right: "#9cd4d1", stroke: "#1d6468", text: "#14494c" };
      } else if (isMid && isMiss) {
        colors = { top: "#fdf1f1", left: "#f4d6d6", right: "#e5b7b7", stroke: "#9e3434", text: "#7f2727" };
      } else if (isMid) {
        colors = { top: "#eef3f9", left: "#d5e3f3", right: "#b4cbe6", stroke: "#355682", text: "#1f3756" };
      }

      const prism = isoPrism(cx, baseY, rx, ry, h, colors, {
        lift: isMid ? 8 : 0,
        shadow: isMid,
        strokeWidth: isMid ? 1.8 : 1.0,
        className: "viz-bsearch-bar",
      });
      prism.dataset.bsVal = String(val);
      prism.style.cursor = "pointer";
      prism.addEventListener("click", () => runBSearch(val));

      if (n <= 16 || isMid || i === frame.lo || i === frame.hi || isTarget) {
        prism.append(
          svgEl(
            "text",
            {
              x: cx.toFixed(1),
              y: (baseY - h - (isMid ? 8 : 0) - ry - 5).toFixed(1),
              "text-anchor": "middle",
              fill: isMid ? colors.stroke : inRange ? "#525a67" : "#b8bec9",
              class: "viz-iso-bar-num",
            },
            [String(val)],
          ),
        );
      }

      const tags = [];
      if (i === frame.lo) tags.push("lo");
      if (i === frame.mid) tags.push("mid");
      if (i === frame.hi) tags.push("hi");
      if (tags.length > 0) {
        const compactTag = tags.length === 3 ? "lo=mid=hi" : tags.join("/");
        const tightStagger = !isMid && tags.length === 1 && frame.hi - frame.lo <= 2;
        const tagOffset = tightStagger ? 18 : 29;
        prism.append(
          svgEl(
            "text",
            {
              x: cx.toFixed(1),
              y: (baseY + ry + tagOffset).toFixed(1),
              "text-anchor": "middle",
              fill: isMid ? accentStroke : "#6b7380",
              class: "viz-axis-label",
              "font-weight": isMid ? "600" : "400",
            },
            [compactTag],
          ),
        );
      }

      g.append(prism);
    }

    g.append(
      svgEl("rect", { x: 24, y: 18, width: 112, height: 24, rx: 5, fill: "#17191e" }),
      svgEl("text", { x: 80, y: 34, fill: "#ffffff", "text-anchor": "middle", class: "viz-crosshair-badge" }, [
        `target = ${local.bsTarget}`,
      ]),
    );

    refs.svg.replaceChildren(g);

    if (refs.phaseRail) {
      refs.phaseRail.replaceChildren(
        ...local.bsFrames.map((fr, idx) =>
          htmlEl(
            "button",
            {
              type: "button",
              class: `viz-eq-step${idx === local.bsCursor ? " is-active" : ""}${idx < local.bsCursor ? " is-done" : ""}`,
              onClick: () => {
                local.playing = false;
                stopTimer();
                const prev = local.bsFrames[local.bsCursor];
                local.bsCursor = idx;
                animateBSearchStep(prev);
              },
            },
            [
              htmlEl("span", { class: "viz-eq-idx", text: `0${idx + 1}`.slice(-2) }),
              htmlEl("span", { class: "viz-eq-math", text: `[${fr.lo}..${fr.hi}] mid=${fr.mid} (${fr.val})` }),
            ],
          ),
        ),
      );
    }

    if (refs.stats) {
      const remaining = Math.max(0, frame.hi - frame.lo + 1);
      refs.stats.replaceChildren(
        statPill("Target", String(local.bsTarget)),
        statPill("Probe", `${local.bsCursor + 1} / ${local.bsFrames.length}`),
        statPill("Window", `${remaining} / ${n}`),
        statPill(
          "Result",
          isLast ? (local.bsFound >= 0 ? `idx ${local.bsFound}` : "not found") : `${fmtInt(local.bsSteps)} ops`,
          isLast ? (local.bsFound >= 0 ? "teal" : "warn") : "",
        ),
      );
    }

    syncControls();
  }

  function renderActive() {
    if (local.subMode === "euclid") renderEuclid();
    else renderBSearch();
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
        btn.classList.toggle("is-active", Number(btn.dataset.a) === local.a && Number(btn.dataset.b) === local.b);
      }
    }

    renderEuclid();
    if (local.playing) scheduleNext();
  }

  async function runBSearch(target) {
    local.bsTarget = Math.max(0, Math.min(200, Math.round(Number(target) || 35)));
    if (refs.bsInput) refs.bsInput.value = String(local.bsTarget);
    const token = ++local.loadToken;
    stopTimer();
    const res = await ctx.worker.run(makeBSearchSource(local.bsCount, local.bsTarget));
    if (token !== local.loadToken) return;

    const nums = (res.output || "")
      .trim()
      .split("\n")
      .map((l) => Number(l.trim()))
      .filter((n) => Number.isFinite(n));
    const frames = [];
    for (let i = 0; i + 3 < nums.length; i += 4) {
      frames.push({ lo: nums[i], mid: nums[i + 1], hi: nums[i + 2], val: nums[i + 3] });
    }
    local.bsFrames = frames;
    local.bsFound = Number(res.value);
    local.bsSteps = res.steps || 0;
    local.bsPrevFrame = null;
    local.bsAnimT = 1;
    local.bsCursor = prefersReducedMotion() ? Math.max(0, frames.length - 1) : 0;
    local.playing = !prefersReducedMotion() && frames.length > 1;
    renderBSearch();
    if (local.playing) scheduleNext();
  }

  function buildSubControls() {
    if (!refs.subControls) return;
    if (local.subMode === "euclid") {
      const viewSeg = makeSegmented(
        [
          { id: "iso", label: "3D Iso" },
          { id: "2d", label: "2D Plan" },
        ],
        () => local.viewMode,
        (v) => {
          local.viewMode = v;
          renderEuclid();
        },
      );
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
      const spiralBtn = htmlEl("button", {
        type: "button",
        class: `viz-btn${local.showSpiral ? " primary" : ""}`,
        text: "Spiral",
        onClick: () => {
          local.showSpiral = !local.showSpiral;
          spiralBtn.classList.toggle("primary", local.showSpiral);
          renderEuclid();
        },
      });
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
      const apply = () => runPair(inputA.value, inputB.value);
      inputA.addEventListener("change", apply);
      inputB.addEventListener("change", apply);

      refs.presetBar = presetBar;
      refs.inputA = inputA;
      refs.inputB = inputB;

      refs.subControls.replaceChildren(
        htmlEl("div", { class: "viz-toolbar-group" }, [viewSeg, presetBar, spiralBtn]),
        htmlEl("div", { class: "viz-toolbar-group" }, [
          htmlEl("span", { class: "viz-toolbar-label", text: "a, b" }),
          inputA,
          inputB,
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Rand",
            onClick: () => {
              const a = 40 + Math.floor(Math.random() * 260);
              const b = 15 + Math.floor(Math.random() * (a - 15));
              runPair(a, b);
            },
          }),
        ]),
      );
    } else {
      const sizeSeg = makeSegmented(
        [
          { id: "16", label: "n=16" },
          { id: "24", label: "n=24" },
          { id: "32", label: "n=32" },
        ],
        () => String(local.bsCount),
        (v) => {
          local.bsCount = Number(v);
          runBSearch(local.bsTarget);
        },
      );
      const bsInput = htmlEl("input", {
        type: "number",
        class: "viz-num-input",
        min: "0",
        max: "200",
        value: String(local.bsTarget),
        "aria-label": "Binary search target",
      });
      bsInput.addEventListener("change", () => runBSearch(bsInput.value));
      refs.bsInput = bsInput;

      refs.subControls.replaceChildren(
        htmlEl("div", { class: "viz-toolbar-group" }, [
          sizeSeg,
          htmlEl("span", { class: "viz-toolbar-label", text: "Target" }),
          bsInput,
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Hit",
            onClick: () => runBSearch(Math.floor(Math.random() * local.bsCount) * 3 + 2),
          }),
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Miss",
            onClick: () => runBSearch(Math.floor(Math.random() * local.bsCount) * 3 + 3),
          }),
        ]),
      );
    }
  }

  function togglePlay() {
    if (local.playing) {
      local.playing = false;
      stopTimer();
      syncControls();
    } else {
      if (local.subMode === "euclid") {
        if (local.geom && local.shownSquares >= local.geom.squares.length) local.shownSquares = 0;
      } else if (local.bsCursor >= local.bsFrames.length - 1) {
        local.bsCursor = 0;
      }
      local.playing = true;
      renderActive();
      scheduleNext();
    }
  }

  function stepBy(delta) {
    local.playing = false;
    stopTimer();
    if (local.subMode === "euclid" && local.geom) {
      local.shownSquares = Math.max(0, Math.min(local.geom.squares.length, local.shownSquares + delta));
      renderEuclid();
    } else {
      const prev = local.bsFrames[local.bsCursor];
      local.bsCursor = Math.max(0, Math.min(Math.max(0, local.bsFrames.length - 1), local.bsCursor + delta));
      animateBSearchStep(prev);
    }
  }

  function mount(root) {
    const modeSeg = makeSegmented(
      [
        { id: "euclid", label: "Euclid GCD" },
        { id: "bsearch", label: "Binary Search" },
      ],
      () => local.subMode,
      (v) => {
        local.subMode = v;
        buildSubControls();
        if (v === "euclid") runPair(local.a, local.b);
        else runBSearch(local.bsTarget);
      },
    );

    const subControls = htmlEl("div", { class: "viz-subbar" });
    const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
    const stepBtn = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });
    const scrubber = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "0",
      max: "1",
      value: "0",
      "aria-label": "Algorithm timeline",
      onInput: (e) => {
        local.playing = false;
        stopTimer();
        const val = Number(e.target.value);
        if (local.subMode === "euclid") {
          local.shownSquares = val;
          renderEuclid();
        } else {
          local.bsPrevFrame = null;
          local.bsAnimT = 1;
          local.bsCursor = val;
          renderBSearch();
        }
      },
    });

    const svg = svgEl("svg", {
      class: "viz-svg viz-orbitable",
      viewBox: "0 0 880 360",
      role: "img",
      "aria-label": "Euclid GCD and Binary Search isometric visualizer",
    });

    local.detachOrbit = attachOrbitDrag(svg, cam, renderEuclid, {
      enabled: () => local.subMode === "euclid" && local.viewMode === "iso",
      minPitch: 0.25,
      maxPitch: 1.05,
    });

    const stats = htmlEl("div", { class: "viz-stat-strip" });
    const phaseRail = htmlEl("div", { class: "viz-eq-rail" });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [modeSeg]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Playground ↗",
          onClick: () => {
            if (local.subMode === "euclid") ctx.openInPlayground(makeEuclidSource(local.a, local.b), "euclid.mun");
            else ctx.openInPlayground(makeBSearchSource(local.bsCount, local.bsTarget), "bsearch.mun");
          },
        }),
      ]),
    ]);

    const transport = htmlEl("div", { class: "viz-transport-bar" }, [
      htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBtn]),
      scrubber,
    ]);

    refs = { svg, stats, phaseRail, playBtn, scrubber, subControls };
    buildSubControls();

    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        subControls,
        stats,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
        phaseRail,
        transport,
      ]),
    );
    runPair(local.a, local.b);
  }

  return {
    title: "Euclid & Search",
    engine: "muninn.wasm",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimer();
      if (local.detachOrbit) local.detachOrbit();
    },
    togglePlay,
    stepBy,
    reset() {
      cam.reset();
      if (local.subMode === "euclid") runPair(local.a, local.b);
      else runBSearch(local.bsTarget);
    },
  };
}

/* ========================================================================== */
/* Plate 08: VM & Orbitable 3D Tensor Dot-Product Beams (muninn.wasm)         */
/* ========================================================================== */

const STACK_PRESETS = [
  {
    id: "record",
    label: "Record & Call",
    source: `record Point { x: Int, y: Int }\n\nfn scale(p: Point, k: Int) -> Point {\n    return Point { x: p.x * k, y: p.y * k };\n}\n\nlet a: Point = Point { x: 3, y: 4 };\nlet b: Point = scale(a, 2 + 1);\nb.x + b.y;`,
  },
  {
    id: "expr",
    label: "LIFO Expr",
    source: `let left: Int = (4 + 5) * 3;\nlet right: Int = (18 - 6) / 2;\nleft + right;`,
  },
  {
    id: "loop",
    label: "Loop",
    source: `let mut sum: Int = 0;\nlet mut i: Int = 1;\nwhile (i <= 4) {\n    sum = sum + i * i;\n    i = i + 1;\n}\nsum;`,
  },
  {
    id: "fact",
    label: "fact(4)",
    source: `fn fact(n: Int) -> Int {\n    if (n <= 1) {\n        return 1;\n    }\n    return n * fact(n - 1);\n}\n\nfact(4);`,
  },
];

const TENSOR_PRESETS = [
  {
    id: "broadcast-2x3",
    label: "2x3 + 1x3 -> 2x2",
    trap: false,
    rows: 2,
    inner: 3,
    cols: 2,
    baseVal: 1.5,
    biasVal: 0.5,
    weightVal: 2.0,
  },
  {
    id: "broadcast-3x2",
    label: "3x2 + 1x2 -> 3x3",
    trap: false,
    rows: 3,
    inner: 2,
    cols: 3,
    baseVal: 2.0,
    biasVal: 1.0,
    weightVal: 1.5,
  },
  {
    id: "shape-trap",
    label: "Shape Trap",
    trap: true,
    source: `let matrix: Tensor = tensor_fill(2, 2, 1.0);\nlet bad_row: Tensor = tensor_fill(1, 3, 10.0);\nprint(matrix);\nprint(bad_row);\nprint(matrix + bad_row);`,
  },
];

function buildTensorSource(p, vals) {
  if (p.trap) return p.source;
  const f = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));
  return `let base: Tensor = tensor_fill(${p.rows}, ${p.inner}, ${f(vals.base)});\nlet bias: Tensor = tensor_fill(1, ${p.inner}, ${f(vals.bias)});\nlet weights: Tensor = tensor_fill(${p.inner}, ${p.cols}, ${f(vals.weight)});\nlet shifted: Tensor = base + bias;\nlet out: Tensor = tensor_matmul(shifted, weights);\nprint(base);\nprint(bias);\nprint(shifted);\nprint(weights);\nprint(out);\ntensor_sum(out);`;
}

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

function shortOpcode(next) {
  if (!next) return "HALT";
  const arg = next.operand ? ` ${next.operand}` : "";
  return `${next.name}${arg}`;
}

function consumedCountForOp(next) {
  if (!next) return 0;
  const op = next.name;
  if (["add", "subtract", "multiply", "divide", "less", "less_equal", "greater", "equal"].includes(op)) return 2;
  if (op === "build_record") {
    const m = next.operand && next.operand.match(/(\d+)/);
    return m ? Number(m[1]) * 2 : 0;
  }
  if (op === "call") {
    const m = next.operand && next.operand.match(/(\d+)/);
    return m ? Number(m[1]) + 1 : 0;
  }
  if (["define_global", "set_local", "get_field", "return", "pop"].includes(op)) return 1;
  return 0;
}

export function createMachinePlate(ctx) {
  const tensorCam = createIsoCamera({ cx: 0, cy: 0, yaw: Math.PI / 4, pitch: 0.62, scale: 1 });
  const local = {
    subMode: "stack",
    stackPreset: "record",
    customSource: STACK_PRESETS[0].source,
    stackDrawerOpen: false,
    tensorPreset: "broadcast-2x3",
    tensorView: "grid",
    tensorVals: { base: 1.5, bias: 0.5, weight: 2.0 },
    trace: null,
    cursor: 0,
    playing: true,
    timerId: null,
    loadToken: 0,
    tensorRun: null,
    tensorPhase: 0,
    tensorTotalPhases: 0,
    detachTensorOrbit: null,
  };

  let refs = {};

  function cleanupTensorOrbit() {
    if (local.detachTensorOrbit) {
      local.detachTensorOrbit();
      local.detachTensorOrbit = null;
    }
  }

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
      const snap = local.trace.snapshots[local.cursor];
      if (snap) {
        const depthNorm = Math.min(1, (snap.operands || []).length / 6);
        vizAudio.tone(0.2 + depthNorm * 0.65, { type: "triangle", dur: 0.09, gain: 0.032 });
      }
      renderStackStep();
      scheduleStack();
    }, 860);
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

    if (refs.opList && activeFn) {
      refs.opTitle.textContent = `${activeFn.name}()`;
      refs.opList.replaceChildren(
        ...activeFn.instructions.map((ins) => {
          const isCur = next && ins.ip === next.ip;
          const isPast = next && ins.ip < next.ip;
          return htmlEl("li", { class: `viz-bc-row${isCur ? " is-current" : isPast ? " is-past" : ""}` }, [
            htmlEl("span", { class: "viz-bc-ip", text: String(ins.ip) }),
            htmlEl("span", { class: "viz-bc-name", text: ins.name }),
            ins.operand ? htmlEl("span", { class: "viz-bc-arg", text: ins.operand }) : null,
          ]);
        }),
      );
      const curRow = refs.opList.querySelector(".is-current");
      if (curRow) {
        const top = curRow.offsetTop - refs.opList.offsetTop;
        const bottom = top + curRow.offsetHeight;
        if (top < refs.opList.scrollTop) {
          refs.opList.scrollTop = Math.max(0, top - 8);
        } else if (bottom > refs.opList.scrollTop + refs.opList.clientHeight) {
          refs.opList.scrollTop = bottom - refs.opList.clientHeight + 8;
        }
      }
    }

    if (refs.operandChamber) {
      const ops = snap.operands || [];
      const prevLen = prev ? (prev.operands || []).length : 0;
      const consumeN = consumedCountForOp(next);

      const svg = svgEl("svg", {
        class: "viz-iso-stack-svg",
        viewBox: "0 0 320 278",
        role: "img",
        "aria-label": `LIFO operand stack with ${ops.length} slots`,
      });

      // Base isometric plinth + subtle contact shadow
      svg.append(
        svgEl("ellipse", { cx: 160, cy: 254, rx: 94, ry: 22, fill: "#17191e", "fill-opacity": 0.05 }),
        svgEl("polygon", { points: "72,242 160,262 248,242 160,222", fill: "#f1f2f4", stroke: "#cbd1da", "stroke-width": 1.2 }),
        svgEl("polygon", { points: "72,242 160,262 160,269 72,249", fill: "#e3e6ec", stroke: "#c4cbd5", "stroke-width": 1 }),
        svgEl("polygon", { points: "160,262 248,242 248,249 160,269", fill: "#d5dae2", stroke: "#bcc4d0", "stroke-width": 1 }),
      );

      if (ops.length === 0) {
        svg.append(
          svgEl("text", { x: 160, y: 148, "text-anchor": "middle", class: "viz-axis-label", fill: "#7f8794" }, [
            snap.done ? `Return ${snap.value}` : "empty",
          ]),
        );
      } else {
        const visibleOps = ops.slice(-6);
        const hiddenBelow = ops.length - visibleOps.length;
        const startIndex = hiddenBelow;
        const stepY = visibleOps.length > 4 ? 33 : 38;

        if (hiddenBelow > 0) {
          svg.append(
            svgEl("rect", { x: 120, y: 254, width: 80, height: 17, rx: 4, fill: "#17191e" }),
            svgEl("text", { x: 160, y: 266, "text-anchor": "middle", fill: "#ffffff", class: "viz-crosshair-badge" }, [
              `+${hiddenBelow} below`,
            ]),
          );
        }

        visibleOps.forEach((val, localIdx) => {
          const idx = startIndex + localIdx;
          const isNew = idx >= prevLen;
          const willConsume = consumeN > 0 && idx >= ops.length - consumeN;
          const kind = classifyOperand(val);
          const cy = 222 - localIdx * stepY;

          let colors = { top: "#ffffff", left: "#f5f6f8", right: "#e6e9ef", stroke: "#8993a0", text: "#17191e" };
          if (willConsume) {
            colors = { top: "#fdf6e7", left: "#f6e7c6", right: "#ebd4a2", stroke: "#b87e1e", text: "#17191e" };
          } else if (isNew) {
            colors = { top: "#eef3f9", left: "#dce7f5", right: "#c1d4ec", stroke: "#355682", text: "#17191e" };
          } else if (kind === "record") {
            colors = { top: "#edf6f6", left: "#d8ecec", right: "#badbdb", stroke: "#1d6468", text: "#17191e" };
          } else if (kind === "fn") {
            colors = { top: "#f3f0fa", left: "#e3dcf3", right: "#cfc3e9", stroke: "#5b4b8a", text: "#17191e" };
          }

          const wg = isoPrism(160, cy + 7, 76, 16, 7, colors, {
            shadow: true,
            strokeWidth: isNew || willConsume ? 1.45 : 1.05,
            label: val.length > 15 ? `${val.slice(0, 14)}…` : val,
            className: isNew ? "viz-iso-drop" : null,
          });
          wg.append(
            svgEl("line", { x1: 58, y1: cy + 2, x2: 81, y2: cy + 2, stroke: "#cdd2da", "stroke-dasharray": "2 2" }),
            svgEl("text", { x: 52, y: cy + 5, "text-anchor": "end", class: "viz-axis-label", fill: "#7f8794" }, [`#${idx}`]),
            svgEl("line", { x1: 239, y1: cy + 2, x2: 262, y2: cy + 2, stroke: "#cdd2da", "stroke-dasharray": "2 2" }),
            svgEl("text", { x: 268, y: cy + 5, class: "viz-axis-label", fill: colors.stroke }, [kind]),
          );
          svg.append(wg);
        });
      }
      refs.operandChamber.replaceChildren(svg);
    }

    if (refs.frameChamber) {
      const frames = snap.frames || [];
      if (frames.length === 0) {
        refs.frameChamber.replaceChildren(
          htmlEl("div", { class: "viz-chamber-empty", text: snap.done ? "unwound" : "pending" }),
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
                ? htmlEl("ul", { class: "viz-local-list" }, locals.map((loc) => htmlEl("li", { text: loc })))
                : htmlEl("p", { class: "viz-local-none", text: "empty" }),
            ]);
          }),
        );
      }
    }

    if (refs.caption) refs.caption.textContent = shortOpcode(next);
    if (refs.stats) {
      refs.stats.replaceChildren(
        statPill("Step", `${snap.steps} / ${local.trace.snapshots[local.trace.snapshots.length - 1].steps}`),
        statPill("Stack", String((snap.operands || []).length)),
        statPill("Frames", String((snap.frames || []).length)),
        statPill("Value", snap.done ? String(snap.value ?? "nil") : "...", snap.done ? "teal" : ""),
      );
    }
    syncStackControls();
  }

  async function runStackSource(source, presetId = null) {
    if (presetId) local.stackPreset = presetId;
    local.customSource = source;
    const token = ++local.loadToken;
    stopTimer();

    const res = await ctx.worker.trace(source, 500);
    if (token !== local.loadToken) return;
    if (res.diagnostics && res.diagnostics.length > 0) {
      if (refs.stackError) {
        const d = res.diagnostics[0];
        refs.stackError.hidden = false;
        refs.stackError.textContent = `${d.phase} (line ${d.line}): ${d.message}`;
      }
      return;
    }
    local.trace = res;
    local.cursor = 0;
    local.playing = !prefersReducedMotion();
    renderSubBody();
    renderStackStep();
    if (local.playing) scheduleStack();
  }

  async function loadStackPreset(presetId) {
    const preset = STACK_PRESETS.find((p) => p.id === presetId) || STACK_PRESETS[0];
    return runStackSource(preset.source, preset.id);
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
      vizAudio.tone(0.25 + (local.tensorPhase / Math.max(1, local.tensorTotalPhases)) * 0.6, { dur: 0.14 });
      renderTensorStage();
      scheduleTensor();
    }, 1350);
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
        grid.append(
          htmlEl(highlight.onCellClick ? "button" : "div", {
            type: highlight.onCellClick ? "button" : undefined,
            class: `viz-mat-cell${isRow ? " hl-row" : ""}${isCol ? " hl-col" : ""}${isCell ? " hl-cell" : ""}${isDimmed ? " is-dim" : ""}`,
            text: tensor.data[idx],
            onClick: highlight.onCellClick ? () => highlight.onCellClick(r, c) : undefined,
          }),
        );
      }
    }

    return htmlEl("div", { class: `viz-mat-card${highlight.ghostRows ? " has-broadcast" : ""}` }, [
      htmlEl("div", { class: "viz-mat-head" }, [
        htmlEl("span", { class: "viz-mat-name", text: title }),
        htmlEl("span", { class: "viz-mat-shape", text: `[${tensor.rows},${tensor.cols}]` }),
      ]),
      grid,
      highlight.ghostRows ? htmlEl("div", { class: "viz-broadcast-ghost", text: `row 0 -> ${highlight.ghostRows}` }) : null,
    ]);
  }

  function renderIsoTensorSvg(run) {
    cleanupTensorOrbit();

    const [base, bias, shifted, weights, out] = run.tensors;
    const bRows = base.rows;
    const inBroadcast = local.tensorPhase < bRows;
    const bRow = Math.min(bRows - 1, local.tensorPhase);
    const cellIdx = inBroadcast ? -1 : local.tensorPhase - bRows;
    const outR = cellIdx >= 0 ? Math.floor(cellIdx / out.cols) : -1;
    const outC = cellIdx >= 0 ? cellIdx % out.cols : -1;

    const svg = svgEl("svg", {
      class: "viz-svg viz-orbitable",
      viewBox: "0 0 920 310",
      role: "img",
      "aria-label": "Orbitable 3D isometric tensor matmul relief",
    });

    function drawContent() {
      const g = svgEl("g");
      g.append(draftingChrome(920, 310, "Drag to orbit 3D · Click output prism to inspect dot product"));

      const cellUnit = 46;
      const drawMatrix3D = (ox, oy, tensor, label, hl = {}) => {
        const mg = svgEl("g");
        const maxVal = Math.max(1, ...tensor.data.map((d) => Math.abs(Number(d) || 0)));
        const proj = (wx, wy, wz) => {
          const p = tensorCam.proj(wx, wy, wz);
          return { x: ox + p.x, y: oy + p.y };
        };
        const depth = (wx, wy, wz) => tensorCam.depth(wx, wy, wz);

        mg.append(
          svgEl("text", { x: ox, y: 26, "text-anchor": "middle", class: "viz-axis-title" }, [
            `${label} [${tensor.rows}x${tensor.cols}]`,
          ]),
        );

        const cells = [];
        const anchors = new Map();
        for (let r = 0; r < tensor.rows; r += 1) {
          for (let c = 0; c < tensor.cols; c += 1) {
            const wx = (c - (tensor.cols - 1) / 2) * cellUnit;
            const wy = (r - (tensor.rows - 1) / 2) * cellUnit;
            cells.push({ r, c, wx, wy, d: depth(wx, wy, 0) });
          }
        }
        cells.sort((a, b) => a.d - b.d);

        const half = cellUnit * 0.42;
        for (const { r, c, wx, wy } of cells) {
          const valStr = tensor.data[r * tensor.cols + c];
          const num = Math.abs(Number(valStr) || 0);
          const isRow = hl.row === r;
          const isCol = hl.col === c;
          const isCell = hl.cell && hl.cell[0] === r && hl.cell[1] === c;
          const h = 10 + (num / maxVal) * 18 + (isCell ? 6 : isRow || isCol ? 4 : 0);

          let colors = { top: "#ffffff", left: "#f1f3f6", right: "#dfe4ec", stroke: "#8993a0", text: "#17191e" };
          if (isCell) colors = { top: "#355682", left: "#284469", right: "#1d3350", stroke: "#17191e", text: "#ffffff" };
          else if (isRow) colors = { top: "#eef3f9", left: "#d5e3f3", right: "#b6cde7", stroke: "#355682", text: "#1f3756" };
          else if (isCol) colors = { top: "#e7f6f5", left: "#cbe7e5", right: "#a9d6d3", stroke: "#1d6468", text: "#14494c" };

          const box = isoBox3D(proj, wx - half, wy - half, wx + half, wy + half, 0, h, colors, {
            strokeWidth: isCell || isRow || isCol ? 1.45 : 0.95,
          });
          const topC = proj(wx, wy, h);
          anchors.set(`${r},${c}`, topC);
          box.append(
            svgEl(
              "text",
              { x: topC.x, y: topC.y + 3.5, "text-anchor": "middle", fill: colors.text, class: "viz-iso-wafer-val", "pointer-events": "none" },
              [valStr],
            ),
          );
          if (hl.onCellClick) {
            box.style.cursor = "pointer";
            box.addEventListener("click", () => hl.onCellClick(r, c));
          }
          mg.append(box);
        }
        return { mg, anchors };
      };

      const gBeams = svgEl("g", { "pointer-events": "none" });

      if (inBroadcast) {
        const mBase = drawMatrix3D(185, 196, base, "base", { row: bRow });
        const mBias = drawMatrix3D(465, 200, bias, "bias", { row: 0 });
        const mShifted = drawMatrix3D(745, 196, shifted, "shifted", { row: bRow });
        // Draw projection beams from bias row 0 -> active shifted row
        for (let c = 0; c < bias.cols; c += 1) {
          const from = mBias.anchors.get(`0,${c}`);
          const to = mShifted.anchors.get(`${bRow},${c}`);
          if (from && to) {
            gBeams.append(
              svgEl("path", {
                d: `M${from.x.toFixed(1)},${(from.y - 8).toFixed(1)} Q${((from.x + to.x) / 2).toFixed(1)},${(Math.min(from.y, to.y) - 44).toFixed(1)} ${to.x.toFixed(1)},${(to.y - 8).toFixed(1)}`,
                fill: "none",
                stroke: "#355682",
                "stroke-opacity": 0.48,
                "stroke-width": 1.35,
                "stroke-dasharray": "4 3",
              }),
            );
          }
        }
        g.append(
          mBase.mg,
          svgEl("text", { x: 325, y: 175, "text-anchor": "middle", class: "viz-title", style: "font-size:20px" }, ["+"]),
          mBias.mg,
          svgEl("text", { x: 605, y: 175, "text-anchor": "middle", class: "viz-title", style: "font-size:20px" }, ["="]),
          mShifted.mg,
          gBeams,
        );
      } else {
        const mShifted = drawMatrix3D(185, 196, shifted, "shifted", { row: outR });
        const mWeights = drawMatrix3D(470, 196, weights, "weights", { col: outC });
        const mOut = drawMatrix3D(755, 196, out, "out", {
          cell: [outR, outC],
          onCellClick: (r, c) => {
            local.playing = false;
            stopTimer();
            local.tensorPhase = bRows + r * out.cols + c;
            vizAudio.tone((r * out.cols + c) / Math.max(1, out.rows * out.cols));
            renderTensorStage();
          },
        });

        // Glowing dot-product beams arcing from row(shifted) + col(weights) straight into out[outR, outC]!
        const targetPt = mOut.anchors.get(`${outR},${outC}`);
        if (targetPt) {
          for (let k = 0; k < shifted.cols; k += 1) {
            const pRow = mShifted.anchors.get(`${outR},${k}`);
            const pCol = mWeights.anchors.get(`${k},${outC}`);
            if (pRow) {
              gBeams.append(
                svgEl("path", {
                  d: `M${pRow.x.toFixed(1)},${(pRow.y - 8).toFixed(1)} Q${((pRow.x + targetPt.x) / 2).toFixed(1)},${(Math.min(pRow.y, targetPt.y) - 62 - k * 8).toFixed(1)} ${targetPt.x.toFixed(1)},${(targetPt.y - 10).toFixed(1)}`,
                  fill: "none",
                  stroke: "#355682",
                  "stroke-opacity": 0.42,
                  "stroke-width": 1.35,
                  "stroke-dasharray": "4 3",
                }),
              );
            }
            if (pCol) {
              gBeams.append(
                svgEl("path", {
                  d: `M${pCol.x.toFixed(1)},${(pCol.y - 8).toFixed(1)} Q${((pCol.x + targetPt.x) / 2).toFixed(1)},${(Math.min(pCol.y, targetPt.y) - 38 - k * 6).toFixed(1)} ${targetPt.x.toFixed(1)},${(targetPt.y - 10).toFixed(1)}`,
                  fill: "none",
                  stroke: "#1d6468",
                  "stroke-opacity": 0.56,
                  "stroke-width": 1.45,
                  "stroke-dasharray": "4 3",
                }),
              );
            }
          }
        }

        g.append(
          mShifted.mg,
          svgEl("text", { x: 325, y: 175, "text-anchor": "middle", class: "viz-title", style: "font-size:20px" }, ["x"]),
          mWeights.mg,
          svgEl("text", { x: 615, y: 175, "text-anchor": "middle", class: "viz-title", style: "font-size:20px" }, ["="]),
          mOut.mg,
          gBeams,
        );
      }

      svg.replaceChildren(g);
    }

    drawContent();
    local.detachTensorOrbit = attachOrbitDrag(svg, tensorCam, drawContent, {
      minPitch: 0.34,
      maxPitch: 0.96,
    });
    return htmlEl("div", { class: "viz-canvas-wrap" }, [svg]);
  }

  function renderTensorStage() {
    cleanupTensorOrbit();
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
          htmlEl("strong", { text: "Shape Mismatch · " }),
          run.errorMessage || "Incompatible dimensions.",
        ]),
      );
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Status", "Trapped", "warn"),
          statPill("Left", m1 ? `[${m1.rows},${m1.cols}]` : "-"),
          statPill("Right", m2 ? `[${m2.rows},${m2.cols}]` : "-"),
          statPill("VM Steps", fmtInt(run.steps)),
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

    const dotTerms = [];
    if (!inBroadcast && outR >= 0 && outC >= 0) {
      for (let k = 0; k < shifted.cols; k += 1) {
        dotTerms.push(`${shifted.data[outR * shifted.cols + k]}*${weights.data[k * weights.cols + outC]}`);
      }
    }
    const outCellVal = !inBroadcast && outR >= 0 ? out.data[outR * out.cols + outC] : null;
    const formulaBar = htmlEl("div", {
      class: "viz-dot-bar",
      text: inBroadcast
        ? `row ${bRow}: ${base.data[bRow * base.cols]} + ${bias.data[0]} = ${shifted.data[bRow * shifted.cols]}`
        : `out[${outR},${outC}] = ${dotTerms.join(" + ")} = ${outCellVal}`,
    });

    if (local.tensorView === "iso") {
      refs.tensorCanvas.replaceChildren(renderIsoTensorSvg(run), formulaBar);
    } else {
      const stageA = htmlEl("div", { class: `viz-tensor-stage${inBroadcast ? " is-active" : ""}` }, [
        htmlEl("div", { class: "viz-stage-kicker", text: "01 Broadcast" }),
        htmlEl("div", { class: "viz-tensor-row" }, [
          buildMatrixBox("base", base, inBroadcast ? { row: bRow } : {}),
          htmlEl("span", { class: "viz-tensor-op", text: "+" }),
          buildMatrixBox("bias", bias, inBroadcast ? { row: 0, ghostRows: bRow > 0 ? String(bRow) : null } : {}),
          htmlEl("span", { class: "viz-tensor-op", text: "=" }),
          buildMatrixBox("shifted", shifted, inBroadcast ? { row: bRow, revealedRows: bRow } : { row: outR }),
        ]),
      ]);

      const stageB = htmlEl("div", { class: `viz-tensor-stage${!inBroadcast ? " is-active" : ""}` }, [
        htmlEl("div", { class: "viz-stage-kicker", text: "02 Matmul" }),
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
        formulaBar,
      ]);

      refs.tensorCanvas.replaceChildren(stageA, stageB);
    }

    if (refs.stats) {
      refs.stats.replaceChildren(
        statPill("Stage", inBroadcast ? `Broadcast r${bRow}` : `Matmul [${outR},${outC}]`),
        statPill("Shape", `[${out.rows},${out.cols}]`),
        statPill("Sum", String(run.value ?? "-"), "teal"),
        statPill("VM Steps", fmtInt(run.steps)),
      );
    }
    syncTensorControls();
  }

  async function loadTensorPreset(presetId, keepVals = false) {
    local.tensorPreset = presetId;
    const preset = TENSOR_PRESETS.find((p) => p.id === presetId) || TENSOR_PRESETS[0];
    if (!keepVals && !preset.trap) {
      local.tensorVals = { base: preset.baseVal, bias: preset.biasVal, weight: preset.weightVal };
    }
    const source = buildTensorSource(preset, local.tensorVals);
    const token = ++local.loadToken;
    stopTimer();

    const res = await ctx.worker.run(source);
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
      source,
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

  function togglePlay() {
    if (local.subMode === "stack") {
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
    } else if (local.tensorRun && !local.tensorRun.trap) {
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
    }
  }

  function stepBy(delta) {
    local.playing = false;
    stopTimer();
    if (local.subMode === "stack" && local.trace) {
      local.cursor = Math.max(0, Math.min(local.trace.snapshots.length - 1, local.cursor + delta));
      renderStackStep();
    } else if (local.tensorRun && !local.tensorRun.trap) {
      local.tensorPhase = (local.tensorPhase + delta + local.tensorTotalPhases) % local.tensorTotalPhases;
      renderTensorStage();
    }
  }

  function renderSubBody() {
    if (!refs.body) return;
    if (local.subMode === "stack") {
      cleanupTensorOrbit();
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

      const stackArea = htmlEl("textarea", {
        class: "viz-code-area",
        rows: "6",
        spellcheck: "false",
        "aria-label": "Custom Muninn bytecode program",
      });
      stackArea.value = local.customSource;
      const stackError = htmlEl("p", { class: "viz-code-error", hidden: true });
      const stackDrawer = htmlEl("div", { class: "viz-drawer-body", hidden: !local.stackDrawerOpen }, [
        htmlEl("div", { class: "viz-btn-row" }, [
          htmlEl("button", {
            type: "button",
            class: "viz-btn primary",
            text: "Trace edit",
            onClick: () => {
              stackError.hidden = true;
              runStackSource(stackArea.value, null);
            },
          }),
        ]),
        stackArea,
        stackError,
      ]);

      const editToggle = htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: local.stackDrawerOpen ? "Hide code" : "Edit Muninn",
        onClick: () => {
          local.stackDrawerOpen = !local.stackDrawerOpen;
          stackDrawer.hidden = !local.stackDrawerOpen;
          editToggle.textContent = local.stackDrawerOpen ? "Hide code" : "Edit Muninn";
        },
      });

      const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
      const stepBack = htmlEl("button", { type: "button", class: "viz-btn", text: "Prev", onClick: () => stepBy(-1) });
      const stepFwd = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });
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
        htmlEl("div", { class: "viz-btn-row" }, [
          editToggle,
          htmlEl("button", {
            type: "button",
            class: "viz-btn",
            text: "Playground ↗",
            onClick: () => ctx.openInPlayground(local.customSource, `${local.stackPreset || "custom"}.mun`),
          }),
        ]),
      ]);

      const grid = htmlEl("div", { class: "viz-machine-grid" }, [
        htmlEl("div", { class: "viz-machine-col" }, [opTitle, opList]),
        htmlEl("div", { class: "viz-machine-col is-center" }, [
          htmlEl("h3", { class: "viz-rail-title", text: "LIFO Stack" }),
          operandChamber,
        ]),
        htmlEl("div", { class: "viz-machine-col" }, [
          htmlEl("h3", { class: "viz-rail-title", text: "Frames" }),
          frameChamber,
        ]),
      ]);

      const transport = htmlEl("div", { class: "viz-transport-bar" }, [
        htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBack, stepFwd]),
        scrubber,
        caption,
      ]);

      refs = { ...refs, stats, opTitle, opList, operandChamber, frameChamber, caption, playBtn, scrubber, stackError };
      refs.body.replaceChildren(subBar, stats, grid, transport, stackDrawer);
    } else {
      const preset = TENSOR_PRESETS.find((p) => p.id === local.tensorPreset) || TENSOR_PRESETS[0];
      const presetBar = htmlEl(
        "div",
        { class: "viz-seg" },
        TENSOR_PRESETS.map((p) =>
          htmlEl("button", {
            type: "button",
            class: `viz-seg-btn${p.id === local.tensorPreset ? " is-active" : ""}`,
            text: p.label,
            onClick: () => loadTensorPreset(p.id, false),
          }),
        ),
      );
      const viewSeg = makeSegmented(
        [
          { id: "grid", label: "Matrix" },
          { id: "iso", label: "3D Iso" },
        ],
        () => local.tensorView,
        (v) => {
          local.tensorView = v;
          renderTensorStage();
        },
      );

      const paramGroup = !preset.trap
        ? htmlEl("div", { class: "viz-toolbar-group" }, [
            ...["base", "bias", "weight"].flatMap((k) => {
              const inp = htmlEl("input", {
                type: "number",
                step: "0.5",
                class: "viz-num-input",
                value: String(local.tensorVals[k]),
                "aria-label": `${k} scalar`,
              });
              inp.addEventListener("change", () => {
                local.tensorVals[k] = Number(inp.value) || 0;
                loadTensorPreset(local.tensorPreset, true);
              });
              return [htmlEl("span", { class: "viz-toolbar-label", text: k }), inp];
            }),
          ])
        : null;

      const stats = htmlEl("div", { class: "viz-stat-strip" });
      const tensorCanvas = htmlEl("div", { class: "viz-tensor-canvas" });
      const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
      const stepBtn = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });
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
        htmlEl("div", { class: "viz-toolbar-group" }, [presetBar, !preset.trap ? viewSeg : null]),
        paramGroup,
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: "Playground ↗",
          onClick: () => {
            const src = (local.tensorRun && local.tensorRun.source) || buildTensorSource(preset, local.tensorVals);
            ctx.openInPlayground(src, `${preset.id}.mun`);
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
    const modeSeg = makeSegmented(
      [
        { id: "stack", label: "Stack VM" },
        { id: "tensor", label: "Tensors" },
      ],
      () => local.subMode,
      (v) => {
        local.subMode = v;
        if (v === "stack") loadStackPreset(local.stackPreset);
        else loadTensorPreset(local.tensorPreset, false);
      },
    );

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [modeSeg]),
    ]);

    const body = htmlEl("div", { class: "viz-machine-body" });
    refs = { body };
    root.replaceChildren(htmlEl("div", { class: "viz-card" }, [toolbar, body]));

    if (local.subMode === "stack") loadStackPreset(local.stackPreset);
    else loadTensorPreset(local.tensorPreset, false);
  }

  return {
    title: "VM & Tensors",
    engine: "muninn.wasm",
    mount,
    unmount() {
      local.loadToken += 1;
      stopTimer();
      cleanupTensorOrbit();
    },
    togglePlay,
    stepBy,
    reset() {
      tensorCam.reset();
      if (local.subMode === "stack") loadStackPreset(local.stackPreset);
      else loadTensorPreset(local.tensorPreset, false);
    },
  };
}
