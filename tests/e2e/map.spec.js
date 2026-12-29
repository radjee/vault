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
    // Pressed by keyboard: on a phone the open card (a bottom sheet) can cover the switch until the page scrolls.
    await kinds.getByRole("link", { name: /Books/ }).press("Enter");
    await expect(page).toHaveURL(/s=b1/);
    await kinds.getByRole("link", { name: /Games/ }).press("Enter");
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

test("the FromSoftware map splits into games and books, and a game lists its expansions", async ({ page }) => {
  await page.goto("./#/fromsoftware");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FromSoftware");
  await expect(page.getByRole("group", { name: "Show" }).getByRole("link")).toHaveText([
    "All35",
    "Games32",
    "Books & comics3",
  ]);
  await page.goto("./#/fromsoftware?s=ds3");
  await expect(page.locator(".panel")).toContainText("The Ringed City");
  await page.goto("./#/fromsoftware?t=lineage");
  await expect(page.locator(".star .order")).toHaveCount(7);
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

test.describe("your score and note", () => {
  test("rate, change and clear a score; it shows on the star and survives a reload", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    const scores = page.getByRole("group", { name: "Your score" });
    await scores.getByRole("button", { name: "4 of 5", exact: true }).click();
    await expect(scores.getByRole("button", { name: "4 of 5", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('.star[data-id="c"] .score')).toHaveText("★4");
    await expect(page.locator('.star[data-id="c"]')).toHaveAttribute("aria-label", /your score 4 of 5/);
    await page.reload();
    await expect(page.locator('.star[data-id="c"] .score')).toHaveText("★4");
    await scores.getByRole("button", { name: "2 of 5", exact: true }).click();
    await expect(page.locator('.star[data-id="c"] .score')).toHaveText("★2");
    // clicking the chosen score again clears it
    await scores.getByRole("button", { name: "2 of 5", exact: true }).click();
    await expect(page.locator('.star[data-id="c"] .score')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.star[data-id="c"] .score')).toHaveCount(0);
  });

  test("a note is saved as you type and survives a reload", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    await page.getByLabel("Your note").fill("Learned it from K&R.");
    await page.reload();
    await expect(page.getByLabel("Your note")).toHaveValue("Learned it from K&R.");
    await page.getByLabel("Your note").fill("");
    await page.reload();
    await expect(page.getByLabel("Your note")).toHaveValue("");
    expect(await page.evaluate(() => localStorage.getItem("vault:v1:languages:ratings"))).toBeNull();
  });

  test("a note being typed is kept when a score is clicked", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    await page.getByLabel("Your note").fill("half a tho");
    await page.getByRole("button", { name: "3 of 5", exact: true }).click();
    await expect(page.getByLabel("Your note")).toHaveValue("half a tho");
  });

  test("saving with nothing ticked or scored says so", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { name: "Save to a file" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Nothing to save yet/);
  });

  test("scores work by keyboard and keep focus", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    await page.getByRole("button", { name: "3 of 5", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "3 of 5", exact: true })).toBeFocused();
    await expect(page.getByRole("button", { name: "3 of 5", exact: true })).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("saving and loading ticks and ratings", () => {
  test("save to a file downloads every map's ticks and ratings", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    await page.getByRole("button", { name: /I have|Mark as/ }).click();
    await page.getByRole("button", { name: "5 of 5", exact: true }).click();
    await page.goto("./");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save to a file" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^vault-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b)));
    expect(data.vault).toBe(1);
    expect(data.maps.languages).toEqual({ read: ["c"], ratings: { c: { score: 5 } } });
    await expect(page.getByRole("status")).toHaveText(/^Saved 1 map to vault-backup-/);
  });

  test("load from a file adds to what is here", async ({ page }) => {
    await page.goto("./#/languages?s=c");
    await page.getByRole("button", { name: "2 of 5", exact: true }).click();
    await page.goto("./");
    const backup = {
      vault: 1,
      exportedAt: "2026-12-28",
      maps: { languages: { read: ["rust"], ratings: { rust: { score: 5, note: "fast" }, c: { score: 4 } } } },
    };
    await page.locator('input[type="file"]').setInputFiles({
      name: "vault-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await expect(page.getByRole("status")).toHaveText(
      "Read 1 tick and 2 ratings for 1 map from the file, and added them to what was here.",
    );
    await page.goto("./#/languages?s=rust");
    await expect(page.locator('.star[data-id="rust"] .score')).toHaveText("★5");
    await expect(page.locator('.star[data-id="rust"]')).toHaveClass(/\bread\b/);
    // the file's score wins over the one that was here
    await expect(page.locator('.star[data-id="c"] .score')).toHaveText("★4");
    await expect(page.getByLabel("Your note")).toHaveValue("fast");
  });

  test("a file that isn't a backup is refused with a message", async ({ page }) => {
    await page.goto("./");
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"hello": "world"}'),
    });
    await expect(page.getByRole("status")).toHaveText("This isn't a Vault backup file.");
  });
});

