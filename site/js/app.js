// Vault page: renders the map list and one map from JSON data files.
// All data is written with textContent, never as HTML.
import {
  parseRoute,
  routeToHash,
  groupByBand,
  countRead,
  matchesQuery,
  validateMap,
  themeToStyle,
  safeColor,
  viewForKind,
  cleanRatings,
  withRating,
  makeBackup,
  readBackup,
  mergeProgress,
  MAX_NOTE,
  isLore,
  companionIds,
  itemWhen,
  bandSpan,
  isSpoiler,
  crossLinks,
  crossesFor,
} from "./lib.js";

const hexOrNull = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : null);

const main = document.getElementById("main");
const search = document.getElementById("search");
const cache = new Map();
let current = null; // { map, group, readSet, ratings, hiddenBranches, query, route }
let redrawLinks = () => {};

/* ---------- tiny DOM helper ---------- */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k.startsWith("--")) el.style.setProperty(k, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/* ---------- data ---------- */
async function load(path) {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(path).then((r) => {
        if (!r.ok) throw new Error(`${path}: ${r.status}`);
        return r.json();
      }),
    );
  }
  return cache.get(path);
}

const storeKey = (mapId) => `vault:v1:${mapId}:read`;
function loadRead(mapId) {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey(mapId)) || "[]");
    return new Set(Array.isArray(list) ? list.filter((x) => typeof x === "string" && /^[a-z0-9-]+$/.test(x)) : []);
  } catch {
    return new Set();
  }
}
/** Returns false when the browser refused to store it (storage full or blocked). */
function saveRead(mapId, set) {
  try {
    if (set.size) localStorage.setItem(storeKey(mapId), JSON.stringify([...set]));
    else localStorage.removeItem(storeKey(mapId));
    return true;
  } catch {
    return false;
  }
}

// Personal scores and notes, per map: { [itemId]: { score?, note? } }.
const ratingsKey = (mapId) => `vault:v1:${mapId}:ratings`;
function loadRatings(mapId) {
  try {
    return cleanRatings(JSON.parse(localStorage.getItem(ratingsKey(mapId)) || "{}"));
  } catch {
    return {};
  }
}
/** Returns false when the browser refused to store it (storage full or blocked). */
function saveRatings(mapId, ratings) {
  try {
    if (Object.keys(ratings).length) localStorage.setItem(ratingsKey(mapId), JSON.stringify(ratings));
    else localStorage.removeItem(ratingsKey(mapId));
    return true;
  } catch {
    return false;
  }
}

// Set when the last tick or score couldn't be stored; the card shows NOT_SAVED until a save works again.
let lastSaveFailed = false;
const NOT_SAVED = "Not saved: this browser's storage is full or blocked. Save a backup file and free some space.";

