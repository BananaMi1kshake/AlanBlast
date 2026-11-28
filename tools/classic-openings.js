import { createGame, completedLines, placePiece } from "../js/game.js";
import { SHAPES, SIZE } from "../js/pieces.js";
import { generateHand } from "../js/solver.js";

export const OPENING_BANDS = Object.freeze({ empty: 20, light: 30, medium: 30, dense: 20 });
const bar = [null, 0, 1, 3, 5, 25];
const pick = (items, random) => items[Math.floor(random() * items.length)];

// Each row specifies the lane, the gap start, and the gap width. Spaced lanes
// and connected lanes offer different anchors for the forward replay.
const catalog = {
  light: [
    [[0, 2, 3], [2, 0, 5], [6, 5, 3]],
    [[1, 0, 5], [2, 2, 3], [4, 5, 3], [7, 1, 5]],
    [[2, 3, 4], [5, 0, 5], [6, 3, 3]],
  ],
  medium: [
    [[0, 3, 2], [2, 1, 2], [5, 0, 2]],
    [[1, 2, 2], [2, 2, 2], [3, 2, 2], [6, 5, 3]],
    [[1, 0, 2], [3, 2, 3], [4, 4, 4], [7, 4, 3]],
  ],
  dense: [
    [[0, 0, 1], [1, 0, 1], [2, 0, 1], [7, 6, 1]],
    [[0, 0, 2], [1, 2, 1], [3, 3, 2], [5, 5, 2], [6, 4, 2]],
    [[1, 0, 1], [2, 1, 1], [4, 5, 1], [5, 5, 1], [7, 3, 2]],
  ],
};

const sampleRows = [
  "11100000", "11100000", "01111111", "01111011",
  "00010001", "00000000", "10100000", "11100000",
];
export const referenceOpening = () => ({
  ...createGame(), board: sampleRows.join("").split("").map(cell => cell === "1" ? 0 : null),
  hand: [15, 17, 18],
});

function transform(x, y, orientation) {
  if (orientation & 1) [x, y] = [y, x];
  if (orientation & 2) x = SIZE - 1 - x;
  if (orientation & 4) y = SIZE - 1 - y;
  return [x, y];
}

function footprintKey(cells) {
  return cells.map(([x, y]) => y * SIZE + x).sort((a, b) => a - b).join(",");
}

const shapeByCells = new Map(SHAPES.map((shape, id) => [footprintKey(shape.cells), id]));
function orientMove({ id, x, y }, orientation) {
  const cells = SHAPES[id].cells.map(([dx, dy]) => transform(x + dx, y + dy, orientation));
  const left = Math.min(...cells.map(cell => cell[0]));
  const top = Math.min(...cells.map(cell => cell[1]));
  return { id: shapeByCells.get(footprintKey(cells.map(([x, y]) => [x - left, y - top]))), x: left, y: top };
}

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function lanePlan(lanes, random) {
  const vertical = [null, 0, 2, 4, 6, 26];
  const moves = [];
  for (let i = 0; i < lanes.length;) {
    const [y, x, width] = lanes[i];
    let length = 1;
    if (width === 1) {
      while (lanes[i + length]?.[0] === y + length && lanes[i + length][1] === x
        && lanes[i + length][2] === 1) length++;
    }
    moves.push({ id: length > 1 ? vertical[length] : bar[width], x, y });
    i += length;
  }
  // Vary the order of the independent lane closes before grouping the trays.
  shuffle(moves, random);
  return moves;
}

function completePlan(board, moves, random) {
  let game = { ...createGame(), board };
  const hands = [];
  for (let offset = 0; offset < moves.length; offset += 3) {
    const sequence = moves.slice(offset, offset + 3);
    game = { ...game, hand: [...sequence.map(move => move.id), ...Array(3 - sequence.length).fill(null)] };
    for (const { id, x, y } of sequence) {
      const placed = placePiece(game, game.hand.indexOf(id), x, y);
      if (!placed) return null;
      game = placed.game;
    }
    const bag = shuffle([...SHAPES.keys()], random);
    while (sequence.length < 3) {
      const id = bag.pop();
      const { width, height } = SHAPES[id];
      const hand = [id, null, null];
      let found;
      for (let y = 0; y <= SIZE - height && !found; y++) {
        for (let x = 0; x <= SIZE - width; x++) {
          const placed = placePiece({ ...game, hand }, 0, x, y);
          if (!placed) continue;
          found = { id, x, y };
          game = placed.game;
          break;
        }
      }
      if (found) sequence.push(found);
      else if (!bag.length) return null;
    }
    hands.push({ hand: shuffle(sequence.map(move => move.id), random), sequence });
  }
  return hands;
}

function emptyOpening(random, fallback) {
  const game = createGame();
  const deal = generateHand(game.board, [], { random, maxChecks: 120000 });
  if (deal.status !== "solvable") throw new Error("Empty board failed its deal validation");
  return { ...game, hand: deal.hand, bag: deal.bag, band: "empty", fallback, witness: [] };
}

export function generateOpening({ random = Math.random, band } = {}) {
  let roll = random() * Object.values(OPENING_BANDS).reduce((sum, weight) => sum + weight, 0);
  band ??= Object.keys(OPENING_BANDS).find(key => (roll -= OPENING_BANDS[key]) < 0) ?? "empty";
  if (!Object.hasOwn(OPENING_BANDS, band)) throw new RangeError("Unknown opening band");
  if (band === "empty") return emptyOpening(random, false);

  const lanes = pick(catalog[band], random);
  const orientation = Math.floor(random() * 8);
  const board = Array(SIZE ** 2).fill(null);
  for (const [y, gap, width] of lanes) {
    const color = pick([0, 1, 7, 9, 17], random);
    for (let x = 0; x < SIZE; x++) {
      if (x >= gap && x < gap + width) continue;
      const [col, row] = transform(x, y, orientation);
      board[row * SIZE + col] = color;
    }
  }
  const lines = completedLines(board);
  const witness = !lines.rows.length && !lines.columns.length
    && completePlan(board, lanePlan(lanes, random).map(move => orientMove(move, orientation)), random);
  if (!witness) return emptyOpening(random, true);

  const hand = witness[0].hand;
  const bag = shuffle([...SHAPES.keys()].filter(id => !hand.includes(id)), random).slice(0, SHAPES.length - 3);
  return { ...createGame(), board, hand, bag, band, fallback: false, witness };
}
