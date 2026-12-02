import assert from "node:assert/strict";
import test from "node:test";
import { placePiece } from "../js/game.js";
import { isPerformanceFrame } from "../js/sandbox.js";
import { performanceFixture, PERFORMANCE_FIXTURES } from "../tools/performance-fixtures.js";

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

test("fixture scripts keep failed placements isolated and reproduce their expected board outcomes", () => {
  for (const [name, spec] of Object.entries(PERFORMANCE_FIXTURES)) {
    const deal = { rules: "clear-priority-v1", seed: "000000000000002a", index: 0 };
    const fixture = performanceFixture(name, "glitter", deal);
    assert.deepEqual(fixture, performanceFixture(name, "glitter", deal));
    let game = fixture;
    let accepted = 0;
    for (const move of spec.moves ?? []) {
      const result = placePiece(game, ...move);
      if (!result) continue;
      accepted++;
      game = result.game;
    }
    assert.equal(accepted, spec.accepts ?? spec.moves?.length ?? 0, name);
    if (["cold", "warm"].includes(name)) assert.ok(game.hand.every(id => id === null));
    if (name === "all") assert.notEqual(game.material, fixture.material);
    if (!accepted) assert.equal(game, fixture);
  }
});