test.describe("ratings when storage misbehaves", () => {
  // Make writes to keys starting with sessionStorage "full" fail, as when the browser's storage is full.
  const fillStorage = (page) =>
    page.addInitScript(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        const full = sessionStorage.getItem("full");
        if (full && String(k).startsWith(full)) {
          throw new DOMException("full", "QuotaExceededError");
        }
        return real.call(this, k, v);
      };
    });

  test("a note that can't be stored says so", async ({ page }) => {
    await fillStorage(page);
    await page.goto("./#/languages?s=c");
    await page.evaluate(() => sessionStorage.setItem("full", "vault:"));
    await page.getByLabel("Your note").fill("important thought");
    await expect(page.locator(".save-status")).toHaveText(/^Not saved/);
    await page.getByRole("button", { name: "4 of 5", exact: true }).click();
    await expect(page.locator(".save-status")).toHaveText(/^Not saved/);
  });

  test("a file that can't be stored changes nothing and says so", async ({ page }) => {
    await fillStorage(page);
    await page.goto("./#/languages?s=c");
    await page.getByRole("button", { name: "2 of 5", exact: true }).click();
    await page.goto("./");
    // the first map in the file saves, the second can't: the first must be put back
    await page.evaluate(() => sessionStorage.setItem("full", "vault:v1:electronic"));
    await page.locator('input[type="file"]').setInputFiles({
      name: "b.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          vault: 1,
          maps: { languages: { read: ["rust"], ratings: { c: { score: 5 } } }, electronic: { read: ["house"] } },
        }),
      ),
    });
    await expect(page.getByRole("status")).toHaveText(/^Couldn't load the file.*Nothing was changed\.$/);
    const stored = await page.evaluate(() => ({
      ratings: localStorage.getItem("vault:v1:languages:ratings"),
      read: localStorage.getItem("vault:v1:languages:read"),
      electronic: localStorage.getItem("vault:v1:electronic:read"),
    }));
    expect(stored).toEqual({ ratings: '{"c":{"score":2}}', read: null, electronic: null });
  });

  test("a file can only load maps the Vault has", async ({ page }) => {
    await page.goto("./");
    await page.locator('input[type="file"]').setInputFiles({
      name: "b.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ vault: 1, maps: { "ghost-map": { read: ["a"] }, zz1: { read: ["b"] } } })),
    });
    await expect(page.getByRole("status")).toHaveText("That backup has no ticks or ratings for maps in this Vault.");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });

  test("a load in another tab isn't undone by this tab's next click", async ({ page, context }) => {
    await page.goto("./#/languages?s=rust");
    const other = await context.newPage();
    await other.goto("./");
    await other.locator('input[type="file"]').setInputFiles({
      name: "b.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ vault: 1, maps: { languages: { read: ["c"], ratings: { c: { score: 5, note: "kept" } } } } }),
      ),
    });
    await expect(other.getByRole("status")).toHaveText(/^Read 1 tick/);
    await page.getByRole("button", { name: "3 of 5", exact: true }).click();
    await page.getByRole("button", { name: /I have|Mark as/ }).click();
    const stored = await page.evaluate(() => ({
      read: JSON.parse(localStorage.getItem("vault:v1:languages:read")).sort(),
      ratings: JSON.parse(localStorage.getItem("vault:v1:languages:ratings")),
    }));
    expect(stored).toEqual({
      read: ["c", "rust"],
      ratings: { c: { score: 5, note: "kept" }, rust: { score: 3 } },
    });
  });
});

