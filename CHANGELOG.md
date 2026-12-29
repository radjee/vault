# Changelog

## Unreleased

- New lore timeline: Bloodborne (16 events in three eras: before the Hunt, the night of the Hunt, and The Old Hunters'
  Hunter's Nightmare), reached from the FromSoftware map and shown on its All lore page (#14).
- FromSoftware's lore together: an **All lore** page shows the Dark Souls and Elden Ring timelines side by side, and
  where they meet. Two sourced links so far: Nightreign's The Forsaken Hollows brings back Artorias and the Demon
  Prince from Dark Souls. Each event's card shows its links under "In another game", and a game's card now groups
  its story under "Its story", with a link to its lore timeline (#14).
- New lore timeline: Elden Ring (20 events: Marika, the Shattering, the Tarnished's journey, Shadow of the Erdtree,
  and Nightreign's other timeline as its own era).
- Lore events are joined by lines (an event to what it leads to) in Dark Souls and Elden Ring. Lines and links to a
  hidden event are grey.
- Lore events no longer take a score or note.
- New lore timeline: Dark Souls (20 events in five eras, from the Age of Ancients to the Ringed City), reached from
  the FromSoftware map. A release map can now have several lore timelines, one per game.
- New map: FromSoftware (30 video games, 2 tabletop games, 3 comics): King's Field and Armored Core, the Souls games, Bloodborne,
  Sekiro and Elden Ring with their expansions, other games, and the comics and tabletop games. The first step of #14.
- A universe with a lore timeline keeps one title, with a Releases / Lore switch under it; the lore timeline no
  longer has its own card on the index or a "Trial" badge.
- Lore maps: a universe's in-world history by era, each event linked to the titles that tell it, hidden until you
  tick one of them (or show spoilers). First one: Warhammer 40,000, from the Great Crusade through the Horus Heresy and
  beyond (#15).
- Your score and note: give any title 1–5 stars and a note, kept in this browser and shown on the map. Save
  every map's ticks and ratings to a file from the front page, and load them back (#11).
- New map: World of Warcraft (25 games, 32 books): the strategy games, every expansion, other games and the
  novels. Years from Wikipedia, authors from Open Library.
- Map groups: several maps can sit under one card on the index, with a group page and a breadcrumb
  (`Vault / Warhammer / …`).
- New maps in a Warhammer group: Warhammer 40,000 (40 games, 28 books) and Age of Sigmar (11 games,
  15 books), each with its own theme. Facts checked against Wikipedia and Open Library.
- New map: Arkham Horror: The Card Game, with 19 boxes, 11 campaigns and 67 investigators, split by kind.
  Release facts come from ArkhamDB's public data (`scripts/build-arkham.py`).
- Engine: items may carry an exact `date` to order them within a year; a map may rename the card's
  link lists (`relations`); a kind may set its own `partsLabel`; the card no longer repeats a branch
  that matches the kind.
- On phones the kind switch is one row that scrolls sideways, with the chosen kind in view.
- Item kinds: a map can list kinds (e.g. games and books); readers switch between _All_ and one kind,
  and counts, eras and trails follow. Each kind can give its stars a shape (circle, diamond, square).
- First version: data-driven timeline map engine with trails, branch key, filter, per-star cards,
  ticks saved in the browser, and per-map themes (colours, display font, backdrop texture).
- Sample maps: Programming languages, Electronic music.
- CI: format, lint, unit and data tests, browser tests (phone + desktop), gitleaks, zizmor;
  deploy to GitHub Pages after CI passes; Dependabot with grouped minor/patch updates and auto-merge.
- Keyboard focus stays on the star, tick or branch chip after each action; Escape returns focus to the star.
- The "Skip to content" link no longer breaks the page; a slow map load can no longer replace a newer one.
- Dependabot auto-merge only for minor and patch updates it can identify; rollback works with merge commits.
