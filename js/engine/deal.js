import { generateHandV2, selectStrategy } from "../generator.js";
import { CLASSIC_RULES, CLEAR_PRIORITY_RULES } from "../rules/registry.js";
import { dealRandom, validSeed } from "./random.js";

export function validDealState(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 3
    && [CLASSIC_RULES.id, CLEAR_PRIORITY_RULES.id].includes(value.rules) && validSeed(value.seed)
    && Number.isSafeInteger(value.index) && value.index >= 0 && value.index < Number.MAX_SAFE_INTEGER;
}

export function pendingDeal(game) {
  if (!validDealState(game.deal) || game.exhausted || game.hand.some(id => id !== null)) return null;
  return { ...game.deal, board: game.board.slice(), bag: game.bag.slice() };
}

export function dealIdentity(job) {
  return `${job.rules}/${job.seed}/${job.index}`;
}

export function classicDeal(job, observers = {}) {
  if (job.rules !== CLASSIC_RULES.id || !validDealState({ rules: job.rules, index: job.index, seed: job.seed })) throw new TypeError("Invalid Classic deal");
  const { board, bag, seed, index } = job;
  const { limits, weights } = CLASSIC_RULES;
  const objective = dealRandom(seed, index, "objective");
  const result = generateHandV2(board, bag, {
    strategy: selectStrategy(() => objective.below(100) / 100, weights),
    bagBelow: dealRandom(seed, index, "bag").below,
    tieBelow: dealRandom(seed, index, "tie").below,
    limits,
    onWork: observers.onWork, onWitness: observers.onWitness, onProposal: observers.onProposal,
  });
  const identity = dealIdentity(job);
  if (result.status === "solvable") {
    return { kind: "dealt", identity, hand: result.hand, bagAfter: result.bag, nextIndex: index + 1, stats: result.stats };
  }
  if (result.status === "impossible") return { kind: "provenTerminal", identity, proof: "exhaustive-v2-search" };
  return { kind: "unresolved", identity, reason: "completion-budget" };
}
