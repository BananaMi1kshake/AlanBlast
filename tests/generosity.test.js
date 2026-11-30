import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { immediateTrayClear, shortAllClear, straightforwardTrayClear } from "../js/dealers/clear-cover.js";
import { dealGenerous, GENEROUS_PROFILES, generosityRules, replayGenerous, validProfile } from "../js/dealers/generous.js";
import { encodeState } from "../js/engine/replay.js";
import { SHAPES } from "../js/pieces.js";
import { isGenerationFrame } from "../js/sandbox.js";
import { survivalAtCap } from "../tools/survival.js";
import { referenceSolves, referenceWitness } from "./reference-solver.js";

const preset = GENEROUS_PROFILES.veryGenerous;
const blank = () => Array(64).fill(null);
const seed = "000000000000002a";
const job = { bag: [], seed, index: 0, config: preset };

test("profiles are pinned percentages and custom inputs are validated without coercion", () => {
  assert.deepEqual(Object.values(GENEROUS_PROFILES), [
    { regular: 40, line: 40, allClear: 20, acceptance: 75 },
    { regular: 35, line: 35, allClear: 30, acceptance: 90 },
    { regular: 25, line: 30, allClear: 45, acceptance: 100 },
  ]);
  assert.ok(Object.isFrozen(generosityRules(preset).weights));
  for (const bad of [null, Object.assign([], preset), { ...preset, line: 1 }, { ...preset, acceptance: 101 }, { ...preset, regular: "25" }, { ...preset, extra: 0 }]) {
    assert.equal(validProfile(bad), false);
  }
  assert.throws(() => generosityRules({}));
  assert.equal(dealGenerous(null).reason, "invalid-job");
});

test("an opportunistic override can use a straightforward first-piece all-clear and preserves two legal slots", () => {
  const board = blank().fill(4, 0, 7);
  const dealt = dealGenerous({ ...job, board });
  assert.ok(dealt.stats.opportunistic.accepted);
  assert.equal(dealt.stats.weighted, null);
  assert.equal(dealt.stats.firstClear, 1);
  assert.equal(dealt.sequence[0].id, 0);
  assert.equal(referenceWitness(board, dealt.hand, dealt.sequence).firstClear, 1);
  assert.ok(referenceSolves(board, dealt.hand));
  assert.deepEqual(immediateTrayClear(board, dealt.hand), { id: 0, x: 7, y: 0 });
  assert.deepEqual(dealGenerous({ ...job, board, score: 10000, player: "different", engagement: 99 }), dealt);
  assert.equal(board[7], null);
  assert.deepEqual(job.bag, []);
});

test("a rejected opportunity proceeds through the ordinary objective draw without changing the seed", () => {
  const board = blank().fill(4, 0, 7);
  const no = { regular: 100, line: 0, allClear: 0, acceptance: 0 };
  const result = dealGenerous({ ...job, board, config: no });
  assert.deepEqual(result.stats.opportunistic, { status: "found", accepted: false });
  assert.equal(result.stats.effective, "regular");
  assert.deepEqual(result, dealGenerous({ ...job, board, config: no }));

  const forced = { regular: 0, line: 0, allClear: 100, acceptance: 0 };
  const fallback = dealGenerous({ ...job, board, config: forced });
  assert.equal(fallback.stats.weighted, "allClear");
  assert.equal(fallback.stats.firstClear, 1);
  assert.equal(fallback.stats.checks.weightedCover, 0);
});

test("an intersecting row and column count as simultaneous and empty boards use the ordinary draw", () => {
  const board = blank();
  for (let n = 1; n < 8; n++) board[n] = board[n * 8] = 0;
  const desired = { regular: 0, line: 100, allClear: 0, acceptance: 0 };
  const result = dealGenerous({ ...job, board, config: desired });
  assert.equal(result.stats.weighted, "line");
  assert.equal(referenceWitness(board, result.hand, result.sequence).peak, 2);
  assert.equal(result.stats.firstClear, 1);
  const empty = dealGenerous({ ...job, board: blank(), config: { ...desired, line: 0, allClear: 100 } });
  assert.equal(empty.stats.opportunistic.status, "empty");
  assert.equal(empty.stats.delivered, "allClear");
  assert.ok(referenceWitness(blank(), empty.hand, empty.sequence).firstClear >= 2);
});

test("gap search distinguishes screening and budget exhaustion from terminal state", () => {
  const order = SHAPES.map((_, id) => id);
  const checker = blank().map((_, i) => (i % 8 + Math.floor(i / 8)) % 2 ? 0 : null);
  assert.equal(shortAllClear(checker, order, 1600).status, "screened");
  assert.equal(shortAllClear(blank().fill(1, 0, 7), order, 0).status, "budget");
  assert.equal(dealGenerous({ ...job, board: checker }).kind, "dealt");
  assert.equal(dealGenerous({ ...job, board: blank().fill(0, 0, 8) }).reason, "unstable-board");
  assert.equal(dealGenerous({ ...job, board: Array(64).fill(0) }).kind, "provenTerminal");
});

test("the straightforward policy recognizes two current pieces without hidden witness data", () => {
  const board = blank().fill(7, 0, 4);
  const hand = [1, 1, 7];
  const first = straightforwardTrayClear(board, hand);
  assert.equal(first.id, 1);
  assert.equal(immediateTrayClear(board, hand), null);
  assert.equal(straightforwardTrayClear(board, [1, 7, 8]), null);
});

test("generosity replay pins scoring, bag, rules, and shape state", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/generosity-replay-v1.json", import.meta.url)));
  const run = replayGenerous(fixture);
  assert.equal(run.score, fixture.score);
  assert.equal(createHash("sha256").update(encodeState(run.game)).digest("hex"), fixture.sha256);
});

test("generation sandbox requires the same exact project path and HTTPS or loopback", () => {
  const child = "https://example.test/AlanBlast/play.html?lab=generation";
  const parent = "https://example.test/AlanBlast/tools/gameplay-lab.html?playtest=1";
  assert.equal(isGenerationFrame(child, parent), true);
  assert.equal(isGenerationFrame(child, parent.replace("example.test", "another.test")), false);
  assert.equal(isGenerationFrame(child, parent.replace("AlanBlast", "other")), false);
  assert.equal(isGenerationFrame(child.replace("lab=generation", "lab=1"), parent), false);
  assert.equal(isGenerationFrame(child.replace("https:", "http:"), parent.replace("https:", "http:")), false);
  assert.equal(isGenerationFrame(child.replace("https://example.test", "http://localhost:3000"),
    parent.replace("https://example.test", "http://localhost:3000")), true);
});

test("survival estimates treat caps and search interruptions as right-censored", () => {
  assert.deepEqual(survivalAtCap([
    { moves: 2, stop: "timeout" }, { moves: 4, stop: "blocked" }, { moves: 10, stop: "cap" },
  ], 10), { median: 4, gameOvers: 1, cap: 10, survivalAtCap: .5, restrictedMean: 7 });
  assert.equal(survivalAtCap([{ moves: 10, stop: "cap" }], 10).median, null);
  assert.equal(survivalAtCap([{ moves: 5, stop: "timeout" }], 10).restrictedMean, null);
});
