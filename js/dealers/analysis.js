import { SIZE } from "../pieces.js";
import { boardMask, buildPlacementMasks, lineMasks, lineUnion, occupancy } from "../engine/masks.js";
import { LEGACY_PACK } from "../shapes/packs.js";
import { searchHand } from "../solver.js";

export const shapes = LEGACY_PACK.shapes;
export const families = LEGACY_PACK.entries.map(entry => entry.family);
const masks = buildPlacementMasks(shapes);
export const anchors = shapes.map((shape, id) => masks[id].map((mask, i) => {
  const columns = SIZE - shape.width + 1;
  return { mask, id, x: i % columns, y: Math.floor(i / columns) };
}));

const full = (1n << 64n) - 1n;
const left = 0x0101010101010101n;
const right = left << 7n;

function adjacent(mask) {
  return ((mask & ~left) >> 1n) | ((mask & ~right) << 1n) | (mask >> 8n) | ((mask << 8n) & full);
}

export function boardFeatures(mask) {
  const empty = full ^ mask;
  const isolated = occupancy(empty & ~adjacent(empty));
  let groups = 0, largest = 0, leftToVisit = empty;
  while (leftToVisit) {
    let connected = leftToVisit & -leftToVisit;
    while (true) {
      const next = connected | (adjacent(connected) & leftToVisit);
      if (next === connected) break;
      connected = next;
    }
    groups++;
    largest = Math.max(largest, occupancy(connected));
    leftToVisit &= ~connected;
  }
  let readyRows = 0, readyColumns = 0;
  for (let i = 0; i < lineMasks.length; i += 2) {
    readyRows += Number(occupancy(mask & lineMasks[i]) >= 6);
    readyColumns += Number(occupancy(mask & lineMasks[i + 1]) >= 6);
  }
  return { occupied: occupancy(mask), isolated, groups, largest, readyRows, readyColumns, intersections: readyRows * readyColumns };
}

export function boardFromMask(mask) {
  return Array.from({ length: 64 }, (_, i) => (mask & (1n << BigInt(i))) ? 0 : null);
}

export function playedMask(mask, placement) {
  const landed = mask | placement;
  const removed = lineUnion(landed);
  return { next: landed & ~removed,
    lines: removed ? lineMasks.reduce((n, line) => n + Number((landed & line) === line), 0) : 0 };
}

export function witnessFacts(board, sequence) {
  let mask = boardMask(board);
  let peak = 0, firstClear = null;
  for (const [step, { id, x, y }] of sequence.entries()) {
    const shape = shapes[id];
    const anchor = shape && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x <= SIZE - shape.width && y >= 0 && y <= SIZE - shape.height
      && anchors[id][y * (SIZE - shape.width + 1) + x];
    if (!anchor || (mask & anchor.mask)) return null;
    const { next, lines } = playedMask(mask, anchor.mask);
    mask = next;
    peak = Math.max(peak, lines);
    if (mask === 0n && firstClear === null) firstClear = step + 1;
  }
  return { mask, peak, firstClear, occupied: occupancy(mask) };
}

export function meets(goal, facts, starting) {
  if (goal === "standard") return true;
  if (goal === "allClear") return facts.firstClear !== null;
  if (goal === "cleanup") return facts.occupied <= starting - 4;
  return facts.peak >= (goal === "multiLine" ? 2 : 1);
}

export function alternatePath(board, hand, sequence, maxChecks) {
  const initial = boardMask(board);
  let checks = 0;
  for (const id of [...new Set(hand)].sort((a, b) => a - b)) {
    const rest = hand.slice();
    rest.splice(rest.indexOf(id), 1);
    for (const { x, y, mask } of anchors[id]) {
      if (checks >= maxChecks) return { checks, status: "budget" };
      checks++;
      if (initial & mask || (sequence[0].id === id && sequence[0].x === x && sequence[0].y === y)) continue;
      const suffix = searchHand(boardFromMask(playedMask(initial, mask).next), rest, { maxChecks: maxChecks - checks });
      checks += suffix.checks;
      if (suffix.status === "solvable") return { checks, status: "found", sequence: [{ id, x, y }, ...suffix.sequence] };
      if (suffix.status === "timeout") return { checks, status: "budget" };
    }
  }
  return { checks, status: "one" };
}
