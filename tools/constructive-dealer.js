import { createGame, placePiece } from "../js/game.js";
import { placementIndices } from "../js/geometry.js";
import { drawCandidate, SHAPES, SIZE } from "../js/pieces.js";
import { generateHandV2 } from "../js/generator.js";
import { proposeAllClear, searchHand } from "../js/solver.js";

export const V3_WEIGHTS = Object.freeze({ standard: 40, line: 15, multiLine: 15, cleanup: 20, allClear: 10 });
export const V3_LIMITS = Object.freeze({ checks: 8400, shapes: 12, beamWidth: 5, allClearChecks: 26000 });
const bits = Array.from({ length: SIZE ** 2 }, (_, i) => 1n << BigInt(i));
const lineMasks = [];
for (let i = 0; i < SIZE; i++) {
  lineMasks.push(bits.slice(i * SIZE, (i + 1) * SIZE).reduce((a, b) => a | b, 0n));
  lineMasks.push(bits.filter((_, j) => j % SIZE === i).reduce((a, b) => a | b, 0n));
}
const masks = SHAPES.map(shape => {
  const list = [];
  for (let y = 0; y <= SIZE - shape.height; y++) {
    for (let x = 0; x <= SIZE - shape.width; x++) {
      const mask = placementIndices(shape, x, y).reduce((value, index) => value | bits[index], 0n);
      list.push({ x, y, mask });
    }
  }
  return list;
});
const occupancyMask = board => board.reduce((mask, cell, i) => mask | (cell === null ? 0n : bits[i]), 0n);
function count(mask) {
  let n = 0;
  while (mask) {
    n++;
    mask &= mask - 1n;
  }
  return n;
}

export function constructiveBeam(board, order, goal, limits) {
  const occupied = occupancyMask(board);
  const starting = count(occupied);
  let frontier = [{ mask: occupied, cells: starting, sequence: [], peakLines: 0, totalLines: 0, singles: 0, penalty: 0 }];
  let checks = 0;
  let exhausted = false;

  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    const seen = new Set();
    for (const node of frontier) {
      for (const [position, id] of order.entries()) {
        if (node.sequence.some(move => move.id === id)) continue;
        const size = SHAPES[id].cells.length;
        if (size === 1 && node.singles) continue;

        for (const { x, y, mask } of masks[id]) {
          if (checks >= limits.checks) return { checks, status: "timeout" };
          checks++;
          if (node.mask & mask) continue;
          const landed = node.mask | mask;
          let cleared = 0n;
          let lines = 0;
          for (const line of lineMasks) {
            if ((landed & line) !== line) continue;
            cleared |= line;
            lines++;
          }
          const remaining = landed & ~cleared;
          const cells = node.cells + size - (lines ? count(cleared) : 0);
          const peakLines = Math.max(node.peakLines, lines);
          const totalLines = node.totalLines + lines;
          const penalty = node.penalty + position * .12 + (size === 1 ? 11 : 0);
          const weight = goal === "multiLine" ? 27 : goal === "line" ? 14 : 3;
          // Prefer low clutter, consecutive line opportunities, and staying near
          // the start of the shuffled bag. Shape IDs never depend on session data.
          const rank = 2 * cells - weight * peakLines - 5 * totalLines + penalty;
          if (next.length === limits.beamWidth && rank >= next.at(-1).rank) continue;
          const sequence = [...node.sequence, { id, x, y }];
          const key = remaining + ":" + sequence.map(move => move.id).sort((a, b) => a - b).join(",") + ":" + peakLines;
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({ mask: remaining, cells, sequence, peakLines, totalLines, penalty, singles: node.singles + Number(size === 1), rank });
          next.sort((a, b) => a.rank - b.rank);
          if (next.length > limits.beamWidth) next.pop();
        }
      }
    }
    frontier = next;
    exhausted = !frontier.length;
    if (exhausted) break;
  }
  const winner = frontier.find(node => goal === "line" ? node.peakLines >= 1
    : goal === "multiLine" ? node.peakLines >= 2 : node.cells <= starting - 4);
  return winner ? { checks, status: "found", sequence: winner.sequence }
    : { checks, status: exhausted ? "blockedBeam" : "notFound" };
}

