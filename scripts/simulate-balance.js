import { createGame, placePiece, SHAPES } from "../js/game.js";
import { immediateTrayClear } from "../js/dealers/clear-cover.js";
import { survivalAtCap } from "../tools/survival.js";
import { searchHand } from "../js/solver.js";
import { inspectSequences } from "../tools/analysis-core.js";
import { generateOpening } from "../tools/classic-openings.js";
import { experimentalAward, moveFacts, replayScores, SCORE_MODELS } from "../tools/classic-scoring.js";
import { boardFeatures } from "../js/dealers/analysis.js";
import { boardMask } from "../js/engine/masks.js";
import { LEGACY_PACK } from "../js/shapes/packs.js";
import { compareDeal, comparisonSeed, dealers, distribution, percentiles } from "../tools/dealer-comparison.js";
import { chooseCasually } from "../tools/casual-strategies.js";
import { choose, occupied, randomFrom, summary } from "../tools/player-strategies.js";

const [which = "v2", startType = "empty", count = "12", limit = "300", model = "current"] = process.argv.slice(2);
const runs = Number(count);
const cap = Number(limit);
const policies = ["random", "casual", "greedy", "combo", "cleanup", "straightforward", "solver", "allClear"];
const players = process.env.ALANBLOX_POLICIES?.split(",") ?? (model === "current" ? policies : ["combo"]);
if (!players.every(policy => policies.includes(policy))) throw Error("Unknown player policy");
if (!dealers.includes(which) || !["varied", "empty"].includes(startType) || !Object.hasOwn(SCORE_MODELS, model)
  || ![runs, cap].every(n => Number.isSafeInteger(n) && n > 0)) throw Error("Use a supported dealer ID and empty|varied runs cap scoringModel");
