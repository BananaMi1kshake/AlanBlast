import assert from "node:assert/strict";
import test from "node:test";
import { pcg32, dealRandom, seedHex } from "../js/engine/random.js";
import { createState } from "../js/engine/state.js";
import { place } from "../js/engine/transition.js";
import { placePiece } from "../js/game.js";
import { CLASSIC_RULES, rulesFor } from "../js/rules/registry.js";
import { scorePlacement } from "../js/scoring.js";

test("PCG32 canonical stream, fixed-width seeds and separate deal domains", () => {
  const pcg = pcg32(42, 54);
  assert.deepEqual(Array.from({ length: 6 }, () => pcg.next()), [
    0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e,
  ]);
  const seed = seedHex(42);
  assert.equal(seed, "000000000000002a");
  const draw = (index, domain) => dealRandom(seed, index, domain).below(1000000);
  const samples = [draw(0, "bag"), draw(0, "objective"), draw(0, "tie"), draw(0, "opening"), draw(1, "bag")];
  assert.equal(new Set(samples).size, samples.length);
  assert.equal(draw(0, "bag"), samples[0]);
  assert.throws(() => dealRandom(seed, -1, "bag"));
  assert.throws(() => pcg.below(0));
  assert.equal(pcg.below(1), 0);
});

test("intersection clears score in the pure engine and the compatibility facade owns the theme", () => {
  const game = { ...createState(), hand: [0, null, null], score: 200, combo: 8, comboWindow: 1 };
  for (let i = 1; i < 8; i++) game.board[i] = game.board[i * 8] = 0;
  const turn = place(game, 0, 0, 0);
  assert.deepEqual([turn.rows, turn.columns, turn.cleared.length, turn.points, turn.game.score], [[0], [0], 15, 326, 526]);
  assert.equal(turn.fullBoardClear, true);
  assert.equal(game.board[0], null);
  assert.equal(game.hand[0], 0);
  assert.equal(turn.game.theme, undefined);
  assert.equal(placePiece({ ...game, theme: "mint" }, 0, 0, 0).game.theme, "tidal");
  assert.equal(place(game, "0", 0, 0), null);
  assert.equal(place(game, 0, 1, 0), null);
});

test("rules are immutable and the existing uncapped combo arithmetic has an explicit precision boundary", () => {
  assert.ok(Object.isFrozen(CLASSIC_RULES));
  assert.ok(Object.isFrozen(CLASSIC_RULES.scoring));
  assert.equal(rulesFor(CLASSIC_RULES.id).pack.fingerprint, "fnv1a32:88733476");
  assert.throws(() => rulesFor("unknown"));
  const turn = scorePlacement(5, 4, { combo: 9999999, comboWindow: 1 }, true);
  assert.equal(turn.points, 700000105);
  assert.equal(turn.combo, 10000000);
  const unsafe = scorePlacement(1, 4, { combo: Number.MAX_SAFE_INTEGER, comboWindow: 1 }, true);
  assert.equal(Number.isSafeInteger(unsafe.points), false);
});
