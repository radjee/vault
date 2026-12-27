# Builds site/maps/arkham-horror.json from ArkhamDB's public data (facts only) plus hand-written blurbs.
#
# Refresh when new boxes come out (add them to `boxes` / `campaigns` below first):
#   mkdir -p /tmp/arkhamdb
#   curl -sS -o /tmp/arkhamdb/packs.json https://arkhamdb.com/api/public/packs/
#   curl -sS -o /tmp/arkhamdb/cards.json https://arkhamdb.com/api/public/cards/
#   python3 -I scripts/build-arkham.py /tmp/arkhamdb site/maps/arkham-horror.json
#   npx prettier --write site/maps && npm test
# Then update the item and trail counts in site/maps/index.json if they changed.
import json, sys, unicodedata, re
data_dir, out = sys.argv[1], sys.argv[2]
packs = {p["code"]: p for p in json.load(open(f"{data_dir}/packs.json"))}
cards = json.load(open(f"{data_dir}/cards.json"))

def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
def year(code): return int(packs[code]["available"][:4])
def date(code): return packs[code]["available"][:10]

# Boxes (expansions). Older cycles: the original deluxe box; their 2022-24 re-release years are from Wikipedia.
boxes = [
  ("core", "Core Set", "The box that starts it all: five investigators, the first campaign and the basic card pool.", None),
  ("dwl", "The Dunwich Legacy (deluxe)", "Five new investigators and the first two scenarios of The Dunwich Legacy; the campaign goes on in six mythos packs.", 2022),
  ("ptc", "The Path to Carcosa (deluxe)", "Six new investigators and the opening of The Path to Carcosa; the rest comes in six mythos packs.", 2022),
  ("tfa", "The Forgotten Age (deluxe)", "Five new investigators and the start of The Forgotten Age; continued in six mythos packs.", 2023),
  ("tcu", "The Circle Undone (deluxe)", "Six new investigators and the start of The Circle Undone; continued in six mythos packs.", 2023),
  ("tde", "The Dream-Eaters (deluxe)", "Five new investigators and the start of The Dream-Eaters; continued in six mythos packs.", 2024),
  ("tic", "The Innsmouth Conspiracy (deluxe)", "Five new investigators and the start of The Innsmouth Conspiracy; the last cycle sold as deluxe plus mythos packs.", 2024),
  ("nat", "Investigator Starter Decks", "Five ready-to-play decks, one per class, each led by a new investigator.", None),
  ("rcore", "Revised Core Set", "A reprint of the Core Set with a fuller card pool, so one copy is enough to build decks.", None),
  ("eoep", "Edge of the Earth Investigator Expansion", "The investigators and player cards for Edge of the Earth: the first cycle sold as two boxes.", None),
  ("eoec", "Edge of the Earth Campaign Expansion", "Every scenario of Edge of the Earth in one box.", None),
  ("tskp", "The Scarlet Keys Investigator Expansion", "The investigators and player cards for The Scarlet Keys.", None),
  ("tskc", "The Scarlet Keys Campaign Expansion", "Every scenario of The Scarlet Keys in one box.", None),
  ("fhvp", "The Feast of Hemlock Vale Investigator Expansion", "The investigators and player cards for The Feast of Hemlock Vale.", None),
  ("fhvc", "The Feast of Hemlock Vale Campaign Expansion", "Every scenario of The Feast of Hemlock Vale in one box.", None),
  ("tdcp", "The Drowned City Investigator Expansion", "The investigators and player cards for The Drowned City.", None),
  ("tdcc", "The Drowned City Campaign Expansion", "Every scenario of The Drowned City in one box.", None),
  ("core_2026", "Core Set (2026)", "A new edition of the Core Set with five investigators: four who first appeared in earlier boxes, and Isabelle Barnes, who is new.", None),
]
box_id = {c: ("box-" + slug(c)) for c, *_ in boxes}
box_id["nat"] = "box-starters-2020"
items = []
for code, title, blurb, rerelease in boxes:
    it = {"id": box_id[code], "title": title, "year": year(code), "date": date(code), "branch": "box", "kind": "box", "blurb": blurb}
    if rerelease:
        it["parts"] = [{"title": "Re-released as an Investigator Expansion and a Campaign Expansion", "year": rerelease}]
    items.append(it)
# 2026 starter decks: one box for the wave
starters26 = [p for p in packs.values() if p.get("cycle_position") == 61]
y26 = min(int(p["available"][:4]) for p in starters26)
d26 = min(p["available"][:10] for p in starters26)
items.append({"id": "box-starters-2026", "title": "Investigator Starter Decks (2026)", "year": y26, "date": d26, "branch": "box", "kind": "box",
              "blurb": "A second wave of ready-to-play starter decks, each led by an investigator."})
