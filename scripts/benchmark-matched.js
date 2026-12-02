import { lineOpportunity } from "../tools/line-opportunity.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { clearLines, referenceSolves, referenceWitness } from "../tests/reference-solver.js";
import { LEGACY_PACK } from "../js/shapes/packs.js";
import { compareDeal, comparisonSeed, dealers, distribution, percentiles } from "../tools/dealer-comparison.js";
import { randomFrom } from "../tools/player-strategies.js";

const blank = () => Array(64).fill(null);
function sample(random, count) {
  const board = blank();
  const cells = board.map((_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (64 - i));
    [cells[i], cells[j]] = [cells[j], cells[i]];
    board[cells[i]] = 0;
  }
  return clearLines(board);
}

export function matchedBoards(cases) {
  const random = randomFrom(0x1409a927);
  const patterns = [
    ["opening", blank],
    ["sparse", () => sample(random, 4 + Math.floor(random() * 14))],
    ["scatter", () => sample(random, 18 + Math.floor(random() * 22))],
    ["clumps", i => clearLines(blank().map((_, n) => Math.abs((n % 8) - i % 8) + Math.abs(Math.floor(n / 8) - Math.floor(i / 8) % 8) < 4 ? 0 : null))],
    ["dense", () => sample(random, 42 + Math.floor(random() * 11))],
    ["wells", i => blank().map((_, n) => (n % 8 + i) % 8 === Math.floor(n / 8) || (n % 8 + i + 1) % 8 === Math.floor(n / 8) ? null : 0)],
    ["checker/conflict", i => blank().map((_, n) => ((n % 8) + Math.floor(n / 8)) % 2 === 0 && (i % 2 === 0 || n !== 27) ? 0 : null)],
    ["intersection", i => blank().map((_, n) => ((n % 8 === i % 8) !== (Math.floor(n / 8) === Math.floor(i / 8) % 8)) ? 0 : null)],
  ];
  return Array.from({ length: cases }, (_, i) => {
    const [scenario, board] = patterns[i % patterns.length];
    return { scenario, board: board(Math.floor(i / patterns.length)), seed: comparisonSeed(i) };
  });
}

