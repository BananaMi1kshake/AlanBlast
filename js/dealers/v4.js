import { replayRules } from "../engine/replay.js";
import { createState } from "../engine/state.js";
import { place } from "../engine/transition.js";
import { dealRandom, validSeed } from "../engine/random.js";
import { boardMask, lineUnion, occupancy } from "../engine/masks.js";
import { proposeAllClear, searchHand } from "../solver.js";
import { CLASSIC_RULES } from "../rules/registry.js";
import { alternatePath, families, meets, shapes, witnessFacts } from "./analysis.js";
import { planGeometry, legalFallback } from "./planning.js";
import { consume, MAX_BAG, proposalPool, PROPOSALS, shuffle, TICKETS } from "./tickets.js";

const goals = ["standard", "line", "multiLine", "cleanup", "allClear"];
const limits = Object.freeze({
  proposals: PROPOSALS, reserve: 1200, objective: 1400, slice: 12, beam: 5, beamChecks: 8400,
  cover: 26000, choice: 480, finishing: 1200, lookahead: 12000, continuations: 2,
});

export const V4_RULES = Object.freeze(Object.fromEntries(Object.entries({
  A: [30, 20, 10, 20, 20], B: [20, 17, 8, 25, 30], C: [15, 14, 6, 25, 40],
}).map(([name, weights]) => [name, Object.freeze({
  ...CLASSIC_RULES, id: `v4-${name.toLowerCase()}-pcg-v1`, dealer: "v4", limits,
  weights: Object.freeze(Object.fromEntries(goals.map((goal, i) => [goal, weights[i]]))),
  tickets: TICKETS, terminal: "full-board-or-no-legal-revealed-move-v1",
})])));

const budgetReached = Symbol("lookahead budget");
const isShape = id => Number.isInteger(id) && id >= 0 && id < shapes.length;
const validArray = (values, check) => Array.isArray(values) && [...values].every(check);

function diversified(sequence) {
  const counts = new Map();
  for (const { id } of sequence) {
    const family = families[id];
    const count = (counts.get(family) ?? 0) + 1;
    if (count > (id === 0 ? 1 : 2)) return false;
    counts.set(family, count);
  }
  return true;
}

function matchesGoal(board, goal, sequence, starting) {
  const facts = sequence?.length === 3 && witnessFacts(board, sequence);
  return facts && meets(goal, facts, starting);
}

function chooseObjective(seed, index, { weights }) {
  let n = dealRandom(seed, index, "objective").below(100);
  for (const goal of goals) {
    n -= weights[goal];
    if (n < 0) return goal;
  }
}