test.describe("lore maps (Warhammer 40,000)", () => {
  test("events stay hidden, grey and unsearchable until a title that tells them is ticked", async ({ page }) => {
    await page.goto("./#/warhammer-40k-lore?s=horus-falls");
    const star = page.locator('.star[data-id="horus-falls"]');
    await expect(star).toHaveClass(/\bspoiler\b/);
    await expect(star.locator(".title")).toHaveText("Hidden event");
    await expect(star).toHaveAttribute("style", /--c: #888888/);
    const card = page.getByRole("complementary", { name: "Hidden event details" });
    await expect(card).toContainText("False Gods");
    await expect(card).not.toContainText("Chaos cult");
    // typing a hidden event's title doesn't find it
    await page.getByRole("searchbox").fill("Horus falls");
    await expect(star).toHaveClass(/\bhidden\b/);
    // an event no title tells is never hidden
    await expect(page.locator('.star[data-id="necrons-wake"] .title')).toHaveText("The Necrons wake");
  });

  test("ticking the book on the release map reveals the event", async ({ page }) => {
    await page.goto("./#/warhammer-40k?s=false-gods");
    await expect(page.getByText("It tells an event on the lore timeline; tick it to see it.")).toBeVisible();
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.getByRole("link", { name: "Horus falls" }).click();
    await expect(page).toHaveURL(/#\/warhammer-40k-lore\?s=horus-falls$/);
    await expect(page.getByRole("heading", { level: 2, name: "Horus falls" })).toBeVisible();
    await expect(page.locator(".panel")).toContainText("Chaos cult");
    await expect(page.locator(".panel .chip", { hasText: "False Gods" }).locator(".ticked")).toBeVisible();
    // other events stay hidden
    await expect(page.locator('.star[data-id="calth"] .title')).toHaveText("Hidden event");
  });

  test("Show spoilers reveals every event, and is remembered", async ({ page }) => {
    await page.goto("./#/warhammer-40k-lore");
    const toggle = page.getByRole("button", { name: "Show spoilers" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(page.getByRole("button", { name: "Show spoilers" })).toBeFocused();
    await expect(page.locator(".star.spoiler")).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.star[data-id="calth"] .title')).toHaveText("The attack on Calth");
    await page.getByRole("button", { name: "Show spoilers" }).click();
    await expect(page.locator('.star[data-id="calth"] .title')).toHaveText("Hidden event");
  });

  test("one title, and a Releases / Lore switch between the two timelines", async ({ page }) => {
    await page.goto("./#/warhammer-40k-lore");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Warhammer 40,000");
    await expect(page).toHaveTitle("Warhammer 40,000 · Lore · Vault");
    await expect(page.locator(".band .years").first()).toHaveText("About two centuries, to early M31");
    const sw = page.getByRole("group", { name: "Timeline" });
    await expect(sw.getByRole("link", { name: "Lore" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("link", { name: "Releases" }).click();
    await expect(page).toHaveURL(/#\/warhammer-40k$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Warhammer 40,000");
    await expect(page).toHaveTitle("Warhammer 40,000 · Vault");
    await expect(sw.getByRole("link", { name: "Releases" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("link", { name: "Lore" }).click();
    await expect(page).toHaveURL(/#\/warhammer-40k-lore$/);
  });

  test("the lore timeline has no card of its own on the index", async ({ page }) => {
    await page.goto("./#/?g=warhammer");
    await expect(page.locator(".card")).toHaveCount(2);
    await expect(page.locator('.card[href="#/warhammer-40k-lore"]')).toHaveCount(0);
  });

  test("a backup with ticks on a lore timeline loads, though it has no card", async ({ page }) => {
    await page.goto("./");
    await page.locator('input[type="file"]').setInputFiles({
      name: "b.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ vault: 1, maps: { "warhammer-40k-lore": { read: ["calth"] } } })),
    });
    await expect(page.getByRole("status")).toHaveText(/^Read 1 tick and 0 ratings for 1 map/);
    expect(await page.evaluate(() => localStorage.getItem("vault:v1:warhammer-40k-lore:read"))).toBe('["calth"]');
  });

  test("maps without a lore timeline show no switch", async ({ page }) => {
    await page.goto("./#/age-of-sigmar");
    await expect(page.getByRole("group", { name: "Timeline" })).toHaveCount(0);
  });

  test("the Heresy trail runs in story order, and hidden events show no trail number", async ({ page }) => {
    await page.goto("./#/warhammer-40k-lore?t=heresy");
    await expect(page.locator(".star.spoiler .order")).toHaveCount(0);
    await page.getByRole("button", { name: "Show spoilers" }).click();
    await expect(page.locator('.star[data-id="horus-warmaster"] .order')).toHaveText("1");
    await expect(page.locator('.star[data-id="horus-slain"] .order')).toHaveText("10");
  });

  test("a search stays blind to hidden events when the map redraws", async ({ page }) => {
    await page.goto("./#/warhammer-40k-lore");
    await page.getByRole("searchbox").fill("Calth");
    // toggling a branch in the key redraws every star with the search still in the box
    await page.getByRole("button", { name: "Key", exact: true }).click();
    await page.getByRole("button", { name: "The wider galaxy" }).click();
    await expect(page.getByRole("searchbox")).toHaveValue("Calth");
    await expect(page.locator('.star[data-id="calth"]')).toHaveClass(/\bhidden\b/);
  });

  test("a ticked title is announced as ticked in a Told in link", async ({ page }) => {
    await page.goto("./#/warhammer-40k?s=know-no-fear");
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.goto("./#/warhammer-40k-lore?s=calth");
    await expect(page.locator(".panel").getByRole("link", { name: "Know No Fear (ticked)" })).toBeVisible();
  });
});

test.describe("a game's lore inside a bigger map (Dark Souls)", () => {
  test("the FromSoftware map switches to the Dark Souls lore, which leads back", async ({ page }) => {
    await page.goto("./#/fromsoftware");
    const sw = page.getByRole("group", { name: "Timeline" });
    await expect(sw.getByRole("link")).toHaveText([
      "Releases",
      "Dark Souls lore",
      "Elden Ring lore",
      "Bloodborne lore",
      "All lore",
    ]);
    await expect(sw.getByRole("link", { name: "Releases" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("link", { name: "Dark Souls lore" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dark Souls");
    await expect(page.locator(".crumbs a")).toHaveText(["Vault /", "FromSoftware /"]);
    await expect(sw.getByRole("link", { name: "Dark Souls lore" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("link", { name: "Releases" }).click();
    await expect(page).toHaveURL(/#\/fromsoftware$/);
  });

  test("the lore has no card of its own on the index", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator('.card[href="#/dark-souls-lore"]')).toHaveCount(0);
    await expect(page.locator('.card[href="#/fromsoftware"]')).toHaveCount(1);
  });

  test("ticking Dark Souls III reveals its events, and only those", async ({ page }) => {
    await page.goto("./#/dark-souls-lore");
    await expect(page.locator('.star[data-id="ringed-city"] .title')).toHaveText("Hidden event");
    await page.goto("./#/fromsoftware?s=ds3");
    await expect(page.getByText("It tells 5 events in Dark Souls lore; tick it to see them.")).toBeVisible();
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.locator(".panel").getByRole("link", { name: "The Ringed City" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore\?s=ringed-city$/);
    await expect(page.getByRole("heading", { level: 2, name: "The Ringed City" })).toBeVisible();
    await expect(page.locator('.star[data-id="kiln-ds1"] .title')).toHaveText("Hidden event");
  });
});

test.describe("a map with two lore timelines (fixture)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/maps/second-lore.json", (route) => route.fulfill({ path: "tests/fixtures/second-lore.json" }));
    await page.route("**/maps/fromsoftware.json", async (route) => {
      const map = await (await route.fetch()).json();
      map.companion = ["dark-souls-lore", "second-lore"];
      await route.fulfill({ json: map });
    });
  });

  test("each lore page lists every lore timeline in its switch", async ({ page }) => {
    await page.goto("./#/second-lore");
    const sw = page.getByRole("group", { name: "Timeline" });
    await expect(sw.getByRole("link")).toHaveText(["Releases", "Dark Souls lore", "Second game lore", "All lore"]);
    await expect(sw.getByRole("link", { name: "Second game lore" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("link", { name: "Dark Souls lore" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore$/);
    await expect(sw.getByRole("link")).toHaveText(["Releases", "Dark Souls lore", "Second game lore", "All lore"]);
  });

  test("a game's card lists its events from every lore timeline", async ({ page }) => {
    await page.goto("./#/fromsoftware?s=ds3");
    await expect(
      page.getByText("It tells 6 events in Dark Souls lore and Second game lore; tick it to see them."),
    ).toBeVisible();
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await expect(page.locator(".panel").getByRole("link", { name: "A fixture event" })).toBeVisible();
    await expect(page.locator(".panel").getByRole("link", { name: "The Ringed City" })).toBeVisible();
  });
});

test.describe("the Elden Ring lore", () => {
  test("is reached from the FromSoftware map, with Nightreign's timeline as its own era", async ({ page }) => {
    await page.goto("./#/fromsoftware");
    await page.getByRole("group", { name: "Timeline" }).getByRole("link", { name: "Elden Ring lore" }).click();
    await expect(page).toHaveURL(/#\/elden-ring-lore$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Elden Ring");
    await expect(page.locator(".band h2")).toHaveText([
      "Before the Shattering",
      "The Shattering",
      "The Night",
      "The Lands Between",
      "The Land of Shadow",
    ]);
    await expect(page.locator(".band .years").nth(2)).toHaveText("Another timeline, after the Shattering (Nightreign)");
  });

  test("ticking Nightreign reveals only its events", async ({ page }) => {
    await page.goto("./#/fromsoftware?s=nightreign");
    await expect(page.getByText("It tells 5 events in Elden Ring lore; tick it to see them.")).toBeVisible();
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.locator(".panel").getByRole("link", { name: "Dawn" }).click();
    await expect(page).toHaveURL(/#\/elden-ring-lore\?s=dawn$/);
    await expect(page.getByRole("heading", { level: 2, name: "Dawn" })).toBeVisible();
    await expect(page.locator('.star[data-id="shattering"] .title')).toHaveText("Hidden event");
  });
});

test.describe("the Bloodborne lore", () => {
  test("is reached from the FromSoftware map, with The Old Hunters as its own era", async ({ page }) => {
    await page.goto("./#/fromsoftware");
    await page.getByRole("group", { name: "Timeline" }).getByRole("link", { name: "Bloodborne lore" }).click();
    await expect(page).toHaveURL(/#\/bloodborne-lore$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bloodborne");
    await expect(page.locator(".crumbs a")).toHaveText(["Vault /", "FromSoftware /"]);
    await expect(page.locator(".band h2")).toHaveText([
      "Before the Hunt",
      "The night of the Hunt",
      "The Hunter's Nightmare",
    ]);
    await expect(page.locator(".star")).toHaveCount(16);
    await expect(page.locator(".star.spoiler")).toHaveCount(16);
  });

  test("ticking Bloodborne reveals its events, The Old Hunters' too", async ({ page }) => {
    await page.goto("./#/fromsoftware?s=bloodborne");
    await expect(page.getByText("It tells 16 events in Bloodborne lore; tick it to see them.")).toBeVisible();
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.locator(".panel").getByRole("link", { name: "Lady Maria" }).click();
    await expect(page).toHaveURL(/#\/bloodborne-lore\?s=maria$/);
    await expect(page.getByRole("heading", { level: 2, name: "Lady Maria" })).toBeVisible();
    await expect(page.locator(".star.spoiler")).toHaveCount(0);
    // the other games' lore stays hidden
    await page.goto("./#/elden-ring-lore");
    await expect(page.locator('.star[data-id="marika"] .title')).toHaveText("Hidden event");
  });

  test("its lore sits beside the others on All lore, and meets neither", async ({ page }) => {
    await page.goto("./#/fromsoftware/lore");
    const bb = page.getByRole("region", { name: "Bloodborne lore" });
    await expect(bb.locator(".chip")).toHaveCount(16);
    await expect(bb).toContainText("16 events · 0 you can read");
    const meet = page.getByRole("region", { name: "Where the timelines meet" });
    await expect(meet).not.toContainText("Bloodborne");
  });
});

test.describe("all the lore, side by side (FromSoftware)", () => {
  const tick = (page, ids) =>
    page.evaluate((ids) => localStorage.setItem("vault:v1:fromsoftware:read", JSON.stringify(ids)), ids);

  test("All lore shows each game's lore in its own column, era by era", async ({ page }) => {
    await page.goto("./#/fromsoftware");
    await page.getByRole("group", { name: "Timeline" }).getByRole("link", { name: "All lore" }).click();
    await expect(page).toHaveURL(/#\/fromsoftware\/lore$/);
    await expect(page).toHaveTitle("FromSoftware · All lore · Vault");
    await expect(page.getByRole("link", { name: "All lore" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: "Releases", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".lore-column h2")).toHaveText([
      "Dark Souls lore →",
      "Elden Ring lore →",
      "Bloodborne lore →",
    ]);
    const ds = page.getByRole("region", { name: "Dark Souls lore" });
    await expect(ds.locator(".lore-era h3").first()).toHaveText("Before the fire · The Age of Ancients");
    await expect(ds.locator(".chip")).toHaveCount(20);
    await expect(page.getByRole("searchbox")).toBeHidden();
  });

  test("events stay hidden and grey until their game is ticked", async ({ page }) => {
    await page.goto("./#/fromsoftware/lore");
    const ds = page.getByRole("region", { name: "Dark Souls lore" });
    await expect(ds.locator(".chip", { hasText: "Hidden event" })).toHaveCount(20);
    await expect(ds.locator(".chip").first()).toHaveAttribute("style", /--c: #888888/);
    await expect(ds).toContainText("20 events · 0 you can read");
    await tick(page, ["ds1"]);
    await page.reload();
    await expect(ds).toContainText("20 events · 10 you can read");
    await ds.getByRole("link", { name: "The Abyss in Oolacile" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore\?s=oolacile$/);
  });

  test("the links between games say why only once both events can be read", async ({ page }) => {
    await page.goto("./#/fromsoftware/lore");
    const meet = page.getByRole("region", { name: "Where the timelines meet" });
    await expect(meet.locator("li")).toHaveCount(2);
    await expect(meet).not.toContainText("Artorias");
    await expect(meet.locator(".chip").first()).toHaveText("Elden Ring: Hidden event");
    // one side ticked is not enough
    await tick(page, ["nightreign"]);
    await page.reload();
    await expect(meet).not.toContainText("Artorias");
    await tick(page, ["nightreign", "ds1"]);
    await page.reload();
    const first = meet.locator("li").first();
    await expect(first.locator(".chip")).toHaveText(["Elden Ring: The Dreglord", "Dark Souls: The Abyss in Oolacile"]);
    await expect(first).toContainText("Knight Artorias");
    // the Ringed City is told in Dark Souls III, still unticked
    await expect(meet.locator("li").nth(1)).not.toContainText("Demon Prince");
    await page.getByRole("button", { name: "Show spoilers" }).click();
    await expect(meet.locator("li").nth(1)).toContainText("Demon Prince");
  });

  test("an event's card shows where it meets another game, from either side", async ({ page }) => {
    await page.goto("./");
    await tick(page, ["nightreign", "ds1"]);
    await page.goto("./#/elden-ring-lore?s=straghess");
    const panel = page.locator(".panel");
    await expect(panel.getByRole("heading", { level: 3, name: "In another game" })).toBeVisible();
    await expect(panel.getByRole("link", { name: "Dark Souls: The Abyss in Oolacile" })).toBeVisible();
    await expect(panel).toContainText("Knight Artorias");
    // Dark Souls III isn't ticked: the other link names nothing
    await expect(panel.getByRole("link", { name: "Dark Souls: Hidden event" })).toHaveAttribute(
      "style",
      /--c: #888888/,
    );
    await expect(panel).not.toContainText("Demon Prince");
    // and back the other way, though Dark Souls' data says nothing of it
    await panel.getByRole("link", { name: "Dark Souls: The Abyss in Oolacile" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore\?s=oolacile$/);
    await expect(page.locator(".panel").getByRole("link", { name: "Elden Ring: The Dreglord" })).toBeVisible();
  });

  test("a game's card groups its story under its lore, with a way in", async ({ page }) => {
    await page.goto("./");
    await tick(page, ["ds1"]);
    await page.goto("./#/fromsoftware?s=ds1");
    const story = page.locator(".panel .story");
    await expect(page.locator(".panel").getByRole("heading", { level: 3, name: "Its story" })).toBeVisible();
    await expect(story.locator(".chip").first()).toHaveText("The Age of Ancients");
    await story.getByRole("link", { name: "Open Dark Souls lore →" }).click();
    await expect(page).toHaveURL(/#\/dark-souls-lore$/);
  });

  test("switching timelines starts at the top and keeps focus on the switch", async ({ page }) => {
    // a short window, so the All lore page scrolls on desktop too
    await page.setViewportSize({ width: page.viewportSize().width, height: 360 });
    await page.goto("./#/fromsoftware/lore");
    await expect(page.locator(".crossings li")).toHaveCount(2);
    await expect
      .poll(() => page.evaluate(() => (window.scrollTo(0, document.body.scrollHeight), window.scrollY)))
      .toBeGreaterThan(100);
    const releases = page.getByRole("group", { name: "Timeline" }).getByRole("link", { name: "Releases" });
    await releases.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/fromsoftware$/);
    // wait for the releases to be drawn: the old switch had a Releases link too
    await expect(page.locator(".star").first()).toBeVisible();
    await expect(page.locator(".lore-column")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Timeline" }).getByRole("link", { name: "Releases" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("a map with one lore timeline has no All lore page", async ({ page }) => {
    await page.goto("./#/warhammer-40k");
    await expect(page.getByRole("group", { name: "Timeline" }).getByRole("link")).toHaveText(["Releases", "Lore"]);
    await page.goto("./#/warhammer-40k/lore");
    await expect(page).toHaveTitle("Warhammer 40,000 · Vault");
    await expect(page.locator(".star").first()).toBeVisible();
    await expect(page.locator(".lore-column")).toHaveCount(0);
  });
});

test.describe("lore events: lines, and no scores", () => {
  test("a lore event's card has no score or note, and shows what it leads to", async ({ page }) => {
    await page.goto("./#/fromsoftware?s=elden-ring");
    await page.getByRole("button", { name: /I have played or read this/ }).click();
    await page.goto("./#/elden-ring-lore?s=shattering");
    const panel = page.locator(".panel");
    await expect(panel.getByRole("heading", { level: 2, name: "The Shattering" })).toBeVisible();
    await expect(panel.getByText("Your score")).toHaveCount(0);
    await expect(panel.getByRole("textbox", { name: "Your note" })).toHaveCount(0);
    await expect(panel.getByRole("link", { name: "The Tarnished are called back" })).toBeVisible();
    // Nightreign isn't ticked: the event it leads to is hidden, and grey
    const hidden = panel.locator(".chip", { hasText: "Hidden event" });
    await expect(hidden).toHaveAttribute("style", /--c: #888888/);
    await expect(page.locator(".links path").first()).toBeAttached();
  });

  test("a score stored for a lore event (from before, or a backup) shows no badge", async ({ page }) => {
    await page.goto("./");
    await page.evaluate(() =>
      localStorage.setItem("vault:v1:elden-ring-lore:ratings", JSON.stringify({ marika: { score: 4 } })),
    );
    await page.goto("./#/elden-ring-lore");
    await expect(page.locator('.star[data-id="marika"]')).toBeVisible();
    await expect(page.locator(".star .score")).toHaveCount(0);
    await expect(page.locator('.star[data-id="marika"]')).not.toHaveAttribute("aria-label", /score/);
  });

  test("lines touching a hidden event are grey", async ({ page }) => {
    await page.goto("./#/elden-ring-lore");
    await expect(page.locator(".star.spoiler").first()).toBeVisible();
    const colours = await page
      .locator(".links path")
      .evaluateAll((ps) => [...new Set(ps.map((p) => p.style.getPropertyValue("--c")))]);
    expect(colours.length).toBeGreaterThan(0);
    expect(colours).toEqual(["#888888"]);
  });

  test("the lore map's guide speaks of events and ticks only", async ({ page }) => {
    await page.goto("./#/elden-ring-lore");
    await expect(page.locator(".panel")).toContainText("A ✦ marks an event whose place");
    await expect(page.locator(".panel")).toContainText("Your ticks are kept in this browser only.");
  });

  test("release maps keep their scores", async ({ page }) => {
    await page.goto("./#/fromsoftware?s=elden-ring");
    await expect(page.locator(".panel").getByText("Your score")).toBeVisible();
  });
});
