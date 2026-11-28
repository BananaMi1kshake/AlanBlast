import assert from "node:assert/strict";
import test from "node:test";
import { scorePlacement } from "../js/scoring.js";
import { experimentalAward, replayScores, SCORE_MODELS } from "../tools/classic-scoring.js";

test("the lab's current model matches the production scorer for all reachable line counts", () => {
  for (let lines = 0; lines <= 16; lines++) {
    for (let comboWindow = 0; comboWindow <= 3; comboWindow++) {
      for (const fullBoardClear of [false, true]) {
        const progress = { combo: comboWindow ? 6 : 0, comboWindow };
        const old = scorePlacement(5, lines, progress, fullBoardClear);
        const lab = experimentalAward({ blocks: 5, lines, fullBoardClear }, progress, SCORE_MODELS.current);
        for (const key of Object.keys(old)) assert.equal(lab[key], old[key]);
      }
    }
  }
});

test("identical transcripts isolate pair rewards, combo points, expiry and all-clear bonuses", () => {
  const facts = [
    { blocks: 2, lines: 2, fullBoardClear: true },
    ...Array.from({ length: 3 }, () => ({ blocks: 1, lines: 0, fullBoardClear: false })),
    { blocks: 3, lines: 1, fullBoardClear: false },
  ];
  const from = { combo: 3, comboWindow: 1, score: 0 };
  const current = replayScores(facts, SCORE_MODELS.current, from);
  const quadratic = replayScores(facts, SCORE_MODELS.quadratic300, from);
  assert.deepEqual(current.progression, [202, 203, 204, 205, 218]);
  assert.deepEqual(quadratic.progression, [462, 463, 464, 465, 478]);
  assert.deepEqual([current.blocks, current.base, current.extra, current.bonus], [8, 35, 75, 100]);
  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(replayScores(facts, SCORE_MODELS.quadratic500, { combo: max, comboWindow: 3, score: max }).total, max);
});
