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

test.describe("kinds (games // books)", () => {
  test.beforeEach(async ({ page }) => {
    // Serve a test-only map that never ships with the site.
    await page.route("**/maps/kinds-test.json", (route) => route.fulfill({ path: "tests/fixtures/kinds-test.json" }));
  });

  test("the switch filters stars, counts, eras and trails", async ({ page }) => {
    await page.goto("./#/kinds-test");
    const kinds = page.getByRole("group", { name: "Show" });
    await expect(kinds.getByRole("link")).toHaveText(["All5", "Games2", "Books3"]);
    await expect(page.locator(".star")).toHaveCount(5);
    await expect(page.getByText("0 of 5 works read")).toBeVisible();

    await kinds.getByRole("link", { name: /Books/ }).click();
    await expect(page).toHaveURL(/k=book/);
    await expect(page.locator(".star")).toHaveCount(3);
    await expect(page.getByText("0 of 3 books read")).toBeVisible();
    await expect(page.getByRole("region", { name: "Early" })).toHaveCount(0); // no books before 2000
    await expect(kinds.getByRole("link", { name: /Books/ })).toHaveAttribute("aria-pressed", "true");

    await page
      .getByRole("link", { name: /Mixed trail/ })
      .first()
      .click();
    await expect(page).toHaveURL(/k=book/);
    await expect(page.locator(".star .order")).toHaveText(["1", "2"]);
  });

  test("stars take their kind's shape and the card names the kind", async ({ page }) => {
    await page.goto("./#/kinds-test");
    await expect(page.locator('.star[data-id="g1"]')).toHaveAttribute("data-shape", "diamond");
    await expect(page.locator('.star[data-id="b1"]')).not.toHaveAttribute("data-shape", /.+/);
    await page.getByRole("button", { name: /^Game One, 1985, game/ }).click();
    await expect(page.getByRole("complementary", { name: "Game One details" })).toContainText("game · Early · Alpha");
  });

  test("switching kind keeps a star that fits and drops one that doesn't", async ({ page }) => {
    await page.goto("./#/kinds-test?s=b1");
    const kinds = page.getByRole("group", { name: "Show" });
    await kinds.getByRole("link", { name: /Books/ }).click();
    await expect(page).toHaveURL(/s=b1/);
    await kinds.getByRole("link", { name: /Games/ }).click();
    await expect(page).not.toHaveURL(/s=/);
  });

  test("a link to a star the filter hides opens no card", async ({ page }) => {
    await page.goto("./#/kinds-test?k=book&s=g1");
    await expect(page.locator(".star")).toHaveCount(3);
    await expect(page.getByRole("complementary", { name: "Game One details" })).toHaveCount(0);
    await expect(page.locator(".panel.idle")).toHaveCount(1);
  });

  test("a chip to another kind's star switches to All so the star is shown", async ({ page }) => {
    await page.goto("./#/kinds-test?k=book&s=b1");
    await page.getByRole("complementary", { name: "Book One details" }).getByRole("link", { name: "Game One" }).click();
    await expect(page).toHaveURL(/s=g1/);
    await expect(page).not.toHaveURL(/k=/);
    await expect(page.getByRole("complementary", { name: "Game One details" })).toBeVisible();
    await expect(page.locator('.star[data-id="g1"]')).toHaveAttribute("aria-current", "true");
  });

  test("an unknown kind in the link is dropped", async ({ page }) => {
    await page.goto("./#/kinds-test?k=nope");
    await expect(page.locator(".star")).toHaveCount(5);
    await page.getByRole("button", { name: /^Book Two,/ }).click();
    await expect(page).toHaveURL(/#\/kinds-test\?s=b2$/);
  });

  test("maps without kinds show no switch", async ({ page }) => {
    await page.goto("./#/languages");
    await expect(page.getByRole("group", { name: "Show" })).toHaveCount(0);
  });
});

test.describe("Arkham Horror map", () => {
  test("switches between expansions, campaigns and investigators", async ({ page }) => {
    await page.goto("./#/arkham-horror");
    const kinds = page.getByRole("group", { name: "Show" });
    await expect(kinds.getByRole("link")).toHaveText(["All97", "Expansions19", "Campaigns11", "Investigators67"]);
    await kinds.getByRole("link", { name: /Campaigns/ }).click();
    await expect(page.locator(".star")).toHaveCount(11);
    await expect(page.locator('.star[data-shape="diamond"]')).toHaveCount(11);
  });

  test("the chosen kind is in view in the switch", async ({ page }) => {
    await page.goto("./#/arkham-horror?k=investigator");
    const row = page.getByRole("group", { name: "Show" });
    await expect(row.getByRole("link", { name: /Investigators/ })).toBeInViewport({ ratio: 1 });
  });

  test("a box lists what it contains, and an investigator says which box it comes in", async ({ page }) => {
    await page.goto("./#/arkham-horror?s=box-core");
    const card = page.getByRole("complementary", { name: "Core Set details" });
    await expect(card.getByText("Contains")).toBeVisible();
    // The branch "Boxes" matches the kind, so the label doesn't repeat it.
    await expect(card).toContainText("expansion · The first boxes");
    await expect(card.locator(".where")).not.toContainText("Boxes");
    await expect(card.getByRole("link", { name: "Roland Banks" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Night of the Zealot" })).toBeVisible();

    await card.getByRole("link", { name: "Roland Banks" }).click();
    const roland = page.getByRole("complementary", { name: "Roland Banks details" });
    await expect(roland.getByText("Comes in")).toBeVisible();
    await expect(roland).toContainText("investigator · The first boxes · Guardian");
  });

  test("the box of a cycle sits before its campaign and investigators", async ({ page }) => {
    await page.goto("./#/arkham-horror");
    const ids = await page.locator("#band-first .star").evaluateAll((els) => els.map((e) => e.dataset.id));
    expect(ids.slice(0, 2)).toEqual(["box-core", "night-of-the-zealot"]);
    expect(ids.indexOf("box-dwl")).toBeLessThan(ids.indexOf("the-dunwich-legacy"));
    expect(ids.indexOf("the-dunwich-legacy")).toBeLessThan(ids.indexOf("zoey-samaras"));
    expect(ids.indexOf("zoey-samaras")).toBeLessThan(ids.indexOf("box-ptc"));
  });
});

test("every older Arkham campaign lists its six mythos packs", async ({ page }) => {
  for (const id of [
    "the-dunwich-legacy",
    "the-path-to-carcosa",
    "the-forgotten-age",
    "the-circle-undone",
    "the-dream-eaters",
    "the-innsmouth-conspiracy",
  ]) {
    await page.goto(`./#/arkham-horror?s=${id}`);
    await expect(page.locator(".panel .parts li")).toHaveCount(6);
  }
});

test.describe("map groups (Warhammer)", () => {
  test("the index shows the group as one card listing its maps", async ({ page }) => {
    await page.goto("./");
    const card = page.getByRole("link", { name: /Warhammer.*2 maps|2 maps.*Warhammer/s });
    await expect(card).toBeVisible();
    await expect(card.locator(".group-maps li")).toHaveText(["Warhammer 40,000", "Age of Sigmar"]);
    // grouped maps are not repeated as their own cards on the index
    await expect(page.locator(".card", { hasText: "Tabletop editions, video games and novels" })).toHaveCount(0);
  });

  test("the group page lists its maps, and a map's breadcrumb leads back to it", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("link", { name: /2 maps/ }).click();
    await expect(page).toHaveURL(/#\/\?g=warhammer$/);
    await expect(page.getByRole("heading", { level: 1, name: "Warhammer" })).toBeVisible();
    await page.getByRole("link", { name: /Age of Sigmar/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Age of Sigmar" })).toBeVisible();
    await page.getByRole("link", { name: "Warhammer /" }).click();
    await expect(page).toHaveURL(/#\/\?g=warhammer$/);
    await page.getByRole("link", { name: "← All maps in the Vault" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "The Vault" })).toBeVisible();
  });

  test("maps outside a group have no group in the breadcrumb", async ({ page }) => {
    await page.goto("./#/languages");
    await expect(page.getByRole("link", { name: "Warhammer /" })).toHaveCount(0);
  });

  test("40k splits into games and books, and the Heresy trail runs in order", async ({ page }) => {
    await page.goto("./#/warhammer-40k");
    const kinds = page.getByRole("group", { name: "Show" });
    await expect(kinds.getByRole("link")).toHaveText(["All68", "Games40", "Books28"]);
    await page.goto("./#/warhammer-40k?t=horus-heresy");
    await expect(page.locator(".star .order")).toHaveCount(14);
    await expect(page.locator('.star[data-id="horus-rising"] .order')).toHaveText("1");
    await expect(page.locator('.star[data-id="end-and-the-death-3"] .order')).toHaveText("13");
  });

  test("an unknown group shows the whole index", async ({ page }) => {
    await page.goto("./#/?g=nope");
    await expect(page.getByRole("heading", { level: 1, name: "The Vault" })).toBeVisible();
  });
});

test("the Warcraft map splits into games and books, and its expansions run in order", async ({ page }) => {
  await page.goto("./#/warcraft");
  await expect(page.getByRole("group", { name: "Show" }).getByRole("link")).toHaveText(["All57", "Games25", "Books32"]);
  await page.goto("./#/warcraft?t=expansions");
  await expect(page.locator(".star .order")).toHaveCount(12);
  const order = await page
    .locator(".star:has(.order)")
    .evaluateAll((els) =>
      els
        .sort((a, b) => +a.querySelector(".order").textContent - +b.querySelector(".order").textContent)
        .map((e) => e.dataset.id),
    );
  expect(order).toEqual([
    "wow",
    "wow-the-burning-crusade",
    "wow-wrath-of-the-lich-king",
    "wow-cataclysm",
    "wow-mists-of-pandaria",
    "wow-warlords-of-draenor",
    "wow-legion",
    "wow-battle-for-azeroth",
    "wow-shadowlands",
    "wow-dragonflight",
    "wow-the-war-within",
    "wow-midnight",
  ]);
});
