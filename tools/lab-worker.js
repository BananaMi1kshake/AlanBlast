import { placePiece } from "../js/game.js";
import { generateExperimental } from "../js/experimental-generator.js";
import { generateHandV2 } from "../js/generator.js";
import { generateHand, searchHand } from "../js/solver.js";
import { findTwoHandAllClear, generateHandV3 } from "./constructive-dealer.js";
import { moveFacts, replayScores, SCORE_MODELS } from "./classic-scoring.js";
import { generateOpening } from "./classic-openings.js";
import { inspectSequences } from "./analysis-core.js";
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

function witnessStates(opening, witness) {
  const states = [opening];
  let step = opening;
  for (const [index, tray] of witness.entries()) {
    if (index || step.hand.join() !== tray.hand.join()) {
      step = { ...step, hand: tray.hand };
      states.push(step);
    }
    for (const { id, x, y } of tray.sequence) {
      step = placePiece(step, step.hand.indexOf(id), x, y).game;
      states.push(step);
    }
  }
  return states;
}

self.addEventListener("message", async ({ data: { game, action, options } }) => {
  if (action === "shape-catalog") {
    try {
      const { benchmarkShapes } = await import("./shape-benchmark.js");
      self.postMessage({ shapeBenchmark: benchmarkShapes(options) });
    } catch (error) {
      self.postMessage({ shapeBenchmarkError: error.message });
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
