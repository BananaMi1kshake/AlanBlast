import { placePiece } from "../js/game.js";
import { generateExperimental } from "../js/experimental-generator.js";
import { generateHandV2 } from "../js/generator.js";
import { generateHand, searchHand } from "../js/solver.js";
import { findTwoHandAllClear, generateHandV3 } from "./constructive-dealer.js";
import { moveFacts, replayScores, SCORE_MODELS } from "./classic-scoring.js";
import { generateOpening } from "./classic-openings.js";
import { inspectSequences } from "./analysis-core.js";
import { seedHex } from "../js/engine/random.js";
import { randomFrom } from "./player-strategies.js";

function deal(game, version, { seed, strategy, weights }) {
  const start = performance.now();
  const random = randomFrom(seed);
  const result = version === "v1"
    ? generateHand(game.board, game.bag, { random, maxChecks: 120000 })
    : version === "v3" ? generateHandV3(game.board, game.bag, { random, strategy })
      : (version === "experimental" ? generateExperimental : generateHandV2)(game.board, game.bag,
        { random, strategy: strategy === "multiLine" ? "line" : strategy, weights });
  return { ...result, version, ms: performance.now() - start };
}

function witnessStates(opening, witness, facts) {
  const states = [opening];
  let step = opening;
  for (const [index, tray] of witness.entries()) {
    if (index || step.hand.join() !== tray.hand.join()) {
      step = { ...step, hand: tray.hand };
      states.push(step);
    }
    for (const { id, x, y } of tray.sequence) {
      const move = placePiece(step, step.hand.indexOf(id), x, y);
      if (facts) facts.push(moveFacts(step, move));
      step = move.game;
      states.push(step);
    }
  }
  return states;
}

self.addEventListener("message", async ({ data: { game, action, options } }) => {
  if (action === "playtest") {
    const { id, dealer, board, bag, seed, index, custom } = options;
    try {
      const { compareDeal } = await import("./dealer-comparison.js");
      const start = performance.now();
      const result = compareDeal(dealer, board, bag, seed, index, custom);
      // No witness is sent to normal play. Diagnostic data explains the deal
      // using its objective and work counts without exposing placements.
      const { status, hand, bag: remaining, stats } = result;
      self.postMessage({ id, status, hand, bag: remaining, stats, ms: performance.now() - start });
    } catch {
      self.postMessage({ id, status: "error" });
    }
    return;
  }
  if (action === "shape-catalog") {
    try {
      const { benchmarkShapes } = await import("./shape-benchmark.js");
      self.postMessage({ shapeBenchmark: benchmarkShapes(options) });
    } catch (error) {
      self.postMessage({ shapeBenchmarkError: error.message });
    }
    return;
  }
  if (action.startsWith("v4-")) {
    try {
      const { dealV4, planV4 } = await import("../js/dealers/v4.js");
      const { compareDeal } = await import("./dealer-comparison.js");
      const { seed, profile, strategy, index = 0, scoreModel } = options;
      const job = { board: game.board, bag: game.bag, seed: seedHex(seed), index, profile, goal: strategy };
      const start = performance.now();
      const first = dealV4(job);
      const ms = performance.now() - start;
      const plan = action === "v4-plan" ? planV4(job, first) : null;
      const baseline = action === "v4-compare" ? ["v2", "v3"].map(version =>
        ({ version, ...compareDeal(version, job.board, [], job.seed, index) })) : [];
      const facts = [];
      const states = first.hand ? witnessStates(game, plan?.trays ?? [first], facts) : [];
      self.postMessage({ v4: { first, plan, states, ms, baseline,
        scoring: replayScores(facts, SCORE_MODELS[scoreModel] ?? SCORE_MODELS.current, game),
        current: replayScores(facts, SCORE_MODELS.current, game) } });
    } catch (error) {
      self.postMessage({ v4Error: error.message });
    }
    return;
  }
  if (action === "opening") {
    const { witness, band, fallback, ...opening } = generateOpening({ random: randomFrom(options.seed) });
    const { theme, material, palette } = game;
    const configured = { ...opening, theme, material, palette };
    self.postMessage({ opening: { band, fallback, trays: witness.length }, states: witnessStates(configured, witness) });
    return;
  }
  if (action === "plan") {
    const trays = findTwoHandAllClear(game.board, game.bag, randomFrom(options.seed));
    self.postMessage({ plan: trays?.length ?? 0, states: trays ? witnessStates(game, trays) : [] });
    return;
  }
  const generations = action === "compare"
    ? [deal(game, "v1", options), deal(game, "v2", options)]
    : action === "experiment" ? [deal(game, "v2", options), deal(game, "experimental", options)]
      : action === "v3-compare" ? [deal(game, "v2", options), deal(game, "v3", options)]
        : action === "v3-deal" ? [deal(game, "v3", options)]
          : action === "deal" ? [deal(game, "v2", options)] : [];
  const last = generations.at(-1);
  if (last?.status === "solvable") game = { ...game, hand: last.hand, bag: last.bag };
  const inspection = !last || last.status === "solvable"
    ? searchHand(game.board, game.hand.filter(id => id !== null), { goal: options.goal, maxChecks: 300000 })
    : null;
  const completions = action === "inspect" ? inspectSequences(game) : null;
  const states = [game];
  const facts = [];
  for (const { id, x, y } of inspection?.sequence ?? []) {
    const result = placePiece(game, game.hand.indexOf(id), x, y);
    facts.push(moveFacts(game, result));
    game = result.game;
    states.push(game);
  }
  const scoring = facts.length && Object.fromEntries(Object.entries(SCORE_MODELS)
    .map(([, model]) => [model.label, replayScores(facts, model, states[0])]));
  self.postMessage({ generations, inspection, states, completions, scoring });
});
