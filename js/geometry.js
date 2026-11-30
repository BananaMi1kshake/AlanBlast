import { SIZE } from "./pieces.js";

export { inBounds, footprint, placementIndices } from "./engine/geometry.js";

export function boardGeometry(rect, gapX, gapY) {
  const unitX = (rect.width - (SIZE - 1) * gapX) / SIZE;
  const unitY = (rect.height - (SIZE - 1) * gapY) / SIZE;
  return { left: rect.left, top: rect.top, unitX, unitY, gapX, gapY,
    stepX: unitX + gapX, stepY: unitY + gapY, bottom: rect.top + rect.height };
}

export function readBoardGeometry(board) {
  // The board and row establish the layout grid. Cell transforms are decoration.
  const rect = board.getBoundingClientRect();
  const style = getComputedStyle(board);
  const row = getComputedStyle(board.firstElementChild);
  const gapX = parseFloat(row.columnGap) * rect.width / parseFloat(style.width);
  const gapY = parseFloat(style.rowGap) * rect.height / parseFloat(style.height);
  return boardGeometry(rect, gapX, gapY);
}

export function pieceSize(grid, shape) {
  return {
    width: shape.width * grid.stepX - grid.gapX,
    height: shape.height * grid.stepY - grid.gapY,
  };
}
