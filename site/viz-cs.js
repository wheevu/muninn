// Classic CS interactive isometric 3D plates:
// 02 Sorting | 03 Graphs | 04 Trees & Heaps | 05 Hash & LRU

import {
  attachOrbitDrag,
  createIsoCamera,
  draftingChrome,
  easeInOutCubic,
  easeOutCubic,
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
/* 02 Sorting: 60fps Parabolic 3D Prisms + Race Mode + Drag-to-Sculpt         */
/* ========================================================================== */

const SORT_ALGOS = [
  { id: "quick", label: "Quicksort" },
  { id: "merge", label: "Mergesort" },
  { id: "heap", label: "Heapsort" },
  { id: "insert", label: "Insertion" },
  { id: "bubble", label: "Bubble" },
  { id: "radix", label: "Radix LSD" },
];

const SORT_DISTS = [
  { id: "random", label: "Random" },
  { id: "reversed", label: "Reversed" },
  { id: "nearly", label: "Nearly" },
  { id: "few", label: "Few Unique" },
];

function makeSortArray(size, dist) {
  const arr = [];
  if (dist === "reversed") {
    for (let i = 0; i < size; i += 1) arr.push(size - i);
    return arr;
  }
  if (dist === "nearly") {
    for (let i = 0; i < size; i += 1) arr.push(i + 1);
    const swaps = Math.max(2, Math.floor(size / 5));
    for (let s = 0; s < swaps; s += 1) {
      const a = Math.floor(Math.random() * (size - 1));
      [arr[a], arr[a + 1]] = [arr[a + 1], arr[a]];
    }
    return arr;
  }
  if (dist === "few") {
    const levels = [2, Math.round(size * 0.35), Math.round(size * 0.68), size];
    for (let i = 0; i < size; i += 1) {
      arr.push(levels[Math.floor(Math.random() * levels.length)]);
    }
    return arr;
  }
  for (let i = 1; i <= size; i += 1) arr.push(i);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function recordSort(algoId, initial) {
  const a = initial.slice();
  const n = a.length;
  const frames = [];
  const sorted = new Set();
  let comps = 0;
  let writes = 0;

  const snap = (extra = {}) => {
    frames.push({
      arr: a.slice(),
      active: extra.active || [],
      swap: Boolean(extra.swap),
      swapPair: extra.swapPair || null,
      pivot: extra.pivot ?? -1,
      range: extra.range || null,
      sorted: new Set(sorted),
      comps,
      writes,
    });
  };

  snap();

  if (algoId === "bubble") {
    for (let end = n - 1; end > 0; end -= 1) {
      let swapped = false;
      for (let i = 0; i < end; i += 1) {
        comps += 1;
        snap({ active: [i, i + 1], range: [0, end] });
        if (a[i] > a[i + 1]) {
          [a[i], a[i + 1]] = [a[i + 1], a[i]];
          writes += 2;
          swapped = true;
          snap({ active: [i, i + 1], swap: true, swapPair: [i, i + 1], range: [0, end] });
        }
      }
      sorted.add(end);
      if (!swapped) {
        for (let k = 0; k < end; k += 1) sorted.add(k);
        break;
      }
    }
    sorted.add(0);
  } else if (algoId === "insert") {
    sorted.add(0);
    for (let i = 1; i < n; i += 1) {
      const key = a[i];
      let j = i - 1;
      snap({ active: [i], pivot: i, range: [0, i] });
      while (j >= 0) {
        comps += 1;
        snap({ active: [j, j + 1], pivot: j + 1, range: [0, i] });
        if (a[j] > key) {
          a[j + 1] = a[j];
          writes += 1;
          snap({ active: [j, j + 1], swap: true, swapPair: [j, j + 1], range: [0, i] });
          j -= 1;
        } else {
          break;
        }
      }
      a[j + 1] = key;
      writes += 1;
      sorted.add(i);
      snap({ active: [j + 1], range: [0, i] });
    }
  } else if (algoId === "quick") {
    function qs(lo, hi) {
      if (lo > hi) return;
      if (lo === hi) {
        sorted.add(lo);
        snap({ range: [lo, hi] });
        return;
      }
      const pivotVal = a[hi];
      let i = lo;
      snap({ pivot: hi, range: [lo, hi] });
      for (let j = lo; j < hi; j += 1) {
        comps += 1;
        snap({ active: [j, i], pivot: hi, range: [lo, hi] });
        if (a[j] <= pivotVal) {
          if (i !== j) {
            [a[i], a[j]] = [a[j], a[i]];
            writes += 2;
            snap({ active: [i, j], swap: true, swapPair: [i, j], pivot: hi, range: [lo, hi] });
          }
          i += 1;
        }
      }
      if (i !== hi) {
        [a[i], a[hi]] = [a[hi], a[i]];
        writes += 2;
        snap({ active: [i, hi], swap: true, swapPair: [i, hi], pivot: i, range: [lo, hi] });
      }
      sorted.add(i);
      snap({ pivot: i, range: [lo, hi] });
      qs(lo, i - 1);
      qs(i + 1, hi);
    }
    qs(0, n - 1);
  } else if (algoId === "merge") {
    function ms(lo, hi) {
      if (lo >= hi) return;
      const mid = Math.floor((lo + hi) / 2);
      ms(lo, mid);
      ms(mid + 1, hi);
      const left = a.slice(lo, mid + 1);
      const right = a.slice(mid + 1, hi + 1);
      let i = 0;
      let j = 0;
      let k = lo;
      while (i < left.length && j < right.length) {
        comps += 1;
        snap({ active: [lo + i, mid + 1 + j], range: [lo, hi] });
        if (left[i] <= right[j]) a[k] = left[i++];
        else a[k] = right[j++];
        writes += 1;
        snap({ active: [k], swap: true, range: [lo, hi] });
        k += 1;
      }
      while (i < left.length) {
        a[k] = left[i++];
        writes += 1;
        snap({ active: [k], swap: true, range: [lo, hi] });
        k += 1;
      }
      while (j < right.length) {
        a[k] = right[j++];
        writes += 1;
        snap({ active: [k], swap: true, range: [lo, hi] });
        k += 1;
      }
      if (lo === 0 && hi === n - 1) {
        for (let idx = 0; idx < n; idx += 1) sorted.add(idx);
      }
    }
    ms(0, n - 1);
  } else if (algoId === "heap") {
    function siftDown(size, root) {
      let i = root;
      while (true) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let best = i;
        if (l < size) {
          comps += 1;
          if (a[l] > a[best]) best = l;
        }
        if (r < size) {
          comps += 1;
          if (a[r] > a[best]) best = r;
        }
        if (best === i) break;
        snap({ active: [i, best], range: [0, size - 1] });
        [a[i], a[best]] = [a[best], a[i]];
        writes += 2;
        snap({ active: [i, best], swap: true, swapPair: [i, best], range: [0, size - 1] });
        i = best;
      }
    }
    for (let i = Math.floor(n / 2) - 1; i >= 0; i -= 1) siftDown(n, i);
    for (let end = n - 1; end > 0; end -= 1) {
      [a[0], a[end]] = [a[end], a[0]];
      writes += 2;
      sorted.add(end);
      snap({ active: [0, end], swap: true, swapPair: [0, end], range: [0, end] });
      siftDown(end, 0);
    }
    sorted.add(0);
  } else if (algoId === "radix") {
    const maxVal = Math.max(...a, 1);
    for (let exp = 1; Math.floor(maxVal / exp) > 0; exp *= 4) {
      const buckets = [[], [], [], []];
      for (let i = 0; i < n; i += 1) {
        const digit = Math.floor(a[i] / exp) % 4;
        buckets[digit].push(a[i]);
        snap({ active: [i], pivot: i });
      }
      let idx = 0;
      for (let b = 0; b < 4; b += 1) {
        for (const v of buckets[b]) {
          a[idx] = v;
          writes += 1;
          snap({ active: [idx], swap: true });
          idx += 1;
        }
      }
    }
    for (let i = 0; i < n; i += 1) sorted.add(i);
  }

  for (let i = 0; i < n; i += 1) sorted.add(i);
  snap();
  return frames;
}

function renderSortSvg(svg, frame, maxVal, opts = {}) {
  const W = opts.compact ? 450 : 880;
  const H = opts.compact ? 250 : 344;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

  const arr = frame.arr;
  const n = arr.length;
  const tilt = opts.tilt ?? 1; // 0.65..1.35 subtle perspective tilt
  const startX = opts.compact ? 40 : 82;
  const endX = W - (opts.compact ? 40 : 82);
  const startY = (opts.compact ? 176 : 230) - (tilt - 1) * 18;
  const endY = (opts.compact ? 216 : 284) + (tilt - 1) * 18;
  const stepX = (endX - startX) / Math.max(1, n - 1);
  const stepY = (endY - startY) / Math.max(1, n - 1);
  const rx = Math.max(6, Math.min(opts.compact ? 12 : 17, stepX * 0.42));
  const ry = rx * 0.48 * tilt;
  const maxH = opts.compact ? 122 : 168;
  const interp = opts.interp ?? 1; // 0..1 smooth parabolic swap interpolation

  const g = svgEl("g");
  if (!opts.compact) {
    g.append(draftingChrome(W, H, opts.sculpt ? "Drag across bars to sculpt heights" : "Click bar to edit · Space to play"));
  }

  // Isometric architectural plinth beneath columns
  const p0x = startX - rx - 10;
  const p0y = startY + ry + 6;
  const p1x = endX + rx + 10;
  const p1y = endY + ry + 6;
  const backDx = rx * 1.1;
  const backDy = -ry * 1.6;

  g.append(
    svgEl("polygon", {
      points: `${p0x + backDx},${p0y + backDy} ${p1x + backDx},${p1y + backDy} ${p1x},${p1y} ${p0x},${p0y}`,
      fill: "#f5f5f3",
      stroke: "#dce0e7",
      "stroke-width": 1,
    }),
    svgEl("polygon", {
      points: `${p0x},${p0y} ${p1x},${p1y} ${p1x},${p1y + 8} ${p0x},${p0y + 8}`,
      fill: "#e7eaef",
      stroke: "#cdd3dc",
      "stroke-width": 0.9,
    }),
  );

  // Active sub-range highlight rail on floor
  if (frame.range) {
    const [lo, hi] = frame.range;
    const xL = startX + lo * stepX - rx;
    const yL = startY + lo * stepY + ry + 3;
    const xR = startX + hi * stepX + rx;
    const yR = startY + hi * stepY + ry + 3;
    g.append(
      svgEl("line", {
        x1: xL,
        y1: yL,
        x2: xR,
        y2: yR,
        stroke: "#355682",
        "stroke-width": 2.4,
        "stroke-linecap": "round",
        opacity: 0.72,
      }),
    );
  }

  // Pivot reference elevation plane
  if (frame.pivot >= 0 && frame.pivot < n) {
    const ph = 14 + (arr[frame.pivot] / Math.max(1, maxVal)) * maxH;
    g.append(
      svgEl("line", {
        x1: startX - rx,
        y1: startY - ph,
        x2: endX + rx,
        y2: endY - ph,
        stroke: "#355682",
        "stroke-width": 1.15,
        "stroke-dasharray": "4 4",
        opacity: 0.52,
      }),
    );
  }

  const activeSet = new Set(frame.active);
  const swapPair = frame.swapPair && frame.swapPair.length === 2 ? frame.swapPair : null;
  const swapT = easeInOutCubic(interp);
  const arcLift = Math.sin(Math.PI * swapT) * (opts.compact ? 18 : 26);

  // Build render items so airborne swapped prisms draw cleanly on top of stationary ones
  const items = [];
  for (let i = 0; i < n; i += 1) {
    const v = arr[i];
    let cx = startX + i * stepX;
    let floorY = startY + i * stepY;
    let isSwapping = false;
    let lift = 0;

    if (swapPair && interp < 1 && (i === swapPair[0] || i === swapPair[1])) {
      // In `frame.arr`, the values have already swapped into `i` and `other`.
      // Interpolate from `other` (where this prism came from) -> `i` (where it lands).
      const other = i === swapPair[0] ? swapPair[1] : swapPair[0];
      cx = lerp(startX + other * stepX, startX + i * stepX, swapT);
      floorY = lerp(startY + other * stepY, startY + i * stepY, swapT);
      lift = arcLift + 8;
      isSwapping = true;
    } else {
      const isAct = activeSet.has(i);
      const isPivot = frame.pivot === i;
      lift = isAct ? (frame.swap ? 11 : 6) : isPivot ? 5 : 0;
    }

    items.push({ i, v, cx, floorY, lift, isSwapping });
  }

  // Stationary bars first (left-to-right), then flying swap bars on top
  items.sort((a, b) => (a.isSwapping === b.isSwapping ? a.cx - b.cx : a.isSwapping ? 1 : -1));

  for (const item of items) {
    const { i, v, cx, floorY, lift } = item;
    const isAct = activeSet.has(i);
    const isPivot = frame.pivot === i;
    const isSorted = frame.sorted.has(i);
    const h = 14 + (v / Math.max(1, maxVal)) * maxH;

    let colors = { top: "#ffffff", left: "#f3f4f6", right: "#e1e5ec", stroke: "#8f98a6", text: "#363c46" };
    if (isAct && frame.swap) {
      colors = { top: "#fdf1f1", left: "#f5d7d7", right: "#e6b7b7", stroke: "#9e3434", text: "#7f2727" };
    } else if (isAct) {
      colors = { top: "#fdf5e4", left: "#f5e3be", right: "#e6c993", stroke: "#9a6714", text: "#6e490d" };
    } else if (isPivot) {
      colors = { top: "#eef3f9", left: "#d7e4f3", right: "#b8cde6", stroke: "#355682", text: "#254063" };
    } else if (isSorted) {
      colors = { top: "#eaf6f6", left: "#d2eaea", right: "#b2d6d6", stroke: "#1d6468", text: "#14494c" };
    }

    const prism = isoPrism(cx, floorY, rx, ry, h, colors, {
      lift,
      shadow: lift > 0,
      strokeWidth: isAct || isPivot ? 1.5 : 0.95,
      label: n <= 16 && !opts.compact ? String(v) : null,
      labelClass: "viz-iso-bar-num",
    });

    if (opts.onBarClick && !opts.sculpt) {
      prism.style.cursor = "pointer";
      prism.addEventListener("click", () => opts.onBarClick(i));
    }
    g.append(prism);
  }

  // Parabolic trajectory trail arc between swapped prisms
  if (frame.swap && frame.active.length === 2) {
    const [i, j] = frame.active;
    const x1 = startX + i * stepX;
    const y1 = startY + i * stepY - (14 + (arr[i] / Math.max(1, maxVal)) * maxH) - 18;
    const x2 = startX + j * stepX;
    const y2 = startY + j * stepY - (14 + (arr[j] / Math.max(1, maxVal)) * maxH) - 18;
    const midX = (x1 + x2) / 2;
    const topY = Math.min(y1, y2) - 24;
    g.append(
      svgEl("path", {
        d: `M${x1.toFixed(1)},${y1.toFixed(1)} Q${midX.toFixed(1)},${topY.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`,
        fill: "none",
        stroke: "#9e3434",
        "stroke-width": 1.6,
        "stroke-dasharray": "4 3",
        opacity: 0.78,
      }),
    );
  }

  // Sculpt overlay hit layer: drag horizontally across stage to paint custom heights
  if (opts.sculpt && opts.onSculpt) {
    const hit = svgEl("rect", {
      x: 0,
      y: 0,
      width: W,
      height: H,
      fill: "transparent",
      style: "cursor:crosshair",
    });
    const applyAt = (e) => {
      const rect = svg.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * W;
      const sy = ((e.clientY - rect.top) / rect.height) * H;
      const idx = Math.max(0, Math.min(n - 1, Math.round((sx - startX) / Math.max(1, stepX))));
      const base = startY + idx * stepY;
      const frac = Math.max(0.06, Math.min(1, (base - sy) / maxH));
      const val = Math.max(1, Math.min(n, Math.round(frac * n)));
      opts.onSculpt(idx, val);
    };
    let down = false;
    hit.addEventListener("pointerdown", (e) => {
      down = true;
      hit.setPointerCapture?.(e.pointerId);
      applyAt(e);
    });
    hit.addEventListener("pointermove", (e) => {
      if (down) applyAt(e);
    });
    hit.addEventListener("pointerup", () => {
      down = false;
    });
    g.append(hit);
  }

  svg.replaceChildren(g);
}

export function createSortingPlate() {
  const local = {
    algoA: "quick",
    algoB: "insert",
    race: false,
    sculpt: false,
    size: 16,
    dist: "random",
    seedArr: makeSortArray(16, "random"),
    framesA: [],
    framesB: [],
    cursor: 0,
    playing: true,
    speed: 1,
    timerId: null,
    swapRaf: null,
    interp: 1,
  };

  let refs = {};

  function stop() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    if (local.swapRaf) {
      cancelAnimationFrame(local.swapRaf);
      local.swapRaf = null;
    }
  }

  function maxFrames() {
    if (!local.race) return Math.max(1, local.framesA.length);
    return Math.max(1, local.framesA.length, local.framesB.length);
  }

  function playFrameAudio(frame, maxVal) {
    if (!frame) return;
    if (frame.sorted.size === local.size && local.cursor >= local.framesA.length - 1) {
      vizAudio.chord([0, 2, 4, 7], 0.036, 0.34);
      return;
    }
    if (frame.active && frame.active.length > 0) {
      const v = frame.arr[frame.active[0]] || 1;
      vizAudio.tone(v / Math.max(1, maxVal), {
        type: frame.swap ? "triangle" : "sine",
        gain: frame.swap ? 0.05 : 0.032,
        dur: frame.swap ? 0.14 : 0.09,
      });
    }
  }

  function animateSwapTransition() {
    if (local.swapRaf) cancelAnimationFrame(local.swapRaf);
    const fA = local.framesA[Math.min(local.cursor, local.framesA.length - 1)];
    const fB = local.race ? local.framesB[Math.min(local.cursor, local.framesB.length - 1)] : null;
    const hasSwap = Boolean((fA && fA.swapPair) || (fB && fB.swapPair));
    if (!hasSwap || prefersReducedMotion()) {
      local.interp = 1;
      render();
      return;
    }
    const dur = Math.min(280, Math.round(260 / local.speed));
    const t0 = performance.now();
    const tick = (now) => {
      local.interp = Math.min(1, (now - t0) / dur);
      render();
      if (local.interp < 1) {
        local.swapRaf = requestAnimationFrame(tick);
      } else {
        local.swapRaf = null;
      }
    };
    local.interp = 0;
    local.swapRaf = requestAnimationFrame(tick);
  }

  function schedule() {
    if (local.timerId) clearTimeout(local.timerId);
    if (!local.playing) return;
    if (local.cursor >= maxFrames() - 1) {
      local.playing = false;
      syncControls();
      return;
    }
    const ms = Math.round(370 / local.speed);
    local.timerId = setTimeout(() => {
      local.cursor += 1;
      const maxVal = Math.max(...local.seedArr, 1);
      playFrameAudio(local.framesA[Math.min(local.cursor, local.framesA.length - 1)], maxVal);
      animateSwapTransition();
      schedule();
    }, ms);
  }

  function syncControls() {
    if (!refs.playBtn) return;
    const done = local.cursor >= maxFrames() - 1;
    refs.playBtn.textContent = local.playing ? "Pause" : done ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(Math.max(0, maxFrames() - 1));
      refs.scrubber.value = String(local.cursor);
    }
  }

  function rebuild(autoPlay = true) {
    stop();
    local.interp = 1;
    local.framesA = recordSort(local.algoA, local.seedArr);
    local.framesB = local.race ? recordSort(local.algoB, local.seedArr) : [];
    local.cursor = prefersReducedMotion() ? maxFrames() - 1 : 0;
    local.playing = autoPlay && !prefersReducedMotion();
    render();
    if (local.playing) schedule();
  }

  function bumpBar(index) {
    local.playing = false;
    stop();
    const cur = local.seedArr[index];
    local.seedArr[index] = (cur % local.size) + 1;
    vizAudio.tone(local.seedArr[index] / local.size);
    rebuild(true);
  }

  function sculptBar(index, val) {
    if (local.seedArr[index] === val) return;
    local.playing = false;
    stop();
    local.seedArr[index] = val;
    vizAudio.tone(val / local.size, { minGapMs: 30, dur: 0.08 });
    local.framesA = recordSort(local.algoA, local.seedArr);
    local.framesB = local.race ? recordSort(local.algoB, local.seedArr) : [];
    local.cursor = 0;
    local.interp = 1;
    render();
  }

  function render() {
    if (!refs.stageWrap) return;
    const maxVal = Math.max(...local.seedArr, 1);
    const fA = local.framesA[Math.min(local.cursor, local.framesA.length - 1)];
    if (!fA) return;

    if (!local.race) {
      refs.stageWrap.className = "viz-canvas-wrap";
      refs.stageWrap.replaceChildren(refs.svgA);
      renderSortSvg(refs.svgA, fA, maxVal, {
        compact: false,
        interp: local.interp,
        sculpt: local.sculpt,
        onBarClick: bumpBar,
        onSculpt: sculptBar,
      });
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Step", `${local.cursor} / ${local.framesA.length - 1}`),
          statPill("Comparisons", fmtInt(fA.comps)),
          statPill("Writes", fmtInt(fA.writes)),
          statPill("Sorted", `${fA.sorted.size} / ${local.size}`, fA.sorted.size === local.size ? "teal" : ""),
        );
      }
    } else {
      const fB = local.framesB[Math.min(local.cursor, local.framesB.length - 1)] || fA;
      const doneA = local.cursor >= local.framesA.length - 1;
      const doneB = local.cursor >= local.framesB.length - 1;
      const labelA = SORT_ALGOS.find((x) => x.id === local.algoA)?.label || local.algoA;
      const labelB = SORT_ALGOS.find((x) => x.id === local.algoB)?.label || local.algoB;

      refs.stageWrap.className = "viz-race-grid";
      refs.stageWrap.replaceChildren(
        htmlEl("div", { class: "viz-race-lane" }, [
          htmlEl("div", { class: "viz-race-head" }, [
            htmlEl("span", { class: "viz-race-name", text: labelA }),
            htmlEl("span", {
              class: `viz-race-meta${doneA ? " is-done" : ""}`,
              text: `${fA.comps} cmp · ${fA.writes} wr${doneA ? " · done" : ""}`,
            }),
          ]),
          refs.svgA,
        ]),
        htmlEl("div", { class: "viz-race-lane" }, [
          htmlEl("div", { class: "viz-race-head" }, [
            htmlEl("span", { class: "viz-race-name", text: labelB }),
            htmlEl("span", {
              class: `viz-race-meta${doneB ? " is-done" : ""}`,
              text: `${fB.comps} cmp · ${fB.writes} wr${doneB ? " · done" : ""}`,
            }),
          ]),
          refs.svgB,
        ]),
      );
      renderSortSvg(refs.svgA, fA, maxVal, { compact: true, interp: local.interp, onBarClick: bumpBar });
      renderSortSvg(refs.svgB, fB, maxVal, { compact: true, interp: local.interp, onBarClick: bumpBar });
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill(labelA, `${local.framesA.length - 1} steps`, local.framesA.length <= local.framesB.length ? "teal" : ""),
          statPill(labelB, `${local.framesB.length - 1} steps`, local.framesB.length < local.framesA.length ? "teal" : ""),
          statPill("Size", `n = ${local.size}`),
          statPill("Input", SORT_DISTS.find((d) => d.id === local.dist)?.label || local.dist),
        );
      }
    }
    syncControls();
  }

  function togglePlay() {
    if (local.playing) {
      local.playing = false;
      stop();
      syncControls();
    } else {
      local.sculpt = false;
      if (refs.sculptBtn) refs.sculptBtn.classList.remove("primary");
      if (local.cursor >= maxFrames() - 1) local.cursor = 0;
      local.playing = true;
      local.interp = 1;
      render();
      schedule();
    }
  }

  function stepBy(delta) {
    local.playing = false;
    stop();
    local.cursor = Math.max(0, Math.min(maxFrames() - 1, local.cursor + delta));
    const maxVal = Math.max(...local.seedArr, 1);
    playFrameAudio(local.framesA[Math.min(local.cursor, local.framesA.length - 1)], maxVal);
    animateSwapTransition();
  }

  function mount(root) {
    const algoSegA = makeSegmented(SORT_ALGOS, () => local.algoA, (id) => {
      local.algoA = id;
      rebuild(true);
    });
    const algoSegB = makeSegmented(SORT_ALGOS, () => local.algoB, (id) => {
      local.algoB = id;
      rebuild(true);
    });
    const raceRow = htmlEl("div", { class: "viz-toolbar-group", hidden: !local.race }, [
      htmlEl("span", { class: "viz-toolbar-label", text: "vs" }),
      algoSegB,
    ]);

    const distSeg = makeSegmented(SORT_DISTS, () => local.dist, (id) => {
      local.dist = id;
      local.seedArr = makeSortArray(local.size, local.dist);
      rebuild(true);
    });

    const sizeSeg = makeSegmented(
      [
        { id: "10", label: "10" },
        { id: "16", label: "16" },
        { id: "24", label: "24" },
      ],
      () => String(local.size),
      (id) => {
        local.size = Number(id);
        local.seedArr = makeSortArray(local.size, local.dist);
        rebuild(true);
      },
    );

    const speedSeg = makeSegmented(
      [
        { id: "0.5", label: "0.5x" },
        { id: "1", label: "1x" },
        { id: "2", label: "2x" },
      ],
      () => String(local.speed),
      (id) => {
        local.speed = Number(id);
      },
    );

    const raceBtn = htmlEl("button", {
      type: "button",
      class: `viz-btn${local.race ? " primary" : ""}`,
      text: local.race ? "Race x2: On" : "Race x2",
      onClick: () => {
        local.race = !local.race;
        if (local.race) {
          local.sculpt = false;
          sculptBtn.classList.remove("primary");
        }
        raceBtn.classList.toggle("primary", local.race);
        raceBtn.textContent = local.race ? "Race x2: On" : "Race x2";
        raceRow.hidden = !local.race;
        rebuild(true);
      },
    });

    const sculptBtn = htmlEl("button", {
      type: "button",
      class: `viz-btn${local.sculpt ? " primary" : ""}`,
      text: "Sculpt",
      onClick: () => {
        local.sculpt = !local.sculpt;
        if (local.sculpt) {
          local.race = false;
          raceBtn.classList.remove("primary");
          raceBtn.textContent = "Race x2";
          raceRow.hidden = true;
          local.playing = false;
          stop();
          local.cursor = 0;
        }
        sculptBtn.classList.toggle("primary", local.sculpt);
        render();
      },
    });

    const shuffleBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Shuffle",
      onClick: () => {
        local.seedArr = makeSortArray(local.size, local.dist);
        rebuild(true);
      },
    });

    const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
    const prevBtn = htmlEl("button", { type: "button", class: "viz-btn", text: "Prev", onClick: () => stepBy(-1) });
    const nextBtn = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });
    const scrubber = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "0",
      max: "1",
      value: "0",
      "aria-label": "Sorting timeline",
      onInput: (e) => {
        local.playing = false;
        stop();
        local.interp = 1;
        local.cursor = Number(e.target.value);
        render();
      },
    });

    const svgA = svgEl("svg", { class: "viz-svg", role: "img", "aria-label": "Isometric 3D sorting prisms" });
    const svgB = svgEl("svg", { class: "viz-svg", role: "img", "aria-label": "Comparison isometric sorting lane" });
    const stageWrap = htmlEl("div", { class: "viz-canvas-wrap" }, [svgA]);
    const stats = htmlEl("div", { class: "viz-stat-strip" });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [algoSegA, raceRow]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [raceBtn, sculptBtn, shuffleBtn]),
    ]);

    const subbar = htmlEl("div", { class: "viz-subbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "Input" }),
        distSeg,
      ]),
      htmlEl("div", { class: "viz-toolbar-group" }, [
        htmlEl("span", { class: "viz-toolbar-label", text: "n" }),
        sizeSeg,
        speedSeg,
      ]),
    ]);

    const transport = htmlEl("div", { class: "viz-transport-bar" }, [
      htmlEl("div", { class: "viz-btn-row" }, [playBtn, prevBtn, nextBtn]),
      scrubber,
    ]);

    refs = { svgA, svgB, stageWrap, stats, playBtn, scrubber, sculptBtn };
    root.replaceChildren(htmlEl("div", { class: "viz-card" }, [toolbar, subbar, stats, stageWrap, transport]));
    rebuild(true);
  }

  return {
    title: "Sorting",
    engine: "Interactive 3D",
    mount,
    unmount: stop,
    togglePlay,
    stepBy,
    reset() {
      local.seedArr = makeSortArray(local.size, local.dist);
      rebuild(true);
    },
  };
}

