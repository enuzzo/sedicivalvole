import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { NEWS_CHAPTERS, NEWS_ID, NEWS_SEEN_ENTRY, SPLASH_ITEMS, newsOpensAtStart, newsSeen, rememberNews } from "../src/news/news-model.js";
import { FLUX_ENVIRONMENTS } from "../src/flux-environments.js";
import { readyScoreGenres } from "../src/score/genres.js";
import { isEngineProfile } from "../src/engine/catalogue.js";

const memory = (start = {}) => ({ data: { ...start }, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; } });
const refused = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };

test("every news item shows a picture that exists and starts something that exists", () => {
  const items = NEWS_CHAPTERS.flatMap((chapter) => chapter.items);
  for (const chapter of NEWS_CHAPTERS) assert.equal(new Set(chapter.items.map(({ id }) => id)).size, chapter.items.length);
  for (const { id, title, text, image, launch } of items) {
    const file = new URL(`../public${image}`, import.meta.url);
    assert.ok(existsSync(file), `${id}: ${image}`);
    assert.ok(statSync(file).size < 120_000, `${id}: the picture is heavy for a mobile connection`);
    assert.ok(title.length <= 24 && text.length <= 150, `${id}: too long to read at a glance`);
    if (launch.mode === "engine") assert.ok(isEngineProfile(launch.engineProfileId), id);
    else {
      assert.ok(readyScoreGenres().some((genre) => genre.id === launch.scoreId), id);
      assert.ok(FLUX_ENVIRONMENTS.some((environment) => environment.id === launch.environmentId), id);
    }
  }
  for (const { id, build } of items) if (build) assert.match(build, /^20\d{6}-\d{4}$/, id);
  assert.ok(NEWS_CHAPTERS.find(({ id }) => id === "earlier").items.every(({ build }) => build), "earlier things name their build");
  assert.equal(SPLASH_ITEMS.length, 4);
  for (const { short, action } of SPLASH_ITEMS) assert.ok(short.length <= 32 && action.length <= 16);
  assert.equal(new Set(SPLASH_ITEMS.map(({ action }) => action)).size, 4, "each poster says what it starts");
  for (const chapter of NEWS_CHAPTERS) assert.ok(chapter.items.length <= 5, "the list shows five rows without scrolling");
});

test("the splash opens once per release and never interrupts a scripted browser", () => {
  const storage = memory();
  assert.equal(newsOpensAtStart({ storage }), true);
  assert.equal(newsOpensAtStart({ storage, automated: true }), false);
  rememberNews(storage);
  assert.equal(storage.data[NEWS_SEEN_ENTRY], NEWS_ID);
  assert.equal(newsOpensAtStart({ storage }), false);
  assert.equal(newsOpensAtStart({ storage, automated: true, search: "?news=1" }), true);
  assert.equal(newsOpensAtStart({ storage: memory({ [NEWS_SEEN_ENTRY]: "an older release" }) }), true);
  assert.equal(newsSeen(refused), false);
  assert.doesNotThrow(() => rememberNews(refused));
});
