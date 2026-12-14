const { test, expect } = require("@playwright/test");

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

test("03 Graphs: hover HUD without DOM rebuild, drag-painting live reroute, blocked detection, maze solvability, 3D orbit & Prim MST", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1400, height: 920 });
  await page.goto("/#visualizers/graphs");
  await expect(page.locator("#viz-title")).toHaveText("Graphs");

  // Wait for initial Hills A* run to finish with a valid path
  await expect(page.locator(".viz-stat-strip")).toContainText("hops", { timeout: 10000 });

  // 1. Hovering a visited tile must update .viz-hud WITHOUT rebuilding .viz-scene DOM nodes
  const sceneRef = await page.evaluate(() => {
    window.__sceneFirstTile = document.querySelector(".viz-scene .viz-grid-tile");
    return Boolean(window.__sceneFirstTile);
  });
  expect(sceneRef).toBe(true);

  const visitedTile = page.locator('.viz-grid-tile[data-gx="2"][data-gy="4"]');
  const vBox = await visitedTile.boundingBox();
  expect(vBox).toBeTruthy();
  await page.mouse.move(vBox.x + vBox.width / 2, vBox.y + vBox.height / 2);
  await expect(page.locator(".viz-hud .viz-hover-hud")).toBeVisible();

  const stillSameNode = await page.evaluate(
    () => document.querySelector(".viz-scene .viz-grid-tile") === window.__sceneFirstTile,
  );
  expect(stillSameNode).toBe(true);

  // 2. Switch to Clear map, let initial solve settle, and drag-paint a vertical wall across multiple tiles
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("hops", { timeout: 10000 });
  await expect(page.locator('.viz-grid-tile[data-cell="1"]')).toHaveCount(0);

  const wallTargets = [
    [6, 2],
    [6, 3],
    [6, 4],
    [6, 5],
    [6, 6],
  ];
  const pts = await page.evaluate((targets) =>
    targets.map(([gx, gy]) => {
      const el = document.querySelector(`.viz-grid-tile[data-gx="${gx}"][data-gy="${gy}"]`);
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }),
    wallTargets,
  );
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (let i = 1; i < pts.length; i += 1) {
    await page.mouse.move(pts[i].x, pts[i].y, { steps: 4 });
  }
  await page.mouse.up();

  // Stroke-locked drag painting must have built multiple walls and instantaneously rerouted the path
  const wallCount = await page.locator('.viz-grid-tile[data-cell="1"]').count();
  expect(wallCount).toBeGreaterThanOrEqual(4);
  await expect(page.locator(".viz-stat-strip")).toContainText("hops");

  // 3. Completely seal off the whole column x=6 so Goal becomes unreachable -> "Blocked"
  for (let gy = 0; gy < 10; gy += 1) {
    const tile = page.locator(`.viz-grid-tile[data-gx="6"][data-gy="${gy}"]`);
    if ((await tile.getAttribute("data-cell")) !== "1") {
      const b = await tile.boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    }
  }
  await expect(page.locator(".viz-stat-strip")).toContainText("Blocked");

  // 4. Procedural Maze must always generate a solvable path (test 3 fresh mazes)
  for (let run = 0; run < 3; run += 1) {
    await page.getByRole("button", { name: "Maze", exact: true }).click();
    await expect(page.locator(".viz-stat-strip")).toContainText("hops", { timeout: 10000 });
  }

  // 5. Orbit 3D drag must rotate smoothly without clipping outside SVG viewBox
  await page.getByRole("button", { name: "Orbit 3D", exact: true }).click();
  const svgBox = await page.locator(".viz-svg").boundingBox();
  await page.mouse.move(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(svgBox.x + svgBox.width / 2 + 180, svgBox.y + svgBox.height / 2 + 45, { steps: 10 });
  await page.mouse.up();

  const clippedTiles = await page.evaluate(() => {
    const svg = document.querySelector(".viz-svg");
    const sr = svg.getBoundingClientRect();
    let clipped = 0;
    for (const tile of svg.querySelectorAll(".viz-grid-tile")) {
      const r = tile.getBoundingClientRect();
      if (r.left < sr.left - 2 || r.right > sr.right + 2 || r.top < sr.top - 2 || r.bottom > sr.bottom + 2) {
        clipped += 1;
      }
    }
    return clipped;
  });
  expect(clippedTiles).toBe(0);

  // 6. Prim MST + 3D orbit
  await page.getByRole("button", { name: "Prim MST", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("MST Cost");
  await page.mouse.move(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(svgBox.x + svgBox.width / 2 - 120, svgBox.y + svgBox.height / 2 + 20, { steps: 6 });
  await page.mouse.up();

  // 7. Spacebar after clicking a button must toggle Play/Pause cleanly once (no double-toggle)
  const playBtn = page.locator(".viz-transport-bar .viz-btn.primary");
  await playBtn.focus();
  const beforeTxt = await playBtn.textContent();
  await page.keyboard.press("Space");
  const afterTxt = await playBtn.textContent();
  expect(afterTxt).not.toBe(beforeTxt);

  expect(errors).toEqual([]);
});

test("02 Sorting: continuous Sculpt drag across bars, Insertion Sort permutation integrity, Race x2 DOM stability", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1400, height: 920 });
  await page.goto("/#visualizers/sorting");
  await expect(page.locator("#viz-title")).toHaveText("Sorting");

  // 1. Toggle Sculpt and drag continuously across the full width -> multiple bars must change!
  await page.getByRole("button", { name: "Sculpt", exact: true }).click();
  const readVals = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".viz-sort-bar")]
        .sort((a, b) => Number(a.dataset.barIndex) - Number(b.dataset.barIndex))
        .map((el) => Number(el.dataset.barVal)),
    );
  const before = await readVals();
  expect(before.length).toBe(16);

  const box = await page.locator(".viz-svg").boundingBox();
  await page.mouse.move(box.x + box.width * 0.14, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.86, box.y + box.height * 0.68, { steps: 18 });
  await page.mouse.up();

  const after = await readVals();
  const changedCount = before.filter((v, i) => v !== after[i]).length;
  expect(changedCount).toBeGreaterThanOrEqual(5);

  // 2. Insertion sort must preserve exact permutation on every step (no duplicate-bar overwrite glitch)
  await page.getByRole("button", { name: "Insertion", exact: true }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const expectedSorted = (await readVals()).slice().sort((a, b) => a - b);
  for (let s = 0; s < 12; s += 1) {
    await page.getByRole("button", { name: "Step", exact: true }).click();
    const curSorted = (await readVals()).slice().sort((a, b) => a - b);
    expect(curSorted).toEqual(expectedSorted);
  }

  // 3. Race x2 must keep svgA attached without detaching/thrashing during playback
  await page.getByRole("button", { name: "Race x2", exact: true }).click();
  await expect(page.locator(".viz-race-lane")).toHaveCount(2);
  await page.evaluate(() => {
    window.__raceSvgA = document.querySelectorAll(".viz-race-lane svg")[0];
  });
  await page.waitForTimeout(450);
  const sameSvg = await page.evaluate(() => document.querySelectorAll(".viz-race-lane svg")[0] === window.__raceSvgA);
  expect(sameSvg).toBe(true);

  expect(errors).toEqual([]);
});

