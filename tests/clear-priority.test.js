import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clearPriorityDeal } from "../js/dealers/clear-priority.js";
import { planGeometry } from "../js/dealers/planning.js";
import { encodeState, replay } from "../js/engine/replay.js";
import { place } from "../js/engine/transition.js";
import { createGame } from "../js/game.js";
import { ENDLESS_MODES } from "../js/rules/endless.js";
import { lineOpportunity } from "../tools/line-opportunity.js";
import { referenceWitness } from "./reference-solver.js";

const job = { rules: ENDLESS_MODES.classic.rules, seed: "000000000000002a", index: 0, bag: [] };
const parse = rows => rows.replaceAll("/", "").split("").map(value => value === "." ? null : 0);
const empty = () => Array(64).fill(null);
const run = board => clearPriorityDeal({ ...job, board });

test("all-clear is accepted before lower priorities for one, two and three placements", () => {
  const crossing = parse(".#######/#......./#......./#......./#......./#......./#......./#.......");
  const oneCell = empty();
  oneCell[0] = 0;
  const threeRows = empty();
  for (const [y, gap] of [[0, 0], [2, 2], [6, 7]]) {
    for (let x = 0; x < 8; x++) if (x !== gap) threeRows[y * 8 + x] = 0;
  }
  for (const [i, board] of [crossing, oneCell, threeRows].entries()) {
    const result = run(board);
    assert.equal(result.stats.priority, "allClear");
    assert.equal(result.stats.stages.immediate, "not-run");
    assert.equal(result.stats.stages.sequential, "not-run");
    const witness = referenceWitness(board, result.hand, result.sequence);
    assert.equal(witness.firstClear, i + 1);
    if (i === 0) {
      assert.equal(witness.peak, 2);
      const first = result.sequence[0];
      const turn = place({ ...createGame(), board, hand: result.hand }, result.hand.indexOf(first.id), first.x, first.y);
      assert.equal(turn.fullBoardClear, true);
      assert.equal(turn.game.hand.filter(id => id !== null).length, 2);
      assert.deepEqual(turn.game.hand.filter(id => id !== null),
        result.hand.filter((_, index) => index !== result.hand.indexOf(first.id)));
    }
  }
});

test("immediate clearing wins when the all-clear search cannot find a complete path", () => {
  const board = parse(".....#../.###..##/.#.##..#/...#..../.#.#.#../###....#/.###..../#...#..#");
  const result = run(board);
  assert.equal(result.stats.priority, "immediate");
  assert.equal(result.stats.stages.allClear, "not-found");
  assert.equal(result.stats.stages.sequential, "not-run");
  assert.equal(referenceWitness(board, result.hand, result.sequence).firstLine, 1);
});

test("sequential clearing uses an actual witness when a single placement cannot clear a line", () => {
  const result = run(empty());
  assert.equal(result.stats.priority, "sequential");
  assert.equal(result.stats.stages.immediate, "unavailable");
  const witness = referenceWitness(empty(), result.hand, result.sequence);
  assert.ok(witness.firstLine >= 2 && witness.firstLine <= 3);
  assert.equal(lineOpportunity(empty(), result.hand, witness), "sequential");
});

test("the setup planner can improve empty-space geometry without needing a line", () => {
  const board = parse("#.######/.#....../.#....../.#....../.#....../.#....../.#....../.#......");
  const result = planGeometry(board, [29, 13, 25, 8, 7, 8, 37, 2, 1, 9, 4, 12], "setup",
    { beam: 3, beamChecks: 4200, slice: 12 });
  assert.equal(result.status, "found");
  assert.ok(result.checks <= 4200);
  const witness = referenceWitness(board, result.sequence.map(move => move.id), result.sequence);
  assert.equal(witness.firstLine, null);
  assert.equal(witness.board.slice(8, 16).filter(id => id !== null).length, 6);
});

test("isolated checkerboard gaps use a verified fallback and only a full board proves terminal", () => {
  const board = parse("#.#.#.#./.#.#.#.#/#.#.#.#./.#.#.#.#/#.#.#.#./.#.#.#.#/#.#.#.#./.#.#.#.#");
  const result = run(board);
  assert.equal(result.kind, "dealt");
  assert.equal(result.stats.priority, "regular");
  assert.equal(result.stats.fallback, "single");
  assert.ok(referenceWitness(board, result.hand, result.sequence));
  assert.equal(lineOpportunity(board, result.hand), "none");
  assert.equal(run(Array(64).fill(0)).kind, "provenTerminal");
  assert.equal(run(empty().fill(0, 0, 8)).reason, "unstable-board");
});

test("a replay reconstructs the seeded clear-priority game and ignores unrelated player fields", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/clear-priority-replay.json", import.meta.url)));
  const result = replay(fixture);
  assert.equal(result.score, fixture.score);
  assert.equal(createHash("sha256").update(encodeState(result.game)).digest("hex"), fixture.sha256);
  assert.deepEqual(clearPriorityDeal({ ...job, board: empty(), player: "different", score: 20000, rankings: [] }), run(empty()));
});
