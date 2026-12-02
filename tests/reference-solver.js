import { SHAPES, SIZE } from "../js/pieces.js";

export function clearLines(board) {
  const rows = Array.from({ length: SIZE }, (_, y) =>
    board.slice(y * SIZE, (y + 1) * SIZE).every(cell => cell !== null));
  const columns = Array.from({ length: SIZE }, (_, x) =>
    rows.every((_, y) => board[y * SIZE + x] !== null));
  return board.map((cell, i) => rows[Math.floor(i / SIZE)] || columns[i % SIZE] ? null : cell);
}

export function referenceSolves(board, hand, { fixedOrder = false, clear = true, goal = "completion", shapes = SHAPES } = {}) {
  const count = grid => grid.filter(cell => cell !== null).length;
  const start = count(board);
  function search(grid, remaining, seen) {
    if (remaining.length === 0) {
      if (goal === "cleanup") return count(grid) <= start - 4;
      return goal === "completion" || seen;
    }
    for (let slot = 0; slot < (fixedOrder ? 1 : remaining.length); slot++) {
      const { cells, width, height } = shapes[remaining[slot]];
      for (let y = 0; y <= SIZE - height; y++) {
        for (let x = 0; x <= SIZE - width; x++) {
          if (!cells.every(([dx, dy]) => grid[(y + dy) * SIZE + x + dx] === null)) continue;
          if (remaining.length === 1 && goal === "completion") return true;
          const placed = grid.slice();
          for (const [dx, dy] of cells) placed[(y + dy) * SIZE + x + dx] = 0;
          const rest = remaining.filter((_, index) => index !== slot);
          const next = clear ? clearLines(placed) : placed;
          const hit = goal === "allClear" ? next.every(cell => cell === null)
            : goal === "multiLine" ? count(placed) - count(next) >= 2 * SIZE - 1
              : goal === "line" && count(next) < count(placed);
          if (search(next, rest, seen || hit)) return true;
        }
      }
    }
    return false;
  }
  return search(board, hand, false);
}

// Independent array-based replay also checks that the witnessed tray consumes each slot once.
export function referenceWitness(board, hand, moves, shapes = SHAPES) {
  let grid = board.slice();
  let peak = 0;
  let firstClear = null;
  let firstLine = null;
  const remaining = hand.slice();
  for (const [step, { id, x, y }] of moves.entries()) {
    const slot = remaining.indexOf(id);
    const shape = shapes[id];
    if (slot === -1 || !shape || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 ||
      x + shape.width > SIZE || y + shape.height > SIZE) return null;
    const indices = shape.cells.map(([dx, dy]) => (y + dy) * SIZE + x + dx);
    if (indices.some(index => grid[index] !== null)) return null;
    for (const index of indices) grid[index] = id;
    remaining.splice(slot, 1);
    let lines = 0;
    for (let i = 0; i < SIZE; i++) {
      if (grid.slice(i * SIZE, i * SIZE + SIZE).every(cell => cell !== null)) lines++;
      if (grid.filter((_, index) => index % SIZE === i).every(cell => cell !== null)) lines++;
    }
    if (lines && firstLine === null) firstLine = step + 1;
    peak = Math.max(peak, lines);
    grid = clearLines(grid);
    if (firstClear === null && grid.every(cell => cell === null)) firstClear = step + 1;
  }
  return remaining.length ? null : { board: grid, peak, firstClear, firstLine, occupied: grid.filter(cell => cell !== null).length };
}
