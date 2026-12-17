import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRoute,
  routeToHash,
  bandForYear,
  groupByBand,
  matchesQuery,
  validateMap,
  themeToStyle,
  safeColor,
} from "../../site/js/lib.js";

test("routes round-trip", () => {
  for (const r of [
    { mapId: "languages", trail: null, star: null },
    { mapId: "languages", trail: "start-here", star: null },
    { mapId: "languages", trail: "c-family", star: "rust" },
  ]) {
    assert.deepEqual(parseRoute(routeToHash(r)), r);
  }
  assert.deepEqual(parseRoute(""), { mapId: null, trail: null, star: null });
  assert.equal(routeToHash({ mapId: null }), "#/");
  assert.equal(parseRoute("#main"), null, "in-page anchors are not routes");
});

test("safeColor only lets #rrggbb through", () => {
  assert.equal(safeColor("#a1B2c3"), "#a1B2c3");
  for (const bad of ["red", "#fff", "#112233;background:url(x)", ["#112233"], null, undefined]) {
    assert.equal(safeColor(bad), "#888888");
  }
});

test("a null or non-object theme falls back to defaults and is reported", () => {
  assert.deepEqual(themeToStyle(null), { vars: {}, display: "serif", texture: "none" });
  assert.deepEqual(themeToStyle("x").vars, {});
  const base = {
    id: "x",
    title: "X",
    branches: [{ id: "a", name: "A", color: "#112233" }],
    bands: [{ id: "b", name: "B", from: 1, to: null }],
    items: [{ id: "i", title: "I", year: 1, branch: "a" }],
  };
  assert.deepEqual(validateMap({ ...base, theme: null }), []);
  assert.match(validateMap({ ...base, theme: [] }).join(), /theme must be an object/);
  assert.match(validateMap({ ...base, theme: { toString: "#000000" } }).join(), /unknown theme key "toString"/);
});

test("bands: open-ended last band and gaps", () => {
  const bands = [
    { from: 1950, to: 1969 },
    { from: 1970, to: null },
  ];
  assert.equal(bandForYear(bands, 1969), bands[0]);
  assert.equal(bandForYear(bands, 2030), bands[1]);
  assert.equal(bandForYear(bands, 1900), null);
});

test("groupByBand sorts by year then title", () => {
  const map = {
    bands: [{ from: 1, to: null }],
    items: [
      { id: "b", title: "B", year: 2 },
      { id: "a", title: "A", year: 2 },
      { id: "c", title: "C", year: 1 },
    ],
  };
  assert.deepEqual(
    groupByBand(map)[0].items.map((i) => i.id),
    ["c", "a", "b"],
  );
});

test("search ignores case and accents", () => {
  assert.ok(matchesQuery({ title: "Elixir", creator: "José Valim" }, "jose"));
  assert.ok(!matchesQuery({ title: "Elixir", creator: "José Valim" }, "rust"));
  assert.ok(matchesQuery({ title: "x" }, "  "));
});

test("theme drops anything that is not a known, well-formed value", () => {
  const t = themeToStyle({
    accent: "#ff0000",
    bg: "red; background:url(https://evil)",
    display: "comic",
    texture: "grid",
    evil: "#000000",
  });
  assert.deepEqual(t.vars, { "--accent": "#ff0000" });
  assert.equal(t.display, "serif");
  assert.equal(t.texture, "grid");
});

test("validateMap reports broken references", () => {
  const problems = validateMap({
    id: "x",
    title: "X",
    theme: { accent: "nope" },
    branches: [{ id: "a", name: "A", color: "#112233" }],
    bands: [
      { id: "era", name: "one", from: 1, to: 5 },
      { id: "era", name: "two", from: 7, to: null },
    ],
    items: [{ id: "i", title: "I", year: 3, branch: "zzz", influences: ["ghost"] }],
    trails: [{ id: "t", items: ["ghost"] }],
  });
  const text = problems.join("\n");
  assert.match(text, /theme.accent/);
  assert.match(text, /must end the year before/);
  assert.match(text, /duplicate band id "era"/);
  assert.match(text, /unknown branch "zzz"/);
  assert.match(text, /influenced by unknown item "ghost"/);
  assert.match(text, /trail "t" has unknown item "ghost"/);
});
