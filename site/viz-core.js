// Shared primitives, WASM worker bridge, and orthographic isometric SVG builders.

export const SVG_NS = "http://www.w3.org/2000/svg";
export const FUEL_CAP = 2_000_000;

export function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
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

/** Orthographic isometric prism standing on base diamond center (cx, baseY), rising height h. */
export function isoPrism(cx, baseY, rx, ry, h, colors, opts = {}) {
  const topY = baseY - h;
  const sw = opts.strokeWidth ?? 1.05;
  const stroke = colors.stroke || "#8993a0";
  const g = svgEl("g", { class: opts.className || null });
  g.append(
    // Left face
    svgEl("polygon", {
      points: `${(cx - rx).toFixed(1)},${topY.toFixed(1)} ${cx.toFixed(1)},${(topY + ry).toFixed(1)} ${cx.toFixed(1)},${(baseY + ry).toFixed(1)} ${(cx - rx).toFixed(1)},${baseY.toFixed(1)}`,
      fill: colors.left,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    // Right face
    svgEl("polygon", {
      points: `${cx.toFixed(1)},${(topY + ry).toFixed(1)} ${(cx + rx).toFixed(1)},${topY.toFixed(1)} ${(cx + rx).toFixed(1)},${baseY.toFixed(1)} ${cx.toFixed(1)},${(baseY + ry).toFixed(1)}`,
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

/** Orthographic isometric slab projected via proj(x, y, z). */
export function isoSlab(proj, x0, y0, x1, y1, z0, z1, colors, opts = {}) {
  const b01 = proj(x0, y1, z0);
  const b11 = proj(x1, y1, z0);
  const b10 = proj(x1, y0, z0);
  const p00 = proj(x0, y0, z1);
  const p10 = proj(x1, y0, z1);
  const p11 = proj(x1, y1, z1);
  const p01 = proj(x0, y1, z1);
  const sw = opts.strokeWidth ?? 1;
  const stroke = colors.stroke || "#8993a0";
  const g = svgEl("g", { class: opts.className || null });
  g.append(
    svgEl("polygon", {
      points: `${p01.x.toFixed(1)},${p01.y.toFixed(1)} ${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${b11.x.toFixed(1)},${b11.y.toFixed(1)} ${b01.x.toFixed(1)},${b01.y.toFixed(1)}`,
      fill: colors.left,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    svgEl("polygon", {
      points: `${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${p10.x.toFixed(1)},${p10.y.toFixed(1)} ${b10.x.toFixed(1)},${b10.y.toFixed(1)} ${b11.x.toFixed(1)},${b11.y.toFixed(1)}`,
      fill: colors.right,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
    svgEl("polygon", {
      points: `${p00.x.toFixed(1)},${p00.y.toFixed(1)} ${p10.x.toFixed(1)},${p10.y.toFixed(1)} ${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${p01.x.toFixed(1)},${p01.y.toFixed(1)}`,
      fill: colors.top,
      stroke,
      "stroke-width": sw,
      "stroke-linejoin": "round",
    }),
  );
  return g;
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