/* ========================================================================== */
/* 03 Graphs: Orbitable 3D Terrain, Procedural Maze, A* HUD & Prim's MST      */
/* ========================================================================== */

const GRID_COLS = 14;
const GRID_ROWS = 10;

const GRAPH_ALGOS = [
  { id: "astar", label: "A*" },
  { id: "dijkstra", label: "Dijkstra" },
  { id: "bfs", label: "BFS" },
  { id: "dfs", label: "DFS" },
  { id: "mst", label: "Prim MST" },
];

const GRAPH_MAPS = [
  { id: "hills", label: "Hills" },
  { id: "rooms", label: "Rooms" },
  { id: "maze", label: "Maze" },
  { id: "spiral", label: "Spiral" },
  { id: "empty", label: "Clear" },
];

const GRAPH_BRUSHES = [
  { id: "wall", label: "Wall" },
  { id: "hill", label: "Hill x4" },
  { id: "start", label: "Start" },
  { id: "goal", label: "Goal" },
  { id: "orbit", label: "Orbit 3D" },
];

function generateMazeGrid() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(1));
  const inBounds = (x, y) => x >= 0 && x < GRID_COLS && y >= 0 && y < GRID_ROWS;
  const dirs = [[2, 0], [0, 2], [-2, 0], [0, -2]];
  const stack = [[1, 1]];
  grid[1][1] = 0;

  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const shuffled = dirs.slice().sort(() => Math.random() - 0.5);
    let carved = false;
    for (const [dx, dy] of shuffled) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (inBounds(nx, ny) && grid[ny][nx] === 1) {
        grid[cy + dy / 2][cx + dx / 2] = 0;
        grid[ny][nx] = 0;
        stack.push([nx, ny]);
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }
  // Open 4 braid loops + sprinkle a few weighted hills so A* vs Dijkstra differ visibly
  for (let i = 0; i < 6; i += 1) {
    const rx = 2 + Math.floor(Math.random() * (GRID_COLS - 4));
    const ry = 1 + Math.floor(Math.random() * (GRID_ROWS - 2));
    grid[ry][rx] = i % 3 === 0 ? 2 : 0;
  }
  const start = [1, 1];
  const goal = [GRID_COLS - 2, GRID_ROWS - 2];
  grid[start[1]][start[0]] = 0;
  grid[goal[1]][goal[0]] = 0;
  grid[goal[1]][goal[0] - 1] = 0;
  return { grid, start, goal };
}