export function runMatched(which, cases) {
  assert.ok(dealers.includes(which));
  assert.ok(Number.isSafeInteger(cases) && cases > 0);
  const fixtures = matchedBoards(cases);
  const shapeCounts = Array(LEGACY_PACK.entries.length).fill(0);
  const proposed = shapeCounts.slice();
  const opportunistic = {}, effective = {}, weighted = {}, priority = {}, stageResults = {}, lineOffers = {};
  let budgetDeals = 0;
  const elapsed = [], scenarioTimes = {}, stages = {}, scenarios = {}, objectives = {}, proofs = {};
  const totals = { generated: 0, unresolved: 0, invalid: 0, terminal: 0, fallbacks: 0, singletonFallbacks: 0,
    borrowed: 0, goalFallbacks: 0, solvabilityFallbacks: 0, rawHands: 0, distinctFirst: 0, pathsUnknown: 0 };
  for (const { scenario, board, seed } of fixtures) {
    const start = performance.now();
    const result = compareDeal(which, board, [], seed);
    const duration = performance.now() - start;
    elapsed.push(duration);
    (scenarioTimes[scenario] ??= []).push(duration);
    const counts = scenarios[scenario] ??= { generated: 0, unresolved: 0, terminal: 0 };
    const stats = result.stats ?? {};
    if (stats.priority) {
      priority[stats.priority] = (priority[stats.priority] ?? 0) + 1;
      budgetDeals += Number(stats.exhausted.length > 0);
      for (const [stage, value] of Object.entries(stats.stages)) {
        const group = stageResults[stage] ??= {};
        group[value] = (group[value] ?? 0) + 1;
      }
    }
    if (stats.opportunistic) {
      const { status, accepted } = stats.opportunistic;
      opportunistic[status] = (opportunistic[status] ?? 0) + 1;
      opportunistic.accepted = (opportunistic.accepted ?? 0) + Number(accepted);
      effective[stats.effective] = (effective[stats.effective] ?? 0) + 1;
      if (stats.weighted) weighted[stats.weighted] = (weighted[stats.weighted] ?? 0) + 1;
    }
    const objective = objectives[stats.requested] ??= { requested: 0, witnessed: 0, budgetMiss: 0, otherMiss: 0 };
    objective.requested++;
    objective.witnessed += Number(stats.requested !== undefined && (stats.objective === "witnessed" || stats.requested === stats.delivered));
    const met = stats.objective === "witnessed" || stats.requested === stats.delivered;
    const missed = !met;
    const budget = stats.objective === "budget-miss" || (!stats.objective && (stats.goalTimeouts > 0 || stats.guideStatus === "timeout"));
    objective.budgetMiss += Number(missed && budget);
    objective.otherMiss += Number(missed && !budget);
    totals.fallbacks += Number(Boolean(stats.fallback || stats.v2Fallback || stats.goalFallback));
    totals.goalFallbacks += Number(Boolean(stats.requested && missed));
    totals.solvabilityFallbacks += stats.fallbacks ?? Number(!!stats.fallback);
    totals.singletonFallbacks += Number(stats.fallback === "single");
    totals.borrowed += stats.borrowed ?? 0;
    totals.distinctFirst += Number(stats.paths === "found");
    totals.pathsUnknown += Number(stats.paths === "budget");
    for (const [stage, checks] of Object.entries(stats.checks ?? {})) stages[stage] = (stages[stage] ?? 0) + checks;
    for (const hand of stats.rawProposals ?? []) {
      totals.rawHands++;
      for (const id of hand) proposed[id]++;
    }
    if (!result.hand) {
      const kind = result.status === "impossible" ? "terminal" : "unresolved";
      counts[kind]++;
      totals[kind]++;
      continue;
    }
    totals.generated++;
    counts.generated++;
    for (const id of result.hand) shapeCounts[id]++;
    if (!referenceSolves(board, result.hand)) totals.invalid++;
    if (stats.delivered && stats.delivered !== "standard") assert.ok(result.sequence || result.witness);
    let facts;
    if (result.sequence || result.witness) {
      facts = referenceWitness(board, result.hand, result.sequence ?? result.witness);
      assert.ok(facts, `invalid witness ${which}/${seed}`);
      if (stats.delivered === "allClear") assert.ok(facts.firstClear);
      if (stats.delivered === "cleanup") assert.ok(facts.occupied <= board.filter(x => x !== null).length - 4);
      if (stats.delivered === "line") assert.ok(facts.peak >= 1);
      if (stats.delivered === "multiLine") assert.ok(facts.peak >= 2);
      proofs[stats.delivered] = (proofs[stats.delivered] ?? 0) + 1;
    }
    if (["random", "generous", "veryGenerous", "clearPriority"].includes(which)) {
      const offer = lineOpportunity(board, result.hand, facts);
      lineOffers[offer] = (lineOffers[offer] ?? 0) + 1;
    }
    if (result.alternate) {
      assert.ok(referenceWitness(board, result.hand, result.alternate));
      assert.notDeepEqual(result.sequence[0], result.alternate[0]);
    }
  }
  let full = 0;
  for (let i = 0; i < 250; i++) full += Number(compareDeal(which, Array(64).fill(0), [], comparisonSeed(i)).status === "impossible");
  assert.equal(full, 250);
  assert.equal(totals.invalid, 0);
  assert.equal(totals.terminal, 0);
  if (!["v2", "v3", "random"].includes(which)) {
    assert.equal(compareDeal(which, [null], [], comparisonSeed(0)).kind, "unresolved");
    assert.equal(totals.generated, cases);
  }
  const latencyByScenario = Object.fromEntries(Object.entries(scenarioTimes).map(([name, times]) => [name, percentiles(times)]));
  return { dealer: which, cases, fullControls: full,
    corpus: createHash("sha256").update(JSON.stringify(fixtures)).digest("hex"),
    totals, scenarios, objectives, proofs, stages, opportunistic, effective, weighted,
    priority, stageResults, budgetDeals, lineOffers, latency: percentiles(elapsed), latencyByScenario,
    proposed: distribution(proposed, LEGACY_PACK.entries), accepted: distribution(shapeCounts, LEGACY_PACK.entries) };
}
