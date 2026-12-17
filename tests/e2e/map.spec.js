import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (err) => {
    throw err;
  });
});

test("index lists every map and opens one", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "The Vault" })).toBeVisible();
  await page.getByRole("link", { name: /Programming languages/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Programming languages" })).toBeVisible();
  await expect(page.locator(".star")).toHaveCount(40);
});

test("opening a star shows its card and a tick survives a reload", async ({ page }) => {
  await page.goto("./#/languages");
  await page.getByRole("button", { name: /^Rust,/ }).click();
  await expect(page).toHaveURL(/s=rust/);
  const card = page.getByRole("complementary", { name: "Rust details" });
  await expect(card.getByRole("heading", { name: "Rust" })).toBeVisible();
  await expect(card.getByText("Year is Mozilla's public announcement")).toBeVisible();

  await card.getByRole("button", { name: /I have written something in this/ }).click();
  await expect(page.getByText("1 of 40 languages tried")).toBeVisible();
  await page.reload();
  await expect(page.getByText("1 of 40 languages tried")).toBeVisible();
  await expect(page.locator('.star[data-id="rust"]')).toHaveClass(/read/);
});

test("influence chips navigate between stars", async ({ page }) => {
  await page.goto("./#/languages?s=rust");
  await page.getByRole("complementary", { name: "Rust details" }).getByRole("link", { name: "OCaml" }).click();
  await expect(page.getByRole("complementary", { name: "OCaml details" })).toBeVisible();
});

test("a trail numbers its stars and dims the rest", async ({ page }) => {
  await page.goto("./#/languages");
  await page
    .getByRole("link", { name: /Start here/ })
    .first()
    .click();
  await expect(page).toHaveURL(/t=start-here/);
  await expect(page.locator(".star .order")).toHaveCount(5);
  await expect(page.locator(".star.dimmed")).toHaveCount(35);
});

test("the filter box hides stars that do not match", async ({ page }) => {
  await page.goto("./#/languages");
  await page.getByPlaceholder(/Filter/).fill("hejlsberg");
  await expect(page.locator(".star:not(.hidden)")).toHaveCount(2);
});

test("each map applies its own theme", async ({ page }) => {
  await page.goto("./#/electronic");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-texture", "scanlines");
  await expect(html).toHaveAttribute("data-display", "condensed");
  expect(await html.evaluate((el) => el.style.getPropertyValue("--accent"))).toBe("#ff3d8b");
  await page.getByRole("link", { name: "Vault", exact: true }).click();
  await expect(html).toHaveAttribute("data-texture", "none");
});

test("an unknown map shows a friendly error", async ({ page }) => {
  page.removeAllListeners("pageerror");
  await page.goto("./#/nope");
  await expect(page.getByText("This map could not be loaded.")).toBeVisible();
});

test("keyboard focus survives opening a star, ticking, and closing", async ({ page }) => {
  await page.goto("./#/languages");
  const rust = page.getByRole("button", { name: /^Rust,/ });
  await rust.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/s=rust/);
  await expect(rust).toBeFocused();

  const tick = page.getByRole("button", { name: /I have written something in this/ });
  await tick.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Marked as tried/ })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/s=rust/);
  await expect(page.getByRole("button", { name: /^Rust,/ })).toBeFocused();
});

test("toggling a branch chip keeps focus on it", async ({ page }) => {
  await page.goto("./#/languages");
  await page.getByRole("button", { name: "Key", exact: true }).click();
  const chip = page.getByRole("button", { name: "Systems", exact: true });
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Systems", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Systems", exact: true })).toBeFocused();
});

test("the skip link moves focus without leaving the map", async ({ page }) => {
  await page.goto("./#/languages");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/languages$/);
  await expect(page.locator(".star")).toHaveCount(40);
  await expect(page.locator("main")).toBeFocused();
});

test("a slow earlier map never replaces the map you moved on to", async ({ page }) => {
  await page.route("**/maps/languages.json", async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    await route.continue();
  });
  await page.goto("./");
  await page.evaluate(() => (location.hash = "#/languages"));
  await page.waitForTimeout(100);
  await page.evaluate(() => (location.hash = "#/electronic"));
  await expect(page.getByRole("heading", { level: 1, name: "Electronic music" })).toBeVisible();
  await page.waitForTimeout(1500); // let the slow languages.json arrive
  await expect(page.getByRole("heading", { level: 1, name: "Electronic music" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-texture", "scanlines");
});