function makeGraphMap(kind) {
  if (kind === "maze") return generateMazeGrid();
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(0));
  const start = [1, 4];
  const goal = [12, 5];

  if (kind === "hills") {
    for (let y = 2; y <= 7; y += 1) {
      grid[y][5] = 2;
      grid[y][6] = 2;
      grid[y][7] = 2;
    }
    for (let y = 0; y <= 4; y += 1) grid[y][3] = 1;
    for (let y = 5; y <= 9; y += 1) grid[y][9] = 1;
  } else if (kind === "rooms") {
    for (let y = 0; y < GRID_ROWS; y += 1) {
      if (y !== 2 && y !== 7) grid[y][4] = 1;
      if (y !== 4 && y !== 8) grid[y][9] = 1;
    }
    for (let x = 5; x <= 8; x += 1) grid[5][x] = 2;
  } else if (kind === "spiral") {
    for (let x = 3; x <= 10; x += 1) grid[2][x] = 1;
    for (let y = 2; y <= 7; y += 1) grid[y][10] = 1;
    for (let x = 4; x <= 10; x += 1) grid[7][x] = 1;
    for (let y = 4; y <= 7; y += 1) grid[y][4] = 1;
    grid[5][7] = 2;
    grid[4][7] = 2;
  }

  grid[start[1]][start[0]] = 0;
  grid[goal[1]][goal[0]] = 0;
  return { grid, start, goal };
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function solveGridAlgo(algoId, grid, start, goal) {
  const [sx, sy] = start;
  const [gx, gy] = goal;
  const frames = [];
  const visited = new Set();
  const frontier = new Set([keyOf(sx, sy)]);
  const parent = new Map();
  const dist = new Map([[keyOf(sx, sy), 0]]);

  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const queue = [{ x: sx, y: sy, g: 0, f: Math.abs(sx - gx) + Math.abs(sy - gy) }];
  let found = false;

  const snap = (path = [], cost = 0) => {
    frames.push({
      visited: new Set(visited),
      frontier: new Set(frontier),
      dist: new Map(dist),
      path: path.slice(),
      cost,
    });
  };
  snap();

  let guard = 0;
  while (queue.length > 0 && guard < 420) {
    guard += 1;
    let cur;
    if (algoId === "dfs") cur = queue.pop();
    else if (algoId === "bfs") cur = queue.shift();
    else {
      let bestIdx = 0;
      for (let i = 1; i < queue.length; i += 1) {
        const sI = algoId === "astar" ? queue[i].f : queue[i].g;
        const sB = algoId === "astar" ? queue[bestIdx].f : queue[bestIdx].g;
        if (sI < sB) bestIdx = i;
      }
      cur = queue.splice(bestIdx, 1)[0];
    }

    const k = keyOf(cur.x, cur.y);
    frontier.delete(k);
    if (visited.has(k)) continue;
    visited.add(k);

    if (cur.x === gx && cur.y === gy) {
      found = true;
      break;
    }

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
      if (grid[ny][nx] === 1) continue;
      const nk = keyOf(nx, ny);
      if (visited.has(nk)) continue;
      const stepCost = algoId === "bfs" || algoId === "dfs" ? 1 : grid[ny][nx] === 2 ? 4 : 1;
      const ng = (dist.get(k) || 0) + stepCost;
      if (!dist.has(nk) || ng < dist.get(nk)) {
        dist.set(nk, ng);
        parent.set(nk, k);
        frontier.add(nk);
        const h = Math.abs(nx - gx) + Math.abs(ny - gy);
        queue.push({ x: nx, y: ny, g: ng, f: ng + h });
      }
    }

    if (guard % 2 === 0 || queue.length === 0) snap();
  }

  const finalPath = [];
  if (found) {
    let curKey = keyOf(gx, gy);
    while (curKey) {
      finalPath.push(curKey);
      curKey = parent.get(curKey);
    }
    finalPath.reverse();
  }
  snap(finalPath, found ? dist.get(keyOf(gx, gy)) || 0 : 0);
  return frames;
}

const MST_NODES = [
  { id: 0, x: 1.5, y: 1.5, label: "A" },
  { id: 1, x: 5.2, y: 1.0, label: "B" },
  { id: 2, x: 9.5, y: 1.5, label: "C" },
  { id: 3, x: 12.2, y: 3.5, label: "D" },
  { id: 4, x: 3.2, y: 5.0, label: "E" },
  { id: 5, x: 7.2, y: 4.5, label: "F" },
  { id: 6, x: 10.6, y: 6.8, label: "G" },
  { id: 7, x: 1.8, y: 8.2, label: "H" },
  { id: 8, x: 6.2, y: 8.4, label: "I" },
];

const MST_EDGES = [
  [0, 1, 4], [1, 2, 5], [2, 3, 4], [0, 4, 4], [1, 4, 5], [1, 5, 4],
  [2, 5, 3], [2, 6, 6], [3, 6, 3], [4, 5, 4], [4, 7, 3], [4, 8, 5],
  [5, 6, 4], [5, 8, 4], [6, 8, 5], [7, 8, 4],
];

function solvePrimMst() {
  const inTree = new Set([0]);
  const chosen = [];
  const frames = [{ inTree: new Set(inTree), chosen: [], candidate: null, weight: 0 }];
  let totalW = 0;

  while (inTree.size < MST_NODES.length) {
    let best = null;
    for (const [u, v, w] of MST_EDGES) {
      if (inTree.has(u) === inTree.has(v)) continue;
      if (!best || w < best[2]) best = [u, v, w];
    }
    if (!best) break;
    frames.push({ inTree: new Set(inTree), chosen: chosen.slice(), candidate: best, weight: totalW });
    inTree.add(best[0]);
    inTree.add(best[1]);
    chosen.push(best);
    totalW += best[2];
    frames.push({ inTree: new Set(inTree), chosen: chosen.slice(), candidate: null, weight: totalW });
  }
  return frames;
}

