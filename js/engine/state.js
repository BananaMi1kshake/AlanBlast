import { inBounds, placementIndices } from "./geometry.js";
import { HAND_SIZE, SHAPES, SIZE } from "../pieces.js";

export function createState() {
  return {
    board: Array(SIZE * SIZE).fill(null), score: 0, combo: 0, comboWindow: 0,
    hand: Array(HAND_SIZE).fill(null), bag: [], exhausted: false,
  };
}

export function needsHand(game) {
  return !game.exhausted && game.hand.every(id => id === null);
}

export function canPlace(board, shape, x, y) {
  return inBounds(shape.width, shape.height, x, y)
    && placementIndices(shape, x, y).every(index => board[index] === null);
}

export function isGameOver(game, shapes = SHAPES) {
  if (needsHand(game)) return false;
  const { board, hand } = game;
  return !hand.some(id => {
    if (id === null) return false;
    const shape = shapes[id];
    for (let y = 0; y <= SIZE - shape.height; y++) {
      for (let x = 0; x <= SIZE - shape.width; x++) {
        if (canPlace(board, shape, x, y)) return true;
      }
    }
    return false;
  });
}

export function completedLines(board) {
  const rows = [];
  const columns = [];
  for (let line = 0; line < SIZE; line++) {
    const horizontal = board.slice(line * SIZE, (line + 1) * SIZE);
    if (horizontal.every(cell => cell !== null)) rows.push(line);
    if (board.every((cell, index) => index % SIZE !== line || cell !== null)) columns.push(line);
  }
  return { rows, columns };
}
