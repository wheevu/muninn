const { test, expect } = require("@playwright/test");

test("visualizers: all eight CS & WASM plates render and interact cleanly", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.setViewportSize({ width: 1400, height: 920 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeEnabled();

  // Switch to Visualizers mode
  await page.getByRole("tab", { name: "Visualizers" }).click();
  await expect(page.locator("#visualizer-studio")).toBeVisible();
  await expect(page.locator("#playground-view")).toBeHidden();

  // 01 Big O: all 7 real WASM curves
  await expect(page.locator(".viz-meta-line")).toContainText("WASM runs", { timeout: 15000 });
  await expect(page.locator(".viz-curve-card")).toHaveCount(7);
  await expect(page.locator(".viz-curve-card", { hasText: "O(2ⁿ)" })).toContainText("ops");
  await expect(page.locator(".viz-curve-card", { hasText: "O(√n)" })).toContainText("ops");

  await page.getByRole("button", { name: "Linear", exact: true }).click();
  await expect(page.locator(".viz-axis-title").last()).toHaveText("VM instructions");
  await page.getByRole("button", { name: "Log₁₀", exact: true }).click();

  await page.getByRole("button", { name: "Edit Muninn", exact: true }).click();
  await expect(page.locator(".viz-code-area")).toBeVisible();
  await page.getByRole("button", { name: "Measure edit", exact: true }).click();
  await expect(page.locator(".viz-meta-line")).toContainText("Updated", { timeout: 15000 });

  // 02 Sorting: single + Sculpt + Race x2
  await page.getByRole("tab", { name: /02\s+Sorting/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Sorting");
  await expect(page.locator(".viz-stat-pill")).toHaveCount(4);
  await page.getByRole("button", { name: "Sculpt", exact: true }).click();
  await page.getByRole("button", { name: "Race x2", exact: true }).click();
  await expect(page.locator(".viz-race-lane")).toHaveCount(2);
  await page.getByRole("button", { name: "Radix LSD", exact: true }).first().click();

  // 03 Graphs: A*, Maze, Prim MST
  await page.getByRole("tab", { name: /03\s+Graphs/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Graphs");
  await expect(page.locator(".viz-stat-pill")).toHaveCount(4);
  await page.getByRole("button", { name: "Maze", exact: true }).click();
  await page.getByRole("button", { name: "Prim MST", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("MST Cost");

  // 04 Trees & Heaps: AVL + Min-Heap + traversals
  await page.getByRole("tab", { name: /04\s+Trees/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Trees & Heaps");
  await page.getByRole("button", { name: "+ Insert", exact: true }).click();
  await expect(page.locator(".viz-stat-pill").first()).toContainText("8");
  await page.getByRole("button", { name: "Min-Heap", exact: true }).click();
  await expect(page.locator(".viz-svg")).toContainText("Backing array");

  // 05 Hash & LRU: Chaining, Linear Probing, LRU Cache
  await page.getByRole("tab", { name: /05\s+Hash/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Hash & LRU");
  await page.getByRole("button", { name: "+ Collide", exact: true }).click();
  await page.getByRole("button", { name: "Linear Probing", exact: true }).click();
  await page.getByRole("button", { name: "LRU Cache", exact: true }).click();
  await page.getByRole("button", { name: "Thrash", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("Hits");

  // 06 Recursion: call tree + DP Memo table & reuse arcs + pow(2, 13)
  await page.getByRole("tab", { name: /06\s+Recursion/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Recursion");
  await expect(page.locator(".viz-tree-node")).toHaveCount(25, { timeout: 10000 });
  await page.getByRole("button", { name: "Memo DP", exact: true }).click();
  await expect(page.locator(".viz-stat-strip")).toContainText("saved");
  await expect(page.locator(".viz-memo-dock")).toBeVisible();
  await page.getByRole("button", { name: "pow(2, 13)", exact: true }).click();
  await expect(page.locator(".viz-tree-node")).toHaveCount(5, { timeout: 10000 });

  // 07 Euclid & Search: GCD tiling + Spiral + Binary Search (n=32)
  await page.getByRole("tab", { name: /07\s+Euclid/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Euclid & Search");
  await expect(page.locator(".viz-eq-step")).toHaveCount(3, { timeout: 10000 });
  await page.getByRole("button", { name: "89, 55", exact: true }).click();
  await expect(page.locator(".viz-eq-step")).toHaveCount(9, { timeout: 10000 });
  await page.getByRole("button", { name: "Binary Search", exact: true }).click();
  await page.getByRole("button", { name: "n=32", exact: true }).click();
  await expect(page.locator(".viz-eq-step").first()).toContainText("mid=", { timeout: 10000 });

  // Sound toggle pill
  const soundBtn = page.locator("#viz-sound");
  await soundBtn.click();
  await expect(soundBtn).toHaveAttribute("aria-pressed", "true");
  await soundBtn.click();
  await expect(soundBtn).toHaveAttribute("aria-pressed", "false");

  // 08 VM & Tensors: Stack VM + Tensors Matrix & 3D Iso + Shape Trap + Playground round-trip
  await page.getByRole("tab", { name: /08\s+VM/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("VM & Tensors");
  await expect(page.locator(".viz-bc-row").first()).toBeVisible({ timeout: 10000 });

  await page.getByRole("button", { name: "Tensors", exact: true }).click();
  await expect(page.locator(".viz-mat-card")).toHaveCount(6, { timeout: 10000 });
  await expect(page.locator(".viz-stat-strip")).toContainText("48.0");
  await page.getByRole("button", { name: "3D Iso", exact: true }).click();
  await expect(page.locator(".viz-tensor-canvas svg")).toBeVisible();

  await page.getByRole("button", { name: "Shape Trap", exact: true }).click();
  await expect(page.locator(".viz-trap-banner")).toBeVisible({ timeout: 10000 });

  // Round-trip Playground handoff
  await page.getByRole("button", { name: /Playground ↗/ }).click();
  await expect(page.locator("#playground-view")).toBeVisible();
  await expect(page.locator("#visualizer-studio")).toBeHidden();
  await expect(page.locator("#source")).toHaveValue(/bad_row/);

  expect(errors).toEqual([]);
});

test("mobile 390px: zero horizontal overflow across playground and all 8 visualizer plates", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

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
