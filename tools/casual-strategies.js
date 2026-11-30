import { SHAPES, SIZE, placePiece } from "../js/game.js";
import { boardMask, lineUnion, occupancy } from "../js/engine/masks.js";
import { anchors } from "../js/dealers/analysis.js";
import { straightforwardTrayClear } from "../js/dealers/clear-cover.js";
import { legalPlacements } from "./analysis-core.js";

export function chooseCasually(game, strategy, random) {
  if (strategy === "straightforward") {
    const move = straightforwardTrayClear(game.board, game.hand);
    if (move) return placePiece(game, game.hand.indexOf(move.id), move.x, move.y);
  }
  const mask = boardMask(game.board);
  let best = -1;
  let choices = [];
  for (const move of legalPlacements(game)) {
    const { id, x, y } = move;
    const width = SIZE - SHAPES[id].width + 1;
    const cellsCleared = occupancy(lineUnion(mask | anchors[id][y * width + x].mask));
    // No lookahead. Prefer clears and loosely pack from the bottom and sides.
    const rank = cellsCleared * 32 + y + Math.abs(2 * x - 7);
    if (rank > best) { best = rank; choices = []; }
    if (rank === best) choices.push(move);
  }
  if (!choices.length) return null;
  const { slot, x, y } = choices[Math.floor(random() * choices.length)];
  return placePiece(game, slot, x, y);
}
