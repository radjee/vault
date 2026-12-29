// Every map file in site/maps must be valid, and listed in index.json with matching counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { validateMap, validateIndex, companionIds } from "../../site/js/lib.js";

const dir = new URL("../../site/maps/", import.meta.url);
const index = JSON.parse(await readFile(new URL("index.json", dir), "utf8"));
const files = (await readdir(dir)).filter((f) => f.endsWith(".json") && f !== "index.json");

test("index.json is valid (groups, unique ids)", () => {
  assert.deepEqual(validateIndex(index), []);
});

test("every map file is listed in index.json and vice versa", () => {
  assert.deepEqual(index.maps.map((m) => `${m.id}.json`).sort(), [...files].sort());
});

for (const file of files) {
  test(`maps/${file} is valid`, async () => {
    const map = JSON.parse(await readFile(new URL(file, dir), "utf8"));
    assert.equal(`${map.id}.json`, file, "file name must match map id");
    assert.deepEqual(validateMap(map), []);
    const entry = index.maps.find((m) => m.id === map.id);
    if (entry.kicker) {
      assert.match(entry.kicker, new RegExp(`^${map.items.length} `), "index kicker item count is stale");
      assert.match(
        entry.kicker,
        new RegExp(` ${(map.trails || []).length} trails?$`),
        "index kicker trail count is stale",
      );
    }
  });
}

test("links between maps point at maps and items that exist", async () => {
  const maps = new Map();
  for (const file of files) {
    const map = JSON.parse(await readFile(new URL(file, dir), "utf8"));
    maps.set(map.id, map);
  }
  const problems = [];
  for (const map of maps.values()) {
    for (const id of companionIds(map)) {
      const other = maps.get(id);
      if (!other) problems.push(`${map.id}: companion "${id}" is not a map`);
      else if (!companionIds(other).includes(map.id)) {
        problems.push(`${map.id}: "${other.id}" doesn't name it as its companion`);
      }
    }
    for (const item of map.items) {
      for (const c of item.crosses || []) {
        const other = maps.get(c.map);
        if (!other || other.axis !== "lore")
          problems.push(`${map.id}/${item.id}: crosses to "${c.map}", not a lore map`);
        else if (!other.items.some((i) => i.id === c.id)) {
          problems.push(`${map.id}/${item.id}: crosses to "${c.map}/${c.id}", which isn't on that map`);
        }
      }
      for (const t of item.toldIn || []) {
        const other = maps.get(t.map);
        if (!other) problems.push(`${map.id}/${item.id}: told in unknown map "${t.map}"`);
        else if (!other.items.some((i) => i.id === t.id)) {
          problems.push(`${map.id}/${item.id}: told in "${t.map}/${t.id}", which isn't on that map`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});