export function createGraphsPlate() {
  const init = makeGraphMap("hills");
  const cam = createIsoCamera({ cx: 440, cy: 192, yaw: Math.PI / 4, pitch: 0.56, scale: 34 });
  const local = {
    algo: "astar",
    mapKind: "hills",
    brush: "wall",
    grid: init.grid,
    start: init.start,
    goal: init.goal,
    frames: [],
    cursor: 0,
    playing: true,
    timerId: null,
    beaconRaf: null,
    beaconT: 0,
    hoverCell: null,
    painting: false,
    detachOrbit: null,
  };

  let refs = {};

  function stopBeacon() {
    if (local.beaconRaf) {
      cancelAnimationFrame(local.beaconRaf);
      local.beaconRaf = null;
    }
  }

  function stop() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    stopBeacon();
  }

  function startBeacon() {
    stopBeacon();
    if (prefersReducedMotion()) return;
    const tick = (now) => {
      if (!refs.beaconDot || !refs.pathPts || refs.pathPts.length < 2) {
        local.beaconRaf = null;
        return;
      }
      const pts = refs.pathPts;
      const segs = pts.length - 1;
      const cycle = ((now * 0.00042) % 1) * segs;
      const idx = Math.min(segs - 1, Math.floor(cycle));
      const frac = cycle - idx;
      const x = lerp(pts[idx].x, pts[idx + 1].x, frac);
      const y = lerp(pts[idx].y, pts[idx + 1].y, frac);
      refs.beaconDot.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
      local.beaconRaf = requestAnimationFrame(tick);
    };
    local.beaconRaf = requestAnimationFrame(tick);
  }

  function schedule() {
    if (local.timerId) clearTimeout(local.timerId);
    if (!local.playing || local.frames.length === 0) return;
    if (local.cursor >= local.frames.length - 1) {
      local.playing = false;
      syncControls();
      const last = local.frames[local.frames.length - 1];
      if ((last && last.path && last.path.length > 1) || local.algo === "mst") {
        vizAudio.chord([0, 2, 4, 7], 0.036, 0.3);
      }
      return;
    }
    const ms = local.algo === "mst" ? 720 : 120;
    local.timerId = setTimeout(() => {
      local.cursor += 1;
      const norm = local.cursor / Math.max(1, local.frames.length - 1);
      vizAudio.tone(0.15 + norm * 0.7, { type: "sine", gain: 0.028, dur: 0.08, minGapMs: 70 });
      render();
      schedule();
    }, ms);
  }

  function syncControls() {
    if (!refs.playBtn) return;
    const done = local.cursor >= local.frames.length - 1;
    refs.playBtn.textContent = local.playing ? "Pause" : done ? "Replay" : "Play";
    if (refs.scrubber) {
      refs.scrubber.max = String(Math.max(0, local.frames.length - 1));
      refs.scrubber.value = String(local.cursor);
    }
  }

  function runSolve(autoPlay = true) {
    stop();
    local.frames =
      local.algo === "mst"
        ? solvePrimMst()
        : solveGridAlgo(local.algo, local.grid, local.start, local.goal);
    local.cursor = prefersReducedMotion() ? local.frames.length - 1 : 0;
    local.playing = autoPlay && !prefersReducedMotion();
    render();
    if (local.playing) schedule();
  }

  function paintCell(x, y) {
    if (local.algo === "mst" || local.brush === "orbit") return;
    const isStart = x === local.start[0] && y === local.start[1];
    const isGoal = x === local.goal[0] && y === local.goal[1];
    if (local.brush === "start" && !isGoal) {
      local.start = [x, y];
      local.grid[y][x] = 0;
    } else if (local.brush === "goal" && !isStart) {
      local.goal = [x, y];
      local.grid[y][x] = 0;
    } else if (!isStart && !isGoal) {
      if (local.brush === "wall") local.grid[y][x] = local.grid[y][x] === 1 ? 0 : 1;
      else if (local.brush === "hill") local.grid[y][x] = local.grid[y][x] === 2 ? 0 : 2;
    }
    vizAudio.tone(0.45, { dur: 0.06, gain: 0.025 });
    runSolve(true);
  }

  function render() {
    if (!refs.svg) return;
    const W = 880;
    const H = 376;
    const halfX = GRID_COLS / 2;
    const halfY = GRID_ROWS / 2;
    const proj = (gx, gy, z = 0) => cam.proj(gx - halfX, gy - halfY, z / 34);
    const depthOf = (gx, gy, z = 0) => cam.depth(gx - halfX, gy - halfY, z / 34);

    const g = svgEl("g");
    const orbitHint =
      local.algo === "mst" || local.brush === "orbit"
        ? "Drag to orbit 3D · Dbl-click reset"
        : "Click/drag tiles to paint · Alt+drag to orbit 3D";
    g.append(draftingChrome(W, H, orbitHint));

    const frame = local.frames[local.cursor] || local.frames[0];
    refs.beaconDot = null;
    refs.pathPts = null;

    // 3D base tray box
    g.append(
      isoBox3D(
        proj,
        0,
        0,
        GRID_COLS,
        GRID_ROWS,
        -10,
        0,
        { top: "#f9f9f7", left: "#e7eaef", right: "#dae0e8", stroke: "#cbd2dc" },
        { strokeWidth: 1.05 },
      ),
    );

    if (local.algo === "mst") {
      stopBeacon();
      const chosenKeys = new Set(frame.chosen.map(([u, v]) => `${u}-${v}`));
      const candKey = frame.candidate ? `${frame.candidate[0]}-${frame.candidate[1]}` : "";

      for (const [u, v, w] of MST_EDGES) {
        const nu = MST_NODES[u];
        const nv = MST_NODES[v];
        const a = proj(nu.x, nu.y, 14);
        const b = proj(nv.x, nv.y, 14);
        const k = `${u}-${v}`;
        const isChosen = chosenKeys.has(k);
        const isCand = candKey === k;
        g.append(
          svgEl("line", {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: isChosen ? "#1d6468" : isCand ? "#9a6714" : "#dde1e8",
            "stroke-width": isChosen ? 2.8 : isCand ? 2.2 : 1.15,
            "stroke-dasharray": isCand ? "5 4" : null,
          }),
          svgEl(
            "text",
            {
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2 - 4,
              "text-anchor": "middle",
              class: "viz-axis-label",
              fill: isChosen ? "#14494c" : isCand ? "#9a6714" : "#a3abb8",
            },
            [String(w)],
          ),
        );
      }

      const sortedNodes = MST_NODES.slice().sort((a, b) => depthOf(a.x, a.y, 0) - depthOf(b.x, b.y, 0));
      for (const node of sortedNodes) {
        const pt = proj(node.x, node.y, 0);
        const inT = frame.inTree.has(node.id);
        const colors = inT
          ? { top: "#e7f5f5", left: "#cde6e6", right: "#add4d4", stroke: "#1d6468", text: "#14494c" }
          : { top: "#ffffff", left: "#f0f2f5", right: "#e0e4ec", stroke: "#8f98a6", text: "#363c46" };
        g.append(isoPrism(pt.x, pt.y, 15, 7.5, inT ? 20 : 12, colors, { label: node.label, shadow: true }));
      }

      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Nodes", `${frame.inTree.size} / ${MST_NODES.length}`),
          statPill("Edges", `${frame.chosen.length} / ${MST_NODES.length - 1}`),
          statPill("MST Cost", String(frame.weight), frame.inTree.size === MST_NODES.length ? "teal" : ""),
          statPill("Step", `${local.cursor} / ${local.frames.length - 1}`),
        );
      }
    } else {
      const pathSet = new Set(frame.path || []);
      const startKey = keyOf(local.start[0], local.start[1]);
      const goalKey = keyOf(local.goal[0], local.goal[1]);

      // Painter's depth-sort all 140 cells dynamically for ANY 3D camera yaw!
      const cells = [];
      for (let y = 0; y < GRID_ROWS; y += 1) {
        for (let x = 0; x < GRID_COLS; x += 1) {
          cells.push({ x, y, d: depthOf(x + 0.5, y + 0.5, 0) });
        }
      }
      cells.sort((a, b) => a.d - b.d);

      let hudInfo = null;

      for (const { x, y } of cells) {
        const cell = local.grid[y][x];
        const k = keyOf(x, y);
        const isStart = k === startKey;
        const isGoal = k === goalKey;
        const isPath = pathSet.has(k);
        const isFrontier = frame.frontier.has(k);
        const isVisited = frame.visited.has(k);
        const isHover = local.hoverCell && local.hoverCell[0] === x && local.hoverCell[1] === y;

        let z1 = 2;
        let colors = { top: "#ffffff", left: "#f4f5f7", right: "#e6e9ef", stroke: "#dde1e8" };

        if (cell === 1) {
          z1 = 22;
          colors = { top: "#384152", left: "#28303e", right: "#1d232e", stroke: "#17191e" };
        } else if (isStart) {
          z1 = 15;
          colors = { top: "#eef3f9", left: "#cdddf0", right: "#aac5e5", stroke: "#355682" };
        } else if (isGoal) {
          z1 = 15;
          colors = { top: "#fdf2f2", left: "#f3d1d1", right: "#e3b2b2", stroke: "#9e3434" };
        } else if (isPath) {
          z1 = cell === 2 ? 16 : 11;
          colors = { top: "#e3f3f3", left: "#c4e4e4", right: "#9fd0d0", stroke: "#1d6468" };
        } else if (cell === 2) {
          z1 = isVisited ? 12 : 9.5;
          colors = isVisited
            ? { top: "#f5ead6", left: "#e8d5b3", right: "#d7be92", stroke: "#9a6714" }
            : { top: "#faf4e8", left: "#efe2c8", right: "#e1cea9", stroke: "#b89046" };
        } else if (isFrontier) {
          z1 = 7;
          colors = { top: "#e6eff9", left: "#cdddf0", right: "#b3cbe6", stroke: "#355682" };
        } else if (isVisited) {
          z1 = 3.8;
          colors = { top: "#f1f5fa", left: "#e3eaf3", right: "#d4dfec", stroke: "#c4d2e4" };
        }

        const slab = isoBox3D(proj, x + 0.05, y + 0.05, x + 0.95, y + 0.95, 0, z1, colors, {
          strokeWidth: isHover ? 1.7 : isPath || isStart || isGoal ? 1.2 : 0.75,
        });
        slab.style.cursor = local.brush === "orbit" ? "grab" : "pointer";
        slab.addEventListener("pointerdown", (e) => {
          if (local.brush === "orbit" || e.altKey) return;
          local.painting = true;
          paintCell(x, y);
        });
        slab.addEventListener("pointerenter", () => {
          if (local.painting && (local.brush === "wall" || local.brush === "hill")) {
            paintCell(x, y);
          } else if (local.brush !== "orbit") {
            local.hoverCell = [x, y];
            if (!local.playing) render();
          }
        });
        g.append(slab);

        if (isStart || isGoal) {
          const c = proj(x + 0.5, y + 0.5, z1);
          g.append(
            svgEl(
              "text",
              {
                x: c.x,
                y: c.y + 3.5,
                "text-anchor": "middle",
                fill: isStart ? "#254063" : "#7f2727",
                class: "viz-iso-wafer-val",
                "pointer-events": "none",
              },
              [isStart ? "S" : "G"],
            ),
          );
        }

        if (isHover && frame.dist && frame.dist.has(k) && cell !== 1) {
          const gCost = frame.dist.get(k);
          const hCost = Math.abs(x - local.goal[0]) + Math.abs(y - local.goal[1]);
          const pos = proj(x + 0.5, y + 0.5, z1 + 14);
          hudInfo = {
            x: pos.x,
            y: pos.y,
            text: local.algo === "astar" ? `g=${gCost} h=${hCost} f=${gCost + hCost}` : `g=${gCost}`,
          };
        }
      }

      // Floating path ribbon + glowing animated beacon orb
      if (frame.path && frame.path.length > 1) {
        const pts = frame.path.map((k) => {
          const [px, py] = k.split(",").map(Number);
          const h = local.grid[py][px] === 2 ? 18 : 13;
          return proj(px + 0.5, py + 0.5, h);
        });
        const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        const beacon = svgEl("g", { transform: `translate(${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)})`, "pointer-events": "none" }, [
          svgEl("circle", { r: 7.5, fill: "#1d6468", "fill-opacity": 0.22 }),
          svgEl("circle", { r: 4, fill: "#1d6468", stroke: "#ffffff", "stroke-width": 1.6 }),
        ]);
        g.append(
          svgEl("path", {
            d,
            fill: "none",
            stroke: "#1d6468",
            "stroke-width": 2.6,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "pointer-events": "none",
          }),
          beacon,
        );
        refs.beaconDot = beacon;
        refs.pathPts = pts;
        startBeacon();
      } else {
        stopBeacon();
      }

      // Live A* / Dijkstra heuristic HUD pill above hovered tile
      if (hudInfo) {
        const tw = hudInfo.text.length * 6.8 + 14;
        g.append(
          svgEl("g", { "pointer-events": "none" }, [
            svgEl("rect", {
              x: hudInfo.x - tw / 2,
              y: hudInfo.y - 18,
              width: tw,
              height: 19,
              rx: 4,
              fill: "#17191e",
            }),
            svgEl(
              "text",
              { x: hudInfo.x, y: hudInfo.y - 5.5, "text-anchor": "middle", fill: "#ffffff", class: "viz-crosshair-badge" },
              [hudInfo.text],
            ),
          ]),
        );
      }

      if (refs.stats) {
        const len = frame.path ? Math.max(0, frame.path.length - 1) : 0;
        refs.stats.replaceChildren(
          statPill("Visited", String(frame.visited.size)),
          statPill("Frontier", String(frame.frontier.size)),
          statPill("Path", len > 0 ? `${len} hops` : "-", len > 0 ? "teal" : ""),
          statPill("Cost", frame.cost > 0 ? String(frame.cost) : "-"),
        );
      }
    }

    refs.svg.replaceChildren(g);
    syncControls();
  }

  const endPaint = () => {
    local.painting = false;
  };

  function togglePlay() {
    if (local.playing) {
      local.playing = false;
      if (local.timerId) clearTimeout(local.timerId);
      syncControls();
    } else {
      if (local.cursor >= local.frames.length - 1) local.cursor = 0;
      local.playing = true;
      render();
      schedule();
    }
  }

  function stepBy(delta) {
    local.playing = false;
    if (local.timerId) clearTimeout(local.timerId);
    local.cursor = Math.max(0, Math.min(local.frames.length - 1, local.cursor + delta));
    render();
  }

  function mount(root) {
    window.addEventListener("pointerup", endPaint);
    const algoSeg = makeSegmented(GRAPH_ALGOS, () => local.algo, (id) => {
      local.algo = id;
      brushWrap.hidden = id === "mst";
      subbar.hidden = id === "mst";
      mapWrap.hidden = id === "mst";
      runSolve(true);
    });
    const mapSeg = makeSegmented(GRAPH_MAPS, () => local.mapKind, (id) => {
      local.mapKind = id;
      const m = makeGraphMap(id);
      local.grid = m.grid;
      local.start = m.start;
      local.goal = m.goal;
      runSolve(true);
    });
    const brushSeg = makeSegmented(GRAPH_BRUSHES, () => local.brush, (id) => {
      local.brush = id;
      render();
    });

    const mapWrap = htmlEl("div", { class: "viz-toolbar-group" }, [
      htmlEl("span", { class: "viz-toolbar-label", text: "Map" }),
      mapSeg,
    ]);
    const brushWrap = htmlEl("div", { class: "viz-toolbar-group" }, [
      htmlEl("span", { class: "viz-toolbar-label", text: "Mode" }),
      brushSeg,
    ]);

    const playBtn = htmlEl("button", { type: "button", class: "viz-btn primary", text: "Pause", onClick: togglePlay });
    const stepBtn = htmlEl("button", { type: "button", class: "viz-btn", text: "Step", onClick: () => stepBy(1) });
    const scrubber = htmlEl("input", {
      type: "range",
      class: "viz-scrubber",
      min: "0",
      max: "1",
      value: "0",
      "aria-label": "Graph search timeline",
      onInput: (e) => {
        local.playing = false;
        if (local.timerId) clearTimeout(local.timerId);
        local.cursor = Number(e.target.value);
        render();
      },
    });

    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 880 376",
      role: "img",
      "aria-label": "Isometric 3D graph pathfinding and MST terrain",
    });
    svg.addEventListener("pointerleave", () => {
      if (local.hoverCell) {
        local.hoverCell = null;
        if (!local.playing) render();
      }
    });

    local.detachOrbit = attachOrbitDrag(svg, cam, render, {
      enabled: () => true,
      minPitch: 0.28,
      maxPitch: 1.04,
      requireAlt: false,
    });
    // Override pointerdown gating: only orbit directly when MST or Orbit brush, or Alt held!
    local.detachOrbit();
    let orbDown = false;
    let orbStartX = 0;
    let orbStartY = 0;
    let orbYaw = 0;
    let orbPitch = 0;
    const onOrbDown = (e) => {
      const allow = local.algo === "mst" || local.brush === "orbit" || e.altKey || e.button === 1;
      if (!allow) return;
      orbDown = true;
      orbStartX = e.clientX;
      orbStartY = e.clientY;
      orbYaw = cam.state.yaw;
      orbPitch = cam.state.pitch;
      svg.classList.add("is-orbiting");
    };
    const onOrbMove = (e) => {
      if (!orbDown) return;
      cam.state.yaw = orbYaw + (e.clientX - orbStartX) * 0.0075;
      cam.state.pitch = Math.max(0.28, Math.min(1.04, orbPitch + (e.clientY - orbStartY) * 0.0055));
      render();
    };
    const onOrbUp = () => {
      if (!orbDown) return;
      orbDown = false;
      svg.classList.remove("is-orbiting");
    };
    const onOrbDbl = () => {
      cam.reset();
      render();
    };
    svg.addEventListener("pointerdown", onOrbDown);
    window.addEventListener("pointermove", onOrbMove);
    window.addEventListener("pointerup", onOrbUp);
    svg.addEventListener("dblclick", onOrbDbl);
    local.detachOrbit = () => {
      svg.removeEventListener("pointerdown", onOrbDown);
      window.removeEventListener("pointermove", onOrbMove);
      window.removeEventListener("pointerup", onOrbUp);
      svg.removeEventListener("dblclick", onOrbDbl);
    };

    const stats = htmlEl("div", { class: "viz-stat-strip" });
    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [algoSeg]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [mapWrap]),
    ]);
    const subbar = htmlEl("div", { class: "viz-subbar" }, [brushWrap]);
    const transport = htmlEl("div", { class: "viz-transport-bar" }, [
      htmlEl("div", { class: "viz-btn-row" }, [playBtn, stepBtn]),
      scrubber,
    ]);

    refs = { svg, stats, playBtn, scrubber };
    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        subbar,
        stats,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
        transport,
      ]),
    );
    runSolve(true);
  }

  return {
    title: "Graphs",
    engine: "Interactive 3D",
    mount,
    unmount() {
      stop();
      window.removeEventListener("pointerup", endPaint);
      if (local.detachOrbit) local.detachOrbit();
    },
    togglePlay,
    stepBy,
    reset() {
      cam.reset();
      runSolve(true);
    },
  };
}

