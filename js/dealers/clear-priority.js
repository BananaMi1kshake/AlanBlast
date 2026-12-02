import { boardMask, lineMasks, lineUnion, occupancy } from "../engine/masks.js";
import { dealIdentity, validDealState } from "../engine/deal.js";
import { dealRandom } from "../engine/random.js";
import { proposeAllClear } from "../solver.js";
import { shapes } from "./analysis.js";
import { immediateLine, shortAllClear, shortSequentialLine } from "./clear-cover.js";
import { finishWitness, playWitness } from "./generous.js";
import { legalFallback, planGeometry } from "./planning.js";
import { consume, MAX_BAG, proposalPool, PROPOSALS, shuffle } from "./tickets.js";
import { dealV4 } from "./v4.js";
import { CLEAR_LIMITS, ENDLESS_MODES } from "../rules/endless.js";

const validShape = id => Number.isInteger(id) && id >= 0 && id < shapes.length;

export function clearPriorityDeal(job) {
  const { board, bag, seed, index } = job ?? {};
  if (job?.rules !== ENDLESS_MODES.classic.rules || !validDealState({ rules: job.rules, seed, index }) ||
      !Array.isArray(board) || board.length !== 64 || ![...board].every(id => id === null || validShape(id)) ||
      !Array.isArray(bag) || bag.length > MAX_BAG || ![...bag].every(validShape)) {
    return { kind: "unresolved", reason: "invalid-job" };
  }
  const identity = dealIdentity(job);
  if (board.every(id => id !== null)) return { kind: "provenTerminal", identity, proof: "no-empty-cell" };
  const mask = boardMask(board);
  if (lineUnion(mask)) return { kind: "unresolved", identity, reason: "unstable-board" };

  const filled = occupancy(mask);
  const ready = Math.max(...lineMasks.map(line => occupancy(line & mask)));
  const pool = proposalPool(bag, PROPOSALS * 3, dealRandom(seed, index, "bag"));
  const order = [...new Set([...pool, ...shapes.keys()])];
  const checks = { cover: 0, wide: 0, immediate: 0, sequential: 0, sequenceCover: 0, setup: 0, suffix: 0 };
  const stages = { allClear: "not-run", immediate: "not-run", sequential: "not-run", setup: "not-run" };
  const exhausted = [];
  let fallback = null;

  function measure(stage, result) {
    checks[stage] += result.checks;
    if (result.status === "budget" || result.status === "timeout" || result.exhausted) exhausted.push(stage);
    return result.sequence;
  }

  function complete(prefix) {
    if (!prefix || prefix.length === 3) return prefix;
    const result = finishWitness(board, pool, prefix, CLEAR_LIMITS.suffix);
    checks.suffix += result.checks;
    if (result.sequence) return result.sequence;
    if (result.checks === CLEAR_LIMITS.suffix) exhausted.push("suffix");
    const state = playWitness(board, prefix.map(move => move.id), prefix);
    if (!state) return null;
    const suffix = legalFallback(state.board, 3 - prefix.length, prefix);
    checks.suffix += suffix.checks;
    return suffix.sequence && [...prefix, ...suffix.sequence];
  }

  function deliver(priority, sequence, reserved) {
    const hand = reserved?.hand ?? shuffle(sequence.map(move => move.id), dealRandom(seed, index, "tie"));
    const confirmed = playWitness(board, hand, sequence);
    if (!confirmed) return { kind: "unresolved", identity, reason: "invalid-witness" };
    const tickets = reserved ? { bagAfter: reserved.bagAfter, borrowedIds: reserved.stats.borrowedIds }
      : consume(pool, hand);
    if (filled && confirmed.firstClear) priority = "allClear";
    else if (confirmed.firstLine === 1 && priority !== "allClear") priority = "immediate";
    else if (confirmed.peak && ["setup", "regular"].includes(priority)) priority = "sequential";
    if (priority !== "regular") stages[priority] = "found";
    const delivered = confirmed.firstClear ? "allClear" : confirmed.peak > 1 ? "multiLine" : confirmed.peak ? "line" : "standard";
    return { kind: "dealt", identity, hand, bagAfter: tickets.bagAfter, nextIndex: index + 1, sequence, stats: {
      requested: priority, delivered, priority, stages, exhausted, checks, fallback,
      rawProposals: reserved?.stats.rawProposals ?? [], borrowed: tickets.borrowedIds.length,
      firstClear: confirmed.firstClear, firstLine: confirmed.firstLine, goalFallback: false, objective: "witnessed",
    } };
  }

  if (filled) {
    const direct = shortAllClear(board, order, CLEAR_LIMITS.cover);
    let prefix = measure("cover", direct);
    if (!prefix && filled <= 32 && (direct.status !== "screened" || ready >= 6)) {
      prefix = measure("wide", proposeAllClear(board, order, { maxChecks: CLEAR_LIMITS.wide, width: 4 }));
    }
    const sequence = complete(prefix);
    stages.allClear = sequence ? "found" : exhausted.length ? "budget" : "not-found";
    if (sequence) return deliver("allClear", sequence);
  } else {
    stages.allClear = "unavailable-empty";
  }

  const immediate = immediateLine(board, order, 1, CLEAR_LIMITS.immediate, true);
  let sequence = complete(measure("immediate", immediate));
  stages.immediate = sequence ? "found" : immediate.status === "budget" ? "budget" : "unavailable";
  if (sequence) return deliver("immediate", sequence);

  function plan(goal, budget) {
    return planGeometry(board, pool, goal, { beam: CLEAR_LIMITS.beam, beamChecks: budget, slice: CLEAR_LIMITS.slice });
  }
  sequence = measure("sequential", plan("line", CLEAR_LIMITS.sequential));
  if (!sequence) sequence = complete(measure("sequenceCover", shortSequentialLine(board, order, CLEAR_LIMITS.sequenceCover)));
  stages.sequential = sequence ? "found" : exhausted.some(stage => stage === "sequential" || stage === "sequenceCover")
    ? "budget" : "not-found";
  if (sequence) return deliver("sequential", sequence);

  sequence = measure("setup", plan("setup", CLEAR_LIMITS.setup));
  // The setup beam may incidentally witness a line missed by the preceding searches.
  stages.setup = sequence ? "found" : exhausted.includes("setup") ? "budget" : "not-found";
  if (sequence) return deliver("setup", sequence);
  const reserved = dealV4({ board, bag, seed, index, goal: "standard" });
  if (reserved.kind !== "dealt") return { ...reserved, identity };
  Object.assign(checks, reserved.stats.checks, { suffix: checks.suffix });
  if (reserved.stats.unknown) exhausted.push("reserve");
  fallback = reserved.stats.fallback ?? "solvable-proposal";
  return deliver("regular", reserved.sequence, reserved);
}
