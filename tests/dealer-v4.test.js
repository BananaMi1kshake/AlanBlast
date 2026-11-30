import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { boardFeatures } from "../js/dealers/analysis.js";
import { consume, MAX_BAG, proposalPool, PROPOSALS, TICKETS } from "../js/dealers/tickets.js";
import { dealV4, planV4, replayV4, V4_RULES } from "../js/dealers/v4.js";
import { boardMask } from "../js/engine/masks.js";
import { dealRandom } from "../js/engine/random.js";
import { encodeState } from "../js/engine/replay.js";
import { LEGACY_PACK } from "../js/shapes/packs.js";
import { searchHand } from "../js/solver.js";
import { referenceWitness } from "./reference-solver.js";

const empty = () => Array(64).fill(null);
const base = { seed: "000000000000002a", index: 0, profile: "A", bag: [] };

test("weighted occurrences are finite and orientation variety does not multiply a family's tickets", () => {
  const random = dealRandom(base.seed, 0, "bag");
  const pool = proposalPool([], 24, random);
  const groups = {};
  const byFamily = {};
  for (const id of pool) {
    const family = LEGACY_PACK.entries[id].family;
    groups[family] = (groups[family] ?? 0) + 1;
    (byFamily[family] ??= []).push(id);
  }
  assert.deepEqual(groups, TICKETS.family);
  assert.equal(groups.elbow4, groups.bar2);
  assert.equal(new Set(byFamily.elbow4).size, 4);
  assert.deepEqual(consume([7, 8, 7, 3], [7, 7, 7]), {
    bagAfter: [8, 3], borrowedIds: [7], ticketPositions: [0, 1, null],
  });
  const largestPool = proposalPool(Array(PROPOSALS * 3 - 1).fill(37), PROPOSALS * 3, random);
  assert.equal(largestPool.length, MAX_BAG);
  assert.equal(dealV4({ ...base, board: empty(), bag: largestPool }).kind, "dealt");
  assert.deepEqual(proposalPool(pool, 24, random), pool);
});

test("V4 never reports a budget miss or malformed board as terminal", () => {
  assert.deepEqual(dealV4({ ...base, board: Array(64).fill(0) }),
    { kind: "provenTerminal", proof: "no-empty-cell" });
  assert.deepEqual(dealV4({ ...base, board: Array(64) }), { kind: "unresolved", reason: "invalid-job" });
  assert.equal(dealV4({ ...base, board: empty(), bag: [38] }).reason, "invalid-job");
  assert.equal(dealV4({ ...base, board: empty().fill(0, 0, 8) }).reason, "unstable-board");
  const limited = dealV4({ ...base, board: empty() }, 0);
  assert.equal(limited.kind, "unresolved");
  assert.equal(limited.reason, "lookahead-budget");
});

test("an unavoidable checkerboard singleton fallback is explicit and each slot has a placement", () => {
  const board = empty().map((_, i) => (i % 8 + Math.floor(i / 8)) % 2 ? 0 : null);
  const result = dealV4({ ...base, board, goal: "standard", profile: "C" });
  assert.equal(result.kind, "dealt");
  assert.equal(result.stats.fallback, "single");
  assert.deepEqual(result.hand, [0, 0, 0]);
  assert.ok(referenceWitness(board, result.hand, result.sequence));
  assert.ok(referenceWitness(board, result.hand, result.alternate));
  assert.notDeepEqual(result.sequence[0], result.alternate[0]);
  assert.equal(board.filter(cell => cell !== null).length, 32);
});

test("simultaneous objectives require the same placement and an all-clear prefix has a legal suffix", () => {
  const board = empty();
  for (let i = 1; i < 8; i++) board[i] = board[i * 8] = 7;
  assert.equal(searchHand(board, [0, 7, 7], { goal: "multiLine", maxChecks: 1200 }).status, "solvable");
  assert.equal(searchHand(empty().fill(0, 0, 7), [0], { goal: "multiLine" }).status, "unmet");
  const result = dealV4({ ...base, board, goal: "allClear" });
  const witness = referenceWitness(board, result.hand, result.sequence);
  assert.ok(witness.firstClear);
  assert.equal(witness.peak, 2);
  assert.ok(witness.firstClear < 3);
  assert.equal(result.stats.delivered, "allClear");
  assert.deepEqual(result, dealV4({ ...base, board, goal: "allClear" }));
});

test("two-tray lookahead uses the exact committed bag, board and next deal index", () => {
  const job = { ...base, seed: "0000000002105997", board: empty(), profile: "C" };
  const first = dealV4(job);
  const result = planV4(job, first);
  assert.equal(result.status, "found");
  assert.equal(result.trays.length, 2);
  assert.ok(result.checks <= V4_RULES.C.limits.lookahead);
  const [a, b] = result.trays;
  const state = referenceWitness(job.board, a.hand, a.sequence);
  assert.deepEqual(state.board, b.board);
  const { board, ...second } = b;
  assert.deepEqual(dealV4({ ...job, board, bag: a.bagAfter, index: a.nextIndex }), second);
  assert.ok(referenceWitness(board, second.hand, second.sequence).firstClear);
});

test("geometry distinguishes isolated holes and uses orthogonal connectivity", () => {
  const mask = boardMask(Array(64).fill(0).map((_, i) => [0, 1, 8, 63].includes(i) ? null : 0));
  assert.deepEqual(boardFeatures(mask), {
    occupied: 60, isolated: 1, groups: 2, largest: 3, readyRows: 8, readyColumns: 8, intersections: 64,
  });
});

test("V4 replay hashes all state and scores using a pinned profile", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/v4-replay-v1.json", import.meta.url)));
  const result = replayV4(fixture);
  assert.equal(result.score, fixture.score);
  assert.equal(result.game.deal.rules, V4_RULES.B.id);
  assert.equal(createHash("sha256").update(encodeState(result.game)).digest("hex"), fixture.sha256);
  assert.throws(() => replayV4({ ...fixture, profile: "unknown" }));
});

test("V4 uses the pinned job only and preserves copied boards and proposal tickets", () => {
  const board = empty();
  const bag = [1, 2, 3, 7, 29];
  const job = { ...base, board, bag };
  const expected = dealV4(job);
  assert.deepEqual(dealV4({ ...job, score: 9999, rank: 1, user: "player", elapsed: 12 }), expected);
  assert.deepEqual(board, empty());
  assert.deepEqual(bag, [1, 2, 3, 7, 29]);
});
