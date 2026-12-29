// Pure helpers shared by the page and the tests. No DOM access here.

/** Parse a location hash like "#/languages?t=start-here&s=c" into a route. */
export function parseRoute(hash) {
  // Only "#/..." hashes are routes; anything else (e.g. "#main") is not ours.
  if (hash && !hash.startsWith("#/")) return null;
  const raw = (hash || "").replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const [mapId = null, sub] = path.split("/").filter(Boolean);
  // The index can be narrowed to one group of maps: "#/?g=warhammer".
  if (!mapId) return { mapId: null, trail: null, star: null, kind: null, group: params.get("g") || null };
  return {
    mapId,
    trail: params.get("t") || null,
    star: params.get("s") || null,
    kind: params.get("k") || null,
    // "#/fromsoftware/lore": every lore timeline of that map, side by side.
    view: sub === "lore" ? "lore" : null,
  };
}

/** Build a hash from a route; the inverse of parseRoute. */
export function routeToHash({ mapId, trail, star, kind, group, view }) {
  if (!mapId) return group ? `#/?g=${encodeURIComponent(group)}` : "#/";
  const params = new URLSearchParams();
  if (kind) params.set("k", kind);
  if (trail) params.set("t", trail);
  if (star) params.set("s", star);
  const q = params.toString();
  return `#/${encodeURIComponent(mapId)}${view === "lore" ? "/lore" : ""}${q ? `?${q}` : ""}`;
}

/** Which band a year belongs to; bands have `from` and optional `to` (open-ended). */
export function bandForYear(bands, year) {
  return bands.find((b) => year >= b.from && (b.to == null || year <= b.to)) || null;
}

/**
 * Group a map's items by band. Within a band: by year, then by exact `date` where given
 * (so a box and what came in it sit together), then in the map's kind order, then by title.
 */
/** A lore map runs on in-world eras (bands by id, items by `order`) instead of release years. */
export const isLore = (map) => map.axis === "lore";
// A map's companions: one id, or (for a release map with several lore timelines) a list of ids.
export const companionIds = (map) =>
  Array.isArray(map.companion) ? map.companion : map.companion == null ? [] : [map.companion];

/** When an item happens, for display: an in-world label ("M31") or its release year. */
export const itemWhen = (item) => item.when ?? item.year ?? null;

/** A band's span, for display: "1987–1997", "2017–now", or a lore era's own label. */
export const bandSpan = (band) => band.when ?? (band.from != null ? `${band.from}–${band.to ?? "now"}` : null);

/**
 * Is this lore event a spoiler for you? Yes when it says which titles tell it and you have ticked none of them.
 * `readByMap` maps a map id to the Set of ticked item ids on that map.
 */
export function isSpoiler(item, readByMap) {
  const told = item.toldIn || [];
  return told.length > 0 && !told.some((t) => readByMap.get(t.map)?.has(t.id));
}

/**
 * The links between lore timelines: an event on one that meets an event on another (a character
 * who comes back, say). Each is written once, on either event, as `crosses: [{map, id, why}]`.
 * Returns [{a: {map, id}, b: {map, id}, why}] for the given lore maps, each link once.
 */
export function crossLinks(loreMaps) {
  const out = [];
  const seen = new Set();
  for (const m of loreMaps) {
    for (const item of m.items) {
      for (const c of item.crosses || []) {
        const key = [`${m.id}/${item.id}`, `${c.map}/${c.id}`].sort().join(" ");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ a: { map: m.id, id: item.id }, b: { map: c.map, id: c.id }, why: c.why });
      }
    }
  }
  return out;
}

/** The cross links that touch one event, each as {other: {map, id}, why}. */
export const crossesFor = (links, mapId, id) =>
  links.flatMap((l) =>
    l.a.map === mapId && l.a.id === id
      ? [{ other: l.b, why: l.why }]
      : l.b.map === mapId && l.b.id === id
        ? [{ other: l.a, why: l.why }]
        : [],
  );

export function groupByBand(map) {
  const kindOrder = new Map((map.kinds || []).map((k, n) => [k.id, n]));
  if (isLore(map)) {
    return map.bands.map((band) => ({
      band,
      items: map.items
        .filter((item) => item.band === band.id)
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
    }));
  }
  return map.bands.map((band) => ({
    band,
    items: map.items
      .filter((item) => bandForYear(map.bands, item.year) === band)
      .sort(
        (a, b) =>
          a.year - b.year ||
          (a.date || "").localeCompare(b.date || "") ||
          (kindOrder.get(a.kind) ?? 0) - (kindOrder.get(b.kind) ?? 0) ||
          a.title.localeCompare(b.title),
      ),
  }));
}