/* ========================================================================== */
/* 04 Trees & Heaps: Animated AVL Rotation Morphing + Synced Heap Sift        */
/* ========================================================================== */

function bstHeight(node) {
  return node ? node.h : 0;
}

function bstUpdate(node) {
  node.h = 1 + Math.max(bstHeight(node.left), bstHeight(node.right));
  return node;
}

function bstBalance(node) {
  return node ? bstHeight(node.left) - bstHeight(node.right) : 0;
}

function rotRight(y) {
  const x = y.left;
  const t2 = x.right;
  x.right = y;
  y.left = t2;
  bstUpdate(y);
  bstUpdate(x);
  return x;
}

function rotLeft(x) {
  const y = x.right;
  const t2 = y.left;
  y.left = x;
  x.right = t2;
  bstUpdate(x);
  bstUpdate(y);
  return y;
}

function rebalanceAvl(node, events) {
  bstUpdate(node);
  const bf = bstBalance(node);
  if (bf > 1) {
    if (bstBalance(node.left) < 0) {
      events.push({ kind: "rot", code: "LR", label: `LR @ ${node.val}`, val: node.left.right?.val ?? node.val });
      node.left = rotLeft(node.left);
      return rotRight(node);
    }
    events.push({ kind: "rot", code: "LL", label: `LL @ ${node.val}`, val: node.left.val });
    return rotRight(node);
  }
  if (bf < -1) {
    if (bstBalance(node.right) > 0) {
      events.push({ kind: "rot", code: "RL", label: `RL @ ${node.val}`, val: node.right.left?.val ?? node.val });
      node.right = rotRight(node.right);
      return rotLeft(node);
    }
    events.push({ kind: "rot", code: "RR", label: `RR @ ${node.val}`, val: node.right.val });
    return rotLeft(node);
  }
  return node;
}

function treeInsert(root, val, avl, events) {
  if (!root) {
    events.push({ kind: "place", val });
    return { val, left: null, right: null, h: 1 };
  }
  events.push({ kind: "visit", val: root.val });
  if (val < root.val) root.left = treeInsert(root.left, val, avl, events);
  else if (val > root.val) root.right = treeInsert(root.right, val, avl, events);
  else return root;
  return avl ? rebalanceAvl(root, events) : bstUpdate(root);
}

function treeDelete(root, val, avl, events) {
  if (!root) return null;
  if (val < root.val) root.left = treeDelete(root.left, val, avl, events);
  else if (val > root.val) root.right = treeDelete(root.right, val, avl, events);
  else {
    if (!root.left) return root.right;
    if (!root.right) return root.left;
    let succ = root.right;
    while (succ.left) succ = succ.left;
    root.val = succ.val;
    root.right = treeDelete(root.right, succ.val, avl, events);
  }
  return avl ? rebalanceAvl(root, events) : bstUpdate(root);
}

function countTree(root) {
  return root ? 1 + countTree(root.left) + countTree(root.right) : 0;
}

function traverseTree(root, mode) {
  const order = [];
  if (!root) return order;
  if (mode === "bfs") {
    const q = [root];
    while (q.length > 0) {
      const cur = q.shift();
      order.push(cur.val);
      if (cur.left) q.push(cur.left);
      if (cur.right) q.push(cur.right);
    }
    return order;
  }
  function walk(n) {
    if (!n) return;
    if (mode === "pre") order.push(n.val);
    walk(n.left);
    if (mode === "in") order.push(n.val);
    walk(n.right);
    if (mode === "post") order.push(n.val);
  }
  walk(root);
  return order;
}

function computeTreeLayout(root, W, H) {
  const maxH = Math.max(1, bstHeight(root));
  const lvlGap = Math.min(64, (H - 80) / Math.max(1, maxH - 1 || 1));
  const map = new Map();
  function place(node, x, y, spread) {
    if (!node) return;
    map.set(node.val, { node, x, y });
    const nextSpread = Math.max(28, spread * 0.52);
    if (node.left) place(node.left, x - spread, y + lvlGap, nextSpread);
    if (node.right) place(node.right, x + spread, y + lvlGap, nextSpread);
  }
  if (root) place(root, W / 2, 46, Math.min(185, W * 0.22));
  return { map, maxH, lvlGap };
}