test("04 Trees & Heaps: skewed BST zero-overlap/clipping, AVL duplicate guard & delete, Min-Heap pop/clear", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1400, height: 920 });
  await page.goto("/#visualizers/trees");
  await expect(page.locator("#viz-title")).toHaveText("Trees & Heaps");

  // 1. Duplicate insert guard in AVL
  await page.locator(".viz-num-input").fill("30");
  await page.getByRole("button", { name: "+ Insert", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("30 exists");
  await expect(page.locator(".viz-bst-node")).toHaveCount(7);

  // 2. Click node to delete -> count drops to 6
  await page.locator('.viz-bst-node[data-node-val="12"]').click();
  await expect(page.locator(".viz-bst-node")).toHaveCount(6);

  // 3. Switch to BST and insert Sorted 10..70 (worst-case right-skewed chain)
  await page.getByRole("button", { name: "BST", exact: true }).click();
  await page.getByRole("button", { name: "Sorted 10..70", exact: true }).click();
  await expect(page.locator(".viz-bst-node")).toHaveCount(7, { timeout: 8000 });

  // Verify every node stays strictly inside [30, 810] and has strictly increasing X with zero overlap
  const xs = await page.evaluate(() =>
    [...document.querySelectorAll(".viz-bst-node")]
      .map((n) => ({ val: Number(n.dataset.nodeVal), x: Number(n.dataset.nodeX), y: Number(n.dataset.nodeY) }))
      .sort((a, b) => a.val - b.val),
  );
  expect(xs.length).toBe(7);
  for (let i = 0; i < xs.length; i += 1) {
    expect(xs[i].x).toBeGreaterThan(30);
    expect(xs[i].x).toBeLessThan(810);
    expect(xs[i].y).toBeGreaterThan(20);
    expect(xs[i].y).toBeLessThan(330);
    if (i > 0) expect(xs[i].x - xs[i - 1].x).toBeGreaterThanOrEqual(40);
  }

  // 4. Min-Heap Pop Min & Clear clean empty state
  await page.getByRole("button", { name: "Min-Heap", exact: true }).click();
  await expect(page.locator(".viz-svg")).toContainText("Backing array");
  await page.getByRole("button", { name: "Pop Min", exact: true }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator(".viz-svg")).toContainText("Heap empty");
  await expect(page.locator(".viz-svg")).not.toContainText("Backing array");

  expect(errors).toEqual([]);
});

