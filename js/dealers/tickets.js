import { LEGACY_PACK } from "../shapes/packs.js";

export const TICKETS = Object.freeze({
  family: Object.freeze(Object.fromEntries(LEGACY_PACK.families.map(({ key }) => [key, key === "single" ? 1 : 4]))),
  orientation: Object.freeze(LEGACY_PACK.shapes.map(() => 1)),
});

export const PROPOSALS = 8;
export const MAX_BAG = PROPOSALS * 3 - 1 + Object.values(TICKETS.family).reduce((sum, n) => sum + n, 0);

export function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = random.below(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function proposalPool(bag, required, random) {
  const pool = bag.slice();
  const tags = LEGACY_PACK.families.flatMap(family => Array(TICKETS.family[family.key]).fill(family));
  const perFamily = new Map();
  while (pool.length < required) {
    shuffle(tags, random);
    for (const family of tags) {
      if (!perFamily.get(family.key)?.length) {
        perFamily.set(family.key, shuffle(family.ids.flatMap(id => Array(TICKETS.orientation[id]).fill(id)), random));
      }
      pool.push(perFamily.get(family.key).pop());
    }
  }
  return pool;
}

export function consume(pool, hand) {
  const bagAfter = pool.slice();
  const ticketPositions = [];
  const borrowedIds = [];
  for (const id of hand) {
    const index = bagAfter.indexOf(id);
    ticketPositions.push(index === -1 ? null : index);
    if (index === -1) borrowedIds.push(id);
    else bagAfter.splice(index, 1);
  }
  return { bagAfter, borrowedIds, ticketPositions };
}