const score = (game, result) => experimentalAward(moveFacts(game, result), game, SCORE_MODELS[model]).points;
const increment = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
const auditEvery = Number(process.env.ALANBLOX_AUDIT_EVERY ?? 0);
const result = {};
const seeds = Array.from({ length: runs }, (_, run) => (0x8310453 + run * 19531) >>> 0);
const openings = seeds.map(seed => startType === "varied" ? generateOpening({ random: randomFrom(seed ^ 0x7fc00) }) : null);
for (const strategy of players) {
  const stats = { hands: 0, opportunities: 0, unknown: 0, singleLine: 0, multiLine: 0, lines: 0, moves: 0, occupancy: {},
    opportunistic: {}, weighted: {}, effective: {}, priority: {}, budgetDeals: 0, delivered: {}, significantGaps: [], audits: [],
    shapeCounts: Array(SHAPES.length).fill(0), rawShapeCounts: Array(SHAPES.length).fill(0),
    fallbacks: 0, borrowed: 0, solvabilityFallbacks: 0, singletonFallbacks: 0, v2Fallbacks: 0, goals: {}, comboLengths: {}, comboExpirations: 0, stages: {},
    shapePaths: { found: 0, one: 0, budget: 0 },
    fragmentation: { groups: 0, isolated: 0, largest: 0 },
    pathSamples: { exact: 0, lowerBounds: 0, counts: [] }, rep: [], starts: {}, sessions: [] };
  const dealerMs = [];
  const first = [];
  const scores = Object.fromEntries(Object.keys(SCORE_MODELS).map(id => [id, []]));
  const timepoints = [25, 100, 300, 600, 1000].filter(n => n <= cap);

  for (let run = 0; run < runs; run++) {
    const seed = seeds[run];
    const dealSeed = comparisonSeed(run);
    const playerRandom = randomFrom(seed ^ 0x574ffa);
    const opening = openings[run];
    let game = opening ? { ...createGame(), board: opening.board, hand: opening.hand, bag: opening.bag } : createGame();
    increment(stats.starts, opening?.band ?? "empty");
    let dealt = false;
    let dealIndex = 0;
    let hands = 0;
    let nonOpeningMoves = 0;
    let immediateOpportunities = 0;
    let previousClear = null;
    let openingClears = 0;
    let nonOpeningOpportunities = 0;
    let nonOpeningUnknown = 0;
    let nonOpeningClears = 0;
    let openingOpportunity = "unseen";
    let plan = [];
    let stop = "cap";
    let maxCombo = 0;
    let pendingCombo = 0;
    const materials = new Set([game.material]);
    const clears = [];
    const facts = [];
    while (facts.length < cap) {
      if (game.hand.every(id => id === null)) {
        const began = performance.now();
        const next = compareDeal(which, game.board, game.bag, dealSeed, dealIndex);
        dealerMs.push(performance.now() - began);
        const { stats: dealStats = {} } = next;
        if (dealStats.opportunistic) {
          increment(stats.opportunistic, dealStats.opportunistic.status);
          if (dealStats.opportunistic.accepted) increment(stats.opportunistic, "accepted");
          if (dealStats.weighted) increment(stats.weighted, dealStats.weighted);
          increment(stats.effective, dealStats.effective);
        }
        if (dealStats.priority) {
          increment(stats.priority, dealStats.priority);
          stats.budgetDeals += Number(dealStats.exhausted.length > 0);
        }
        if (dealStats.delivered) increment(stats.delivered, dealStats.delivered);
        stats.fallbacks += Number(!!dealStats.fallback || !!dealStats.goalFallback || !!dealStats.v2Fallback);
        stats.borrowed += dealStats.borrowed ?? 0;
        stats.solvabilityFallbacks += dealStats.fallbacks ?? Number(!!dealStats.fallback);
        stats.singletonFallbacks += Number(dealStats.fallback === "single");
        stats.v2Fallbacks += Number(!!dealStats.v2Fallback);
        if (dealStats.paths) stats.shapePaths[dealStats.paths]++;
        for (const [stage, checks] of Object.entries(dealStats.checks ?? {})) {
          stats.stages[stage] = (stats.stages[stage] ?? 0) + checks;
        }
        for (const hand of dealStats.rawProposals ?? []) for (const id of hand) stats.rawShapeCounts[id]++;
        const goal = stats.goals[dealStats.requested] ??= { requested: 0, delivered: 0, searchBudgets: 0 };
        goal.requested++;
        goal.delivered += Number((dealStats.objective === "witnessed" || dealStats.delivered === dealStats.requested) && next.status === "solvable");
        goal.searchBudgets += Number(dealStats.guideStatus === "timeout") + (dealStats.goalTimeouts ?? dealStats.unknown ?? 0);
        if (!next.hand) { stop = next.status; break; }
        dealIndex++;
        game = { ...game, hand: next.hand, bag: next.bag };
        dealt = false;
      }
      if (!dealt) {
        const n = occupied(game.board);
        increment(stats.occupancy, Math.floor(n / 8) * 8);
        for (const id of game.hand) stats.shapeCounts[id]++;
        stats.hands++;
        hands++;
        const features = boardFeatures(boardMask(game.board));
        for (const key of Object.keys(stats.fragmentation)) stats.fragmentation[key] += features[key];
        if (stats.hands % 37 === 0) {
          const paths = inspectSequences(game, { maxSolutions: 64, maxNodes: 2000 });
          stats.pathSamples.counts.push(paths.solutions);
          stats.pathSamples[paths.complete ? "exact" : "lowerBounds"]++;
        }
        const immediate = immediateTrayClear(game.board, game.hand);
        const opportunity = searchHand(game.board, game.hand, { goal: "allClear", maxChecks: 16000 });
        if (hands > 1 && auditEvery && stats.hands % auditEvery === 0) {
          stats.audits.push({ board: game.board, hand: game.hand, witness: immediate ?? null, status: opportunity.status });
        }
        if (immediate && opportunity.status !== "solvable") {
          const rest = game.hand.slice();
          rest.splice(rest.indexOf(immediate.id), 1);
          const suffix = searchHand(Array(64).fill(null), rest, { maxChecks: 1000 });
          if (suffix.sequence) {
            opportunity.status = "solvable";
            opportunity.sequence = [immediate, ...suffix.sequence];
          }
        }
        stats.opportunities += Number(opportunity.status === "solvable");
        stats.unknown += Number(opportunity.status === "timeout");
        if (hands === 1) openingOpportunity = opportunity.status;
        else {
          immediateOpportunities += Number(!!immediate);
          nonOpeningOpportunities += Number(opportunity.status === "solvable");
          nonOpeningUnknown += Number(opportunity.status === "timeout");
        }
        plan = strategy === "allClear" ? (opportunity.sequence
          ?? (immediate ? [immediate] : searchHand(game.board, game.hand, { goal: "cleanup", maxChecks: 3000 }).sequence) ?? []).slice() : [];
        dealt = true;
      }
      const planned = plan.shift();
      const placed = planned ? placePiece(game, game.hand.indexOf(planned.id), planned.x, planned.y)
        : ["casual", "straightforward"].includes(strategy) ? chooseCasually(game, strategy, playerRandom)
          : choose(game, strategy, playerRandom, score);
      if (!placed) { stop = "blocked"; break; }
      const move = moveFacts(game, placed);
      facts.push(move);
      nonOpeningMoves += Number(hands > 1);
      stats.lines += move.lines;
      stats.singleLine += Number(move.lines === 1);
      stats.multiLine += Number(move.lines > 1);
      if (move.lines) {
        if (previousClear !== null) stats.significantGaps.push(facts.length - previousClear);
        previousClear = facts.length;
      }
      game = placed.game;
      if (!game.combo && pendingCombo) { increment(stats.comboLengths, pendingCombo); stats.comboExpirations++; pendingCombo = 0; }
      if (game.combo) pendingCombo = game.combo;
      maxCombo = Math.max(maxCombo, game.combo);
      if (move.fullBoardClear) {
        nonOpeningClears += Number(hands > 1);
        openingClears += Number(hands === 1);
        if (clears.length) stats.rep.push(facts.length - clears.at(-1));
        else first.push(facts.length);
        clears.push(facts.length);
        materials.add(game.material);
      }
    }
    if (pendingCombo) increment(stats.comboLengths, pendingCombo);
    stats.moves += facts.length;
    stats.sessions.push({ seed, moves: facts.length, stop, clears, maxCombo, materials: [...materials],
      score: game.score, openingOpportunity, openingClears, immediateOpportunities, nonOpeningMoves,
      nonOpeningDeals: Math.max(0, hands - 1), nonOpeningOpportunities, nonOpeningUnknown, nonOpeningClears });
    for (const [id, rules] of Object.entries(SCORE_MODELS)) scores[id].push(replayScores(facts, rules));
  }
  const comparisons = Object.fromEntries(Object.entries(scores).map(([id, results]) => [id, {
    final: summary(results.map(r => r.total)), placement: summary(results.map(r => r.blocks)),
    base: summary(results.map(r => r.base)), combo: summary(results.map(r => r.extra)), bonus: summary(results.map(r => r.bonus)),
    perMove: summary(results.map(r => r.pointsPerMove)), perLine: summary(results.flatMap(r => r.pointsPerLine === null ? [] : [r.pointsPerLine])),
    progression: Object.fromEntries(timepoints.map(n => {
      const data = results.flatMap(r => r.progression.length < n ? [] : [r.progression[n - 1]]);
      return [n, { reached: data.length, scores: summary(data) }];
    })),
  }]));
  result[strategy] = {
    ...stats, significantGaps: summary(stats.significantGaps), first: summary(first), repeat: summary(stats.rep),
    survival: survivalAtCap(stats.sessions, cap), noClear: stats.sessions.filter(s => !s.clears.length).length,
    capped: stats.sessions.filter(s => s.stop === "cap").length, stops: stats.sessions.reduce((all, s) => {
      increment(all, s.stop); return all;
    }, {}), lengths: summary(stats.sessions.map(s => s.moves)), maxCombo: summary(stats.sessions.map(s => s.maxCombo)),
    materials: summary(stats.sessions.map(s => s.materials.length)),
    singlePer100: 100 * stats.singleLine / stats.moves, multiPer100: 100 * stats.multiLine / stats.moves, linesPer100: 100 * stats.lines / stats.moves,
    singletonRate: stats.shapeCounts[0] / (3 * stats.hands), generation: percentiles(dealerMs), comparisons,
    proposed: distribution(stats.rawShapeCounts, LEGACY_PACK.entries),
    accepted: distribution(stats.shapeCounts, LEGACY_PACK.entries),
  };
}
console.log(JSON.stringify({ dealer: which, start: startType, runs, cap, playerModel: model, result }, null, 2));
