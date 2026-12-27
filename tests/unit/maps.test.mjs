// Every map file in site/maps must be valid, and listed in index.json with matching counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { validateMap, validateIndex } from "../../site/js/lib.js";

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
