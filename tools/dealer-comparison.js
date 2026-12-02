import { classicDeal } from "../js/engine/deal.js";
import { ENDLESS_MODES } from "../js/rules/endless.js";
import { clearPriorityDeal } from "../js/dealers/clear-priority.js";
import { dealRandom, seedHex } from "../js/engine/random.js";
import { generateHandV2 } from "../js/generator.js";
import { dealGenerous, GENEROUS_PROFILES } from "../js/dealers/generous.js";
import { dealV4 } from "../js/dealers/v4.js";
import { generateHandV3 } from "./constructive-dealer.js";

export const dealers = Object.freeze(["v2", "v3", "random", "clearPriority", "v4a", "v4b", "v4c", ...Object.keys(GENEROUS_PROFILES)]);

export function compareDeal(which, board, bag, seed, index = 0, custom) {
  const rules = which === "clearPriority" ? ENDLESS_MODES.classic.rules : ENDLESS_MODES.random.rules;
  if (which === "clearPriority" || which.startsWith("v4") || Object.hasOwn(GENEROUS_PROFILES, which) || which === "custom") {
    const result = which === "clearPriority" ? clearPriorityDeal({ board, bag, seed, index, rules })
      : which.startsWith("v4") ? dealV4({ board, bag, seed, index, profile: which.at(-1).toUpperCase() })
      : dealGenerous({ board, bag, seed, index, config: which === "custom" ? custom : GENEROUS_PROFILES[which] });
    return { ...result, bag: result.bagAfter,
      status: result.kind === "dealt" ? "solvable" : result.kind === "provenTerminal" ? "impossible" : "timeout" };
  }
  const generator = which === "v3" ? generateHandV3 : generateHandV2;
  const rawProposals = [];
  const checks = {};
  let deliveredWitness;
  const observers = {
    onProposal: hand => rawProposals.push(hand),
    onWork: (stage, n) => { checks[stage] = (checks[stage] ?? 0) + n; },
    onWitness: witness => { deliveredWitness = witness; },
  };
  if (which === "random") {
    const result = classicDeal({ board, bag, seed, index, rules }, observers);
    return { ...result, bag: result.bagAfter, witness: deliveredWitness,
      status: result.kind === "dealt" ? "solvable" : result.kind === "provenTerminal" ? "impossible" : "timeout",
      stats: { ...result.stats, rawProposals, checks } };
  }
  const result = generator(board, bag, { ...observers, random: dealRandom(seed, index, "bag").unit });
  return { ...result, witness: result.witness ?? deliveredWitness, stats: { ...result.stats, rawProposals, checks } };
}

export function comparisonSeed(i) {
  return seedHex(20251127n + BigInt(i) * 19531n);
}

export function distribution(counts, entries) {
  const families = {};
  for (const { id, family } of entries) families[family] = (families[family] ?? 0) + counts[id];
  return { orientation: counts, families };
}

export function percentiles(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const p = q => Number(sorted[Math.floor(q * (sorted.length - 1))]?.toFixed(3) ?? 0);
  return { p50: p(.5), p95: p(.95), p99: p(.99), max: p(1) };
}
