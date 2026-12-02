import { CLEAR_LIMITS, ENDLESS_MODES } from "./endless.js";
import { GENERATION_LIMITS, STRATEGY_WEIGHTS } from "../generator.js";
import { RULES } from "../scoring.js";
import { HAND_SIZE, SIZE } from "../pieces.js";
import { LEGACY_PACK } from "../shapes/packs.js";

export const CLASSIC_RULES = Object.freeze({
  id: ENDLESS_MODES.random.rules,
  pack: LEGACY_PACK, size: SIZE, handSize: HAND_SIZE, scoring: RULES,
  opening: "empty-v1", rng: "pcg-xsh-rr-64-32-v1",
  dealer: "v2", weights: STRATEGY_WEIGHTS, limits: GENERATION_LIMITS,
  terminal: "no-legal-revealed-move-or-proven-exhaustion-v1",
});

export const CLEAR_PRIORITY_RULES = Object.freeze({
  ...CLASSIC_RULES, id: ENDLESS_MODES.classic.rules, dealer: "clear-priority",
  weights: null, limits: CLEAR_LIMITS,
});

export function rulesFor(id) {
  if (id === CLEAR_PRIORITY_RULES.id) return CLEAR_PRIORITY_RULES;
  if (id === CLASSIC_RULES.id) return CLASSIC_RULES;
  throw new RangeError("Unknown rules ID");
}
