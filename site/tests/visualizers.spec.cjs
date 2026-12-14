const { test, expect } = require("@playwright/test");

test("visualizers: all four plates execute real muninn.wasm programs cleanly", async ({ page }) => {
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

  // 01 Big O: wait for all 6 real WASM sweeps to report ops
  await expect(page.locator(".viz-meta-line")).toContainText("real WASM runs measured", { timeout: 15000 });
  await expect(page.locator(".viz-curve-card")).toHaveCount(6);
  const o2nCard = page.locator(".viz-curve-card", { hasText: "O(2ⁿ)" });
  await expect(o2nCard).toContainText("ops");

  // Toggle Linear and back to Log10
  await page.getByRole("button", { name: "Linear", exact: true }).click();
  await expect(page.locator(".viz-axis-title").last()).toHaveText("VM instructions");
  await page.getByRole("button", { name: "Log₁₀", exact: true }).click();

  // Edit Muninn drawer and trigger live re-sweep
  await page.getByRole("button", { name: "Edit Muninn", exact: true }).click();
  await expect(page.locator(".viz-code-area")).toBeVisible();
  await page.getByRole("button", { name: "Measure edit", exact: true }).click();
  await expect(page.locator(".viz-meta-line")).toContainText("Updated live curve", { timeout: 15000 });

  // 02 Recursion: call tree built from live VM frames
  await page.getByRole("tab", { name: /02\s+Recursion/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Recursion & Call Stack");
  await expect(page.locator(".viz-tree-node")).toHaveCount(25, { timeout: 10000 });
  await expect(page.locator(".viz-stat-pill").first()).toContainText("/ 25");

  // Switch to O(log n) pow preset
  await page.getByRole("button", { name: "pow(2, 13)", exact: true }).click();
  await expect(page.locator(".viz-tree-node")).toHaveCount(5, { timeout: 10000 });

  // 03 Euclid: tiling built from live Muninn gcd execution
  await page.getByRole("tab", { name: /03\s+Euclid/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Euclid's GCD Tiling");
  await expect(page.locator(".viz-eq-step")).toHaveCount(3, { timeout: 10000 });
  await page.getByRole("button", { name: /89, 55/ }).click();
  await expect(page.locator(".viz-eq-step")).toHaveCount(9, { timeout: 10000 });

  // 04 Stack & Tensors: operand stack + tensor broadcast & mismatch trap
  await page.getByRole("tab", { name: /04\s+Stack/ }).click();
  await expect(page.locator("#viz-title")).toHaveText("Stack VM & Tensors");
  await expect(page.locator(".viz-bc-row").first()).toBeVisible({ timeout: 10000 });

  await page.getByRole("button", { name: "Tensor Broadcast & Matmul", exact: true }).click();
  await expect(page.locator(".viz-mat-card")).toHaveCount(6, { timeout: 10000 });
  await expect(page.locator(".viz-stat-strip")).toContainText("48.0");

  await page.getByRole("button", { name: "Shape Mismatch Trap", exact: true }).click();
  await expect(page.locator(".viz-trap-banner")).toBeVisible({ timeout: 10000 });

  // Round-trip "Open in Playground"
  await page.getByRole("button", { name: /Open in Playground/ }).click();
  await expect(page.locator("#playground-view")).toBeVisible();
  await expect(page.locator("#visualizer-studio")).toBeHidden();
  await expect(page.locator("#source")).toHaveValue(/bad_row/);

  expect(errors).toEqual([]);
});

test("mobile 390px: zero horizontal overflow in playground and visualizers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("tab", { name: "Visualizers" }).click();
  await expect(page.locator(".viz-curve-card")).toHaveCount(6, { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  for (const name of [/02\s+Recursion/, /03\s+Euclid/, /04\s+Stack/]) {
    await page.getByRole("tab", { name }).click();
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
