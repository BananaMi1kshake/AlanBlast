export const MAX_SHAPE_WEIGHT = 1000;

function readWeights(label, keys, overrides) {
  const weights = Object.fromEntries(keys.map(key => [key, 1]));
  if (overrides === null || typeof overrides !== "object" ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(overrides))) {
    throw new TypeError(`${label} weights must be an object`);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(weights, key)) throw new RangeError(`Unknown ${label} ${key}`);
    if (!Number.isInteger(value) || value < 0 || value > MAX_SHAPE_WEIGHT) {
      throw new RangeError(`${label} ${key} needs an integer weight from 0 to ${MAX_SHAPE_WEIGHT}`);
    }
    weights[key] = value;
  }
  return weights;
}

function choose(tickets, total, random) {
  const draw = random();
  if (!(draw >= 0 && draw < 1)) throw new RangeError("The random draw must be in [0, 1)");
  let index = draw * total;
  for (const ticket of tickets) {
    index -= ticket.weight;
    if (index < 0) return ticket;
  }
  return tickets.findLast(ticket => ticket.weight > 0);
}

export function createShapeProfile(pack, { familyWeights = {}, orientationWeights = {} } = {}) {
  const families = readWeights("Family", pack.families.map(family => family.key), familyWeights);
  const orientations = readWeights("Orientation", pack.entries.map(entry => entry.id), orientationWeights);
  const groups = pack.families.map(({ key, ids }) => {
    const tickets = ids.map(id => ({ id, weight: orientations[id] }));
    const total = tickets.reduce((sum, ticket) => sum + ticket.weight, 0);
    if (families[key] > 0 && total === 0) throw new RangeError(`Family ${key} needs a positive orientation weight`);
    return { key, weight: families[key], tickets, total };
  });
  const total = groups.reduce((sum, group) => sum + group.weight, 0);
  if (total === 0) throw new RangeError("At least one family needs a positive weight");

  const shares = [];
  const familyShares = {};
  for (const group of groups) {
    const familyShare = group.weight / total;
    familyShares[group.key] = familyShare;
    for (const { id, weight } of group.tickets) {
      shares[id] = familyShare === 0 ? 0 : familyShare * (weight / group.total);
    }
  }
  return Object.freeze({
    shares: Object.freeze(shares), familyShares: Object.freeze(familyShares),
    draw(random) {
      const group = choose(groups, total, random);
      return choose(group.tickets, group.total, random).id;
    },
  });
}