test("05 Hash & LRU: deep chaining fits bounds, mode migration preserves keys, 16+ linear probing has no crash, LRU manual override", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1400, height: 920 });
  await page.goto("/#visualizers/hashing");
  await expect(page.locator("#viz-title")).toHaveText("Hash & LRU");

  // 1. Force 5 collisions in Chaining and assert all wafers stay inside 356px height
  for (let i = 0; i < 5; i += 1) {
    await page.getByRole("button", { name: "+ Collide", exact: true }).click();
  }
  const maxWaferY = await page.evaluate(() => {
    const ys = [...document.querySelectorAll(".viz-hash-wafer")].map((w) => Number(w.dataset.waferY));
    return Math.max(...ys, 0);
  });
  expect(maxWaferY).toBeGreaterThan(150);
  expect(maxWaferY).toBeLessThan(344);

  // 2. Switch Chaining -> Linear Probing: all 9 keys MUST migrate (not empty!)
  await page.getByRole("button", { name: "Linear Probing", exact: true }).click();
  const keysStat = await page.locator(".viz-stat-pill").nth(1).textContent();
  expect(keysStat).toContain("9");

  // 3. Insert 10 more keys past cap=12 and cap=16 -> must never stack-overflow or error
  for (let i = 0; i < 10; i += 1) {
    await page.locator(".viz-num-input").fill(`x${i}`);
    await page.getByRole("button", { name: "+ Put", exact: true }).click();
  }
  await expect(page.locator(".viz-stat-pill").first()).toContainText("M = 16");
  await expect(page.locator(".viz-stat-pill").nth(1)).toContainText("16");

  // 4. LRU Cache: Thrash then manual key click cancels workload cleanly
  await page.getByRole("button", { name: "LRU Cache", exact: true }).click();
  await page.getByRole("button", { name: "Thrash", exact: true }).click();
  await page.getByRole("button", { name: "A", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("LastA");

  expect(errors).toEqual([]);
});

