import { bits, boardMask, lineMasks, occupancy } from "../engine/masks.js";
import { anchors, playedMask, shapes } from "./analysis.js";

const unionsByCell = Array.from({ length: 64 }, () => []);
const unions = [];
function collect(mask, next, depth) {
  if (depth) unions.push({ mask, cells: occupancy(mask) });
  if (depth === 4) return;
  for (let line = next; line < lineMasks.length; line++) collect(mask | lineMasks[line], line + 1, depth + 1);
}
collect(0n, 0, 0);
unions.sort((a, b) => a.cells - b.cells);
for (const union of unions) bits.forEach((bit, i) => { if (bit & union.mask) unionsByCell[i].push(union); });

const exact = new Map();
const byCell = bits.map(bit => anchors.map(list => list.filter(anchor => anchor.mask & bit)));
for (const list of anchors) {
  for (const anchor of list) {
    if (!exact.has(anchor.mask)) exact.set(anchor.mask, []);
    exact.get(anchor.mask).push(anchor);
  }
}
const goalLimit = Symbol("cover-budget");
const firstBit = mask => bits.findIndex(bit => Boolean(mask & bit));
const move = ({ id, x, y }) => ({ id, x, y });

export function shortAllClear(board, order, maxChecks) {
  return tileClear(board, order, maxChecks, false);
}

export function shortSequentialLine(board, order, maxChecks) {
  return tileClear(board, order, maxChecks, true);
}

function tileClear(board, order, maxChecks, lineOnly) {
  const start = boardMask(board);
  const count = occupancy(start);
  const possible = lineOnly ? lineMasks.map(mask => ({ mask, cells: occupancy(mask & ~start) + count }))
    .sort((a, b) => a.cells - b.cells) : (start ? unionsByCell[firstBit(start)] : unions)
    .filter(({ mask, cells }) => cells > count && cells <= count + 27 && (start & mask) === start);
  const rank = new Map(order.map((id, i) => [id, i]));
  let checks = 0;

  function charge() {
    if (checks === maxChecks) throw goalLimit;
    checks++;
  }

  function replay(mask, pending, placed = []) {
    for (const [i, anchor] of pending.entries()) {
      charge();
      if (anchor.mask & mask) continue;
      const { next, lines } = playedMask(mask, anchor.mask);
      const sequence = [...placed, move(anchor)];
      if (lineOnly ? lines > 0 : !next) return sequence;
      const suffix = replay(next, pending.filter((_, j) => i !== j), sequence);
      if (suffix) return suffix;
    }
    return null;
  }

  function tile(missing, cells, slots, placed = []) {
    if (cells < slots || cells > slots * 9) return null;
    if (slots === 1) {
      charge();
      const choices = exact.get(missing);
      if (!choices) return null;
      const best = choices.reduce((a, b) => (rank.get(a.id) < rank.get(b.id) ? a : b));
      return replay(start, [...placed, best]);
    }
    const candidates = byCell[firstBit(missing)];
    for (const id of order) {
      const size = shapes[id].cells.length;
      if (cells - size < slots - 1 || cells - size > (slots - 1) * 9) continue;
      for (const anchor of candidates[id]) {
        charge();
        if ((anchor.mask & missing) !== anchor.mask) continue;
        const result = tile(missing ^ anchor.mask, cells - size, slots - 1, [...placed, anchor]);
        if (result) return result;
      }
    }
    return null;
  }

  try {
    for (let depth = lineOnly ? 2 : 1; depth <= 3; depth++) {
      for (const { mask, cells } of possible) {
        const missing = cells - count;
        if (missing > depth * 9) break;
        const sequence = tile(lineOnly ? mask & ~start : mask ^ start, missing, depth);
        if (sequence) return { status: "found", sequence, checks };
      }
    }
    return { status: possible.length ? "not-found" : "screened", checks };
  } catch (error) {
    if (error !== goalLimit) throw error;
    return { status: "budget", checks };
  }
}

// Cover the gaps of a nearly full line using any legal footprint. The board may
// retain other blocks. Actual simultaneous clears are counted after placement.
export function immediateLine(board, order, minimum, maxChecks, preferMulti = false) {
  const start = boardMask(board);
  const gaps = lineMasks.map(line => line & ~start)
    .filter(mask => occupancy(mask) <= 5)
    .sort((a, b) => occupancy(a) - occupancy(b));
  let checks = 0;
  let best;
  let bestCells = Infinity;
  let bestLines = 0;
  const seen = new Set();
  for (const gap of gaps) {
    const candidates = byCell[firstBit(gap)];
    if (!candidates) continue;
    for (const id of order) {
      for (const anchor of candidates[id]) {
        if (checks >= maxChecks) return { status: best ? "found" : "budget", sequence: best, checks, exhausted: true };
        checks++;
        if ((anchor.mask & gap) !== gap || (anchor.mask & start) || seen.has(anchor.mask)) continue;
        seen.add(anchor.mask);
        const { next, lines } = playedMask(start, anchor.mask);
        if (lines < minimum) continue;
        const cells = occupancy(next);
        if (preferMulti && lines < bestLines) continue;
        if ((!preferMulti || lines === bestLines) && cells >= bestCells) continue;
        bestLines = lines;
        bestCells = cells;
        best = [move(anchor)];
        if (!cells && !preferMulti) return { status: "found", sequence: best, checks };
      }
    }
  }
  return { status: best ? "found" : "not-found", sequence: best, checks };
}

// A fixed-tray probe for the measurement and the simple simulated player.
export function immediateTrayClear(board, hand) {
  const start = boardMask(board);
  if (!start) return null;
  const count = occupancy(start);
  for (const { mask, cells } of unionsByCell[firstBit(start)]) {
    if (cells <= count) continue;
    if (cells > count + 9) break;
    if ((mask & start) !== start) continue;
    const anchor = exact.get(mask ^ start)?.find(choice => hand.includes(choice.id));
    if (anchor && !playedMask(start, anchor.mask).next) return move(anchor);
  }
  return null;
}

// The simple player recognizes a single missing line and can fill its gaps
// with at most two current tray pieces. It does not explore other lines,
// plan subsequent trays, or use the dealer's witness.
export function straightforwardTrayClear(board, hand) {
  const immediate = immediateTrayClear(board, hand);
  if (immediate) return immediate;
  const start = boardMask(board);
  if (!start) return null;
  const ids = [...new Set(hand.filter(id => id !== null))].sort((a, b) => a - b);
  for (const line of lineMasks) {
    if ((start & line) !== start) continue;
    const missing = line ^ start;
    const candidates = byCell[firstBit(missing)];
    if (!candidates) continue;
    for (const id of ids) {
      for (const anchor of candidates[id]) {
        if ((anchor.mask & missing) !== anchor.mask) continue;
        const second = exact.get(missing ^ anchor.mask)?.find(({ id: other }) =>
          hand.includes(other) && (other !== id || hand.indexOf(id) !== hand.lastIndexOf(id)));
        if (second) return move(anchor);
      }
    }
  }
  return null;
}