for p in starters26: box_id[p["code"]] = "box-starters-2026"
for c in ("har", "win", "jac", "ste"): box_id[c] = "box-starters-2020"

# Campaigns: where each is played from, and (older cycles) its mythos packs from ArkhamDB.
campaigns = [
  ("night-of-the-zealot", "Night of the Zealot", "core", 1, "Three scenarios against a cult hiding in Arkham: the campaign in the Core Set.", None),
  ("the-dunwich-legacy", "The Dunwich Legacy", "dwl", 2, "Missing faculty of Miskatonic University lead out to the village of Dunwich and what was born there.", None),
  ("the-path-to-carcosa", "The Path to Carcosa", "ptc", 3, "A performance of the play The King in Yellow, and a reality that starts to come apart.", None),
  ("the-forgotten-age", "The Forgotten Age", "tfa", 4, "An expedition into the jungle after ruins, poison and time itself.", None),
  ("the-circle-undone", "The Circle Undone", "tcu", 5, "Disappearances in Arkham, a secretive lodge, and a coven whose circle was broken.", None),
  ("the-dream-eaters", "The Dream-Eaters", "tde", 6, "Two linked halves: one in the waking world, one in the Dreamlands.", "Can be played as two short campaigns or as one; placed once, at its deluxe box."),
  ("the-innsmouth-conspiracy", "The Innsmouth Conspiracy", "tic", 7, "Lost memories and a decaying fishing town on the Massachusetts coast.", None),
  ("edge-of-the-earth", "Edge of the Earth", "eoec", 8, "An expedition to Antarctica and what waits under the ice.", None),
  ("the-scarlet-keys", "The Scarlet Keys", "tskc", 9, "A globe-trotting campaign of agents and secrets, played across a map of the world.", None),
  ("the-feast-of-hemlock-vale", "The Feast of Hemlock Vale", "fhvc", 10, "A few days on an island village before its feast, where the time of day matters.", None),
  ("the-drowned-city", "The Drowned City", "tdcc", 11, "The eleventh campaign, sold as a Campaign Expansion with a matching Investigator Expansion.", None),
]
for cid, title, code, cyc, blurb, note in campaigns:
    it = {"id": cid, "title": title, "year": year(code), "date": date(code), "branch": "campaign", "kind": "campaign",
          "blurb": blurb, "influences": [box_id[code]]}
    if note: it["note"] = note
    # Cycles 2-7 came as a deluxe box plus six mythos packs (positions 2-7). Their later
    # re-release boxes share those positions but are named "... Expansion", so skip them by name.
    mythos = []
    if 2 <= cyc <= 7:
        mythos = sorted(
            (p for p in packs.values()
             if p.get("cycle_position") == cyc and 2 <= p["position"] <= 7 and not p["name"].endswith("Expansion")),
            key=lambda p: p["position"])
        assert len(mythos) == 6, f"{title}: expected 6 mythos packs, got {len(mythos)}"
    if mythos:
        it["parts"] = [{"title": p["name"], "year": int(p["available"][:4])} for p in mythos]
    items.append(it)

# Investigators: first printing of each name, from the boxes above only.
first = {}
for c in cards:
    if c.get("type_code") != "investigator" or c.get("hidden"): continue
    if c.get("duplicate_of_code") or c.get("alternate_of_code"): continue
    if c["pack_code"] not in box_id: continue
    p = packs[c["pack_code"]]
    k = c["name"]
    if k not in first or p["available"] < packs[first[k]["pack_code"]]["available"]:
        first[k] = c
for name, c in first.items():
    it = {"id": slug(name), "title": name, "creator": c.get("subname") or None, "year": year(c["pack_code"]), "date": date(c["pack_code"]),
          "branch": c["faction_code"], "kind": "investigator", "influences": [box_id[c["pack_code"]]]}
    items.append({k: v for k, v in it.items() if v is not None})

