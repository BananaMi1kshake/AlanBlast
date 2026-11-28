import { createGame, placePiece, SHAPES } from "../js/game.js";
import { generateHandV2 } from "../js/generator.js";
import { searchHand } from "../js/solver.js";
import { inspectSequences } from "../tools/analysis-core.js";
import { generateOpening } from "../tools/classic-openings.js";
import { experimentalAward, moveFacts, replayScores, SCORE_MODELS } from "../tools/classic-scoring.js";
import { generateHandV3 } from "../tools/constructive-dealer.js";
import { choose, occupied, randomFrom, summary } from "../tools/player-strategies.js";

const [which = "v2", startType = "empty", count = "12", limit = "300", model = "current"] = process.argv.slice(2);
const runs = Number(count);
const cap = Number(limit);
const players = model === "current" ? ["random", "greedy", "combo", "cleanup", "solver", "allClear"] : ["combo"];
if (!["v2", "v3"].includes(which) || !["varied", "empty"].includes(startType) || !Object.hasOwn(SCORE_MODELS, model)
  || ![runs, cap].every(n => Number.isSafeInteger(n) && n > 0)) throw Error("Use v2|v3 empty|varied runs cap scoringModel");
const dealer = which === "v3" ? generateHandV3 : generateHandV2;
const score = (game, result) => experimentalAward(moveFacts(game, result), game, SCORE_MODELS[model]).points;
const increment = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
const result = {};
for (const strategy of players) {
  const stats = { hands: 0, opportunities: 0, unknown: 0, multiLine: 0, lines: 0, moves: 0, occupancy: {},
    shapeCounts: Array(SHAPES.length).fill(0), fallbacks: 0, v2Fallbacks: 0, goals: {}, comboLengths: {},
    pathSamples: { exact: 0, lowerBounds: 0, counts: [] }, rep: [], starts: {}, sessions: [] };
  const dealerMs = [];
  const first = [];
  const scores = Object.fromEntries(Object.keys(SCORE_MODELS).map(id => [id, []]));
  const timepoints = [25, 100, 300, 600, 1000].filter(n => n <= cap);

  for (let run = 0; run < runs; run++) {
    const seed = (0x8310453 + run * 19531) >>> 0;
    const random = randomFrom(seed);
    const playerRandom = randomFrom(seed ^ 0x574ffa);
    const opening = startType === "varied" ? generateOpening({ random: randomFrom(seed ^ 0x7fc00) }) : null;
    let game = opening ? { ...createGame(), board: opening.board, hand: opening.hand, bag: opening.bag } : createGame();
    increment(stats.starts, opening?.band ?? "empty");
    let dealt = false;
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
        const next = dealer(game.board, game.bag, { random });
        dealerMs.push(performance.now() - began);
        stats.fallbacks += next.stats.fallbacks;
        stats.v2Fallbacks += Number(!!next.stats.v2Fallback);
        const goal = stats.goals[next.stats.requested] ??= { requested: 0, delivered: 0, searchBudgets: 0 };
        goal.requested++;
        goal.delivered += Number(next.stats.delivered === next.stats.requested && next.status === "solvable");
        goal.searchBudgets += Number(next.stats.guideStatus === "timeout") + next.stats.goalTimeouts;
        if (!next.hand) { stop = next.status; break; }
        game = { ...game, hand: next.hand, bag: next.bag };
        dealt = false;
      }
      if (!dealt) {
        const n = occupied(game.board);
        increment(stats.occupancy, Math.floor(n / 8) * 8);
        for (const id of game.hand) stats.shapeCounts[id]++;
        stats.hands++;
        if (stats.hands % 37 === 0) {
          const paths = inspectSequences(game, { maxSolutions: 64, maxNodes: 2000 });
          stats.pathSamples.counts.push(paths.solutions);
          stats.pathSamples[paths.complete ? "exact" : "lowerBounds"]++;
        }
        const opportunity = searchHand(game.board, game.hand, { goal: "allClear", maxChecks: 16000 });
        stats.opportunities += Number(opportunity.status === "solvable");
        stats.unknown += Number(opportunity.status === "timeout");
        plan = strategy === "allClear" ? (opportunity.sequence
          ?? searchHand(game.board, game.hand, { goal: "cleanup", maxChecks: 3000 }).sequence ?? []).slice() : [];
        dealt = true;
      }
      const planned = plan.shift();
      const placed = planned ? placePiece(game, game.hand.indexOf(planned.id), planned.x, planned.y)
        : choose(game, strategy, playerRandom, score);
      if (!placed) { stop = "blocked"; break; }
      const move = moveFacts(game, placed);
      facts.push(move);
      stats.lines += move.lines;
      stats.multiLine += Number(move.lines > 1);
      game = placed.game;
      if (!game.combo && pendingCombo) { increment(stats.comboLengths, pendingCombo); pendingCombo = 0; }
      if (game.combo) pendingCombo = game.combo;
      maxCombo = Math.max(maxCombo, game.combo);
      if (move.fullBoardClear) {
        if (clears.length) stats.rep.push(facts.length - clears.at(-1));
        else first.push(facts.length);
        clears.push(facts.length);
        materials.add(game.material);
      }
    }
    if (pendingCombo) increment(stats.comboLengths, pendingCombo);
    stats.moves += facts.length;
    stats.sessions.push({ moves: facts.length, stop, clears, maxCombo, materials: [...materials] });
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
    ...stats, first: summary(first), repeat: summary(stats.rep), noClear: stats.sessions.filter(s => !s.clears.length).length,
    capped: stats.sessions.filter(s => s.stop === "cap").length, stops: stats.sessions.reduce((all, s) => {
      increment(all, s.stop); return all;
    }, {}), lengths: summary(stats.sessions.map(s => s.moves)), maxCombo: summary(stats.sessions.map(s => s.maxCombo)),
    materials: summary(stats.sessions.map(s => s.materials.length)), linesPer100: 100 * stats.lines / stats.moves,
    singletonRate: stats.shapeCounts[0] / (3 * stats.hands), generation: summary(dealerMs), comparisons,
  };
}
console.log(JSON.stringify({ dealer: which, start: startType, runs, cap, playerModel: model, result }, null, 2));