function chooseStrategy(random, weights) {
  const entries = Object.entries(weights);
  let choice = random() * entries.reduce((total, [, weight]) => total + weight, 0);
  for (const [strategy, weight] of entries) {
    choice -= weight;
    if (choice < 0) return strategy;
  }
  return "standard";
}

export function generateHandV3(board, remainder, { random = Math.random, weights = V3_WEIGHTS,
  strategy = chooseStrategy(random, weights), limits = V3_LIMITS, onProposal, onWork, onWitness } = {}) {
  if (!Object.hasOwn(V3_WEIGHTS, strategy)) throw new RangeError("Unknown V3 strategy");
  let attempt;
  if (strategy !== "standard" && limits.beamWidth > 0) {
    const shuffled = drawCandidate(remainder, random);
    onProposal?.(shuffled.hand.slice());
    const pool = [...shuffled.hand, ...shuffled.bag];
    const order = [...new Set(pool)];
    attempt = strategy === "allClear"
      ? proposeAllClear(board, order, { maxChecks: limits.allClearChecks, width: limits.beamWidth })
      : constructiveBeam(board, order.slice(0, limits.shapes), strategy, limits);
    onWork?.("construction", attempt.checks);
    if (attempt.status === "found") {
      const bag = [...pool];
      const sequence = [...attempt.sequence];
      for (const { id } of sequence) bag.splice(bag.indexOf(id), 1);
      if (sequence.length < 3) {
        const suffix = searchHand(Array(SIZE ** 2).fill(null), bag.splice(0, 3 - sequence.length), { maxChecks: 2400 });
        onWork?.("witness", suffix.checks);
        if (suffix.sequence) sequence.push(...suffix.sequence);
      }
      if (sequence.length === 3) {
        const hand = sequence.map(move => move.id);
        for (let i = hand.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [hand[i], hand[j]] = [hand[j], hand[i]];
        }
        return { status: "solvable", hand, bag: [...new Set(bag)].slice(0, SHAPES.length - 1), witness: sequence,
          stats: { requested: strategy, delivered: strategy, constructive: true, guideChecks: attempt.checks,
            rejected: 0, fallbacks: 0, goalTimeouts: 0 } };
      }
    }
  }
  const fallback = generateHandV2(board, remainder, { random, strategy: strategy === "multiLine" ? "line" : strategy, onProposal, onWork, onWitness });
  return { ...fallback, stats: { ...fallback.stats, requested: strategy, v2Fallback: strategy !== "standard",
    guideChecks: attempt?.checks ?? 0, guideStatus: attempt?.status ?? "skipped" } };
}

export function findTwoHandAllClear(board, bag, random) {
  const first = generateHandV3(board, bag, { random, strategy: "cleanup" });
  if (!first.hand) return null;
  const search = searchHand(board, first.hand, { goal: "reduction", maxChecks: 6000 });
  const sequence = search.sequence ?? first.witness;
  if (!sequence) return null;
  let game = { ...createGame(), board, hand: first.hand };
  let allClear = false;
  for (const { id, x, y } of sequence) {
    const result = placePiece(game, game.hand.indexOf(id), x, y);
    allClear ||= result.fullBoardClear;
    game = result.game;
  }
  const trays = [{ hand: first.hand, sequence }];
  if (allClear) return trays;
  const second = generateHandV3(game.board, first.bag, { random, strategy: "allClear" });
  if (!second.hand) return null;
  const witness = second.witness ?? searchHand(game.board, second.hand, { goal: "allClear", maxChecks: 30000 }).sequence;
  return witness ? [...trays, { hand: second.hand, sequence: witness }] : null;
}
