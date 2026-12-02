import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { levelUrl } from "../js/adventure-view.js";

test("the offline app shell caches and routes game and progress pages under the project URL", async () => {
  const scope = "https://example.test/AlanBlast/";
  const handlers = new Map();
  const files = new Set();
  const cachesByName = new Set([`${scope}old`, `alanblox:${scope}:shell-22`]);
  let claimed = false;
  let skipped = 0;
  const cache = {
    async addAll(requests) { requests.forEach(request => files.add(request.url)); },
    async add(request) { files.add(request.url); },
    async match(request) {
      const url = request.url ?? String(request);
      if (files.has(url)) return { url, json: async () => ({}) };
    },
  };
  runInNewContext(await readFile(new URL("../sw.js", import.meta.url), "utf8"), {
    self: { registration: { scope }, skipWaiting: async () => { skipped++; }, clients: { claim() { claimed = true; } }, addEventListener: (type, listener) => handlers.set(type, listener) },
    URL, Request, caches: { open: async name => { cachesByName.add(name); return cache; },
      keys: async () => [...cachesByName], delete: async name => cachesByName.delete(name) }, fetch: async () => { throw Error("offline"); },
  });
  let installed;
  handlers.get("install")({ waitUntil: work => { installed = work; } });
  await installed;
  let activated;
  handlers.get("activate")({ waitUntil: work => { activated = work; } });
  await activated;
  assert.equal(claimed, true);
  const message = handlers.get("message");
  let activationRequest;
  const event = { data: { type: "activate-update" }, waitUntil: work => { activationRequest = work; } };
  message({ ...event, source: { url: "https://example.test/another-project/" } });
  assert.equal(skipped, 0);
  message({ ...event, source: { url: scope + "index.html" } });
  await activationRequest;
  assert.equal(skipped, 1);
  assert.deepEqual([...cachesByName], [`${scope}old`, `alanblox:${scope}:shell-23`]);

  async function fetchFromWorker(path, mode = "navigate") {
    let response;
    handlers.get("fetch")({ request: { method: "GET", mode, url: new URL(path, scope).href },
      respondWith: work => { response = work; } });
    return (await response)?.url;
  }
  assert.equal(await fetchFromWorker("./"), scope + "index.html");
  assert.equal(await fetchFromWorker("./play.html?new=1"), scope + "play.html");
  assert.equal(await fetchFromWorker("./play.html?mode=random"), scope + "play.html");
  assert.equal(await fetchFromWorker("./js/dealers/clear-priority.js", "cors"), scope + "js/dealers/clear-priority.js");
  for (const file of ["canvas-game.css", "js/canvas-surface.js", "js/canvas-colors.js", "js/graphics.js", "js/placement-assistance.js",
    "assets/game-tiles/classic.webp", "assets/game-tiles/glitter.webp"]) {
    assert.equal(await fetchFromWorker("./" + file, "cors"), scope + file);
  }
  assert.equal(await fetchFromWorker("./adventure.html"), scope + "adventure.html");
  assert.equal(await fetchFromWorker("./daily.html?date=2026-11-03"), scope + "daily.html");
  assert.equal(await fetchFromWorker("./progress.html?view=materials"), scope + "progress.html");
  assert.equal(await fetchFromWorker("./play.html?mode=tutorial"), scope + "play.html");
  assert.equal(await fetchFromWorker("./challenges/daily-v1.json", "cors"), scope + "challenges/daily-v1.json");
  assert.equal(await fetchFromWorker("./challenges/tutorial.json", "cors"), scope + "challenges/tutorial.json");
  const replay = levelUrl("loom-open-seam", { replay: true });
  assert.equal(new URL(replay, scope).searchParams.get("replay"), "1");
  assert.equal(await fetchFromWorker(replay), scope + "play.html");
  assert.equal(await fetchFromWorker("./adventure/levels.json", "cors"), scope + "adventure/levels.json");
  assert.equal(await fetchFromWorker("./js/hand-worker.js", "cors"), scope + "js/hand-worker.js");
  for (const file of ["gameplay.css", "settings.css", "viewport.css", "js/material-picker.js", "js/play-viewport.js", "js/drag-geometry.js", "js/pager.js", "js/preview-state.js", "js/shapes/catalog.js", "js/shapes/packs.js", "js/rules/registry.js", "js/engine/deal.js", "js/engine/transition.js", "js/engine/masks.js"]) {
    assert.equal(await fetchFromWorker("./" + file, "cors"), scope + file);
  }
  assert.ok(!files.has(scope + "tools/adventure-editor.html"));
  assert.ok(!files.has(scope + "tools/canvas-lab.html"));
  assert.ok(!files.has(scope + "tools/shape-catalog.html"));
  assert.ok(!files.has(scope + "js/shapes/experimental.js"));
  assert.ok(!files.has(scope + "js/shapes/weights.js"));
  assert.equal(await fetchFromWorker("./tools/gameplay-lab.html?playtest=1"), scope + "tools/gameplay-lab.html");
  for (const file of ["js/build-info.js", "js/dealers/v4.js", "js/dealers/generous.js", "tools/generation-playtest.js"]) {
    assert.equal(await fetchFromWorker("./" + file, "cors"), scope + file);
  }
  assert.equal(await fetchFromWorker("./tools/performance-lab.html"), scope + "tools/performance-lab.html");
  for (const file of ["tools/performance-lab.js", "tools/performance-fixtures.js", "tools/board-bitmap.js",
    "performance.css", "js/performance-ui.js", "js/performance-monitor.js", "js/performance-report.js", "js/performance-effects.js"]) {
    assert.equal(await fetchFromWorker("./" + file, "cors"), scope + file);
  }
});