/** Count of read items among `items`, given a Set of read ids. */
export function countRead(items, readSet) {
  return items.reduce((n, item) => n + (readSet.has(item.id) ? 1 : 0), 0);
}

/** Case- and accent-insensitive search over title and creator. */
export function matchesQuery(item, query) {
  const q = normalise(query).trim();
  if (!q) return true;
  return normalise(`${item.title} ${item.creator || ""}`).includes(q);
}

function normalise(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Check the map index: unique map ids, groups that exist, and no empty groups.
 * Returns a list of problems; empty means valid.
 */
export function validateIndex(index) {
  const problems = [];
  const groups = index.groups || [];
  const groupIds = new Set();
  for (const g of groups) {
    if (!/^[a-z0-9-]+$/.test(g.id || "")) problems.push(`group id "${g.id}" must be a lowercase slug`);
    if (groupIds.has(g.id)) problems.push(`duplicate group id "${g.id}"`);
    if (!g.title) problems.push(`group "${g.id}" needs a title`);
    groupIds.add(g.id);
  }
  const mapIds = new Set();
  for (const m of index.maps || []) {
    if (mapIds.has(m.id)) problems.push(`duplicate map id "${m.id}"`);
    mapIds.add(m.id);
    if (m.group != null && !groupIds.has(m.group)) problems.push(`map "${m.id}" is in unknown group "${m.group}"`);
    if (m.hidden != null && typeof m.hidden !== "boolean") problems.push(`map "${m.id}" hidden must be true or false`);
  }
  for (const g of groups) {
    if (!(index.maps || []).some((m) => m.group === g.id && !m.hidden)) problems.push(`group "${g.id}" has no maps`);
  }
  return problems;
}

/** Star shapes a kind may pick. */
export const KIND_SHAPES = ["circle", "diamond", "square"];

/**
 * The part of a map one kind filter shows: the map itself when no (known) kind is chosen,
 * otherwise a copy holding only that kind's items. Trails keep only items that are shown.
 */
export function viewForKind(map, kindId) {
  const kind = (map.kinds || []).find((k) => k.id === kindId) || null;
  if (!kind) return { kind: null, map };
  const items = map.items.filter((i) => i.kind === kind.id);
  const ids = new Set(items.map((i) => i.id));
  const trails = (map.trails || []).map((t) => ({ ...t, items: t.items.filter((id) => ids.has(id)) }));
  return { kind, map: { ...map, items, trails } };
}

/** Branch colours go into CSS variables, so only well-formed hex is allowed through. */
export function safeColor(c) {
  return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#888888";
}

/** Theme colour keys a map may set, and the CSS variable each one drives. */
export const THEME_COLORS = {
  accent: "--accent",
  accentInk: "--accent-ink",
  bg: "--bg",
  bg2: "--bg-2",
  line: "--line",
  line2: "--line-2",
  text: "--text",
  muted: "--muted",
  faint: "--faint",
  glowA: "--glow-a",
  glowB: "--glow-b",
};
export const THEME_DISPLAY = ["serif", "sans", "mono", "condensed"];
export const THEME_TEXTURE = ["none", "stars", "grid", "scanlines"];
const HEX = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * Turn a map's theme into CSS variables and data attributes. Unknown keys and
 * malformed values are dropped, so a theme can never inject arbitrary CSS.
 */
export function themeToStyle(theme) {
  theme = theme && typeof theme === "object" ? theme : {};
  const vars = {};
  for (const [key, cssVar] of Object.entries(THEME_COLORS)) {
    if (Object.hasOwn(theme, key) && HEX.test(theme[key])) vars[cssVar] = theme[key];
  }
  return {
    vars,
    display: THEME_DISPLAY.includes(theme.display) ? theme.display : "serif",
    texture: THEME_TEXTURE.includes(theme.texture) ? theme.texture : "none",
  };
}

/**
 * Check a map's data. Returns a list of human-readable problems; empty means valid.
 * Used by the test suite and by the page (problems are logged, never thrown).
 */
export function validateMap(map) {
  const problems = [];
  const need = (cond, msg) => {
    if (!cond) problems.push(msg);
  };
  need(typeof map.id === "string" && /^[a-z0-9-]+$/.test(map.id), "map.id must be a lowercase slug");
  need(typeof map.title === "string" && map.title, "map.title is required");
  const lore = isLore(map);
  for (const key of ["branches", "bands", "items"]) {
    need(Array.isArray(map[key]) && map[key].length > 0, `map.${key} must be a non-empty array`);
  }
  if (problems.length) return problems;
  need(map.axis == null || map.axis === "release" || map.axis === "lore", 'map.axis must be "release" or "lore"');
  need(
    map.companion == null ||
      (typeof map.companion === "string" && /^[a-z0-9-]+$/.test(map.companion)) ||
      (!lore &&
        Array.isArray(map.companion) &&
        map.companion.length > 0 &&
        map.companion.every((c) => typeof c === "string" && /^[a-z0-9-]+$/.test(c))),
    "map.companion must be another map's id (a release map may list several)",
  );

  const ids = (list, what) => {
    const seen = new Set();
    for (const x of list) {
      need(typeof x.id === "string" && /^[a-z0-9-]+$/.test(x.id), `${what} id "${x.id}" must be a lowercase slug`);
      need(!seen.has(x.id), `duplicate ${what} id "${x.id}"`);
      seen.add(x.id);
    }
    return seen;
  };
  const branchIds = ids(map.branches, "branch");
  const itemIds = ids(map.items, "item");
  ids(map.trails || [], "trail");
  const bandIds = ids(map.bands, "band");
  const kindIds = ids(map.kinds || [], "kind");
  need(!map.kinds || map.kinds.length >= 2, "a map with kinds needs at least two");
  if (map.relations != null) {
    const r = map.relations;
    need(typeof r === "object" && !Array.isArray(r), "relations must be an object");
    for (const key of Object.keys(r || {})) {
      need(key === "from" || key === "to", `unknown relations key "${key}" (use "from" and "to")`);
      need(typeof r[key] === "string" && r[key].trim(), `relations.${key} must be a non-empty string`);
    }
  }
  for (const k of map.kinds || []) {
    need(k.name, `kind "${k.id}" needs a name`);
    need(
      k.shape == null || KIND_SHAPES.includes(k.shape),
      `kind "${k.id}" shape must be one of ${KIND_SHAPES.join(", ")}`,
    );
  }

  need(map.theme == null || (typeof map.theme === "object" && !Array.isArray(map.theme)), "theme must be an object");
  const theme = map.theme && typeof map.theme === "object" ? map.theme : {};
  for (const key of Object.keys(theme)) {
    if (Object.hasOwn(THEME_COLORS, key)) need(HEX.test(theme[key]), `theme.${key} must be #rrggbb or #rrggbbaa`);
    else if (key === "display")
      need(THEME_DISPLAY.includes(theme.display), `theme.display must be one of ${THEME_DISPLAY.join(", ")}`);
    else if (key === "texture")
      need(THEME_TEXTURE.includes(theme.texture), `theme.texture must be one of ${THEME_TEXTURE.join(", ")}`);
    else problems.push(`unknown theme key "${key}"`);
  }
  for (const b of map.branches) {
    need(/^#[0-9a-fA-F]{6}$/.test(b.color || ""), `branch "${b.id}" needs a #rrggbb color`);
  }
  map.bands.forEach((band, i) => {
    need(typeof band.name === "string" && band.name, `band "${band.id}" needs a name`);
    need(band.when == null || (typeof band.when === "string" && band.when), `band "${band.id}" when must be text`);
    if (lore) {
      need(band.from == null && band.to == null, `lore era "${band.id}" uses its order in the list, not from/to`);
      return;
    }
    need(Number.isInteger(band.from), `band "${band.name}" needs an integer "from"`);
    need(band.to == null || band.to >= band.from, `band "${band.name}" ends before it starts`);
    const next = map.bands[i + 1];
    if (next)
      need(
        band.to != null && next.from === band.to + 1,
        `band "${band.name}" must end the year before "${next.name}" starts`,
      );
  });
  for (const item of map.items) {
    need(item.title, `item "${item.id}" needs a title`);
    need(item.when == null || (typeof item.when === "string" && item.when), `item "${item.id}" when must be text`);
    for (const t of item.toldIn || []) {
      need(
        t && /^[a-z0-9-]+$/.test(t.map || "") && /^[a-z0-9-]+$/.test(t.id || ""),
        `item "${item.id}" toldIn entries need a map id and an item id`,
      );
    }
    need(item.toldIn == null || Array.isArray(item.toldIn), `item "${item.id}" toldIn must be a list`);
    if (item.crosses != null) {
      need(lore, `item "${item.id}" has crosses; only lore events link across games`);
      need(Array.isArray(item.crosses), `item "${item.id}" crosses must be a list`);
      for (const c of Array.isArray(item.crosses) ? item.crosses : []) {
        need(
          c && SLUG.test(c.map || "") && SLUG.test(c.id || "") && c.map !== map.id,
          `item "${item.id}" crosses entries need another map's id and an item id`,
        );
        need(c && typeof c.why === "string" && c.why.trim(), `item "${item.id}" crosses entries need a "why"`);
      }
    }
    if (lore) {
      need(bandIds.has(item.band), `lore item "${item.id}" needs a known era in "band"`);
      need(Number.isFinite(item.order), `lore item "${item.id}" needs a number "order"`);
      need(item.year == null && item.date == null, `lore item "${item.id}" uses band and order, not year or date`);
    } else {
      need(item.band == null, `item "${item.id}" has a band; only lore maps place items by band`);
    }
    if (!lore) need(Number.isInteger(item.year), `item "${item.id}" needs an integer year`);
    if (!lore && item.date != null) {
      need(
        /^\d{4}(-\d{2}(-\d{2})?)?$/.test(item.date) && Number(item.date.slice(0, 4)) === item.year,
        `item "${item.id}" date must be YYYY, YYYY-MM or YYYY-MM-DD in its year`,
      );
    }
    need(branchIds.has(item.branch), `item "${item.id}" has unknown branch "${item.branch}"`);
    if (!lore) need(bandForYear(map.bands, item.year), `item "${item.id}" (${item.year}) falls outside every band`);
    if (kindIds.size)
      need(kindIds.has(item.kind), `item "${item.id}" needs a kind (one of ${[...kindIds].join(", ")})`);
    else need(item.kind == null, `item "${item.id}" has a kind but the map lists no kinds`);
    for (const ref of item.influences || []) {
      need(itemIds.has(ref), `item "${item.id}" is influenced by unknown item "${ref}"`);
    }
    for (const link of item.links || []) {
      need(/^https:\/\//.test(link.url || ""), `item "${item.id}" link must be https`);
    }
  }
  for (const trail of map.trails || []) {
    need(Array.isArray(trail.items) && trail.items.length > 0, `trail "${trail.id}" needs items`);
    for (const ref of trail.items || []) {
      need(itemIds.has(ref), `trail "${trail.id}" has unknown item "${ref}"`);
    }
  }
  return problems;
}

/* ---------- personal ratings and backups ---------- */

const SLUG = /^[a-z0-9-]+$/;
/** Longest note kept per title. */
export const MAX_NOTE = 1000;
/** Shorten to at most n UTF-16 units without splitting an emoji (a surrogate pair) in half. */
const cut = (s, n) => {
  if (s.length <= n) return s;
  const code = s.charCodeAt(n - 1);
  return s.slice(0, code >= 0xd800 && code <= 0xdbff ? n - 1 : n);
};

/**
 * Clean a ratings object read from storage or a file: { [itemId]: { score?: 1–5, note?: string } }.
 * Drops anything malformed, and entries with neither a score nor a note.
 */
export function cleanRatings(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, r] of Object.entries(raw)) {
    if (!SLUG.test(id) || !r || typeof r !== "object") continue;
    const score = Number.isInteger(r.score) && r.score >= 1 && r.score <= 5 ? r.score : null;
    const note = typeof r.note === "string" && r.note.trim() ? cut(r.note, MAX_NOTE) : null;
    if (score || note) out[id] = { ...(score && { score }), ...(note && { note }) };
  }
  return out;
}

/** A copy of `ratings` with `patch` ({score} and/or {note}; null clears) applied to one title. */
export function withRating(ratings, id, patch) {
  const next = { ...ratings };
  const cleaned = cleanRatings({ [id]: { ...ratings[id], ...patch } });
  if (cleaned[id]) next[id] = cleaned[id];
  else delete next[id];
  return next;
}

/** The file a person downloads: every map's ticks and ratings. */
export function makeBackup(maps, exportedAt) {
  return { vault: 1, exportedAt, maps };
}

/**
 * Read a backup file's text. Returns { [mapId]: { read: string[], ratings } } with anything malformed
 * dropped, or throws an Error whose message can be shown to the person.
 */
export function readBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  if (!data || data.vault !== 1 || !data.maps || typeof data.maps !== "object" || Array.isArray(data.maps)) {
    throw new Error("This isn't a Vault backup file.");
  }
  const maps = {};
  for (const [mapId, m] of Object.entries(data.maps)) {
    if (!SLUG.test(mapId) || !m || typeof m !== "object") continue;
    const read = Array.isArray(m.read) ? [...new Set(m.read.filter((x) => typeof x === "string" && SLUG.test(x)))] : [];
    const ratings = cleanRatings(m.ratings);
    if (read.length || Object.keys(ratings).length) maps[mapId] = { read, ratings };
  }
  return maps;
}

/**
 * Merge a map's saved progress with one from a file: ticks are added; for each title, the file's score and
 * note win, and a field the file doesn't have (e.g. a note) is kept.
 */
export function mergeProgress(existing, incoming) {
  const ratings = { ...existing.ratings };
  for (const [id, r] of Object.entries(incoming.ratings || {})) ratings[id] = { ...ratings[id], ...r };
  return {
    read: [...new Set([...(existing.read || []), ...(incoming.read || [])])],
    ratings,
  };
}