/** Every map's saved ticks and ratings in this browser, for a backup file. */
function allProgress() {
  const maps = {};
  for (let i = 0; i < localStorage.length; i++) {
    const m = /^vault:v1:([a-z0-9-]+):(read|ratings)$/.exec(localStorage.key(i) || "");
    if (m) maps[m[1]] = { read: [...loadRead(m[1])], ratings: loadRatings(m[1]) };
  }
  for (const [id, p] of Object.entries(maps)) if (!p.read.length && !Object.keys(p.ratings).length) delete maps[id];
  return maps;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function exportProgress(status) {
  const day = new Date().toISOString().slice(0, 10);
  const maps = allProgress();
  if (!Object.keys(maps).length) {
    status.textContent = "Nothing to save yet: tick or score a title on any map first.";
    return;
  }
  const blob = new Blob([JSON.stringify(makeBackup(maps, day), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: `vault-backup-${day}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = `Saved ${plural(Object.keys(maps).length, "map", "maps")} to vault-backup-${day}.json.`;
}

async function importProgress(file, status, knownMapIds) {
  if (!file) return;
  if (file.size > 1_000_000) {
    status.textContent = "That file is too big to be a Vault backup.";
    return;
  }
  let incoming;
  try {
    incoming = readBackup(await file.text());
  } catch (err) {
    status.textContent = err.message;
    return;
  }
  // Only maps the Vault has: a file can't fill storage with made-up ones.
  for (const mapId of Object.keys(incoming)) if (!knownMapIds.has(mapId)) delete incoming[mapId];
  let ticks = 0;
  let scores = 0;
  // All or nothing: if the browser refuses any write, put every key back as it was.
  const keys = Object.keys(incoming).flatMap((id) => [storeKey(id), ratingsKey(id)]);
  const before = new Map(keys.map((k) => [k, localStorage.getItem(k)]));
  let ok = true;
  for (const [mapId, p] of Object.entries(incoming)) {
    const merged = mergeProgress({ read: [...loadRead(mapId)], ratings: loadRatings(mapId) }, p);
    ok = saveRead(mapId, new Set(merged.read)) && saveRatings(mapId, merged.ratings);
    if (!ok) break;
    ticks += p.read.length;
    scores += Object.keys(p.ratings).length;
  }
  if (!ok) {
    for (const [k, v] of before) {
      try {
        if (v == null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      } catch {
        /* putting back an old value only shrinks or keeps the size */
      }
    }
    status.textContent = "Couldn't load the file: this browser's storage is full or blocked. Nothing was changed.";
    return;
  }
  const n = Object.keys(incoming).length;
  status.textContent = n
    ? `Read ${plural(ticks, "tick", "ticks")} and ${plural(scores, "rating", "ratings")} for ${plural(n, "map", "maps")} from the file, and added them to what was here.`
    : "That backup has no ticks or ratings for maps in this Vault.";
}

// Lore maps hide events told in titles you haven't ticked, unless you choose to see spoilers (one setting for all).
const SPOILER_KEY = "vault:v1:spoilers";
function spoilersShown() {
  try {
    return localStorage.getItem(SPOILER_KEY) === "show";
  } catch {
    return false;
  }
}
function setSpoilersShown(on) {
  try {
    if (on) localStorage.setItem(SPOILER_KEY, "show");
    else localStorage.removeItem(SPOILER_KEY);
  } catch {
    /* blocked storage: the choice lasts until the page reloads */
  }
}

/* ---------- theme ---------- */
function applyTheme(theme) {
  const root = document.documentElement;
  for (const prop of [...root.style]) if (prop.startsWith("--")) root.style.removeProperty(prop);
  const { vars, display, texture } = themeToStyle(theme);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.display = display;
  root.dataset.texture = texture;
}

/* ---------- routing ---------- */
function go(patch) {
  const next = { ...current.route, ...patch };
  const hash = routeToHash(next);
  if (hash !== location.hash) history.pushState(null, "", hash);
  render();
}

let renderGen = 0;
async function render() {
  const route = parseRoute(location.hash);
  if (!route) return; // not a route (e.g. an in-page anchor): keep the current view
  const gen = ++renderGen;
  const isCurrent = () => gen === renderGen;
  try {
    if (!route.mapId) await renderIndex(isCurrent, route.group);
    else await renderMap(route, isCurrent);
  } catch (err) {
    if (!isCurrent()) return;
    console.error(err);
    current = null;
    search.hidden = true;
    applyTheme({});
    main.replaceChildren(
      h(
        "div",
        { class: "wrap empty" },
        h("p", { text: "This map could not be loaded." }),
        h("a", { href: "#/", text: "← All maps" }),
      ),
    );
  }
}

/* ---------- index ---------- */
/** Save or load every map's ticks and ratings as a file, so they survive a cleared browser. */
function backupSection(knownMapIds) {
  const status = h("p", { class: "small backup-status", role: "status" });
  const file = h("input", {
    type: "file",
    accept: ".json,application/json",
    hidden: true,
    "aria-label": "Backup file to load",
    onchange: async (e) => {
      await importProgress(e.target.files[0], status, knownMapIds);
      e.target.value = "";
    },
  });
  return h(
    "section",
    { class: "about backup" },
    h("h2", { text: "Your ticks and ratings" }),
    h("p", {
      text: "They are kept in this browser only. Save them to a file to keep them safe, or to move them to another browser. Loading a file adds to what is here.",
    }),
    h(
      "div",
      { class: "backup-actions" },
      h("button", { class: "pill", type: "button", onclick: () => exportProgress(status) }, "Save to a file"),
      h("button", { class: "pill", type: "button", onclick: () => file.click() }, "Load from a file"),
      file,
    ),
    status,
  );
}

const mapCard = (m) =>
  h(
    "a",
    { class: "card", href: routeToHash({ mapId: m.id }), "--accent": hexOrNull(m.accent) },
    h("span", { class: "label", text: m.kicker || "Map" }),
    h("h2", { text: m.title }),
    h("p", { text: m.subtitle || "" }),
  );

async function renderIndex(isCurrent, groupId) {
  const full = await load("maps/index.json");
  // Maps marked "hidden" (a universe's lore timeline) are reached through their map's switch, not a card.
  const index = { ...full, maps: full.maps.filter((m) => !m.hidden) };
  if (!isCurrent()) return; // a newer navigation started while this one loaded
  current = null;
  search.hidden = true;
  applyTheme({});
  const groups = index.groups || [];
  const group = groups.find((g) => g.id === groupId) || null;

  if (group) {
    // One group's page: its maps, with a way back to everything.
    document.title = `${group.title} · Vault`;
    main.replaceChildren(
      h(
        "div",
        { class: "wrap" },
        h(
          "section",
          { class: "index-hero" },
          h("a", { class: "label", href: "#/", text: "The Vault /" }),
          h("h1", { text: group.title }),
          h("p", { text: group.subtitle || "" }),
        ),
        h("div", { class: "cards" }, index.maps.filter((m) => m.group === group.id).map(mapCard)),
        h("p", { class: "about" }, h("a", { href: "#/", text: "← All maps in the Vault" })),
      ),
    );
    return;
  }

  // The whole index: one card per group (listing its maps), then the maps on their own.
  document.title = index.title || "Vault";
  const groupCard = (g) => {
    const maps = index.maps.filter((m) => m.group === g.id);
    return h(
      "a",
      { class: "card group-card", href: routeToHash({ mapId: null, group: g.id }), "--accent": hexOrNull(g.accent) },
      h("span", { class: "label", text: maps.length === 1 ? "1 map" : `${maps.length} maps` }),
      h("h2", { text: g.title }),
      h("p", { text: g.subtitle || "" }),
      h(
        "ul",
        { class: "group-maps" },
        maps.map((m) => h("li", { text: m.title })),
      ),
    );
  };
  main.replaceChildren(
    h(
      "div",
      { class: "wrap" },
      h(
        "section",
        { class: "index-hero" },
        h("span", { class: "label", text: "The Vault" }),
        h("h1", { text: index.title || "Vault" }),
        h("p", { text: index.intro || "" }),
      ),
      h("div", { class: "cards" }, [
        ...groups.filter((g) => index.maps.some((m) => m.group === g.id)).map(groupCard),
        ...index.maps.filter((m) => !m.group).map(mapCard),
      ]),
      // Every map counts for a backup, hidden ones too (a lore timeline has no card but can have ticks).
      backupSection(new Set(full.maps.map((m) => m.id))),
    ),
  );
}

/* ---------- map ---------- */
async function renderMap(route, isCurrent) {
  const [map, index] = await Promise.all([
    load(`maps/${encodeURIComponent(route.mapId)}.json`),
    load("maps/index.json").catch(() => ({ maps: [] })),
  ]);
  if (!isCurrent()) return; // a newer navigation started while this one loaded
  // Maps this one links to (the titles that tell its events, its companion timeline), for their titles and ticks.
  const linkedIds = [
    ...new Set([
      ...map.items.flatMap((i) => [...(i.toldIn || []), ...(i.crosses || [])].map((t) => t.map)),
      ...companionIds(map),
    ]),
  ].filter((id) => id && id !== map.id);
  const loadAll = (ids) => Promise.all(ids.map((id) => load(`maps/${encodeURIComponent(id)}.json`).catch(() => null)));
  const linkedMaps = await loadAll(linkedIds);
  if (!isCurrent()) return;
  // A lore map also needs its release map's other lore timelines, for the switch.
  const release = isLore(map) ? linkedMaps[linkedIds.indexOf(companionIds(map)[0])] : null;
  const siblings = release ? companionIds(release).filter((id) => id !== map.id && !linkedIds.includes(id)) : [];
  if (siblings.length) {
    linkedMaps.push(...(await loadAll(siblings)));
    linkedIds.push(...siblings);
    if (!isCurrent()) return;
  }
  const problems = validateMap(map);
  if (problems.length) console.warn(`Map "${map.id}" has data problems:\n- ${problems.join("\n- ")}`);

  // "All lore" is for a release map with two or more lore timelines; anywhere else it's the map itself.
  const loreCount = isLore(map)
    ? 0
    : companionIds(map).filter((id) => {
        const m = linkedMaps[linkedIds.indexOf(id)];
        return m && isLore(m);
      }).length;
  if (route.view === "lore") {
    route =
      loreCount >= 2
        ? { mapId: route.mapId, view: "lore", trail: null, star: null, kind: null }
        : { ...route, view: null };
  }

  const sameMap = current && current.map === map;
  const sameView = sameMap && (current.route.view || null) === (route.view || null);
  const prevStar = current && current.route.star;
  if (!sameMap) {
    const entry = (index.maps || []).find((m) => m.id === map.id);
    const group = entry?.group ? (index.groups || []).find((g) => g.id === entry.group) || null : null;
    current = {
      map,
      group,
      readSet: loadRead(map.id),
      ratings: loadRatings(map.id),
      hiddenBranches: new Set(),
      query: "",
    };
    search.value = "";
    applyTheme(map.theme);
  }
  const kinds = map.kinds || [];
  if (route.kind && (kinds.length < 2 || !kinds.some((k) => k.id === route.kind))) route = { ...route, kind: null };
  current.route = route;
  current.linked = new Map(linkedIds.map((id, n) => [id, linkedMaps[n]]).filter(([, m]) => m));
  current.linkedIds = linkedIds;
  const overview = route.view === "lore";
  // The side-by-side page has no stars to search.
  search.hidden = overview;
  document.title = overview
    ? `${map.title} · All lore · Vault`
    : isLore(map)
      ? `${map.title} · Lore · Vault`
      : `${map.title} · Vault`;

  // Re-rendering replaces every node, so remember what had focus and put it back.
  const active = document.activeElement;
  let focusKey = active && main.contains(active) ? active.dataset.focus : null;
  if (active && active.closest && active.closest(".panel") && !route.star && prevStar) focusKey = `star:${prevStar}`;
  const scrollY = window.scrollY;
  if (overview) redrawLinks = () => {};
  main.replaceChildren(overview ? buildLoreOverview() : buildMapView());
  // On phones the kind switch scrolls sideways: keep the chosen kind in view.
  const kindRow = main.querySelector(".kinds");
  const chosen = kindRow?.querySelector('[aria-pressed="true"]');
  if (kindRow && chosen) kindRow.scrollLeft = chosen.offsetLeft - kindRow.offsetLeft - 8;
  if (focusKey) main.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  if (sameView) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);
  if (route.star && route.star !== prevStar) {
    const el = main.querySelector(`[data-id="${CSS.escape(route.star)}"]`);
    if (el && !sameMap) el.scrollIntoView({ block: "center" });
  }
  requestAnimationFrame(() => redrawLinks());
}

const HIDDEN_GREY = "#888888";

/**
 * The map's universe: its release map, its lore timelines, the links between them, and which lore
 * events are still spoilers (told only in titles you haven't ticked).
 */
function universe() {
  const { map, readSet } = current;
  // Ticks on this map and on the maps it links to decide which lore events are still spoilers.
  // Every linked map's ticks count, even for a map that failed to load (its ticks are still in this browser).
  const readByMap = new Map([[map.id, readSet], ...current.linkedIds.map((id) => [id, loadRead(id)])]);
  const hideSpoilers = (isLore(map) || current.route.view === "lore") && !spoilersShown();
  const secret = (item) => hideSpoilers && isSpoiler(item, readByMap);
  const mapById = (id) => (id === map.id ? map : current.linked.get(id)) || null;
  const releaseMap = isLore(map) ? mapById(companionIds(map)[0]) : map;
  const loreMaps = releaseMap
    ? companionIds(releaseMap)
        .map(mapById)
        .filter((m) => m && isLore(m))
    : [];
  // Every lore timeline we have loaded, for the links between them.
  const allLore = [...new Set([...loreMaps, ...[map, ...current.linked.values()].filter(isLore)])];
  const links = crossLinks(allLore);
  const itemOn = (ref) => mapById(ref.map)?.items.find((i) => i.id === ref.id) || null;
  return { readByMap, hideSpoilers, secret, mapById, releaseMap, loreMaps, links, itemOn };
}

/** The switch between a universe's releases, each of its lore timelines, and (with two or more) all of them. */
function timelineSwitch(releaseMap, loreMaps) {
  if (!releaseMap || loreMaps.length === 0) return null;
  const overview = current.route.view === "lore";
  const pill = (label, hash, pressed) =>
    h("a", { class: "pill", href: hash, "aria-pressed": String(pressed), "data-focus": `timeline:${label}` }, label);
  return h(
    "div",
    { class: "timeline-switch", role: "group", "aria-label": "Timeline" },
    pill("Releases", routeToHash({ mapId: releaseMap.id }), current.map === releaseMap && !overview),
    // One lore map with the universe's own title is just "Lore"; one game's lore says which game.
    loreMaps.map((m) =>
      pill(m.title === releaseMap.title ? "Lore" : `${m.title} lore`, routeToHash({ mapId: m.id }), current.map === m),
    ),
    loreMaps.length > 1 && pill("All lore", routeToHash({ mapId: releaseMap.id, view: "lore" }), overview),
  );
}

/** The "Show spoilers" switch on lore pages. */
function spoilerButton(hideSpoilers) {
  return h(
    "button",
    {
      class: "pill",
      type: "button",
      "data-focus": "spoilers",
      "aria-pressed": String(!hideSpoilers),
      title: "Events told in titles you haven't ticked are hidden until you show spoilers",
      onclick: () => {
        setSpoilersShown(hideSpoilers);
        render();
      },
    },
    "Show spoilers",
  );
}

/** A chip for one lore event, linking to it on its timeline. Grey and nameless while it's a spoiler. */
function eventChip(loreMap, event, secret, { withMap = false } = {}) {
  const hidden = secret(event);
  const name = hidden ? "Hidden event" : event.title;
  return h(
    "a",
    {
      class: "chip",
      href: routeToHash({ mapId: loreMap.id, star: event.id }),
      // A hidden event's colour would give away its side.
      "--c": hidden ? HIDDEN_GREY : safeColor(loreMap.branches.find((b) => b.id === event.branch)?.color),
      "data-focus": `event:${loreMap.id}/${event.id}`,
    },
    h("span", { class: "dot" }),
    withMap ? `${loreMap.title}: ${name}` : name,
  );
}

const HIDDEN_LINK = "Hidden until you have ticked a title that tells each event, or show spoilers.";

/** Every lore timeline of a release map side by side, and the places where they meet. */
function buildLoreOverview() {
  const { map } = current;
  const { secret, hideSpoilers, releaseMap, loreMaps, links, mapById, itemOn } = universe();
  const shown = links.filter((l) => loreMaps.includes(mapById(l.a.map)) && loreMaps.includes(mapById(l.b.map)));
  const hero = h(
    "section",
    { class: "hero" },
    h(
      "div",
      { class: "crumbs" },
      h("a", { class: "label", href: "#/", text: "Vault /" }),
      current.group &&
        h("a", {
          class: "label",
          href: routeToHash({ mapId: null, group: current.group.id }),
          text: `${current.group.title} /`,
        }),
      h("h1", { text: map.title }),
    ),
    timelineSwitch(releaseMap, loreMaps),
    h("p", {
      class: "intro",
      text: "Every lore timeline here, side by side. Each one is its own world; below them are the places where one meets another.",
    }),
  );
  const toolbar = h("div", { class: "toolbar" }, spoilerButton(hideSpoilers));
  const columns = h(
    "div",
    { class: "lore-columns" },
    loreMaps.map((lm) =>
      h(
        "section",
        { class: "lore-column", "aria-label": `${lm.title} lore` },
        h("h2", {}, h("a", { href: routeToHash({ mapId: lm.id }), text: `${lm.title} lore →` })),
        h("p", {
          class: "small",
          text: `${lm.items.length} events · ${lm.items.filter((e) => !secret(e)).length} you can read`,
        }),
        groupByBand(lm)
          .filter((g) => g.items.length > 0)
          .map(({ band, items }) =>
            h(
              "div",
              { class: "lore-era" },
              h(
                "h3",
                { class: "label" },
                band.name,
                bandSpan(band) && h("span", { class: "years", text: ` · ${bandSpan(band)}` }),
              ),
              h(
                "div",
                { class: "rels" },
                items.map((e) => eventChip(lm, e, secret)),
              ),
            ),
          ),
      ),
    ),
  );
  const meet = h(
    "section",
    { class: "meetings", "aria-label": "Where the timelines meet" },
    h("h2", { text: "Where they meet" }),
    shown.length
      ? h(
          "ul",
          { class: "crossings" },
          shown.map((l) => {
            const a = itemOn(l.a);
            const b = itemOn(l.b);
            if (!a || !b) return null;
            return h(
              "li",
              {},
              h(
                "div",
                { class: "rels" },
                eventChip(mapById(l.a.map), a, secret, { withMap: true }),
                h("span", { class: "join", "aria-hidden": "true", text: "↔" }),
                eventChip(mapById(l.b.map), b, secret, { withMap: true }),
              ),
              h("p", { class: "small", text: secret(a) || secret(b) ? HIDDEN_LINK : l.why }),
            );
          }),
        )
      : h("p", { text: "No links between these timelines yet." }),
  );
  const about = h(
    "section",
    { class: "about" },
    h("p", {}, h("a", { href: routeToHash({ mapId: map.id }), text: `← ${map.title}: the releases` })),
  );
  return h("div", { class: "wrap lore-overview" }, hero, toolbar, columns, meet, about);
}

function buildMapView() {
  const { map: fullMap, readSet, route } = current;
  // A kind filter ("Games" / "Books") narrows everything below to that kind's items.
  const { kind, map } = viewForKind(fullMap, route.kind);
  const kinds = fullMap.kinds || [];
  const kindById = new Map(kinds.map((k) => [k.id, k]));
  const byId = new Map(fullMap.items.map((i) => [i.id, i]));
  const branchById = new Map(map.branches.map((b) => [b.id, b]));
  const trails = (map.trails || []).filter((t) => t.items.length > 0);
  const trail = trails.find((t) => t.id === route.trail) || null;
  const trailOrder = new Map((trail ? trail.items : []).map((id, n) => [id, n + 1]));
  const startTrail = trails.find((t) => t.start) || null;
  // A star the kind filter hides is not selected (e.g. a shared link with another kind's star).
  const selected = map.items.find((i) => i.id === route.star) || null;
  const noun =
    kind && kind.one ? { one: kind.one, many: kind.many || kind.one } : map.noun || { one: "item", many: "items" };
  const readWord = map.readWord || "read";
  // The universe's two kinds of timeline: its release map, and its lore maps (one or several).
  const { readByMap, hideSpoilers, secret, releaseMap, loreMaps, links, mapById, itemOn } = universe();
  // A release map's companion that is also a release map gets a plain link.
  const plainCompanions = isLore(fullMap)
    ? []
    : companionIds(fullMap)
        .map((id) => current.linked.get(id))
        .filter((m) => m && !isLore(m));
  const total = map.items.length;
  const done = countRead(map.items, readSet);

  /* hero */
  const trailPill = (t, label) =>
    h(
      "a",
      {
        class: "pill",
        href: routeToHash({ mapId: map.id, kind: kind?.id, trail: t.id }),
        "aria-pressed": String(trail === t),
      },
      label || t.name,
      h("span", { class: "count", text: `${t.items.length} ${t.items.length === 1 ? noun.one : noun.many}` }),
    );
  const hero = h(
    "section",
    { class: "hero" },
    h(
      "div",
      { class: "crumbs" },
      h("a", { class: "label", href: "#/", text: "Vault /" }),
      current.group &&
        h("a", {
          class: "label",
          href: routeToHash({ mapId: null, group: current.group.id }),
          text: `${current.group.title} /`,
        }),
      // A lore timeline of one game in a bigger map: the crumbs lead back to that map.
      isLore(fullMap) &&
        releaseMap &&
        releaseMap.title !== fullMap.title &&
        h("a", { class: "label", href: routeToHash({ mapId: releaseMap.id }), text: `${releaseMap.title} /` }),
      h("h1", { text: map.title }),
      map.badge && h("span", { class: "badge", text: map.badge }),
      h(
        "span",
        { class: "progress" },
        h("span", { class: "bar" }, h("span")),
        `${done} of ${total} ${noun.many} ${readWord}`,
      ),
    ),
    // A universe with both timelines: one title, and a switch between its releases and its lore.
    timelineSwitch(releaseMap, loreMaps),
    h(
      "div",
      { class: "trail-row", role: "group", "aria-label": "Trail" },
      h(
        "a",
        { class: "pill", href: routeToHash({ mapId: map.id, kind: kind?.id }), "aria-pressed": String(!trail) },
        "Whole map",
      ),
      startTrail && trailPill(startTrail),
      // Two release maps can be companions too: then it's a plain link.
      ...plainCompanions.map((m) =>
        h("a", { class: "pill companion", href: routeToHash({ mapId: m.id }) }, `${m.title} →`),
      ),
      trails.length > 0 &&
        h(
          "details",
          { class: "trail-menu" },
          h("summary", { class: "pill" }, "Trails", h("span", { class: "count", text: String(trails.length) }), " ▾"),
          h(
            "div",
            { class: "trail-list" },
            trails.map((t) =>
              h(
                "a",
                {
                  href: routeToHash({ mapId: map.id, kind: kind?.id, trail: t.id }),
                  "aria-current": String(trail === t),
                },
                h("span", { text: t.name }),
                h("span", { class: "count", text: String(t.items.length) }),
              ),
            ),
          ),
        ),
    ),
    trail
      ? h(
          "div",
          { class: "trail-note" },
          h("strong", { text: trail.name }),
          trail.description && h("p", { text: trail.description }),
        )
      : h("p", { class: "intro", text: map.intro || "" }),
    !trail &&
      startTrail &&
      h(
        "a",
        { class: "pill primary", href: routeToHash({ mapId: map.id, kind: kind?.id, trail: startTrail.id }) },
        "Start here →",
      ),
  );
  hero.querySelector(".bar > span").style.width = `${total ? (100 * done) / total : 0}%`;

  /* toolbar: key toggle, band jump */
  // With a kind filter on, eras with nothing of that kind are left out.
  const groups = groupByBand(map).filter((g) => !kind || g.items.length > 0);
  const kindSwitch =
    kinds.length > 1 &&
    h(
      "div",
      { class: "kinds", role: "group", "aria-label": "Show" },
      [null, ...kinds].map((k) => {
        const keepStar = selected && (!k || selected.kind === k.id) ? selected.id : null;
        const keepTrail = trail && (!k || trail.items.some((id) => byId.get(id)?.kind === k.id)) ? trail.id : null;
        return h(
          "a",
          {
            class: "pill",
            href: routeToHash({ mapId: map.id, kind: k?.id, trail: keepTrail, star: keepStar }),
            "aria-pressed": String((kind?.id || null) === (k?.id || null)),
            "data-focus": `kind:${k ? k.id : "all"}`,
          },
          k ? k.name : "All",
          h("span", {
            class: "count",
            text: String(k ? fullMap.items.filter((i) => i.kind === k.id).length : fullMap.items.length),
          }),
        );
      }),
    );
  const key = h(
    "div",
    { class: "key", hidden: true, role: "group", "aria-label": "Branches" },
    map.branches.map((b) =>
      h(
        "button",
        {
          class: "chip",
          type: "button",
          "data-focus": `branch:${b.id}`,
          "--c": safeColor(b.color),
          "aria-pressed": String(!current.hiddenBranches.has(b.id)),
          title: b.description || null,
          onclick: () => {
            if (current.hiddenBranches.has(b.id)) current.hiddenBranches.delete(b.id);
            else current.hiddenBranches.add(b.id);
            render();
          },
        },
        h("span", { class: "dot" }),
        b.name,
      ),
    ),
  );
  if (current.keyOpen) key.hidden = false;
  const toolbar = h(
    "div",
    { class: "toolbar" },
    h(
      "button",
      {
        class: "pill",
        type: "button",
        "aria-expanded": String(!key.hidden),
        onclick: (e) => {
          key.hidden = !key.hidden;
          current.keyOpen = !key.hidden;
          e.currentTarget.setAttribute("aria-expanded", String(!key.hidden));
          requestAnimationFrame(() => redrawLinks());
        },
      },
      "Key",
    ),
    kindSwitch,
    isLore(fullMap) && spoilerButton(hideSpoilers),
    h("span", { class: "spacer" }),
    h(
      "select",
      {
        "aria-label": "Jump to a band",
        onchange: (e) => {
          const target = document.getElementById(`band-${e.target.value}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          e.target.value = "";
        },
      },
      h("option", { value: "", text: "Jump to…" }),
      groups.map(({ band, items }) =>
        h("option", {
          value: band.id || band.from,
          text: `${band.name} · ${countRead(items, readSet)}/${items.length}`,
        }),
      ),
    ),
  );

  /* field */
  const linkLayer = svg("svg", { class: "links", "aria-hidden": "true" });
  const field = h(
    "div",
    { class: "field" },
    linkLayer,
    groups.map(({ band, items }) =>
      h(
        "section",
        { class: "band", id: `band-${band.id || band.from}`, "aria-label": band.name },
        h(
          "div",
          { class: "band-head" },
          h("h2", { class: "label", text: band.name }),
          h("span", { class: "years", text: bandSpan(band) || "" }),
          h("span", { class: "tally", text: `${countRead(items, readSet)}/${items.length}` }),
        ),
        h(
          "div",
          { class: "stars" },
          items.map((item) => {
            const branch = branchById.get(item.branch);
            const isSecret = secret(item);
            // A hidden event never matches a search, so its title can't be found by typing it.
            const misses = isSecret ? current.query.trim() !== "" : !matchesQuery(item, current.query);
            const hidden = current.hiddenBranches.has(item.branch) || misses;
            const order = trailOrder.get(item.id);
            const itemKind = kindById.get(item.kind);
            const isRead = readSet.has(item.id);
            // Lore events are story, not titles: they take no score.
            const score = isLore(fullMap) ? null : current.ratings[item.id]?.score;
            return h(
              "button",
              {
                class: [
                  "star",
                  isRead && "read",
                  hidden && "hidden",
                  trail && !order && "dimmed",
                  isSecret && "spoiler",
                ]
                  .filter(Boolean)
                  .join(" "),
                type: "button",
                "data-id": item.id,
                "data-focus": `star:${item.id}`,
                "data-shape": itemKind?.shape || null,
                // A hidden event's colour would give away its side, so it's grey until revealed.
                "--c": isSecret ? HIDDEN_GREY : safeColor(branch?.color),
                "aria-current": String(selected === item),
                "aria-label": (isSecret
                  ? ["Hidden event", "told in a title you haven't ticked"]
                  : [item.title, item.creator, itemWhen(item)]
                )
                  .concat([
                    itemKind?.one || itemKind?.name,
                    branch?.name,
                    isRead && readWord,
                    score && `your score ${score} of 5`,
                  ])
                  .filter(Boolean)
                  .join(", "),
                onclick: () => go({ star: selected === item ? null : item.id }),
              },
              h("span", { class: "glyph" }),
              order && !isSecret && h("span", { class: "order", text: String(order) }),
              score && h("span", { class: "score", "aria-hidden": "true", text: `★${score}` }),
              h(
                "span",
                { class: "title" },
                isSecret ? "Hidden event" : item.title,
                !isSecret &&
                  item.note &&
                  h("span", { class: "contested", title: "Placement is argued; see why", text: " ✦" }),
              ),
              h("span", {
                class: "meta",
                text: isSecret
                  ? "Tick a title that tells it"
                  : [item.creator, itemWhen(item)].filter(Boolean).join(" · "),
              }),
            );
          }),
        ),
      ),
    ),
  );

  /* panel */
  const panel = buildPanel(selected, {
    byId,
    branchById,
    groups,
    noun,
    readWord,
    secret,
    readByMap,
    loreMaps,
    links,
    mapById,
    itemOn,
  });

  /* about */
  const about =
    (map.about || map.offMap) &&
    h(
      "section",
      { class: "about" },
      h("h2", { text: "About this map" }),
      (map.about || []).map((p) => h("p", { text: p })),
      map.offMap &&
        map.offMap.length > 0 && [
          h("h3", { class: "label", text: "Off the map, on purpose" }),
          h(
            "ul",
            {},
            map.offMap.map((o) => h("li", {}, h("strong", { text: o.title }), o.note ? ` — ${o.note}` : "")),
          ),
        ],
      h("p", {}, h("a", { href: "#/", text: "← All maps in the Vault" })),
    );

  /* links between stars, drawn after layout */
  redrawLinks = () => drawLinks(linkLayer, field, { byId, selected, trail, branchById, secret });

  return h("div", { class: "wrap" }, hero, toolbar, key, h("div", { class: "layout" }, field, panel), about);
}

