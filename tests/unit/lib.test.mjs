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
  cleanRatings,
  withRating,
  makeBackup,
  readBackup,
  mergeProgress,
  MAX_NOTE,
  isLore,
  itemWhen,
  bandSpan,
  isSpoiler,
  crossLinks,
  crossesFor,
} from "../../site/js/lib.js";

test("routes round-trip", () => {
  for (const r of [
    { mapId: "languages", trail: null, star: null, kind: null, view: null },
    { mapId: "languages", trail: "start-here", star: null, kind: null, view: null },
    { mapId: "languages", trail: "c-family", star: "rust", kind: null, view: null },
    { mapId: "w40k", trail: "start", star: "x", kind: "book", view: null },
    { mapId: "fromsoftware", trail: null, star: null, kind: null, view: "lore" },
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
  assert.equal(routeToHash({ mapId: "fromsoftware", view: "lore" }), "#/fromsoftware/lore");
  assert.equal(parseRoute("#/fromsoftware/other").view, null, "only /lore is a view");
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

test("cleanRatings keeps valid scores and notes only", () => {
  assert.deepEqual(
    cleanRatings({
      a: { score: 4 },
      b: { note: "great" },
      c: { score: 5, note: "both" },
      d: { score: 0 },
      e: { score: 6 },
      f: { score: 2.5 },
      g: { score: "3" },
      h: { note: "   " },
      "Bad Id": { score: 3 },
      i: null,
    }),
    { a: { score: 4 }, b: { note: "great" }, c: { score: 5, note: "both" } },
  );
  assert.deepEqual(cleanRatings(JSON.parse('{"__proto__": {"score": 3}}')), {});
  assert.deepEqual(cleanRatings(null), {});
  assert.deepEqual(cleanRatings([{ score: 3 }]), {});
  assert.equal(cleanRatings({ a: { note: "x".repeat(MAX_NOTE + 50) } }).a.note.length, MAX_NOTE);
  // an emoji across the limit is dropped whole, not cut in half
  const cutNote = cleanRatings({ a: { note: "x".repeat(MAX_NOTE - 1) + "😀" } }).a.note;
  assert.equal(cutNote, "x".repeat(MAX_NOTE - 1));
  assert.ok(cutNote.isWellFormed());
});

test("withRating sets, changes and clears one title", () => {
  let r = withRating({}, "a", { score: 3 });
  assert.deepEqual(r, { a: { score: 3 } });
  r = withRating(r, "a", { note: "fun" });
  assert.deepEqual(r, { a: { score: 3, note: "fun" } });
  r = withRating(r, "a", { score: null });
  assert.deepEqual(r, { a: { note: "fun" } });
  const before = r;
  r = withRating(r, "a", { note: "" });
  assert.deepEqual(r, {});
  assert.deepEqual(before, { a: { note: "fun" } }, "the input is not changed");
});

test("readBackup reads a backup and rejects anything else", () => {
  const file = JSON.stringify(
    makeBackup(
      {
        languages: { read: ["c", "c", "Bad"], ratings: { c: { score: 5 }, x: { score: 9 } } },
        "Bad Map": { read: ["c"] },
        empty: { read: [], ratings: {} },
      },
      "2026-12-28",
    ),
  );
  assert.deepEqual(readBackup(file), { languages: { read: ["c"], ratings: { c: { score: 5 } } } });
  assert.throws(() => readBackup("not json"), /valid JSON/);
  assert.throws(() => readBackup('{"maps":{}}'), /Vault backup/);
  assert.throws(() => readBackup('{"vault":1,"maps":[]}'), /Vault backup/);
});

test("mergeProgress adds ticks and lets the file's ratings win", () => {
  assert.deepEqual(
    mergeProgress(
      { read: ["a", "b"], ratings: { a: { score: 2 }, b: { score: 4 } } },
      { read: ["b", "c"], ratings: { a: { score: 5 } } },
    ),
    { read: ["a", "b", "c"], ratings: { a: { score: 5 }, b: { score: 4 } } },
  );
  assert.deepEqual(mergeProgress({}, { read: ["a"], ratings: {} }), { read: ["a"], ratings: {} });
  // per field: a note you have is kept when the file only has a score for that title
  assert.deepEqual(
    mergeProgress({ ratings: { a: { score: 2, note: "mine" } } }, { ratings: { a: { score: 5 } } }).ratings,
    { a: { score: 5, note: "mine" } },
  );
});

const loreMap = () => ({
  id: "lore-test",
  title: "Lore",
  axis: "lore",
  companion: "languages",
  branches: [{ id: "x", name: "X", color: "#112233" }],
  bands: [
    { id: "old", name: "Old days", when: "M30" },
    { id: "new", name: "New days" },
  ],
  items: [
    { id: "b", title: "Second", band: "old", order: 2, branch: "x", when: "M30.5" },
    { id: "a", title: "First", band: "old", order: 1, branch: "x", toldIn: [{ map: "languages", id: "c" }] },
    { id: "c", title: "Later", band: "new", order: 1, branch: "x" },
  ],
});

test("a lore map is valid, and groups by era and order", () => {
  const map = loreMap();
  assert.deepEqual(validateMap(map), []);
  assert.ok(isLore(map));
  assert.deepEqual(
    groupByBand(map).map((g) => [g.band.id, g.items.map((i) => i.id)]),
    [
      ["old", ["a", "b"]],
      ["new", ["c"]],
    ],
  );
});

test("lore validation catches years, missing eras and bad told-in links", () => {
  const map = loreMap();
  map.axis = "lore";
  map.bands[1].from = 1990;
  map.items[0].year = 2000;
  delete map.items[1].order;
  map.items[2].band = "nope";
  map.items.push({ id: "d", title: "D", band: "old", order: 3, branch: "x", toldIn: [{ map: "Bad Map" }] });
  map.companion = "Not A Slug";
  const text = validateMap(map).join("\n");
  assert.match(text, /lore era "new" uses its order in the list, not from\/to/);
  assert.match(text, /lore item "b" uses band and order, not year or date/);
  assert.match(text, /lore item "a" needs a number "order"/);
  assert.match(text, /lore item "c" needs a known era/);
  assert.match(text, /item "d" toldIn entries need a map id and an item id/);
  assert.match(text, /map.companion must be another map's id/);
  assert.match(validateMap({ ...loreMap(), axis: "sideways" }).join("\n"), /map.axis must be/);
});

test("a release map can't place items by band", () => {
  const text = validateMap({
    id: "r",
    title: "R",
    branches: [{ id: "x", name: "X", color: "#112233" }],
    bands: [{ id: "all", name: "All", from: 2000 }],
    items: [{ id: "a", title: "A", year: 2001, branch: "x", band: "all" }],
  }).join("\n");
  assert.match(text, /only lore maps place items by band/);
});

test("when labels and era spans", () => {
  assert.equal(itemWhen({ when: "M31" }), "M31");
  assert.equal(itemWhen({ year: 2006 }), 2006);
  assert.equal(itemWhen({}), null);
  assert.equal(bandSpan({ from: 1987, to: 1997 }), "1987–1997");
  assert.equal(bandSpan({ from: 2017 }), "2017–now");
  assert.equal(bandSpan({ when: "M30–M31" }), "M30–M31");
  assert.equal(bandSpan({}), null);
});

test("an event is a spoiler until you tick a title that tells it", () => {
  const ev = {
    toldIn: [
      { map: "w", id: "a" },
      { map: "w", id: "b" },
    ],
  };
  assert.equal(isSpoiler(ev, new Map()), true);
  assert.equal(isSpoiler(ev, new Map([["w", new Set(["x"])]])), true);
  assert.equal(isSpoiler(ev, new Map([["w", new Set(["b"])]])), false);
  assert.equal(isSpoiler({}, new Map()), false, "an event with no sources is never hidden");
});

test("validateIndex: a hidden map doesn't keep a group alive, and hidden must be a boolean", () => {
  const text = validateIndex({
    groups: [{ id: "wh", title: "WH" }],
    maps: [
      { id: "lore", group: "wh", hidden: true },
      { id: "b", hidden: "yes" },
    ],
  }).join("\n");
  assert.match(text, /group "wh" has no maps/);
  assert.match(text, /map "b" hidden must be true or false/);
});

test("validateMap: a release map may list several companions, a lore map only one", () => {
  const base = {
    id: "m",
    title: "M",
    branches: [{ id: "b", name: "B", color: "#123456" }],
    bands: [{ id: "e", name: "E", from: 1 }],
    items: [{ id: "i", title: "I", year: 1, branch: "b" }],
  };
  assert.deepEqual(validateMap({ ...base, companion: ["lore-a", "lore-b"] }), []);
  assert.match(validateMap({ ...base, companion: [] }).join("\n"), /companion must be/);
  assert.match(validateMap({ ...base, companion: ["Bad Id"] }).join("\n"), /companion must be/);
  const lore = {
    ...base,
    axis: "lore",
    bands: [{ id: "e", name: "E" }],
    items: [{ id: "i", title: "I", band: "e", order: 1, branch: "b" }],
  };
  assert.deepEqual(validateMap({ ...lore, companion: "rel" }), []);
  assert.match(validateMap({ ...lore, companion: ["rel", "other"] }).join("\n"), /companion must be/);
});

test("validateMap: crosses link a lore event to another map's event, with a reason", () => {
  const lore = {
    id: "a-lore",
    title: "A",
    axis: "lore",
    branches: [{ id: "b", name: "B", color: "#123456" }],
    bands: [{ id: "e", name: "E" }],
    items: [{ id: "i", title: "I", band: "e", order: 1, branch: "b" }],
  };
  const withCrosses = (crosses) => ({ ...lore, items: [{ ...lore.items[0], crosses }] });
  assert.deepEqual(validateMap(withCrosses([{ map: "b-lore", id: "x", why: "Someone comes back." }])), []);
  assert.match(validateMap(withCrosses([{ map: "b-lore", id: "x" }])).join("\n"), /need a "why"/);
  assert.match(validateMap(withCrosses([{ map: "b-lore", id: "x", why: "  " }])).join("\n"), /need a "why"/);
  assert.match(validateMap(withCrosses([{ map: "a-lore", id: "i", why: "w" }])).join("\n"), /another map's id/);
  assert.match(validateMap(withCrosses([{ map: "Bad", id: "x", why: "w" }])).join("\n"), /another map's id/);
  assert.match(validateMap(withCrosses({ map: "b-lore", id: "x", why: "w" })).join("\n"), /crosses must be a list/);
  const release = {
    id: "r",
    title: "R",
    branches: lore.branches,
    bands: [{ id: "e", name: "E", from: 1 }],
    items: [{ id: "i", title: "I", year: 1, branch: "b", crosses: [{ map: "b-lore", id: "x", why: "w" }] }],
  };
  assert.match(validateMap(release).join("\n"), /only lore events link across games/);
});

test("crossLinks gathers each link once, from either side; crossesFor gives the other end", () => {
  const a = { id: "a", items: [{ id: "x", crosses: [{ map: "b", id: "y", why: "same" }] }, { id: "z" }] };
  // the same link written on both sides counts once
  const b = { id: "b", items: [{ id: "y", crosses: [{ map: "a", id: "x", why: "same" }] }] };
  const links = crossLinks([a, b]);
  assert.deepEqual(links, [{ a: { map: "a", id: "x" }, b: { map: "b", id: "y" }, why: "same" }]);
  assert.deepEqual(crossesFor(links, "b", "y"), [{ other: { map: "a", id: "x" }, why: "same" }]);
  assert.deepEqual(crossesFor(links, "a", "x"), [{ other: { map: "b", id: "y" }, why: "same" }]);
  assert.deepEqual(crossesFor(links, "a", "z"), []);
  assert.deepEqual(crossLinks([{ id: "c", items: [{ id: "q" }] }]), []);
});
