import { placementIndices } from "./geometry.js";
import { scorePlacement } from "./scoring.js";
import { canPlace, completedLines } from "./state.js";
import { HAND_SIZE, SHAPES, SIZE } from "../pieces.js";

export function place(game, slot, x, y, { shapes = SHAPES, scoring } = {}) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= HAND_SIZE) return null;
  const id = game.hand[slot];
  const shape = shapes[id];
  if (!shape || !canPlace(game.board, shape, x, y)) return null;

  const board = [...game.board];
  const hand = [...game.hand];
  for (const index of placementIndices(shape, x, y)) board[index] = id;

  const { rows, columns } = completedLines(board);
  const cleared = [];
  for (let i = 0; i < board.length; i++) {
    if (rows.includes(Math.floor(i / SIZE)) || columns.includes(i % SIZE)) {
      board[i] = null;
      cleared.push(i);
    }
  }

  hand[slot] = null;
  const fullBoardClear = board.every(cell => cell === null);
  const { points, combo, comboWindow, bonus } = scorePlacement(
    shape.cells.length, rows.length + columns.length, game, fullBoardClear, scoring,
  );
  return {
    game: { ...game, board, hand, score: game.score + points, combo, comboWindow },
    points, rows, columns, cleared, fullBoardClear, bonus,
  };
}

export function applyDeal(game, result) {
  if (result.kind === "provenTerminal") return { ...game, exhausted: true };
  if (result.kind === "dealt" && result.nextIndex === game.deal.index + 1) {
    return { ...game, hand: result.hand.slice(), bag: result.bagAfter.slice(),
      deal: { ...game.deal, index: result.nextIndex } };
  }
  return game;
}
