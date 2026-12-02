import { dealV4, V4_RULES } from "./v4.js";
import { boardMask, lineMasks, lineUnion, occupancy } from "../engine/masks.js";
import { dealRandom, validSeed } from "../engine/random.js";
import { replayRules } from "../engine/replay.js";
import { createState } from "../engine/state.js";
import { place } from "../engine/transition.js";
import { proposeAllClear, searchHand } from "../solver.js";
import { families, shapes } from "./analysis.js";
import { shortAllClear, immediateLine } from "./clear-cover.js";
import { consume, MAX_BAG, proposalPool, PROPOSALS, shuffle } from "./tickets.js";

import { generosityId, validProfile } from "./generosity-profile.js";
export { GENEROUS_PROFILES, validProfile } from "./generosity-profile.js";

const objectives = ["regular", "line", "allClear"];
const limits = Object.freeze({ cover: 1600, line: 1200, wide: 6200, suffix: 1100 });

export function generosityRules(config) {
  if (!validProfile(config)) throw new RangeError("Use whole percentages and make the three objectives add to 100");
  const weights = Object.freeze({ ...config });
  return Object.freeze({ ...V4_RULES.A, id: generosityId(config),
    dealer: "generosity", weights, limits: Object.freeze({ ...V4_RULES.A.limits, ...limits }) });
}

function select(config, random) {
  let draw = random.below(100);
  return objectives.find(goal => (draw -= config[goal]) < 0);
}

export function playWitness(board, hand, sequence) {
  let game = { ...createState(), board, hand };
  let firstClear = null;
  let peak = 0;
  let firstLine = null;
  for (const [index, { id, x, y }] of sequence.entries()) {
    const result = place(game, game.hand.indexOf(id), x, y);
    if (!result) return null;
    if (firstClear === null && result.fullBoardClear) firstClear = index + 1;
    const lines = result.rows.length + result.columns.length;
    if (lines && firstLine === null) firstLine = index + 1;
    peak = Math.max(peak, lines);
    game = result.game;
  }
  return game.hand.every(id => id === null) ? { firstClear, firstLine, peak, board: game.board } : null;
}

export function finishWitness(board, pool, prefix, maxChecks = limits.suffix) {
  if (prefix.length === 3) return { sequence: prefix, checks: 0 };
  const fact = playWitness(board, prefix.map(move => move.id), prefix);
  if (!fact) return { checks: 0 };
  const { bagAfter } = consume(pool, prefix.map(move => move.id));
  const diverse = bagAfter.filter(id => id !== 0 && prefix.every(move => families[move.id] !== families[id]));
  let checks = 0;
  for (const group of [diverse, bagAfter]) {
    const rest = group.slice(0, 3 - prefix.length);
    if (rest.length !== 3 - prefix.length || checks >= maxChecks) continue;
    const result = searchHand(fact.board, rest, { maxChecks: maxChecks - checks });
    checks += result.checks;
    if (result.sequence) return { sequence: [...prefix, ...result.sequence], checks };
  }
  return { checks };
}

