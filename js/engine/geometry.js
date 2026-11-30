import { SIZE } from "../pieces.js";

export function inBounds(width, height, x, y) {
  return Number.isInteger(x) && Number.isInteger(y)
    && x >= 0 && y >= 0 && x + width <= SIZE && y + height <= SIZE;
}

export function footprint(shape, x, y) {
  return shape.cells.map(([dx, dy]) => [x + dx, y + dy]);
}

export function placementIndices(shape, x, y) {
  return footprint(shape, x, y).map(([column, row]) => row * SIZE + column);
}
