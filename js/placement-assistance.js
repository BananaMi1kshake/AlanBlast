import { canPlace, SIZE } from "./game.js";

export const ASSIST_RADIUS = 2;
export const ASSIST_HYSTERESIS = .20;

export function createPlacementAssistance(radius = ASSIST_RADIUS, hysteresis = ASSIST_HYSTERESIS) {
  const anchors = new Uint8Array(SIZE * SIZE);
  let count = 0;
  let board, shape;
  let last = -1;

  function prepare(cells, piece) {
    if (board === cells && shape === piece) return;
    board = cells;
    shape = piece;
    count = 0;
    last = -1;
    if (!piece) return;
    for (let y = 0; y <= SIZE - piece.height; y++) {
      for (let x = 0; x <= SIZE - piece.width; x++) {
        if (canPlace(cells, piece, x, y)) anchors[count++] = y * SIZE + x;
      }
    }
  }

  function nearest(x, y, eligible) {
    if (!eligible) return last = -1;
    let best = -1;
    let bestSquared = radius ** 2;
    for (let i = 0; i < count; i++) {
      const id = anchors[i];
      const distance = (id % SIZE - x) ** 2 + (Math.floor(id / SIZE) - y) ** 2;
      if (distance > bestSquared || (distance === bestSquared && best !== -1)) continue;
      best = id;
      bestSquared = distance;
    }
    if (best !== -1 && last !== -1 && last !== best) {
      const prior = (last % SIZE - x) ** 2 + (Math.floor(last / SIZE) - y) ** 2;
      if (prior <= radius ** 2 && Math.sqrt(prior) - Math.sqrt(bestSquared) <= hysteresis) return last;
    }
    return last = best;
  }

  return { prepare, nearest };
}

export function nearBoard(shape, x, y) {
  return Boolean(shape && x >= -shape.width && x <= SIZE && y >= -shape.height && y < SIZE);
}
