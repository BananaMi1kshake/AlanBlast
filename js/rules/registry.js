import { GENERATION_LIMITS, STRATEGY_WEIGHTS } from "../generator.js";
import { RULES } from "../scoring.js";
import { HAND_SIZE, SIZE } from "../pieces.js";
import { LEGACY_PACK } from "../shapes/packs.js";

export const CLASSIC_RULES = Object.freeze({
  id: "classic-v2-pcg-v1",
  pack: LEGACY_PACK, size: SIZE, handSize: HAND_SIZE, scoring: RULES,
  opening: "empty-v1", rng: "pcg-xsh-rr-64-32-v1",
  dealer: "v2", weights: STRATEGY_WEIGHTS, limits: GENERATION_LIMITS,
  terminal: "no-legal-revealed-move-or-proven-exhaustion-v1",
});

export function rulesFor(id) {
  if (id === CLASSIC_RULES.id) return CLASSIC_RULES;
  throw new RangeError("Unknown rules ID");
}
