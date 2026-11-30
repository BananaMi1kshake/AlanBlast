import { BOARD_SIZE } from "./shapes/catalog.js";
import { LEGACY_PACK } from "./shapes/packs.js";

export { BOARD_SIZE as SIZE };
export const HAND_SIZE = 3;
export const SHAPES = LEGACY_PACK.shapes;

export function drawCandidate(remainder, random = Math.random, below = max => Math.floor(random() * max)) {
  const bag = [...remainder];
  if (bag.length < HAND_SIZE) {
    const nextBag = SHAPES.map((_, index) => index);
    for (let i = nextBag.length - 1; i > 0; i--) {
      const j = below(i + 1);
      [nextBag[i], nextBag[j]] = [nextBag[j], nextBag[i]];
    }
    bag.push(...nextBag);
  }
  const hand = bag.splice(0, HAND_SIZE);
  return { hand, bag };
}