test("01 Big O, 06 Recursion, 07 Euclid & Search, 08 VM & Tensors: zero hover rebuilds, no scroll hijack, full WASM interactions", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1400, height: 920 });

  // --- 01 Big O ---
  await page.goto("/#visualizers/big-o");
  await expect(page.locator(".viz-meta-line")).toContainText("WASM runs", { timeout: 15000 });
  await expect(page.locator(".viz-curve-card")).toHaveCount(7);
  // Wait for 1.5s intro sweep animation to settle (when n= scrub badge appears)
  await expect(page.locator(".viz-crosshair-badge")).toBeVisible({ timeout: 5000 });

  // Hovering a curve card toggles .has-focus WITHOUT rebuilding .viz-ribbon-group DOM nodes
  await page.evaluate(() => {
    window.__firstRibbon = document.querySelector(".viz-ribbon-group");
  });
  await page.locator('.viz-curve-card[data-curve="on"]').hover();
  await expect(page.locator(".viz-svg")).toHaveClass(/has-focus/);
  const sameRibbon = await page.evaluate(() => document.querySelector(".viz-ribbon-group") === window.__firstRibbon);
  expect(sameRibbon).toBe(true);

  // Orbit 3D Iso and test Edit Muninn
  const oBox = await page.locator(".viz-svg").boundingBox();
  await page.mouse.move(oBox.x + oBox.width / 2, oBox.y + oBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(oBox.x + oBox.width / 2 + 140, oBox.y + oBox.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Linear", exact: true }).click();
  await page.getByRole("button", { name: "Log₁₀", exact: true }).click();
  await page.getByRole("button", { name: "Edit Muninn", exact: true }).click();
  await page.getByRole("button", { name: "Measure edit", exact: true }).click();
  await expect(page.locator(".viz-meta-line")).toContainText("Updated", { timeout: 15000 });

  // --- 06 Recursion ---
  await page.getByRole("tab", { name: /06\s+Recursion/ }).click();
  await expect(page.locator(".viz-tree-node")).toHaveCount(25, { timeout: 10000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();

  // Hovering a tree node must highlight matches WITHOUT rebuilding Call Stack list items
  await page.evaluate(() => {
    window.__firstStackLi = document.querySelector(".viz-stack-list li");
  });
  await page.locator('.viz-tree-node[data-call-key="fib(3)"]').first().hover();
  expect(await page.locator(".viz-tree-node.is-key-match").count()).toBeGreaterThanOrEqual(2);
  const sameStackLi = await page.evaluate(() => document.querySelector(".viz-stack-list li") === window.__firstStackLi);
  expect(sameStackLi).toBe(true);

  await page.getByRole("button", { name: "Memo DP", exact: true }).click();
  await expect(page.locator(".viz-memo-dock")).toBeVisible();
  await expect(page.locator(".viz-memo-arc").first()).toBeVisible();
  await page.getByRole("button", { name: "pow(2, 13)", exact: true }).click();
  await expect(page.locator(".viz-tree-node")).toHaveCount(5, { timeout: 10000 });

  // --- 07 Euclid & Search ---
  await page.getByRole("tab", { name: /07\s+Euclid/ }).click();
  await expect(page.locator(".viz-eq-step")).toHaveCount(3, { timeout: 10000 });
  await page.getByRole("button", { name: "Spiral", exact: true }).click();
  await page.getByRole("button", { name: "89, 55", exact: true }).click();
  await expect(page.locator(".viz-eq-step")).toHaveCount(9, { timeout: 10000 });
  const eBox = await page.locator(".viz-svg").boundingBox();
  await page.mouse.move(eBox.x + eBox.width / 2, eBox.y + eBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(eBox.x + eBox.width / 2 + 160, eBox.y + eBox.height / 2 + 20, { steps: 8 });
  await page.mouse.up();

  await page.getByRole("button", { name: "Binary Search", exact: true }).click();
  await expect(page.locator(".viz-bsearch-bar")).toHaveCount(16, { timeout: 10000 });
  await page.locator('.viz-bsearch-bar[data-bs-val="20"]').click();
  await expect(page.locator(".viz-stat-strip")).toContainText("Target20", { timeout: 10000 });
  await page.getByRole("button", { name: "Miss", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("not found", { timeout: 10000 });

  // --- 08 VM & Tensors ---
  await page.getByRole("tab", { name: /08\s+VM/ }).click();
  await expect(page.locator(".viz-bc-row").first()).toBeVisible({ timeout: 10000 });

  // Verify stepping Stack VM NEVER hijacks window.scrollY
  await page.evaluate(() => window.scrollTo(0, 80));
  const scrollBefore = await page.evaluate(() => window.scrollY);
  for (let i = 0; i < 6; i += 1) {
    await page.getByRole("button", { name: "Step", exact: true }).click();
  }
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(scrollAfter).toBe(scrollBefore);

  // Tensors Matrix -> 3D Iso orbit -> Shape Trap -> Playground round-trip
  await page.getByRole("button", { name: "Tensors", exact: true }).click();
  await expect(page.locator(".viz-mat-card")).toHaveCount(6, { timeout: 10000 });
  await expect(page.locator(".viz-stat-strip")).toContainText("48.0");
  await page.getByRole("button", { name: "3D Iso", exact: true }).click();
  const tBox = await page.locator(".viz-tensor-canvas svg").boundingBox();
  await page.mouse.move(tBox.x + tBox.width / 2, tBox.y + tBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(tBox.x + tBox.width / 2 + 90, tBox.y + tBox.height / 2 + 15, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Matrix", exact: true }).click();
  await page.getByRole("button", { name: "Shape Trap", exact: true }).click();
  await expect(page.locator(".viz-trap-banner")).toBeVisible({ timeout: 10000 });

  await page.getByRole("button", { name: /Playground ↗/ }).click();
  await expect(page.locator("#playground-view")).toBeVisible();
  await expect(page.locator("#source")).toHaveValue(/bad_row/);

  expect(errors).toEqual([]);
});

test("mobile 390px: zero horizontal overflow across playground and all 8 visualizer plates", async ({ page }) => {
  const errors = collectErrors(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("tab", { name: "Visualizers" }).click();
  await expect(page.locator(".viz-curve-card")).toHaveCount(7, { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const tabs = [
    /02\s+Sorting/,
    /03\s+Graphs/,
    /04\s+Trees/,
    /05\s+Hash/,
    /06\s+Recursion/,
    /07\s+Euclid/,
    /08\s+VM/,
  ];
  for (const name of tabs) {
    await page.getByRole("tab", { name }).click();
    await page.waitForTimeout(260);
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits, `Overflow on tab ${name}`).toBe(true);
  }
  expect(errors).toEqual([]);
});