export function createTreesPlate() {
  const local = {
    mode: "avl",
    root: null,
    heap: [8, 14, 19, 26, 31, 42, 27],
    heapSwapPair: null,
    activeVal: null,
    rotBadge: null, // { val, code }
    rotations: 0,
    lastOp: "Ready",
    walkOrder: [],
    walkIdx: -1,
    prevPos: new Map(), // val -> { x, y } for smooth 60fps rotation morphing
    morphT: 1,
    morphRaf: null,
    timerId: null,
  };

  let refs = {};

  function stop() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    if (local.morphRaf) {
      cancelAnimationFrame(local.morphRaf);
      local.morphRaf = null;
    }
  }

  function snapshotPositions() {
    const layout = computeTreeLayout(local.root, 840, 350);
    const snap = new Map();
    for (const [val, info] of layout.map) {
      snap.set(val, { x: info.x, y: info.y });
    }
    return snap;
  }

  function runMorph(oldPos) {
    if (local.morphRaf) cancelAnimationFrame(local.morphRaf);
    if (prefersReducedMotion() || oldPos.size === 0) {
      local.prevPos = new Map();
      local.morphT = 1;
      render();
      return;
    }
    local.prevPos = oldPos;
    local.morphT = 0;
    const dur = 500;
    const t0 = performance.now();
    const tick = (now) => {
      local.morphT = Math.min(1, (now - t0) / dur);
      render();
      if (local.morphT < 1) {
        local.morphRaf = requestAnimationFrame(tick);
      } else {
        local.prevPos = new Map();
        local.morphRaf = null;
      }
    };
    local.morphRaf = requestAnimationFrame(tick);
  }

  function seedTree(values, animateGradual = false) {
    stop();
    local.root = null;
    local.rotations = 0;
    local.walkOrder = [];
    local.walkIdx = -1;
    local.activeVal = null;
    local.rotBadge = null;
    local.heapSwapPair = null;

    if (local.mode === "heap") {
      local.heap = [];
      for (const v of values) {
        local.heap.push(v);
        let i = local.heap.length - 1;
        while (i > 0) {
          const p = Math.floor((i - 1) / 2);
          if (local.heap[p] <= local.heap[i]) break;
          [local.heap[p], local.heap[i]] = [local.heap[i], local.heap[p]];
          i = p;
        }
      }
      local.lastOp = `Heap (${local.heap.length})`;
      render();
      return;
    }

    if (animateGradual && !prefersReducedMotion() && values.length > 0) {
      let idx = 0;
      const feed = () => {
        if (idx >= values.length) return;
        const v = values[idx++];
        const before = snapshotPositions();
        const evs = [];
        local.root = treeInsert(local.root, v, local.mode === "avl", evs);
        const rot = evs.find((e) => e.kind === "rot");
        if (rot) {
          local.rotations += 1;
          local.rotBadge = { val: rot.val, code: rot.code };
          vizAudio.chord([2, 4, 7], 0.035, 0.24);
        } else {
          local.rotBadge = null;
          vizAudio.tone(v / 90, { dur: 0.1 });
        }
        local.activeVal = v;
        local.lastOp = rot ? `${rot.label}` : `insert(${v})`;
        runMorph(before);
        local.timerId = setTimeout(feed, 640);
      };
      feed();
      return;
    }

    let lastRot = null;
    for (const v of values) {
      const evs = [];
      local.root = treeInsert(local.root, v, local.mode === "avl", evs);
      for (const e of evs) {
        if (e.kind === "rot") {
          local.rotations += 1;
          lastRot = e.label;
        }
      }
    }
    local.lastOp = lastRot ? `Balanced (${lastRot})` : `Inserted ${values.length}`;
    local.morphT = 1;
    render();
  }

  function animateSequence(vals, finalNote) {
    stop();
    if (prefersReducedMotion()) {
      local.walkOrder = vals;
      local.walkIdx = vals.length - 1;
      local.activeVal = vals[vals.length - 1] ?? null;
      local.lastOp = finalNote;
      render();
      return;
    }
    local.walkOrder = vals;
    local.walkIdx = 0;
    const step = () => {
      if (local.walkIdx >= vals.length) {
        local.activeVal = null;
        local.lastOp = finalNote;
        render();
        return;
      }
      local.activeVal = vals[local.walkIdx];
      vizAudio.tone(local.activeVal / 95, { dur: 0.12 });
      render();
      local.walkIdx += 1;
      local.timerId = setTimeout(step, 520);
    };
    step();
  }

  function animateHeapSteps(steps, finalNote) {
    stop();
    if (prefersReducedMotion() || steps.length === 0) {
      if (steps.length > 0) local.heap = steps[steps.length - 1].heap.slice();
      local.heapSwapPair = null;
      local.lastOp = finalNote;
      render();
      return;
    }
    let idx = 0;
    const next = () => {
      const st = steps[idx++];
      local.heap = st.heap.slice();
      local.heapSwapPair = st.pair;
      local.activeVal = st.active;
      local.lastOp = st.note || finalNote;
      if (st.pair) vizAudio.tone((st.active || 10) / 90, { type: "triangle", dur: 0.14 });
      render();
      if (idx < steps.length) {
        local.timerId = setTimeout(next, 520);
      } else {
        local.timerId = setTimeout(() => {
          local.heapSwapPair = null;
          local.lastOp = finalNote;
          render();
        }, 420);
      }
    };
    next();
  }

  function doInsert(rawVal) {
    const val = Math.max(1, Math.min(99, Math.round(Number(rawVal) || Math.floor(Math.random() * 89 + 5))));
    stop();
    local.walkOrder = [];
    local.walkIdx = -1;
    local.rotBadge = null;

    if (local.mode === "heap") {
      if (local.heap.length >= 15) return;
      const h = local.heap.slice();
      h.push(val);
      const steps = [{ heap: h.slice(), pair: null, active: val, note: `push(${val})` }];
      let i = h.length - 1;
      while (i > 0) {
        const p = Math.floor((i - 1) / 2);
        if (h[p] <= h[i]) break;
        [h[p], h[i]] = [h[i], h[p]];
        steps.push({ heap: h.slice(), pair: [p, i], active: val, note: `sift up [${i}] <-> [${p}]` });
        i = p;
      }
      animateHeapSteps(steps, `push(${val}) -> [${i}]`);
      return;
    }

    const before = snapshotPositions();
    const evs = [];
    local.root = treeInsert(local.root, val, local.mode === "avl", evs);
    const rot = evs.find((e) => e.kind === "rot");
    if (rot) {
      local.rotations += 1;
      local.rotBadge = { val: rot.val, code: rot.code };
      vizAudio.chord([2, 4, 7], 0.036, 0.25);
    } else {
      vizAudio.tone(val / 95);
    }
    local.activeVal = val;
    local.lastOp = rot ? `insert(${val}) · ${rot.label}` : `insert(${val})`;
    runMorph(before);
  }

  function doDeleteNode(val) {
    if (local.mode === "heap") return;
    stop();
    local.walkOrder = [];
    local.rotBadge = null;
    const before = snapshotPositions();
    const evs = [];
    local.root = treeDelete(local.root, val, local.mode === "avl", evs);
    const rot = evs.find((e) => e.kind === "rot");
    if (rot) {
      local.rotations += 1;
      local.rotBadge = { val: rot.val, code: rot.code };
      vizAudio.chord([2, 4, 7], 0.036, 0.25);
    } else {
      vizAudio.thud();
    }
    local.activeVal = null;
    local.lastOp = rot ? `del(${val}) · ${rot.label}` : `del(${val})`;
    runMorph(before);
  }

  function doPopMin() {
    if (local.mode !== "heap" || local.heap.length === 0) return;
    stop();
    const h = local.heap.slice();
    const min = h[0];
    const last = h.pop();
    const steps = [];
    if (h.length > 0) {
      h[0] = last;
      steps.push({ heap: h.slice(), pair: null, active: last, note: `move ${last} -> [0]` });
      let i = 0;
      while (true) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let sm = i;
        if (l < h.length && h[l] < h[sm]) sm = l;
        if (r < h.length && h[r] < h[sm]) sm = r;
        if (sm === i) break;
        [h[i], h[sm]] = [h[sm], h[i]];
        steps.push({ heap: h.slice(), pair: [i, sm], active: last, note: `sift down [${i}] <-> [${sm}]` });
        i = sm;
      }
    } else {
      steps.push({ heap: [], pair: null, active: null, note: `pop_min() -> ${min}` });
    }
    vizAudio.thud();
    animateHeapSteps(steps, `pop_min() -> ${min}`);
  }

  function doFind(rawVal) {
    if (local.mode === "heap") return;
    const val = Math.round(Number(rawVal));
    if (!Number.isFinite(val)) return;
    const path = [];
    let cur = local.root;
    let found = false;
    while (cur) {
      path.push(cur.val);
      if (val === cur.val) {
        found = true;
        break;
      }
      cur = val < cur.val ? cur.left : cur.right;
    }
    animateSequence(path, found ? `found ${val} (${path.length} hops)` : `${val} not found`);
  }

  function doTraverse(kind) {
    if (local.mode === "heap") return;
    const order = traverseTree(local.root, kind);
    animateSequence(order, `${kind.toUpperCase()}: ${order.join(" -> ")}`);
  }

  function render() {
    if (!refs.svg) return;
    const W = 840;
    const H = local.mode === "heap" ? 378 : 350;
    refs.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

    const gStrata = svgEl("g");
    const gEdges = svgEl("g");
    const gNodes = svgEl("g");

    gStrata.append(
      draftingChrome(W, H, local.mode === "heap" ? "Tree & backing array stay in sync" : "Click any node to delete & rebalance"),
    );

    if (local.mode === "heap") {
      const h = local.heap;
      const treeH = 224;
      const maxLevel = Math.max(0, Math.floor(Math.log2(Math.max(1, h.length))));
      for (let lvl = 0; lvl <= maxLevel; lvl += 1) {
        const y = 44 + lvl * (treeH / Math.max(1, maxLevel + 0.5));
        gStrata.append(
          svgEl("polygon", {
            points: `52,${y - 4} 788,${y - 4} 772,${y + 10} 36,${y + 10}`,
            fill: "rgba(23, 25, 30, 0.018)",
            stroke: "#eceef2",
          }),
        );
      }

      const coords = h.map((_, idx) => {
        const lvl = Math.floor(Math.log2(idx + 1));
        const posInLvl = idx - (Math.pow(2, lvl) - 1);
        const slots = Math.pow(2, lvl);
        const x = 70 + ((posInLvl + 0.5) / slots) * (W - 140);
        const y = 44 + lvl * (treeH / Math.max(1, maxLevel + 0.5));
        return { x, y, val: h[idx], idx };
      });

      const swapSet = new Set(local.heapSwapPair || []);

      for (let i = 1; i < coords.length; i += 1) {
        const pIdx = Math.floor((i - 1) / 2);
        const p = coords[pIdx];
        const c = coords[i];
        const isSwapEdge = swapSet.has(i) && swapSet.has(pIdx);
        gEdges.append(
          svgEl("line", {
            x1: p.x,
            y1: p.y,
            x2: c.x,
            y2: c.y,
            stroke: isSwapEdge ? "#9e3434" : "#b8c7d9",
            "stroke-width": isSwapEdge ? 2.6 : 1.6,
            "stroke-dasharray": isSwapEdge ? "4 3" : null,
          }),
        );
      }

      for (const c of coords) {
        const isMin = c.idx === 0;
        const isSwapping = swapSet.has(c.idx);
        const isAct = local.activeVal === c.val;
        const r = 18;
        const ng = svgEl("g", { transform: `translate(${c.x.toFixed(1)},${c.y.toFixed(1)})` });
        ng.append(
          svgEl("ellipse", {
            cx: 0,
            cy: 6,
            rx: r * 0.96,
            ry: r * 0.85,
            fill: isSwapping ? "#e8c4c4" : isMin ? "#b7d8d9" : isAct ? "#bfd0e5" : "#dce1e8",
            stroke: isSwapping ? "#9e3434" : isMin ? "#1d6468" : isAct ? "#355682" : "#9aa3b2",
          }),
          svgEl("circle", {
            r,
            fill: isSwapping ? "#fdf1f1" : isMin ? "#e7f5f5" : isAct ? "#eef3f9" : "#ffffff",
            stroke: isSwapping ? "#9e3434" : isMin ? "#1d6468" : isAct ? "#355682" : "#8f98a6",
            "stroke-width": isSwapping || isMin || isAct ? 2.1 : 1.3,
          }),
          svgEl("text", { y: 4, "text-anchor": "middle", class: "viz-node-arg", fill: "#17191e" }, [String(c.val)]),
          svgEl("text", { y: -r - 5, "text-anchor": "middle", class: "viz-axis-label", fill: "#98a0ac" }, [`[${c.idx}]`]),
        );
        gNodes.append(ng);
      }

      // Synchronized backing array bar + swap arc
      const boxW = Math.min(48, (W - 100) / Math.max(1, h.length));
      const startX = (W - boxW * h.length) / 2;
      const arrY = 304;
      gNodes.append(svgEl("text", { x: startX, y: arrY - 12, class: "viz-axis-title" }, ["Backing array [0..n-1]"]));

      if (local.heapSwapPair && local.heapSwapPair.length === 2) {
        const [aIdx, bIdx] = local.heapSwapPair;
        const ax = startX + aIdx * boxW + (boxW - 3) / 2;
        const bx = startX + bIdx * boxW + (boxW - 3) / 2;
        gNodes.append(
          svgEl("path", {
            d: `M${ax},${arrY - 2} Q${(ax + bx) / 2},${arrY - 26} ${bx},${arrY - 2}`,
            fill: "none",
            stroke: "#9e3434",
            "stroke-width": 1.6,
            "stroke-dasharray": "4 3",
          }),
        );
      }

      for (let i = 0; i < h.length; i += 1) {
        const bx = startX + i * boxW;
        const isMin = i === 0;
        const isSwapping = swapSet.has(i);
        const isAct = local.activeVal === h[i];
        gNodes.append(
          svgEl("rect", {
            x: bx,
            y: arrY,
            width: boxW - 3,
            height: 32,
            rx: 4,
            fill: isSwapping ? "#fdf1f1" : isMin ? "#e7f5f5" : isAct ? "#eef3f9" : "#ffffff",
            stroke: isSwapping ? "#9e3434" : isMin ? "#1d6468" : isAct ? "#355682" : "#cfd5de",
            "stroke-width": isSwapping || isMin || isAct ? 1.7 : 1,
          }),
          svgEl("text", { x: bx + (boxW - 3) / 2, y: arrY + 20, "text-anchor": "middle", class: "viz-node-arg", fill: "#17191e" }, [
            String(h[i]),
          ]),
          svgEl("text", { x: bx + (boxW - 3) / 2, y: arrY + 46, "text-anchor": "middle", class: "viz-axis-label" }, [String(i)]),
        );
      }

      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Min", h.length ? String(h[0]) : "-", "teal"),
          statPill("Size", String(h.length)),
          statPill("Height", String(maxLevel + 1)),
          statPill("Op", local.lastOp),
        );
      }
    } else {
      const { map, maxH, lvlGap } = computeTreeLayout(local.root, W, H);
      const t = easeOutCubic(local.morphT);

      for (let d = 0; d < maxH; d += 1) {
        const y = 46 + d * lvlGap;
        gStrata.append(
          svgEl("polygon", {
            points: `52,${y - 4} 788,${y - 4} 772,${y + 10} 36,${y + 10}`,
            fill: "rgba(23, 25, 30, 0.018)",
            stroke: "#eceef2",
          }),
          svgEl("text", { x: 18, y: y + 4, class: "viz-axis-label", fill: "#98a0ac" }, [`L${d}`]),
        );
      }

      const interpPos = (val) => {
        const target = map.get(val);
        if (!target) return null;
        const prev = local.prevPos.get(val);
        if (!prev || t >= 1) return { x: target.x, y: target.y, node: target.node };
        return { x: lerp(prev.x, target.x, t), y: lerp(prev.y, target.y, t), node: target.node };
      };

      // Draw morphing cubic edges
      for (const [val, info] of map) {
        const p = interpPos(val);
        for (const child of [info.node.left, info.node.right]) {
          if (!child) continue;
          const cp = interpPos(child.val);
          if (!cp) continue;
          const midY = (p.y + cp.y) / 2;
          gEdges.append(
            svgEl("path", {
              d: `M${p.x.toFixed(1)},${p.y.toFixed(1)} C${p.x.toFixed(1)},${midY.toFixed(1)} ${cp.x.toFixed(1)},${midY.toFixed(1)} ${cp.x.toFixed(1)},${cp.y.toFixed(1)}`,
              fill: "none",
              stroke: "#b8c7d9",
              "stroke-width": 1.65,
            }),
          );
        }
      }

      const visitedInWalk = new Set(local.walkOrder.slice(0, Math.max(0, local.walkIdx)));

      for (const [val] of map) {
        const pos = interpPos(val);
        const { node, x, y } = pos;
        const isAct = local.activeVal === node.val;
        const isVisited = visitedInWalk.has(node.val);
        const bf = bstBalance(node);
        const unbalanced = Math.abs(bf) > 1;
        const r = 18;

        const ng = svgEl("g", {
          transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`,
          style: "cursor:pointer",
        });
        ng.addEventListener("click", () => doDeleteNode(node.val));

        if (isAct) {
          ng.append(svgEl("circle", { r: r + 6, fill: "rgba(53, 86, 130, 0.14)", class: "viz-node-halo" }));
        }

        // Animated curved rotation hinge indicator on the rotated pivot
        if (local.rotBadge && local.rotBadge.val === node.val) {
          ng.append(
            svgEl("path", {
              d: `M-24,-10 A26,26 0 0,1 24,-10`,
              fill: "none",
              stroke: "#1d6468",
              "stroke-width": 1.8,
              "stroke-dasharray": "4 2",
            }),
            svgEl("text", { y: -27, "text-anchor": "middle", class: "viz-crosshair-badge", fill: "#1d6468" }, [
              `↻ ${local.rotBadge.code}`,
            ]),
          );
        }

        ng.append(
          svgEl("ellipse", {
            cx: 0,
            cy: 6,
            rx: r * 0.96,
            ry: r * 0.85,
            fill: unbalanced ? "#e8c4c4" : isAct ? "#bfd0e5" : isVisited ? "#c6e5e5" : "#dce1e8",
            stroke: unbalanced ? "#9e3434" : isAct ? "#355682" : isVisited ? "#1d6468" : "#9aa3b2",
          }),
          svgEl("circle", {
            r,
            fill: unbalanced ? "#fdf2f2" : isAct ? "#eef3f9" : isVisited ? "#e9f6f6" : "#ffffff",
            stroke: unbalanced ? "#9e3434" : isAct ? "#355682" : isVisited ? "#1d6468" : "#8f98a6",
            "stroke-width": isAct || unbalanced ? 2.1 : 1.35,
          }),
          svgEl("text", { y: 4, "text-anchor": "middle", class: "viz-node-arg", fill: "#17191e" }, [String(node.val)]),
          svgEl(
            "text",
            { x: r + 5, y: -r + 6, class: "viz-axis-label", fill: unbalanced ? "#9e3434" : "#8f98a6" },
            [bf > 0 ? `+${bf}` : String(bf)],
          ),
        );
        gNodes.append(ng);
      }

      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Nodes", String(countTree(local.root))),
          statPill("Height", String(bstHeight(local.root))),
          statPill(
            local.mode === "avl" ? "Rotations" : "Balance",
            local.mode === "avl" ? String(local.rotations) : Math.abs(bstBalance(local.root)) > 1 ? "Skewed" : "Balanced",
            local.mode === "bst" && Math.abs(bstBalance(local.root)) > 1 ? "warn" : "teal",
          ),
          statPill("Op", local.lastOp),
        );
      }
    }

    refs.svg.replaceChildren(gStrata, gEdges, gNodes);
  }

  function mount(root) {
    const modeSeg = makeSegmented(
      [
        { id: "avl", label: "AVL Tree" },
        { id: "bst", label: "BST" },
        { id: "heap", label: "Min-Heap" },
      ],
      () => local.mode,
      (id) => {
        local.mode = id;
        syncModeButtons();
        seedTree(id === "heap" ? [8, 14, 19, 26, 31, 42, 27] : [30, 18, 45, 12, 24, 38, 52], false);
      },
    );

    const valInput = htmlEl("input", {
      type: "number",
      class: "viz-num-input",
      min: "1",
      max: "99",
      value: "22",
      "aria-label": "Tree node value",
    });

    const insertBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn primary",
      text: "+ Insert",
      onClick: () => doInsert(valInput.value),
    });

    const findOrPopBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Find",
      onClick: () => (local.mode === "heap" ? doPopMin() : doFind(valInput.value)),
    });

    const randBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "+ Rand",
      onClick: () => {
        const v = Math.floor(Math.random() * 89 + 5);
        valInput.value = String(v);
        doInsert(v);
      },
    });

    const sortedBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Sorted 10..70",
      onClick: () => seedTree([10, 20, 30, 40, 50, 60, 70], true),
    });

    const clearBtn = htmlEl("button", {
      type: "button",
      class: "viz-btn",
      text: "Clear",
      onClick: () => seedTree([], false),
    });

    const travRow = htmlEl("div", { class: "viz-toolbar-group" }, [
      htmlEl("span", { class: "viz-toolbar-label", text: "Walk" }),
      ...["in", "pre", "post", "bfs"].map((k) =>
        htmlEl("button", {
          type: "button",
          class: "viz-btn",
          text: k.toUpperCase(),
          onClick: () => doTraverse(k),
        }),
      ),
    ]);

    function syncModeButtons() {
      findOrPopBtn.textContent = local.mode === "heap" ? "Pop Min" : "Find";
      travRow.hidden = local.mode === "heap";
    }

    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 840 350",
      role: "img",
      "aria-label": "Interactive BST, AVL tree, and binary min-heap",
    });
    const stats = htmlEl("div", { class: "viz-stat-strip" });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [modeSeg]),
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [valInput, insertBtn, findOrPopBtn, randBtn]),
    ]);
    const subbar = htmlEl("div", { class: "viz-subbar" }, [
      travRow,
      htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [sortedBtn, clearBtn]),
    ]);

    refs = { svg, stats };
    syncModeButtons();
    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        subbar,
        stats,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
      ]),
    );
    seedTree([30, 18, 45, 12, 24, 38, 52], false);
  }

  return {
    title: "Trees & Heaps",
    engine: "Interactive 3D",
    mount,
    unmount: stop,
    reset() {
      seedTree(local.mode === "heap" ? [8, 14, 19, 26, 31, 42, 27] : [30, 18, 45, 12, 24, 38, 52], false);
    },
  };
}

/* ========================================================================== */
/* 05 Hash & LRU: Live Hash Pipeline + Animated 3D LRU Flight Arcs            */
/* ========================================================================== */

function hashRaw(key) {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) {
    h = (h * 31 + key.charCodeAt(i)) % 997;
  }
  return h;
}

function hashKey(key, mod) {
  return hashRaw(key) % mod;
}

const SAMPLE_KEYS = ["cpu", "ram", "jit", "ast", "lru", "tcp", "wal", "bpf", "elf", "avx", "cas", "tls", "dma", "mmu"];
const LRU_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"];

export function createHashingPlate() {
  const local = {
    mode: "chaining",
    cap: 8,
    chains: Array.from({ length: 8 }, () => []),
    slots: Array(8).fill(null),
    probeTrail: [],
    lastBucket: -1,
    lastKey: "tcp",
    lastRawHash: hashRaw("tcp"),
    collisions: 0,
    // LRU cache + 60fps flight animation
    lruCap: 5,
    lruList: ["D", "B", "A"],
    lruHits: 2,
    lruMisses: 3,
    lruLast: { key: "D", outcome: "hit", evicted: null },
    lruAnim: null, // { prevOrder, evicted, t }
    lruRaf: null,
    timerId: null,
  };

  let refs = {};

  function stop() {
    if (local.timerId) {
      clearTimeout(local.timerId);
      local.timerId = null;
    }
    if (local.lruRaf) {
      cancelAnimationFrame(local.lruRaf);
      local.lruRaf = null;
    }
  }

  function resetHash(cap = 8) {
    local.cap = cap;
    local.chains = Array.from({ length: cap }, () => []);
    local.slots = Array(cap).fill(null);
    local.probeTrail = [];
    local.lastBucket = -1;
    local.collisions = 0;
    for (const k of ["cpu", "jit", "wal", "tcp"]) insertHash(k, true);
  }

  function insertHash(rawKey, silent = false) {
    const key = String(rawKey || "").trim().slice(0, 6);
    if (!key) return;
    const raw = hashRaw(key);
    const h = raw % local.cap;
    local.lastKey = key;
    local.lastRawHash = raw;
    let collided = false;

    if (local.mode === "chaining") {
      if (!local.chains[h].includes(key)) {
        if (local.chains[h].length > 0 && !silent) {
          local.collisions += 1;
          collided = true;
        }
        local.chains[h].push(key);
      }
      local.probeTrail = [h];
      local.lastBucket = h;
    } else {
      const filled = local.slots.filter(Boolean).length;
      if (filled >= local.cap) rehash(local.cap * 2);
      const start = raw % local.cap;
      const trail = [];
      for (let step = 0; step < local.cap; step += 1) {
        const idx = (start + step) % local.cap;
        trail.push(idx);
        if (local.slots[idx] === key) {
          local.probeTrail = trail;
          local.lastBucket = idx;
          break;
        }
        if (local.slots[idx] === null) {
          if (step > 0 && !silent) {
            local.collisions += 1;
            collided = true;
          }
          local.slots[idx] = key;
          local.probeTrail = trail;
          local.lastBucket = idx;
          break;
        }
      }
    }
    if (!silent) {
      if (collided) vizAudio.chord([1, 3], 0.032, 0.16);
      else vizAudio.tone(h / Math.max(1, local.cap - 1));
      render();
    }
  }

  function deleteHashKey(bucketIdx, key) {
    if (local.mode === "chaining") {
      local.chains[bucketIdx] = local.chains[bucketIdx].filter((k) => k !== key);
    } else {
      local.slots[bucketIdx] = null;
    }
    local.probeTrail = [];
    vizAudio.thud();
    render();
  }

  function forceCollision() {
    const occupied =
      local.mode === "chaining"
        ? local.chains.findIndex((c) => c.length > 0)
        : local.slots.findIndex((s) => s !== null);
    const target = occupied >= 0 ? occupied : 0;
    for (let n = 1; n < 240; n += 1) {
      const cand = `k${n}`;
      if (hashKey(cand, local.cap) === target) {
        const exists =
          local.mode === "chaining" ? local.chains[target].includes(cand) : local.slots.includes(cand);
        if (!exists) {
          insertHash(cand);
          return;
        }
      }
    }
  }

  function runHashStress() {
    stop();
    const pool = SAMPLE_KEYS.filter(
      (k) => !(local.mode === "chaining" ? local.chains.flat().includes(k) : local.slots.includes(k)),
    );
    const batch = pool.slice(0, 6);
    let i = 0;
    const step = () => {
      if (i >= batch.length) return;
      insertHash(batch[i++]);
      local.timerId = setTimeout(step, 460);
    };
    step();
  }

  function rehash(nextCap) {
    const keys = local.mode === "chaining" ? local.chains.flat() : local.slots.filter(Boolean);
    local.cap = Math.min(12, nextCap);
    local.chains = Array.from({ length: local.cap }, () => []);
    local.slots = Array(local.cap).fill(null);
    local.collisions = 0;
    for (const k of keys) insertHash(k, true);
    vizAudio.chord([0, 4, 7], 0.036, 0.28);
    render();
  }

  function animateLruFlight(prevOrder, evicted) {
    if (local.lruRaf) cancelAnimationFrame(local.lruRaf);
    if (prefersReducedMotion()) {
      local.lruAnim = null;
      render();
      return;
    }
    const dur = 480;
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      local.lruAnim = { prevOrder, evicted, t };
      render();
      if (t < 1) {
        local.lruRaf = requestAnimationFrame(tick);
      } else {
        local.lruAnim = null;
        local.lruRaf = null;
        render();
      }
    };
    local.lruAnim = { prevOrder, evicted, t: 0 };
    local.lruRaf = requestAnimationFrame(tick);
  }

  function accessLru(key) {
    const prevOrder = local.lruList.slice();
    const idx = local.lruList.indexOf(key);
    let evicted = null;
    if (idx >= 0) {
      local.lruList.splice(idx, 1);
      local.lruList.unshift(key);
      local.lruHits += 1;
      local.lruLast = { key, outcome: "hit", evicted: null };
      vizAudio.chord([4, 7], 0.035, 0.2);
    } else {
      if (local.lruList.length >= local.lruCap) {
        evicted = local.lruList.pop();
      }
      local.lruList.unshift(key);
      local.lruMisses += 1;
      local.lruLast = { key, outcome: "miss", evicted };
      if (evicted) vizAudio.thud();
      else vizAudio.tone(0.35);
    }
    animateLruFlight(prevOrder, evicted);
  }

  function runLruWorkload(seq) {
    stop();
    let i = 0;
    const step = () => {
      if (i >= seq.length) return;
      accessLru(seq[i++]);
      local.timerId = setTimeout(step, 740);
    };
    step();
  }

  function render() {
    if (!refs.svg) return;
    const W = 880;
    const H = 356;
    refs.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const g = svgEl("g");
    g.append(
      draftingChrome(
        W,
        H,
        local.mode === "lru" ? "Click A-H to access · MRU promotes to slot 0" : "Click any stored key wafer to delete",
      ),
    );

    if (local.mode === "lru") {
      const cap = local.lruCap;
      const startX = 160;
      const spacing = (W - 320) / Math.max(1, cap - 1);
      const baseY = 212;
      const anim = local.lruAnim;
      const t = anim ? easeInOutCubic(anim.t) : 1;

      g.append(
        svgEl("text", { x: startX, y: 74, "text-anchor": "middle", class: "viz-axis-title", fill: "#1d6468" }, ["MRU (Head)"]),
        svgEl("text", { x: startX + (cap - 1) * spacing, y: 74, "text-anchor": "middle", class: "viz-axis-title", fill: "#9e3434" }, ["LRU (Evict)"]),
      );

      // Doubly-linked list rail + base slot pedestals
      for (let i = 0; i < cap; i += 1) {
        const cx = startX + i * spacing;
        if (i < cap - 1) {
          g.append(
            svgEl("line", {
              x1: cx + 32,
              y1: baseY - 6,
              x2: cx + spacing - 32,
              y2: baseY - 6,
              stroke: "#cdd3dc",
              "stroke-width": 1.6,
            }),
          );
        }
        g.append(
          isoPrism(
            cx,
            baseY,
            30,
            14,
            5,
            { top: "#fafaf8", left: "#f0f1f4", right: "#e4e7ed", stroke: "#d4d9e2", text: "#b0b7c3" },
            { label: local.lruList[i] ? "" : "empty" },
          ),
          svgEl("text", { x: cx, y: baseY + 34, "text-anchor": "middle", class: "viz-axis-label" }, [`slot ${i}`]),
        );
      }

      // Evicted block sinking out gracefully from tail
      if (anim && anim.evicted) {
        const ex = startX + (cap - 1) * spacing;
        const dropY = baseY + t * 56;
        const evG = isoPrism(
          ex,
          dropY,
          30,
          14,
          20,
          { top: "#fdf1f1", left: "#f4d6d6", right: "#e5b7b7", stroke: "#9e3434", text: "#7f2727" },
          { label: anim.evicted },
        );
        evG.setAttribute("opacity", String(Math.max(0, 1 - t)));
        g.append(evG);
      }

      // Draw cache items: shifting blocks first, flying promoted/inserted head block last on top!
      const drawItems = local.lruList.map((key, newIdx) => {
        const prevIdx = anim ? anim.prevOrder.indexOf(key) : newIdx;
        const targetX = startX + newIdx * spacing;
        let cx = targetX;
        let lift = newIdx === 0 ? 10 : 0;

        if (anim && anim.t < 1) {
          if (newIdx === 0) {
            if (prevIdx > 0) {
              // Hit promotion: parabolic overhead arc from prevIdx -> 0!
              const fromX = startX + prevIdx * spacing;
              cx = lerp(fromX, targetX, t);
              lift = 10 + Math.sin(Math.PI * t) * 58;
            } else if (prevIdx === -1) {
              // Brand new miss dropping smoothly in from above slot 0
              lift = 10 + (1 - t) * 54;
            }
          } else if (prevIdx >= 0 && prevIdx !== newIdx) {
            cx = lerp(startX + prevIdx * spacing, targetX, t);
          }
        }
        return { key, newIdx, prevIdx, cx, lift };
      });

      // Draw non-head first so flying MRU block passes cleanly ABOVE others
      drawItems.sort((a, b) => (a.newIdx === 0 ? 1 : b.newIdx === 0 ? -1 : a.newIdx - b.newIdx));

      // Draw subtle flight arc path for promoted hits
      if (anim && anim.t < 1 && local.lruLast.outcome === "hit") {
        const oldIdx = anim.prevOrder.indexOf(local.lruLast.key);
        if (oldIdx > 0) {
          const x1 = startX + oldIdx * spacing;
          const x2 = startX;
          g.append(
            svgEl("path", {
              d: `M${x1},${baseY - 36} Q${(x1 + x2) / 2},${baseY - 108} ${x2},${baseY - 46}`,
              fill: "none",
              stroke: "#1d6468",
              "stroke-width": 1.6,
              "stroke-dasharray": "4 3",
              opacity: 0.75,
            }),
          );
        }
      }

      for (const item of drawItems) {
        const isHead = item.newIdx === 0;
        const isHit = isHead && local.lruLast.outcome === "hit";
        const isMiss = isHead && local.lruLast.outcome === "miss";
        const colors = isHit
          ? { top: "#e4f4f4", left: "#c6e5e5", right: "#a2d1d1", stroke: "#1d6468", text: "#14494c" }
          : isMiss
            ? { top: "#eef3f9", left: "#d5e3f3", right: "#b6cde6", stroke: "#355682", text: "#254063" }
            : { top: "#ffffff", left: "#f3f4f6", right: "#e3e6ed", stroke: "#8f98a6", text: "#17191e" };

        const prism = isoPrism(item.cx, baseY, 32, 15, isHead ? 36 : 24, colors, {
          lift: item.lift,
          shadow: true,
          strokeWidth: isHead ? 1.65 : 1.1,
          label: item.key,
        });
        prism.style.cursor = "pointer";
        prism.addEventListener("click", () => accessLru(item.key));
        g.append(prism);
      }

      if (local.lruLast.evicted) {
        g.append(
          svgEl("text", { x: W / 2, y: 312, "text-anchor": "middle", class: "viz-fuel-label" }, [
            `EVICTED ${local.lruLast.evicted} FROM TAIL`,
          ]),
        );
      }

      const total = local.lruHits + local.lruMisses;
      const rate = total > 0 ? Math.round((local.lruHits / total) * 100) : 0;
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Last", `${local.lruLast.key} (${local.lruLast.outcome})`, local.lruLast.outcome === "hit" ? "teal" : "warn"),
          statPill("Hits", String(local.lruHits), "teal"),
          statPill("Misses", String(local.lruMisses)),
          statPill("Hit Rate", `${rate}%`),
        );
      }
    } else {
      const m = local.cap;
      const startX = 95;
      const endX = W - 95;
      const stepX = (endX - startX) / Math.max(1, m - 1);
      const baseY = local.mode === "chaining" ? 148 : 238;
      const rx = Math.min(28, stepX * 0.38);
      const ry = rx * 0.46;

      // Live Hash Function Pipeline Banner at top of canvas
      if (local.lastKey && local.lastBucket >= 0) {
        const homeIdx = local.lastRawHash % m;
        const homeX = startX + homeIdx * stepX;
        const pipeY = 48;
        const boxes = [
          { x: 240, w: 94, label: `"${local.lastKey}"`, bg: "#ffffff", stroke: "#8f98a6", col: "#17191e" },
          { x: 400, w: 118, label: `h = ${local.lastRawHash}`, bg: "#eef3f9", stroke: "#355682", col: "#254063" },
          { x: 576, w: 112, label: `mod ${m} = [${homeIdx}]`, bg: "#e7f5f5", stroke: "#1d6468", col: "#14494c" },
        ];
        g.append(
          svgEl("line", { x1: 288, y1: pipeY, x2: 340, y2: pipeY, stroke: "#b8c7d9", "stroke-width": 1.4 }),
          svgEl("line", { x1: 460, y1: pipeY, x2: 520, y2: pipeY, stroke: "#b8c7d9", "stroke-width": 1.4 }),
          // Curved trajectory from mod-M box straight down to target bucket
          svgEl("path", {
            d: `M576,${pipeY + 14} C576,${pipeY + 52} ${homeX.toFixed(1)},${baseY - 68} ${homeX.toFixed(1)},${baseY - 34}`,
            fill: "none",
            stroke: "#1d6468",
            "stroke-width": 1.5,
            "stroke-dasharray": "4 3",
            opacity: 0.72,
          }),
        );
        for (const b of boxes) {
          g.append(
            svgEl("rect", {
              x: b.x - b.w / 2,
              y: pipeY - 13,
              width: b.w,
              height: 26,
              rx: 5,
              fill: b.bg,
              stroke: b.stroke,
              "stroke-width": 1.1,
            }),
            svgEl("text", { x: b.x, y: pipeY + 4, "text-anchor": "middle", fill: b.col, class: "viz-iso-wafer-val" }, [
              b.label,
            ]),
          );
        }
      }

      // Probe arc along visited buckets in linear probing
      if (local.mode === "probing" && local.probeTrail.length > 1) {
        for (let i = 0; i < local.probeTrail.length - 1; i += 1) {
          const x1 = startX + local.probeTrail[i] * stepX;
          const x2 = startX + local.probeTrail[i + 1] * stepX;
          const midX = (x1 + x2) / 2;
          g.append(
            svgEl("path", {
              d: `M${x1},${baseY - 46} Q${midX},${baseY - 78} ${x2},${baseY - 46}`,
              fill: "none",
              stroke: "#9a6714",
              "stroke-width": 1.6,
              "stroke-dasharray": "4 3",
            }),
          );
        }
      }

      for (let i = 0; i < m; i += 1) {
        const cx = startX + i * stepX;
        const isTarget = i === local.lastBucket;
        const isProbed = local.probeTrail.includes(i);

        if (local.mode === "chaining") {
          const items = local.chains[i];
          const bColors = isTarget
            ? { top: "#eef3f9", left: "#d5e3f3", right: "#b6cde6", stroke: "#355682", text: "#254063" }
            : { top: "#f8f9fa", left: "#eceef2", right: "#dde1e8", stroke: "#9ba3b0", text: "#555e6b" };
          g.append(isoPrism(cx, baseY, rx, ry, 14, bColors, { label: `[${i}]` }));

          items.forEach((k, ci) => {
            const cy = baseY + 56 + ci * 50;
            const prevBottom = (ci === 0 ? baseY : cy - 50) + ry;
            const nextTop = cy - 16 - ry * 0.9;
            const isNewest = isTarget && ci === items.length - 1;
            const wafer = isoPrism(
              cx,
              cy,
              rx * 0.9,
              ry * 0.9,
              16,
              isNewest
                ? { top: "#e4f4f4", left: "#c6e5e5", right: "#a2d1d1", stroke: "#1d6468", text: "#14494c" }
                : { top: "#ffffff", left: "#f3f4f6", right: "#e3e6ed", stroke: "#8f98a6", text: "#17191e" },
              { label: k, className: isNewest ? "viz-iso-drop" : null },
            );
            wafer.style.cursor = "pointer";
            wafer.addEventListener("click", () => deleteHashKey(i, k));
            g.append(
              svgEl("line", {
                x1: cx,
                y1: prevBottom + 1,
                x2: cx,
                y2: nextTop - 1,
                stroke: "#8fa7c2",
                "stroke-width": 1.6,
                "stroke-dasharray": "3 2",
              }),
              wafer,
            );
          });
        } else {
          const val = local.slots[i];
          const colors = isTarget
            ? { top: "#e4f4f4", left: "#c6e5e5", right: "#a2d1d1", stroke: "#1d6468", text: "#14494c" }
            : isProbed
              ? { top: "#fdf5e4", left: "#f5e3be", right: "#e6c993", stroke: "#9a6714", text: "#6e490d" }
              : val
                ? { top: "#eef3f9", left: "#d7e4f3", right: "#b8cde6", stroke: "#355682", text: "#254063" }
                : { top: "#fafaf8", left: "#f0f1f4", right: "#e4e7ed", stroke: "#cfd5df", text: "#9aa2b0" };
          const wafer = isoPrism(cx, baseY, rx, ry, val ? 30 : 10, colors, {
            lift: isTarget ? 8 : 0,
            shadow: isTarget,
            label: val || "-",
            className: isTarget ? "viz-iso-drop" : null,
          });
          if (val) {
            wafer.style.cursor = "pointer";
            wafer.addEventListener("click", () => deleteHashKey(i, val));
          }
          g.append(
            wafer,
            svgEl("text", { x: cx, y: baseY + 26, "text-anchor": "middle", class: "viz-axis-label" }, [`[${i}]`]),
          );
        }
      }

      const count =
        local.mode === "chaining"
          ? local.chains.reduce((s, c) => s + c.length, 0)
          : local.slots.filter(Boolean).length;
      const alpha = (count / local.cap).toFixed(2);
      if (refs.stats) {
        refs.stats.replaceChildren(
          statPill("Buckets", `M = ${local.cap}`),
          statPill("Keys", String(count)),
          statPill("Load alpha", alpha, Number(alpha) >= 0.75 ? "warn" : "teal"),
          statPill("Collisions", String(local.collisions), local.collisions > 0 ? "warn" : ""),
        );
      }
    }

    refs.svg.replaceChildren(g);
  }

  function mount(root) {
    resetHash(8);
    const modeSeg = makeSegmented(
      [
        { id: "chaining", label: "Chaining" },
        { id: "probing", label: "Linear Probing" },
        { id: "lru", label: "LRU Cache" },
      ],
      () => local.mode,
      (id) => {
        stop();
        local.mode = id;
        syncControls();
        render();
      },
    );

    const keyInput = htmlEl("input", {
      type: "text",
      class: "viz-num-input",
      value: "avx",
      maxlength: "6",
      "aria-label": "Hash key",
    });

    const hashControls = htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
      keyInput,
      htmlEl("button", { type: "button", class: "viz-btn primary", text: "+ Put", onClick: () => insertHash(keyInput.value) }),
      htmlEl("button", { type: "button", class: "viz-btn", text: "+ Collide", onClick: forceCollision }),
      htmlEl("button", { type: "button", class: "viz-btn", text: "Stress", onClick: runHashStress }),
      htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: "Rehash",
        onClick: () => rehash(local.cap < 12 ? local.cap + 4 : 8),
      }),
    ]);

    const lruControls = htmlEl("div", { class: "viz-toolbar-group viz-toolbar-right" }, [
      ...LRU_KEYS.map((k) =>
        htmlEl("button", { type: "button", class: "viz-btn", text: k, onClick: () => accessLru(k) }),
      ),
      htmlEl("button", {
        type: "button",
        class: "viz-btn primary",
        text: "Zipf",
        onClick: () => runLruWorkload(["A", "B", "A", "C", "A", "D", "B", "E", "A", "F"]),
      }),
      htmlEl("button", {
        type: "button",
        class: "viz-btn",
        text: "Thrash",
        onClick: () => runLruWorkload(["A", "B", "C", "D", "E", "F", "A", "B", "C", "D"]),
      }),
    ]);

    function syncControls() {
      const isLru = local.mode === "lru";
      hashControls.hidden = isLru;
      lruControls.hidden = !isLru;
    }

    const svg = svgEl("svg", {
      class: "viz-svg",
      viewBox: "0 0 880 356",
      role: "img",
      "aria-label": "Interactive hash table and LRU cache visualizer",
    });
    const stats = htmlEl("div", { class: "viz-stat-strip" });

    const toolbar = htmlEl("div", { class: "viz-toolbar" }, [
      htmlEl("div", { class: "viz-toolbar-group" }, [modeSeg]),
      hashControls,
      lruControls,
    ]);

    refs = { svg, stats };
    syncControls();
    root.replaceChildren(
      htmlEl("div", { class: "viz-card" }, [
        toolbar,
        stats,
        htmlEl("div", { class: "viz-canvas-wrap" }, [svg]),
      ]),
    );
    render();
  }

  return {
    title: "Hash & LRU",
    engine: "Interactive 3D",
    mount,
    unmount: stop,
    reset() {
      if (local.mode === "lru") {
        local.lruList = ["D", "B", "A"];
        local.lruHits = 0;
        local.lruMisses = 0;
        local.lruLast = { key: "D", outcome: "hit", evicted: null };
        render();
      } else {
        resetHash(8);
        render();
      }
    },
  };
}
