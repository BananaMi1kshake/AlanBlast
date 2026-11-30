import { placementIndices } from "./geometry.js";
import { SIZE } from "../pieces.js";

export const bits = Array.from({ length: SIZE ** 2 }, (_, index) => 1n << BigInt(index));
export const lineMasks = [];
for (let i = 0; i < SIZE; i++) {
  let row = 0n;
  let column = 0n;
  for (let j = 0; j < SIZE; j++) {
    row |= bits[i * SIZE + j];
    column |= bits[j * SIZE + i];
  }
  lineMasks.push(row, column);
}

export function buildPlacementMasks(shapes) {
  return shapes.map(shape => {
    const masks = [];
    for (let y = 0; y <= SIZE - shape.height; y++) {
      for (let x = 0; x <= SIZE - shape.width; x++) {
        masks.push(placementIndices(shape, x, y).reduce((mask, index) => mask | bits[index], 0n));
      }
    }
    return masks;
  });
}

export function boardMask(board) {
  return board.reduce((mask, cell, index) => cell === null ? mask : mask | bits[index], 0n);
}

export function lineUnion(occupied) {
  let cleared = 0n;
  for (const line of lineMasks) {
    if ((occupied & line) === line) cleared |= line;
  }
  return cleared;
}

export function afterPlacement(board, placement) {
  const occupied = board | placement;
  return occupied & ~lineUnion(occupied);
}

function count32(value) {
  value -= (value >>> 1) & 0x55555555;
  value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
  return Math.imul((value + (value >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export function occupancy(mask) {
  return count32(Number(mask & 0xffffffffn)) + count32(Number(mask >> 32n));
}