export function dealV4(job, previewChecks = Infinity) {
  if (!job || typeof job !== "object") return { kind: "unresolved", reason: "invalid-job" };
  const { board, bag, seed, index, profile = "A", goal } = job;
  if (!(previewChecks === Infinity || (Number.isSafeInteger(previewChecks) && previewChecks >= 0)) ||
      !Object.hasOwn(V4_RULES, profile) || !validSeed(seed) || !Number.isSafeInteger(index) || index < 0 ||
      index >= Number.MAX_SAFE_INTEGER || (goal !== undefined && !goals.includes(goal)) ||
      !validArray(bag, isShape) || bag.length > MAX_BAG ||
      !validArray(board, id => id === null || isShape(id)) || board.length !== 64) {
    return { kind: "unresolved", reason: "invalid-job" };
  }
  if (board.every(id => id !== null)) return { kind: "provenTerminal", proof: "no-empty-cell" };
  const mask = boardMask(board);
  if (lineUnion(mask)) return { kind: "unresolved", reason: "unstable-board" };
  const starting = occupancy(mask);
  const rules = V4_RULES[profile];
  const requested = goal ?? chooseObjective(seed, index, rules);
  const checks = { reserve: 0, objective: 0, construction: 0, witness: 0, fallback: 0 };
  const stats = { requested, delivered: "standard", rules: rules.id, checks, rawProposals: [], unknown: 0 };
  const pool = proposalPool(bag, limits.proposals * 3, dealRandom(seed, index, "bag"));
  let remaining = previewChecks;
  let reserve;
  let winner;
  let priority = -1;
  let alternate;
  const impossible = requested === "cleanup" && starting < 4;

  function step(stage, cap, perform) {
    if (cap > remaining) throw budgetReached;
    const result = perform();
    remaining -= result.checks;
    checks[stage] += result.checks;
    if (result.status === "timeout" || result.status === "budget") stats.unknown++;
    return result;
  }

  function probe(sequence) {
    return step("witness", limits.choice, () => alternatePath(board, sequence.map(move => move.id), sequence, limits.choice));
  }

  try {
    for (let i = 0; i < limits.proposals; i++) {
      const hand = pool.slice(i * 3, i * 3 + 3);
      stats.rawProposals.push(hand);
      const result = step("reserve", limits.reserve, () => searchHand(board, hand, { maxChecks: limits.reserve }));
      if (!result.sequence) continue;
      reserve ??= result.sequence;
      if (requested === "standard" || impossible) break;

      const target = matchesGoal(board, requested, result.sequence, starting) ? result
        : step("objective", limits.objective, () => searchHand(board, hand, { goal: requested, maxChecks: limits.objective }));
      if (!target.sequence) continue;
      const path = probe(target.sequence);
      const rank = Number(!!path.sequence) * 2 + Number(diversified(target.sequence));
      if (rank > priority) {
        winner = target.sequence;
        alternate = path;
        priority = rank;
      }
      if (rank === 3) break;
    }

    if (!winner && requested !== "standard" && !impossible) {
      const order = [...new Set([...pool, ...shapes.keys()])];
      const plan = requested === "allClear"
        ? step("construction", limits.cover, () => proposeAllClear(board, order, { maxChecks: limits.cover, width: limits.beam }))
        : step("construction", limits.beamChecks, () => planGeometry(board, pool, requested, limits));
      if (plan.sequence) {
        let sequence = plan.sequence;
        if (sequence.length < 3) {
          const used = consume(pool, sequence.map(move => move.id));
          const rest = used.bagAfter.filter(id => id !== 0 && !sequence.some(move => families[move.id] === families[id])).slice(0, 3 - sequence.length);
          const suffix = step("witness", limits.finishing, () => searchHand(Array(64).fill(null), rest, { maxChecks: limits.finishing }));
          if (suffix.sequence) sequence = [...sequence, ...suffix.sequence];
        }
        if (diversified(sequence) && matchesGoal(board, requested, sequence, starting)) {
          winner = sequence;
          stats.constructed = true;
        }
      }
    }

    const objectiveUnknown = stats.unknown > 0;
    let sequence = winner ?? reserve;
    let fallback = null;
    if (!sequence) {
      const result = step("fallback", 3 * shapes.length * 64, () => legalFallback(board));
      if (!result.sequence) return { kind: "unresolved", reason: "completion-budget", stats };
      sequence = result.sequence;
      fallback = sequence.every(move => move.id === 0) ? "single" : "library";
    }
    const facts = witnessFacts(board, sequence);
    if (!facts) return { kind: "unresolved", reason: "invalid-witness", stats };
    if (winner || meets(requested, facts, starting)) stats.delivered = requested;
    const path = alternate ?? probe(sequence);
    const hand = shuffle(sequence.map(move => move.id), dealRandom(seed, index, "tie"));
    const { bagAfter, borrowedIds, ticketPositions } = consume(pool, hand);
    return { kind: "dealt", hand, bagAfter, nextIndex: index + 1, sequence, alternate: path.sequence ?? null, stats: {
      ...stats, fallback, borrowed: borrowedIds.length, borrowedIds, ticketPositions, paths: path.status,
      objective: stats.delivered === requested ? "witnessed" : impossible ? "proven-unmet" : objectiveUnknown ? "budget-miss" : "not-found",
      firstClear: facts.firstClear,
    } };
  } catch (error) {
    if (error !== budgetReached) throw error;
    return { kind: "unresolved", reason: "lookahead-budget", stats };
  }
}

export function planV4(job, first = dealV4(job)) {
  if (first.kind !== "dealt") return { status: first.kind, checks: 0 };
  if (first.stats.firstClear) return { status: "found", checks: 0, trays: [first] };
  let checks = 0;
  let unknown = false;
  const paths = [first.sequence, first.alternate].filter(Boolean).slice(0, limits.continuations);
  for (const sequence of paths) {
    let game = { ...createState(), board: job.board, hand: first.hand };
    for (const { id, x, y } of sequence) game = place(game, game.hand.indexOf(id), x, y).game;
    const next = dealV4({ ...job, board: game.board, bag: first.bagAfter, index: first.nextIndex }, limits.lookahead - checks);
    checks += Object.values(next.stats?.checks ?? {}).reduce((sum, n) => sum + n, 0);
    if (next.kind === "dealt" && next.stats.firstClear) return { status: "found", checks, trays: [{ ...first, sequence }, { ...next, board: game.board }] };
    unknown ||= next.kind === "unresolved" || next.stats?.objective === "budget-miss";
  }
  return { status: unknown ? "unknown" : "not-found", checks };
}

export function replayV4({ profile = "A", seed, moves }) {
  if (!Object.hasOwn(V4_RULES, profile)) throw new RangeError("Unknown V4 profile");
  return replayRules(V4_RULES[profile], job => dealV4({ ...job, profile }), seed, moves);
}
