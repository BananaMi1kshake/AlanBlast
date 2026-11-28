import assert from "node:assert/strict";
import test from "node:test";
import { placePiece } from "../js/game.js";
import { isPerformanceFrame } from "../js/sandbox.js";
import { performanceFixture } from "../tools/performance-fixtures.js";

test("only the explicitly isolated, same-origin diagnostic iframe enables hosted controls", () => {
  const root = "https://example.github.io/AlanBlast/";
  const host = root + "tools/performance-lab.html";
  assert.equal(isPerformanceFrame(root + "play.html?lab=performance", host), true);
  assert.equal(isPerformanceFrame(root + "play.html?lab=1", host), false);
  assert.equal(isPerformanceFrame(root + "play.html?lab=performance", root), false);
  assert.equal(isPerformanceFrame(root + "play.html?lab=performance", host.replace(".github", ".remote")), false);
  assert.equal(isPerformanceFrame(root.replace("https:", "http:") + "play.html?lab=performance", host.replace("https:", "http:")), false);
});

test("the shared comparison fixtures reproduce simultaneous clears and full clears", () => {
  for (const material of ["classic", "wood", "glitter"]) {
    const cross = placePiece(performanceFixture("cross", material), 0, 7, 0);
    assert.deepEqual([cross.rows, cross.columns, cross.fullBoardClear], [[0], [7], false]);
    const all = placePiece(performanceFixture("all", material), 0, 7, 0);
    assert.equal(all.fullBoardClear, true);
    assert.equal(all.bonus, 100);
  }
});
