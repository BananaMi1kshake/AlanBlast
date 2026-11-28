import assert from "node:assert/strict";
import test from "node:test";
import { completedLines } from "../js/game.js";
import { generateOpening, referenceOpening, OPENING_BANDS } from "../tools/classic-openings.js";
import { occupied, randomFrom } from "../tools/player-strategies.js";
import { replayOpening } from "../scripts/validate-openings.js";
import { referenceSolves } from "./reference-solver.js";

test("opening catalog and orientations yield seeded, zero-score, legally replayable boards", () => {
  const range = { empty: [0, 0], light: [8, 16], medium: [17, 26], dense: [27, 36] };
  for (const band of Object.keys(OPENING_BANDS)) {
    for (let i = 0; i < 64; i++) {
      const opening = generateOpening({ random: randomFrom(i * 8191), band });
      assert.deepEqual(opening, generateOpening({ random: randomFrom(i * 8191), band }));
      assert.equal(opening.band, band);
      assert.equal(opening.fallback, false);
      const [lo, hi] = range[band];
      assert.ok(occupied(opening.board) >= lo && occupied(opening.board) <= hi);
      assert.deepEqual(completedLines(opening.board), { rows: [], columns: [] });
      assert.deepEqual([opening.score, opening.combo, opening.comboWindow], [0, 0, 0]);
      assert.ok(referenceSolves(opening.board, opening.hand));
      if (band !== "empty") {
        const replay = replayOpening(opening.board, opening.witness);
        assert.ok(replay.openingMaxLines > 0 && replay.firstAllClear <= 6);
      }
    }
  }
});

test("reference transcription uses the existing orientations and has a legal opening", () => {
  const fixture = referenceOpening();
  assert.equal(occupied(fixture.board), 26);
  assert.deepEqual(fixture.hand, [15, 17, 18]);
  assert.ok(referenceSolves(fixture.board, fixture.hand));
});
