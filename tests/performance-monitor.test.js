import assert from "node:assert/strict";
import test from "node:test";
import { createPerformanceMonitor, timingStats } from "../js/performance-monitor.js";
import { createSaveBuffer } from "../js/save-buffer.js";
import { saveProgress } from "../js/storage.js";
import { createGame } from "../js/game.js";

function testClock() {
  let time = 10;
  let id = 0;
  const frames = new Map();
  const page = {
    document: new EventTarget(), performance: { now: () => time, timeOrigin: 100000 },
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(handle) { frames.delete(handle); },
  };
  function advance(ms, animate = false) {
    time += ms;
    if (!animate) return;
    const next = [...frames.values()];
    frames.clear();
    for (const callback of next) callback(time);
  }
  function visibility(hidden) {
    page.document.hidden = hidden;
    page.document.dispatchEvent(new Event("visibilitychange"));
  }
  return { page, frames, advance, visibility };
}

test("performance timing is bounded and long hidden intervals do not count as slow frames", () => {
  const { page, frames, advance, visibility } = testClock();
  const trace = createPerformanceMonitor(page);
  let displayUpdates = 0;
  trace.watch(() => { displayUpdates++; });
  advance(10, true);
  trace.pointer(100018);
  trace.pointer(19);
  trace.release(19);
  advance(40, true);
  assert.equal(trace.snapshot().timings.pointer.p50, 42);
  assert.equal(trace.snapshot().timings.release.p50, 41);
  assert.deepEqual(trace.snapshot().framesOverMs, { 16.7: 1, 20: 1, 33.3: 1, 50: 0 });
  visibility(true);
  assert.equal(frames.size, 0);
  advance(10000);
  visibility(false);
  advance(20, true);
  assert.equal(trace.snapshot().worstFrameMs, 40);
  for (let i = 0; i < 1000; i++) {
    advance(10, true);
    trace.event("move");
  }
  const report = trace.stop();
  assert.equal(report.frameTotal, 1001);
  assert.deepEqual(report.timings.frame, { n: 720, p50: 10, p95: 10, p99: 10, max: 10 });
  assert.equal(report.events.length, 64);
  assert.equal(report.fps.rolling, 100);
  assert.equal(displayUpdates, 20);
  assert.equal(frames.size, 0);
  const start = trace.start();
  advance(5);
  trace.finish("drag", start);
  assert.equal(trace.snapshot().timings.drag, null);
});

test("duration summary is numeric and null only when no samples exist", () => {
  assert.equal(timingStats([]), null);
  assert.deepEqual(timingStats([0, 7, 2, 2]), { n: 4, p50: 2, p95: 7, p99: 7, max: 7 });
});

test("instrumenting real save serialization preserves the persisted bytes and flush contract", () => {
  const data = new Map();
  const storage = createSaveBuffer({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
  const { page } = testClock();
  const trace = createPerformanceMonitor(page);
  const game = createGame();
  storage.instrument(trace);
  saveProgress(game, 42, storage, "classic");
  assert.equal(data.size, 0);
  assert.equal(storage.flush(), "saved");
  assert.equal(data.get("alanblox.classic.v2"), JSON.stringify({ version: 2, rules: "clear-priority-v1", game, highScore: 42 }));
  assert.equal(trace.stop().timings.save.n, 1);
});