function buildPanel(
  item,
  { byId, branchById, groups, noun, readWord, secret, readByMap, loreMaps, links, mapById, itemOn },
) {
  const { map, readSet } = current;
  if (!item) {
    return h(
      "aside",
      { class: "panel idle", "aria-label": "Details" },
      h(
        "div",
        { class: "panel-head" },
        h("span", { class: "label", text: "How to read this map" }),
        h("h2", { text: "Pick a star" }),
      ),
      h(
        "div",
        { class: "panel-body" },
        h("p", {
          text: map.howTo || "Time runs down the page. A star's colour is its branch; lines show what influenced what.",
        }),
        h("p", {
          class: "small",
          text: `A ✦ marks ${/^[aeiou]/i.test(noun.one) ? "an" : "a"} ${noun.one} whose place on the map is argued; its card says why.`,
        }),
        h("p", {
          class: "small",
          text: `Your ${isLore(map) ? "ticks are" : "ticks, scores and notes are"} kept in this browser only. Save them to a file from the Vault's front page.`,
        }),
      ),
    );
  }
  const branch = branchById.get(item.branch);
  const band = groups.find((g) => g.items.includes(item))?.band;

  // Chips to titles on other maps: the books and games that tell a lore event, or the events a title tells.
  const crossChip = (mapId, id, { ticked } = {}) => {
    const other = current.linked.get(mapId);
    const it = other?.items.find((i) => i.id === id);
    const color = other?.branches.find((b) => b.id === it?.branch)?.color;
    return h(
      "a",
      { class: "chip", href: routeToHash({ mapId, star: id }), "--c": safeColor(color) },
      h("span", { class: "dot" }),
      it ? it.title : id,
      ticked && [
        h("span", { class: "ticked", "aria-hidden": "true", text: " ✓" }),
        h("span", { class: "visually-hidden", text: " (ticked)" }),
      ],
    );
  };
  const toldIn = (item.toldIn || []).length > 0 && [
    h("h3", { class: "label", text: "Told in" }),
    h(
      "div",
      { class: "rels" },
      item.toldIn.map((t) => crossChip(t.map, t.id, { ticked: readByMap.get(t.map)?.has(t.id) })),
    ),
  ];
  if (secret(item)) {
    // A spoiler: say where it's told, and nothing about what happens.
    return h(
      "aside",
      { class: "panel open spoiler", "aria-label": "Hidden event details", "--c": HIDDEN_GREY },
      h(
        "div",
        { class: "panel-head" },
        h("span", { class: "label", text: band?.name || "" }),
        h("h2", { text: "Hidden event" }),
        h(
          "button",
          { class: "pill close", type: "button", "aria-label": "Close", onclick: () => go({ star: null }) },
          "✕",
        ),
      ),
      h(
        "div",
        { class: "panel-body" },
        h("p", {
          text: "This event is told in titles you haven't ticked yet. Tick one of them, or press Show spoilers, to read it.",
        }),
        toldIn,
      ),
    );
  }
  // On a release map: the story this title tells, by lore timeline, once you've ticked it (or show spoilers).
  const stories = isLore(map)
    ? []
    : loreMaps
        .map((lm) => [
          lm,
          // In the timeline's own order, era by era.
          groupByBand(lm)
            .flatMap((g) => g.items)
            .filter((e) => (e.toldIn || []).some((t) => t.map === map.id && t.id === item.id)),
        ])
        .filter(([, events]) => events.length > 0);
  const eventCount = stories.reduce((n, [, events]) => n + events.length, 0);
  // "the lore timeline" for a universe with one, or the games' lore by name ("Dark Souls lore").
  const loreName = (lm) => (lm.title === map.title ? "the lore timeline" : `${lm.title} lore`);
  const where = stories.map(([lm]) => loreName(lm)).join(" and ");
  const eventsSection =
    eventCount > 0 &&
    (readSet.has(item.id) || spoilersShown()
      ? [
          h("h3", { class: "label", text: "Its story" }),
          ...stories.map(([lm, events]) =>
            h(
              "div",
              { class: "story" },
              h("a", { class: "story-link", href: routeToHash({ mapId: lm.id }), text: `Open ${loreName(lm)} →` }),
              h(
                "div",
                { class: "rels" },
                events.map((e) => eventChip(lm, e, () => false)),
              ),
            ),
          ),
        ]
      : h("p", {
          class: "small",
          text: `It tells ${eventCount === 1 ? "an event" : `${eventCount} events`} ${where.startsWith("the ") ? "on" : "in"} ${where}; tick it to see ${eventCount === 1 ? "it" : "them"}.`,
        }));
  // On a lore event: the events in other games it meets (a character who comes back, say).
  const crossing = isLore(map) ? crossesFor(links, map.id, item.id) : [];
  const crossSection = crossing.length > 0 && [
    h("h3", { class: "label", text: "In another game" }),
    h(
      "ul",
      { class: "crossings" },
      crossing.map(({ other, why }) => {
        const otherMap = mapById(other.map);
        const it = itemOn(other);
        if (!otherMap || !it) return null;
        return h(
          "li",
          {},
          h("div", { class: "rels" }, eventChip(otherMap, it, secret, { withMap: true })),
          h("p", { class: "small", text: secret(it) ? HIDDEN_LINK : why }),
        );
      }),
    ),
  ];
  const isRead = readSet.has(item.id);
  const ledTo = map.items.filter((other) => (other.influences || []).includes(item.id));
  const rel = (list) =>
    h(
      "div",
      { class: "rels" },
      list.map((other) =>
        h(
          "a",
          {
            class: "chip",
            href: routeToHash({
              ...current.route,
              star: other.id,
              kind: current.route.kind && other.kind !== current.route.kind ? null : current.route.kind,
            }),
            // A hidden event's colour would give away its side.
            "--c": secret(other) ? HIDDEN_GREY : safeColor(branchById.get(other.branch)?.color),
          },
          h("span", { class: "dot" }),
          secret(other) ? "Hidden event" : other.title,
        ),
      ),
    );
  const influences = (item.influences || []).map((id) => byId.get(id)).filter(Boolean);

  const panel = h(
    "aside",
    { class: "panel open", "aria-label": `${item.title} details`, "--c": safeColor(branch?.color) },
    h(
      "div",
      { class: "panel-head" },
      h(
        "div",
        { class: "where" },
        h("span", { class: "dot" }),
        h("span", {
          class: "label",
          // A branch with the same id as the kind ("campaign") would just repeat it.
          text: [kindName(item), band?.name, branch && branch.id !== item.kind && branch.name]
            .filter(Boolean)
            .join(" · "),
        }),
      ),
      h("span", { class: "label", text: [item.creator, itemWhen(item)].filter(Boolean).join(" · ") }),
      h("h2", { text: item.title }),
      h(
        "button",
        { class: "pill close", type: "button", "aria-label": "Close", onclick: () => go({ star: null }) },
        "✕",
      ),
    ),
    h(
      "div",
      { class: "panel-body" },
      item.blurb && h("p", { text: item.blurb }),
      item.note && h("p", { class: "why" }, h("strong", { text: "Why it's here: " }), item.note),
      h(
        "button",
        {
          class: "tick",
          type: "button",
          "data-focus": "tick",
          "aria-pressed": String(isRead),
          onclick: () => {
            // Re-read first, so a backup loaded in another tab isn't overwritten by this tab's old copy.
            const fresh = loadRead(map.id);
            if (fresh.has(item.id)) fresh.delete(item.id);
            else fresh.add(item.id);
            lastSaveFailed = !saveRead(map.id, fresh);
            current.readSet = fresh;
            render();
          },
        },
        h("span", { class: "box", text: isRead ? "✓" : "" }),
        isRead ? `Marked as ${readWord}` : map.tickLabel || `Mark as ${readWord}`,
      ),
      !isLore(map) && buildRating(item),
      item.parts &&
        item.parts.length > 0 && [
          h("h3", {
            class: "label",
            text: (map.kinds || []).find((k) => k.id === item.kind)?.partsLabel || map.partsLabel || "Where to begin",
          }),
          h(
            "ul",
            { class: "parts" },
            item.parts.map((p) =>
              h("li", {}, h("span", { text: p.title }), p.year && h("span", { class: "yr", text: String(p.year) })),
            ),
          ),
        ],
      toldIn,
      eventsSection,
      crossSection,
      influences.length > 0 && [h("h3", { class: "label", text: map.relations?.from || "Came from" }), rel(influences)],
      ledTo.length > 0 && [h("h3", { class: "label", text: map.relations?.to || "Led to" }), rel(ledTo)],
      item.links &&
        item.links.length > 0 &&
        h(
          "div",
          { class: "extlinks" },
          item.links
            .filter((l) => /^https:\/\//.test(l.url))
            .map((l) =>
              h(
                "a",
                { href: l.url, target: "_blank", rel: "noopener noreferrer" },
                h("span", { text: l.label || l.url }),
                "↗",
              ),
            ),
        ),
    ),
  );
  return panel;
}

/** Your score (1–5, click again to clear) and a note, for one title. Kept in this browser. */
function buildRating(item) {
  const { map } = current;
  const mine = current.ratings[item.id] || {};
  const status = h("p", { class: "small save-status", role: "status", text: lastSaveFailed ? NOT_SAVED : "" });
  const save = (patch) => {
    // Re-read first, so a backup loaded in another tab isn't overwritten by this tab's old copy.
    current.ratings = withRating(loadRatings(map.id), item.id, patch);
    lastSaveFailed = !saveRatings(map.id, current.ratings);
    status.textContent = lastSaveFailed ? NOT_SAVED : "";
  };
  const noteId = `note-${item.id}`;
  return h(
    "div",
    { class: "rating" },
    h("span", { class: "label", id: `score-label-${item.id}`, text: "Your score" }),
    h(
      "div",
      { class: "score-buttons", role: "group", "aria-labelledby": `score-label-${item.id}` },
      [1, 2, 3, 4, 5].map((n) =>
        h(
          "button",
          {
            type: "button",
            class: ["score-btn", mine.score >= n && "on"].filter(Boolean).join(" "),
            "data-focus": `score:${n}`,
            "aria-pressed": String(mine.score === n),
            "aria-label": `${n} of 5`,
            title: mine.score === n ? "Click again to clear" : `${n} of 5`,
            onclick: () => {
              save({ score: mine.score === n ? null : n });
              render();
            },
          },
          "★",
        ),
      ),
    ),
    h("label", { class: "label", for: noteId, text: "Your note" }),
    h("textarea", {
      id: noteId,
      class: "note",
      rows: "3",
      maxlength: String(MAX_NOTE),
      placeholder: "What did you think?",
      // Saved as you type; no re-render, so the cursor stays put.
      oninput: (e) => save({ note: e.target.value }),
      text: mine.note || "",
    }),
    status,
  );
}

/** The singular name of an item's kind ("Book"), if the map has kinds. */
function kindName(item) {
  const k = (current.map.kinds || []).find((x) => x.id === item.kind);
  return k ? k.one || k.name : null;
}

/* ---------- constellation lines ---------- */
function drawLinks(layer, field, { byId, selected, trail, branchById, secret = () => false }) {
  if (!layer.isConnected) return;
  const box = field.getBoundingClientRect();
  layer.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  layer.replaceChildren();
  const centre = (id) => {
    const glyph = field.querySelector(`.star[data-id="${CSS.escape(id)}"]:not(.hidden) .glyph`);
    if (!glyph) return null;
    const r = glyph.getBoundingClientRect();
    return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
  };
  const curve = (a, b) => {
    const dy = Math.max(40, Math.abs(b.y - a.y) * 0.5);
    return `M${a.x},${a.y} C${a.x},${a.y + dy} ${b.x},${b.y - dy} ${b.x},${b.y}`;
  };
  layer.classList.toggle("dim", Boolean(selected));
  for (const item of current.map.items) {
    const to = centre(item.id);
    if (!to) continue;
    for (const fromId of item.influences || []) {
      const from = centre(fromId);
      if (!from) continue;
      const hot = selected && (selected.id === item.id || selected.id === fromId);
      // A line touching a hidden event is grey, so it can't give away that event's side.
      const hidden = secret(item) || (byId.get(fromId) && secret(byId.get(fromId)));
      const colour = hidden
        ? "#888888"
        : branchById.get(hot && selected.id === fromId ? item.branch : (byId.get(fromId) || item).branch)?.color;
      const path = svg("path", { d: curve(from, to), class: hot ? "hot" : "" });
      if (colour) path.style.setProperty("--c", safeColor(colour));
      layer.append(path);
    }
  }
  if (trail) {
    for (let i = 1; i < trail.items.length; i++) {
      const a = centre(trail.items[i - 1]);
      const b = centre(trail.items[i]);
      if (a && b) layer.append(svg("path", { d: curve(a, b), class: "trail" }));
    }
  }
}

/* ---------- global wiring ---------- */
// The skip link moves focus without touching the hash, which is the router's.
document.querySelector(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  main.focus();
});
search.addEventListener("input", () => {
  if (!current) return;
  current.query = search.value;
  for (const el of main.querySelectorAll(".star")) {
    const item = current.map.items.find((i) => i.id === el.dataset.id);
    // A hidden lore event never matches a search: matching would give away its title.
    const misses = el.classList.contains("spoiler") ? current.query.trim() !== "" : !matchesQuery(item, current.query);
    el.classList.toggle("hidden", current.hiddenBranches.has(item.branch) || misses);
  }
  redrawLinks();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== search && !search.hidden) {
    e.preventDefault();
    search.focus();
  } else if (e.key === "Escape" && current && current.route.star) {
    const star = current.route.star;
    go({ star: null });
    main.querySelector(`[data-focus="${CSS.escape(`star:${star}`)}"]`)?.focus({ preventScroll: true });
  }
});
document.addEventListener("click", (e) => {
  for (const menu of document.querySelectorAll("details.trail-menu[open]")) {
    if (!menu.contains(e.target)) menu.open = false;
  }
});
new ResizeObserver(() => redrawLinks()).observe(main);
window.addEventListener("hashchange", render);
render();