ids = {i["id"] for i in items}
assert len(ids) == len(items), "duplicate ids"
inv = [i for i in items if i["kind"] == "investigator"]
def present(*xs): return [x for x in xs if x in ids]
m = {
  "id": "arkham-horror",
  "title": "Arkham Horror: The Card Game",
  "badge": "Beta",
  "noun": {"one": "entry", "many": "entries"},
  "readWord": "played",
  "tickLabel": "I have played this",
  "intro": "Ten years of Arkham Horror: The Card Game: every box, every campaign and every investigator, from the 2016 Core Set on. Time runs down the page. Boxes are squares, campaigns diamonds, investigators circles in their class colour; a line runs from a box to what comes in it. Switch to one kind at a time, or follow a trail.",
  "howTo": "Squares are boxes, diamonds campaigns, circles investigators in their class colour. A line runs from a box to the campaign and investigators that come in it.",
  "relations": {"from": "Comes in", "to": "Contains"},
  "kinds": [
    {"id": "box", "name": "Expansions", "one": "expansion", "many": "expansions", "shape": "square", "partsLabel": "Also released as"},
    {"id": "campaign", "name": "Campaigns", "one": "campaign", "many": "campaigns", "shape": "diamond", "partsLabel": "Mythos packs"},
    {"id": "investigator", "name": "Investigators", "one": "investigator", "many": "investigators"},
  ],
  "theme": {"accent": "#a3d977", "accentInk": "#0b1306", "bg": "#070a08", "bg2": "#0e1410", "line": "#1c261f", "line2": "#2a382e",
            "text": "#e6ece3", "muted": "#9fae9f", "faint": "#6a786c", "glowA": "#a3d97712", "glowB": "#6b3fa01c",
            "display": "serif", "texture": "grid"},
  "branches": [
    {"id": "box", "name": "Boxes", "color": "#d9c79a", "description": "Core sets, deluxe boxes, expansions and starter decks."},
    {"id": "campaign", "name": "Campaigns", "color": "#a3d977", "description": "A run of linked scenarios."},
    {"id": "guardian", "name": "Guardian", "color": "#4d8fe8", "description": "Fighters and protectors."},
    {"id": "seeker", "name": "Seeker", "color": "#e6a53a", "description": "Scholars and investigators of clues."},
    {"id": "rogue", "name": "Rogue", "color": "#3dbb7c", "description": "Tricksters, gamblers, criminals."},
    {"id": "mystic", "name": "Mystic", "color": "#a174e0", "description": "Spellcasters."},
    {"id": "survivor", "name": "Survivor", "color": "#e05656", "description": "Scrappy and hard to kill."},
    {"id": "neutral", "name": "Neutral", "color": "#a7b0a8", "description": "Investigators outside the five classes."},
  ],
  "bands": [
    {"id": "first", "name": "The first boxes", "from": 2016, "to": 2017},
    {"id": "packs", "name": "Deluxe boxes and mythos packs", "from": 2018, "to": 2020},
    {"id": "two-boxes", "name": "Two boxes per campaign", "from": 2021, "to": 2023},
    {"id": "now", "name": "New editions", "from": 2024, "to": None},
  ],
  "items": items,
  "trails": [
    {"id": "start-here", "name": "Start here", "start": True, "description": "The Core Set, its campaign and two of its investigators, then the first big campaign.",
     "items": present("box-core", "night-of-the-zealot", "roland-banks", "daisy-walker", "the-dunwich-legacy")},
    {"id": "campaigns", "name": "Every campaign, in order", "description": "Each campaign by release.", "items": [c[0] for c in campaigns]},
    {"id": "core-five", "name": "The Core Set five", "description": "One investigator per class, from the first box.",
     "items": present("roland-banks", "daisy-walker", "skids-o-toole", "agnes-baker", "wendy-adams")},
    {"id": "starters", "name": "Ready to play", "description": "Starter decks: no deckbuilding needed.",
     "items": present("box-starters-2020", "nathaniel-cho", "harvey-walters", "winifred-habbamock", "jacqueline-fine", "stella-clark")},
    {"id": "two-boxes", "name": "Campaigns in two boxes", "description": "Since Edge of the Earth, each cycle comes as an Investigator Expansion and a Campaign Expansion.",
     "items": present("box-eoep", "box-eoec", "box-tskp", "box-tskc", "box-fhvp", "box-fhvc", "box-tdcp", "box-tdcc")},
  ],
  "about": [
    "An unofficial fan guide. Arkham Horror: The Card Game is published by Fantasy Flight Games; this map is not affiliated with or endorsed by them.",
    "Release years and investigator lists come from ArkhamDB (arkhamdb.com); the re-release years of the older cycles come from Wikipedia. Years are first releases; each investigator is placed at the box it first came in. Blurbs are our own.",
  ],
  "offMap": [
    {"title": "Return to… boxes", "note": "upgrade kits for the older campaigns"},
    {"title": "Standalone scenarios", "note": "Curse of the Rougarou, Carnevale of Horrors and the others; they would deserve their own trail"},
    {"title": "Parallel investigators and novella investigators", "note": "alternate versions of investigators already on the map"},
    {"title": "Children of Blood (2026)", "note": "too new to place here yet"},
  ],
}
json.dump(m, open(out, "w"), ensure_ascii=False, indent=2)
print(len(items), "items:", {k: sum(1 for i in items if i["kind"] == k) for k in ("box", "campaign", "investigator")})
