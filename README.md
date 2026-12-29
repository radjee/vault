# Vault

Timeline maps of a field: what came first, what branched from what, and where to start.
Each map is one JSON file with its own look. Plain HTML, CSS and JavaScript: no build step, no
external requests, no tracking. Readers' ticks, scores (1–5) and notes are kept in their own browser (`localStorage`):
`vault:v1:<mapId>:read` holds a list of ticked ids, `vault:v1:<mapId>:ratings` holds
`{ "<itemId>": { "score": 4, "note": "…" } }`. Nothing leaves the browser. The front page can save all of it to a
file (`{ "vault": 1, "exportedAt": "…", "maps": { "<mapId>": { "read": [], "ratings": {} } } }`) and load such a
file back; loading adds ticks, and for each title the file's score and note win (a field the file doesn't have
is kept). A file can only load maps this Vault has, and if the browser refuses any write (storage full or blocked)
nothing is changed. Note for privacy: browser storage is shared by every page on the same origin, so other GitHub
Pages sites under the same account (`<user>.github.io/…`) could read these notes; a custom domain avoids that.

Maps: **Programming languages** (gold star chart), **Electronic music** (neon, condensed type,
scanlines) and **Arkham Horror: The Card Game** (every box, campaign and investigator, split by kind;
built from ArkhamDB's data with `scripts/build-arkham.py`). A **Warhammer** group holds three more:
**Warhammer 40,000** and **Age of Sigmar**, each split into games and books; 40k also has a lore timeline,
reached with its Releases / Lore switch. **World of Warcraft** covers the strategy games, every expansion and the novels. **FromSoftware** covers King's Field and
Armored Core, the Souls games, Bloodborne, Sekiro and Elden Ring with their expansions, and the comics and tabletop games, with lore
timelines for Dark Souls, Elden Ring and Bloodborne, an **All lore** page with them side by side, and the places where they meet.

## Run it

```bash
npm ci
npm start          # http://127.0.0.1:4173/
npm run check      # format, lint, unit tests (incl. every map's data)
npm run test:e2e   # browser tests, phone + desktop
```

`BASE_URL=https://… npm run test:e2e` runs the browser tests against a deployed copy.

## Add a map

1. Copy `site/maps/languages.json` to `site/maps/<id>.json` and set `"id": "<id>"`.
2. Add an entry to `site/maps/index.json` (`kicker` must say the right item and trail counts).
3. `npm test` tells you exactly what is wrong with the data.

### Lore maps

A lore map is a universe's in-world history instead of its release history. Set `"axis": "lore"`, and:

- `bands` are eras in story order: `{ "id", "name", "when"? }`, where `when` is a label such as `"Early M31"` (no
  `from`/`to`).
- Each item names its era in `band` and its place in it with a number `order` (no `year`); `when` is an optional
  in-world label.
- `toldIn: [{ "map": "<mapId>", "id": "<itemId>" }]` lists the titles that tell the event, on other maps. The card
  shows them as links, with a ✓ for ones you've ticked.
- `companion: "<mapId>"` links a lore map and its release map both ways: both show the universe's one title with a
  **Releases / Lore** switch under it. Give the lore map the same `title`, and mark its `index.json` entry
  `"hidden": true` so it has no card of its own.
  On the release map, a title's card lists the events it tells under **Its story**, by lore timeline, once you've
  ticked it.
- A release map can have several lore timelines, one per game: list them, `companion: ["<loreId>", …]`, and give each
  lore map `companion: "<releaseId>"` and its game's title. The switch then reads **Releases / Dark Souls lore / …**,
  and the lore page's breadcrumb leads back to the release map. With two or more, the switch adds **All lore**
  (`#/<releaseId>/lore`): every lore timeline side by side, era by era, and the links between them.
- `crosses: [{ "map": "<loreId>", "id": "<itemId>", "why": "…" }]` links a lore event to an event on another lore
  timeline (a character who comes back, say). Write it once, on either event; both cards show it under
  **In another game**. Its `why` stays hidden until both events can be read.
- Lore events can have `influences` too: a line from an event to what it leads to. A line touching a hidden event is
  grey. Lore events take no score or note; ticks still work.

Spoilers: an event with `toldIn` stays hidden (grey, titled "Hidden event", not found by search) until you tick one of
the titles that tell it, or press **Show spoilers** (remembered in `vault:v1:spoilers`). `npm test` checks that every
`toldIn`, `crosses` and `companion` points at a map and an item that exist, and that companions name each other.

### Groups

Several maps can sit together under one card on the index. List the group in `site/maps/index.json`
and point each map entry at it:

```json
"groups": [{ "id": "warhammer", "title": "Warhammer", "subtitle": "…", "accent": "#d4553f" }],
"maps": [{ "id": "warhammer-40k", "group": "warhammer", "kicker": "68 titles · 5 trails", "title": "…" }]
```

The group gets its own page (`#/?g=warhammer`), and its maps show `Vault / Warhammer /` in the
breadcrumb. `npm test` checks that every group exists, is used, and that ids are unique.

### Map format

| Key                                     | What it is                                                                                                                                                                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `title`, `badge`                  | Slug, heading, optional small tag (e.g. "Beta").                                                                                                                                                                                                                                                                          |
| `noun`                                  | `{ "one": "book", "many": "books" }`, used in counts.                                                                                                                                                                                                                                                                     |
| `readWord`, `tickLabel`                 | "read" / "Mark as read": wording of the tick.                                                                                                                                                                                                                                                                             |
| `intro`, `howTo`, `about[]`, `offMap[]` | Text above the map, in the empty card, and below the map.                                                                                                                                                                                                                                                                 |
| `branches[]`                            | `{ id, name, color: "#rrggbb", description }`: a star's colour.                                                                                                                                                                                                                                                           |
| `bands[]`                               | `{ id, name, from, to }`: eras down the page. Contiguous; the last `to` may be `null`.                                                                                                                                                                                                                                    |
| `items[]`                               | `{ id, title, creator, year, date, branch, kind, blurb, note, influences: [ids], parts: [{title, year}], links: [{label, url}] }`. A `note` marks a placement readers argue about (✦). Links must be https.                                                                                                               |
| `date` (item)                           | Optional `YYYY`, `YYYY-MM` or `YYYY-MM-DD` in the item's year. Orders items within a year (then kind order, then title), so a box sits next to what came in it.                                                                                                                                                           |
| `relations`                             | Optional `{ "from": "Comes in", "to": "Contains" }`: renames the card's "Came from" / "Led to" lists for maps where `influences` means something else.                                                                                                                                                                    |
| `partsLabel`                            | Heading for an item's `parts` ("First 3 books", "Milestones").                                                                                                                                                                                                                                                            |
| `kinds[]`                               | Optional. `{ id, name, one, many, shape }`: types of item in one map ("Games" / "Books"). Readers get an _All / Games / Books_ switch, and counts, eras and trails follow it. `shape` is `circle` (default), `diamond` or `square`. A kind may set its own `partsLabel`. When a map has kinds, every item needs a `kind`. |
| `trails[]`                              | `{ id, name, description, items: [ids], start }`. The trail with `start: true` is "Start here".                                                                                                                                                                                                                           |
| `theme`                                 | Per-map look, below.                                                                                                                                                                                                                                                                                                      |

### Theme

Colours must be `#rrggbb` or `#rrggbbaa`; anything else is ignored (and flagged by `npm test`).

| Key                          | Default              |                                                           |
| ---------------------------- | -------------------- | --------------------------------------------------------- |
| `accent`, `accentInk`        | `#e8c37a`, `#1a1408` | Buttons, trails, highlights; text on accent.              |
| `bg`, `bg2`, `line`, `line2` | near-black           | Page, cards, rules.                                       |
| `text`, `muted`, `faint`     | warm greys           | Text levels.                                              |
| `glowA`, `glowB`             | soft gold / blue     | The two background glows.                                 |
| `display`                    | `serif`              | `serif`, `sans`, `mono`, `condensed` (system fonts only). |
| `texture`                    | `none`               | `none`, `stars`, `grid`, `scanlines`.                     |

## Deploys

CI (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`: format, lint,
unit tests, browser tests at phone and desktop sizes, gitleaks and zizmor. Only a push to `main` where
all of them pass deploys `site/` to GitHub Pages.

## Repository settings this relies on

These live in GitHub, not in the repo, and must be set once:

- **Pages**: Settings → Pages → Source: _GitHub Actions_.
- **Branch ruleset on `main`**: require a pull request, and require the status checks
  _Format, lint, unit tests_, _Browser tests (phone + desktop)_, _Secret scan (gitleaks)_ and
  _Workflow audit (zizmor)_, and allow squash merges only. Without required checks, Dependabot
  auto-merge would merge at once.
- **Allow auto-merge**: Settings → General. Needed by `dependabot-automerge.yml`.
- **Tag ruleset on `v*`**: block updates and deletions, so a version tag can't be moved.

## Versions

Tag a release by hand after a deploy you are happy with:

```bash
git switch main && git pull
git tag -a v2026.12.17 -m "Release 2026.12.17"
git push origin v2026.12.17
```

## Go back to yesterday's version

1. Find the version: `git tag --sort=-creatordate | head`.
2. Make a revert PR that puts `main` back to it:
   ```bash
   git switch -c rollback main
   git restore --source=<tag> --staged --worktree -- .
   git commit -m "Roll back to <tag>"
   git push -u origin rollback
   gh pr create --fill
   ```
3. Merge it once CI is green; the deploy job publishes the old version.

In an emergency, open Actions → CI, find the last green run on `main` for the commit the tag points
to, and re-run its **Deploy to GitHub Pages** job. That publishes the old version at once, without a
PR; follow up with step 2 so `main` matches what is live.
