import assert from "node:assert/strict";
import test from "node:test";
import { createGame } from "../js/game.js";
import { replayOpening } from "../scripts/validate-openings.js";
import { generateOpening, referenceOpening } from "../tools/classic-openings.js";
import { findTwoHandAllClear, generateHandV3, V3_LIMITS } from "../tools/constructive-dealer.js";
import { randomFrom } from "../tools/player-strategies.js";
import { referenceSolves } from "./reference-solver.js";

test("V3 constructive and fallback deals remain deterministic and independently solvable", () => {
  const boards = [createGame().board, referenceOpening().board,
    generateOpening({ random: randomFrom(3), band: "dense" }).board];
  for (const board of boards) {
    for (const strategy of ["standard", "line", "cleanup", "multiLine", "allClear"]) {
      const draft = structuredClone(board);
      const deal = random => generateHandV3(board, [], { strategy, random });
      const first = deal(randomFrom(55));
      assert.deepEqual(first, deal(randomFrom(55)));
      assert.deepEqual(board, draft);
      assert.equal(first.status, "solvable");
      assert.ok(referenceSolves(board, first.hand));
      if (first.witness) replayOpening(board, [{ hand: first.hand, sequence: first.witness }]);
    }
  }
  const failed = generateHandV3(boards[0], [], { strategy: "line", random: randomFrom(51), limits: { ...V3_LIMITS, checks: 0 } });
  assert.equal(failed.stats.v2Fallback, true);
  assert.equal(failed.stats.guideStatus, "timeout");
  assert.ok(referenceSolves(boards[0], failed.hand));
});

test("two-hand planning records the future tray and replays independently", () => {
  const { board } = generateOpening({ random: randomFrom(8322), band: "dense" });
  const trays = findTwoHandAllClear(board, [], randomFrom(635));
  assert.equal(trays.length, 2);
  assert.ok(replayOpening(board, trays).firstAllClear <= 6);
});
