import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  parseRoute,
  routeToHash,
  bandForYear,
  groupByBand,
  matchesQuery,
  validateMap,
  themeToStyle,
  safeColor,
  viewForKind,
  validateIndex,
} from "../../site/js/lib.js";

test("routes round-trip", () => {
  for (const r of [
    { mapId: "languages", trail: null, star: null, kind: null },
    { mapId: "languages", trail: "start-here", star: null, kind: null },
    { mapId: "languages", trail: "c-family", star: "rust", kind: null },
    { mapId: "w40k", trail: "start", star: "x", kind: "book" },
  ]) {
    assert.deepEqual(parseRoute(routeToHash(r)), r);
  }
  assert.deepEqual(parseRoute(""), { mapId: null, trail: null, star: null, kind: null, group: null });
  assert.deepEqual(parseRoute("#/?g=warhammer"), {
    mapId: null,
    trail: null,
    star: null,
    kind: null,
    group: "warhammer",
  });
  assert.equal(routeToHash({ mapId: null, group: "warhammer" }), "#/?g=warhammer");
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

const kindsMap = JSON.parse(await readFile(new URL("../fixtures/kinds-test.json", import.meta.url), "utf8"));

test("the kinds test map is valid", () => {
  assert.deepEqual(validateMap(kindsMap), []);
});

test("viewForKind keeps one kind's items and trims trails to them", () => {
  const { kind, map } = viewForKind(kindsMap, "book");
  assert.equal(kind.id, "book");
  assert.deepEqual(
    map.items.map((i) => i.id),
    ["b1", "b2", "b3"],
  );
  assert.deepEqual(map.trails.find((t) => t.id === "mixed").items, ["b1", "b2"]);
  assert.equal(viewForKind(kindsMap, null).map, kindsMap, "no kind: the map itself");
  assert.equal(viewForKind(kindsMap, "nope").kind, null, "unknown kind: no filter");
  assert.equal(kindsMap.items.length, 5, "the original map is not changed");
});

test("validateMap checks kinds", () => {
  const bad = structuredClone(kindsMap);
  bad.items[0].kind = "film";
  delete bad.items[1].kind;
  bad.kinds[0].shape = "star";
  bad.kinds.push({ id: "book", name: "Again" });
  const text = validateMap(bad).join("\n");
  assert.match(text, /item "g1" needs a kind/);
  assert.match(text, /item "g2" needs a kind/);
  assert.match(text, /kind "game" shape must be one of/);
  assert.match(text, /duplicate kind id "book"/);

  const nameless = structuredClone(kindsMap);
  delete nameless.kinds[1].name;
  assert.match(validateMap(nameless).join(), /kind "book" needs a name/);

  const oneKind = structuredClone(kindsMap);
  oneKind.kinds = [oneKind.kinds[0]];
  for (const item of oneKind.items) item.kind = "game";
  assert.match(validateMap(oneKind).join(), /needs at least two/);

  const noKinds = structuredClone(kindsMap);
  delete noKinds.kinds;
  assert.match(validateMap(noKinds).join(), /has a kind but the map lists no kinds/);
});

test("within a band: year, then exact date, then kind order, then title", () => {
  const map = {
    kinds: [{ id: "box" }, { id: "campaign" }, { id: "investigator" }],
    bands: [{ from: 2017, to: null }],
    items: [
      { id: "late-inv", title: "A late investigator", year: 2017, date: "2017-09-14", kind: "investigator" },
      { id: "late-box", title: "Z late box", year: 2017, date: "2017-09-14", kind: "box" },
      { id: "early-inv", title: "B early investigator", year: 2017, date: "2017-01-12", kind: "investigator" },
      { id: "early-camp", title: "Y early campaign", year: 2017, date: "2017-01-12", kind: "campaign" },
      { id: "early-box", title: "X early box", year: 2017, date: "2017-01-12", kind: "box" },
    ],
  };
  assert.deepEqual(
    groupByBand(map)[0].items.map((i) => i.id),
    ["early-box", "early-camp", "early-inv", "late-box", "late-inv"],
  );
});

test("validateMap checks dates and relation labels", () => {
  const map = structuredClone(kindsMap);
  map.items[0].date = "1986-01-01"; // g1 is 1985
  map.items[1].date = "2005/03";
  map.relations = { from: "Comes in", to: "", sideways: "x" };
  const text = validateMap(map).join("\n");
  assert.match(text, /item "g1" date must be/);
  assert.match(text, /item "g2" date must be/);
  assert.match(text, /relations.to must be a non-empty string/);
  assert.match(text, /unknown relations key "sideways"/);
  map.items[0].date = "1985-11";
  map.items[1].date = "2005";
  map.relations = { from: "Comes in", to: "Contains" };
  assert.deepEqual(validateMap(map), []);
});

test("validateIndex checks groups", () => {
  assert.deepEqual(
    validateIndex({ groups: [{ id: "wh", title: "WH" }], maps: [{ id: "a", group: "wh" }, { id: "b" }] }),
    [],
  );
  const text = validateIndex({
    groups: [
      { id: "wh", title: "WH" },
      { id: "empty", title: "Empty" },
      { id: "wh", title: "Again" },
    ],
    maps: [{ id: "a", group: "nope" }, { id: "a" }],
  }).join("\n");
  assert.match(text, /duplicate group id "wh"/);
  assert.match(text, /map "a" is in unknown group "nope"/);
  assert.match(text, /duplicate map id "a"/);
  assert.match(text, /group "empty" has no maps/);
});