export function dealGenerous(job) {
  const { board, bag, seed, index, config } = job ?? {};
  const valid = id => Number.isInteger(id) && id >= 0 && id < shapes.length;
  if (!validProfile(config) || !validSeed(seed) || !Number.isSafeInteger(index) || index < 0 ||
      index >= Number.MAX_SAFE_INTEGER || !Array.isArray(board) || board.length !== 64 ||
      ![...board].every(id => id === null || valid(id)) || !Array.isArray(bag) || bag.length > MAX_BAG ||
      ![...bag].every(valid)) return { kind: "unresolved", reason: "invalid-job" };
  if (board.every(id => id !== null)) return { kind: "provenTerminal", proof: "no-empty-cell" };
  const mask = boardMask(board);
  if (lineUnion(mask)) return { kind: "unresolved", reason: "unstable-board" };

  const pool = proposalPool(bag, PROPOSALS * 3, dealRandom(seed, index, "bag"));
  const order = [...new Set([...pool, ...shapes.keys()])];
  const checks = { opportunistic: 0, weightedCover: 0, immediateLine: 0, wide: 0, suffix: 0 };
  let cover;
  function direct(stage) {
    if (!cover) {
      cover = shortAllClear(board, order, limits.cover);
      checks[stage] += cover.checks;
      if (cover.sequence) {
        const result = finishWitness(board, pool, cover.sequence);
        checks.suffix += result.checks;
        cover = { ...cover, sequence: result.sequence, status: result.sequence ? "found" : "suffix-unresolved" };
      }
    }
    return cover.sequence;
  }

  const opportunistic = { status: "empty", accepted: false };
  let sequence;
  if (mask) {
    const option = direct("opportunistic");
    opportunistic.status = cover.status;
    if (option && dealRandom(seed, index, "opportunistic").below(100) < config.acceptance) {
      sequence = option;
      opportunistic.accepted = true;
    }
  }

  const weighted = sequence ? null : select(config, dealRandom(seed, index, "objective"));
  const effective = weighted ?? "allClear";
  let support = "standard";
  let stageBudget = false;
  if (weighted === "allClear") {
    sequence = direct("weightedCover");
    if (!sequence && occupancy(mask) <= 32 &&
        (cover.status !== "screened" || lineMasks.some(line => occupancy(line & mask) >= 6))) {
      const result = proposeAllClear(board, order, { maxChecks: limits.wide, width: 4 });
      checks.wide += result.checks;
      stageBudget = result.status === "timeout";
      if (result.sequence) {
        const suffix = finishWitness(board, pool, result.sequence);
        checks.suffix += suffix.checks;
        sequence = suffix.sequence;
      }
    }
    support = "cleanup";
  } else if (weighted === "line") {
    const multi = dealRandom(seed, index, "lineMix").below(3) === 0;
    support = multi ? "multiLine" : "line";
    const result = immediateLine(board, order, multi ? 2 : 1, limits.line);
    checks.immediateLine += result.checks;
    stageBudget = result.status === "budget";
    if (result.sequence) {
      const suffix = finishWitness(board, pool, result.sequence);
      checks.suffix += suffix.checks;
      sequence = suffix.sequence;
    }
  }

  let details;
  let hand;
  if (sequence) {
    hand = shuffle(sequence.map(move => move.id), dealRandom(seed, index, "tie"));
    const { bagAfter, borrowedIds, ticketPositions } = consume(pool, hand);
    details = { kind: "dealt", hand, bagAfter, sequence, nextIndex: index + 1, stats: {
      borrowed: borrowedIds.length, borrowedIds, ticketPositions, constructed: true, rawProposals: [], checks: {},
    } };
  } else {
    details = dealV4({ board, bag, seed, index, goal: support });
    if (details.kind !== "dealt") return details;
    hand = details.hand;
    sequence = details.sequence;
  }

  const independently = playWitness(board, hand, sequence);
  if (!independently) return { kind: "unresolved", reason: "invalid-witness" };
  const { firstClear, peak } = independently;
  const delivered = firstClear ? "allClear" : peak >= 2 ? "multiLine" : peak ? "line" : "standard";
  const unknown = (details.stats.unknown ?? 0) + Number(stageBudget)
    + Number(cover?.status === "budget" || cover?.status === "suffix-unresolved");
  const met = effective === "regular" || (effective === "allClear" ? firstClear !== null : peak > 0);
  return { ...details, stats: { ...details.stats, rules: generosityId(config), checks: { ...details.stats.checks, ...checks },
    requested: effective === "regular" ? "standard" : effective, weighted, effective, delivered,
    objective: met ? "witnessed" : unknown ? "budget-miss" : "not-found",
    unknown, goalFallback: !met,
    support: details.stats.requested ?? null, opportunistic, firstClear, peak,
  } };
}

export function replayGenerous({ seed, moves, config }) {
  return replayRules(generosityRules(config), job => dealGenerous({ ...job, config }), seed, moves);
}
