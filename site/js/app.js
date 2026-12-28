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
  const index = await load("maps/index.json");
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
      backupSection(new Set(index.maps.map((m) => m.id))),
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
  const problems = validateMap(map);
  if (problems.length) console.warn(`Map "${map.id}" has data problems:\n- ${problems.join("\n- ")}`);

  const sameMap = current && current.map === map;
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
  search.hidden = false;
  document.title = `${map.title} · Vault`;

  // Re-rendering replaces every node, so remember what had focus and put it back.
  const active = document.activeElement;
  let focusKey = active && main.contains(active) ? active.dataset.focus : null;
  if (active && active.closest && active.closest(".panel") && !route.star && prevStar) focusKey = `star:${prevStar}`;
  const scrollY = window.scrollY;
  main.replaceChildren(buildMapView());
  // On phones the kind switch scrolls sideways: keep the chosen kind in view.
  const kindRow = main.querySelector(".kinds");
  const chosen = kindRow?.querySelector('[aria-pressed="true"]');
  if (kindRow && chosen) kindRow.scrollLeft = chosen.offsetLeft - kindRow.offsetLeft - 8;
  if (focusKey) main.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  if (sameMap) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);
  if (route.star && route.star !== prevStar) {
    const el = main.querySelector(`[data-id="${CSS.escape(route.star)}"]`);
    if (el && !sameMap) el.scrollIntoView({ block: "center" });
  }
  requestAnimationFrame(() => redrawLinks());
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
      h("h1", { text: map.title }),
      map.badge && h("span", { class: "badge", text: map.badge }),
      h(
        "span",
        { class: "progress" },
        h("span", { class: "bar" }, h("span")),
        `${done} of ${total} ${noun.many} ${readWord}`,
      ),
    ),
    h(
      "div",
      { class: "trail-row", role: "group", "aria-label": "Trail" },
      h(
        "a",
        { class: "pill", href: routeToHash({ mapId: map.id, kind: kind?.id }), "aria-pressed": String(!trail) },
        "Whole map",
      ),
      startTrail && trailPill(startTrail),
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
          h("span", { class: "years", text: `${band.from}–${band.to ?? "now"}` }),
          h("span", { class: "tally", text: `${countRead(items, readSet)}/${items.length}` }),
        ),
        h(
          "div",
          { class: "stars" },
          items.map((item) => {
            const branch = branchById.get(item.branch);
            const hidden = current.hiddenBranches.has(item.branch) || !matchesQuery(item, current.query);
            const order = trailOrder.get(item.id);
            const itemKind = kindById.get(item.kind);
            const isRead = readSet.has(item.id);
            const score = current.ratings[item.id]?.score;
            return h(
              "button",
              {
                class: ["star", isRead && "read", hidden && "hidden", trail && !order && "dimmed"]
                  .filter(Boolean)
                  .join(" "),
                type: "button",
                "data-id": item.id,
                "data-focus": `star:${item.id}`,
                "data-shape": itemKind?.shape || null,
                "--c": safeColor(branch?.color),
                "aria-current": String(selected === item),
                "aria-label": [
                  item.title,
                  item.creator,
                  item.year,
                  itemKind?.one || itemKind?.name,
                  branch?.name,
                  isRead && readWord,
                  score && `your score ${score} of 5`,
                ]
                  .filter(Boolean)
                  .join(", "),
                onclick: () => go({ star: selected === item ? null : item.id }),
              },
              h("span", { class: "glyph" }),
              order && h("span", { class: "order", text: String(order) }),
              score && h("span", { class: "score", "aria-hidden": "true", text: `★${score}` }),
              h(
                "span",
                { class: "title" },
                item.title,
                item.note && h("span", { class: "contested", title: "Placement is argued; see why", text: " ✦" }),
              ),
              h("span", { class: "meta", text: [item.creator, item.year].filter(Boolean).join(" · ") }),
            );
          }),
        ),
      ),
    ),
  );

  /* panel */
  const panel = buildPanel(selected, { byId, branchById, groups, noun, readWord });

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
  redrawLinks = () => drawLinks(linkLayer, field, { byId, selected, trail, branchById });

  return h("div", { class: "wrap" }, hero, toolbar, key, h("div", { class: "layout" }, field, panel), about);
}

function buildPanel(item, { byId, branchById, groups, noun, readWord }) {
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
          text: `A ✦ marks a ${noun.one} whose place on the map is argued; its card says why.`,
        }),
        h("p", {
          class: "small",
          text: "Your ticks, scores and notes are kept in this browser only. Save them to a file from the Vault's front page.",
        }),
      ),
    );
  }
  const branch = branchById.get(item.branch);
  const band = groups.find((g) => g.items.includes(item))?.band;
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
            "--c": safeColor(branchById.get(other.branch)?.color),
          },
          h("span", { class: "dot" }),
          other.title,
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
      h("span", { class: "label", text: [item.creator, item.year].filter(Boolean).join(" · ") }),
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
      buildRating(item),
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
function drawLinks(layer, field, { byId, selected, trail, branchById }) {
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
      const colour = branchById.get(
        hot && selected.id === fromId ? item.branch : (byId.get(fromId) || item).branch,
      )?.color;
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
    const hidden = current.hiddenBranches.has(item.branch) || !matchesQuery(item, current.query);
    el.classList.toggle("hidden", hidden);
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
