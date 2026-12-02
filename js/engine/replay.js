import { clearPriorityDeal } from "../dealers/clear-priority.js";
import { CLASSIC_RULES, rulesFor } from "../rules/registry.js";
import { classicDeal } from "./deal.js";
import { createState, isGameOver, needsHand } from "./state.js";
import { applyDeal, place } from "./transition.js";
import { validSeed } from "./random.js";

export function encodeState(game) {
  const { board, hand, bag, score, combo, comboWindow, exhausted, deal } = game;
  return JSON.stringify([deal.rules, deal.seed, deal.index, board, hand, bag, score, combo, comboWindow, exhausted]);
}

export function replay({ rules = CLASSIC_RULES.id, seed, moves }) {
  const descriptor = rulesFor(rules);
  return replayRules(descriptor, descriptor.dealer === "clear-priority" ? clearPriorityDeal : classicDeal, seed, moves);
}

export function replayRules(descriptor, dealer, seed, moves) {
  const rules = descriptor.id;
  if (!validSeed(seed) || !Array.isArray(moves)) throw new TypeError("Replay requires a seed and actions");
  let game = { ...createState(), deal: { rules, seed, index: 0 } };

  function fill() {
    if (!needsHand(game)) return null;
    const result = dealer({ ...game.deal, board: game.board, bag: game.bag });
    game = applyDeal(game, result);
    return result.kind === "unresolved" ? result.reason : null;
  }

  let reason = fill();
  for (const [i, action] of moves.entries()) {
    if (reason || isGameOver(game)) throw new RangeError(`Action ${i} is past the playable replay`);
    const turn = action && place(game, action.slot, action.x, action.y, {
      shapes: descriptor.pack.shapes, scoring: descriptor.scoring,
    });
    if (!turn) throw new RangeError(`Illegal action ${i}`);
    game = turn.game;
    if (!Number.isSafeInteger(game.score)) throw new RangeError("Replay score exceeds exact integer range");
    reason = fill();
  }
  return { game, accepted: moves.length, score: game.score,
    reason: reason ?? (game.exhausted ? "exhausted" : isGameOver(game) ? "blocked" : "playable") };
}
