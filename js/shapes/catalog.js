export const BOARD_SIZE = 8;

export function normalizeCells(cells) {
  if (!Array.isArray(cells) || cells.length === 0 || cells.length > BOARD_SIZE ** 2 ||
      [...cells].some(cell => !Array.isArray(cell) || cell.length !== 2 ||
        !Number.isSafeInteger(cell[0]) || !Number.isSafeInteger(cell[1]))) {
    throw new TypeError("A shape needs integer [x, y] cells");
  }

  const left = Math.min(...cells.map(([x]) => x));
  const top = Math.min(...cells.map(([, y]) => y));
  const normalized = cells.map(([x, y]) => [x - left, y - top])
    .sort(([x, y], [otherX, otherY]) => y - otherY || x - otherX);
  const width = 1 + Math.max(...normalized.map(([x]) => x));
  const height = 1 + Math.max(...normalized.map(([, y]) => y));
  if (width > BOARD_SIZE || height > BOARD_SIZE) throw new RangeError("Shape exceeds the board");

  const remaining = new Set(normalized.map(cell => cell.join(",")));
  if (remaining.size !== normalized.length) throw new RangeError("Shape repeats a cell");
  const queue = [normalized[0]];
  remaining.delete(queue[0].join(","));
  for (const [x, y] of queue) {
    for (const neighbor of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (remaining.delete(neighbor.join(","))) queue.push(neighbor);
    }
  }
  if (remaining.size) throw new RangeError("Shape cells must be connected along their edges");

  const mask = normalized.reduce((value, [x, y]) => value | (1n << BigInt(y * BOARD_SIZE + x)), 0n);
  return Object.freeze({ width, height, mask, cells: Object.freeze(normalized.map(Object.freeze)) });
}

export function geometryFromRows(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > BOARD_SIZE ||
      [...rows].some(row => typeof row !== "string" || row.length < 1 || row.length > BOARD_SIZE ||
        /[^.#]/.test(row) || row.length !== rows[0].length)) {
    throw new TypeError("Shape rows must form a rectangle of dots and hashes");
  }
  const geometry = normalizeCells(rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) => cell === "#" ? [[x, y]] : [])));
  if (geometry.width !== rows[0].length || geometry.height !== rows.length) {
    throw new RangeError("Shape rows cannot have empty outer edges");
  }
  return geometry;
}

// Rotate clockwise in board coordinates. Reflections mirror left/right before rotation.
export function distinctTransforms(cells) {
  const base = normalizeCells(cells);
  const transforms = new Map();
  for (const reflected of [false, true]) {
    let points = reflected ? base.cells.map(([x, y]) => [-x, y]) : base.cells;
    for (let rotation = 0; rotation < 360; rotation += 90) {
      const geometry = normalizeCells(points);
      if (!transforms.has(geometry.mask)) {
        transforms.set(geometry.mask, Object.freeze({ ...geometry, rotation, reflected }));
      }
      points = points.map(([x, y]) => [-y, x]);
    }
  }
  return Object.freeze([...transforms.values()]);
}

export function createShapePack(version, definitions, base) {
  if (typeof version !== "string" || !version || base?.version === version) throw new TypeError("Use a new pack version");
  const families = new Map();
  const masks = new Set();
  const entries = [...(base?.entries ?? [])];
  const orbits = new Map();
  for (const family of base?.families ?? []) {
    families.set(family.key, { ...family, ids: [...family.ids] });
    for (const transform of family.transforms) orbits.set(transform.mask, family.key);
  }
  for (const entry of entries) masks.add(entry.orientation.mask);

  for (const [key, name, color, points] of definitions) {
    if (![key, name, color].every(value => typeof value === "string" && value.trim())) {
      throw new TypeError("A shape needs a family, name and color");
    }
    const geometry = normalizeCells(points);
    if (masks.has(geometry.mask)) throw new RangeError("Duplicate shape orientation");
    if (orbits.has(geometry.mask) && orbits.get(geometry.mask) !== key) {
      throw new RangeError("An orientation belongs to another family");
    }
    if (!families.has(key)) {
      const transforms = distinctTransforms(geometry.cells);
      families.set(key, { key, transforms, ids: [] });
      for (const transform of transforms) orbits.set(transform.mask, key);
    }
    const family = families.get(key);
    const orientation = family.transforms.find(transform => transform.mask === geometry.mask);
    if (!orientation) throw new RangeError("Shape does not belong to its declared family");

    const id = entries.length;
    const { width, height, cells } = orientation;
    const shape = Object.freeze({ name, color, width, height, cells });
    entries.push(Object.freeze({ id, family: key, shape, orientation }));
    family.ids.push(id);
    masks.add(geometry.mask);
  }

  for (const { key, ids, transforms } of families.values()) {
    if (ids.length !== transforms.length) throw new RangeError(`Missing shape orientations in ${key}`);
  }

  const manifest = Object.freeze(entries.map(({ id, family, shape }) =>
    Object.freeze([id, family, shape.name, shape.color, shape.width, shape.height, shape.cells])));
  // Fixed-width regression identifier over the UTF-8 JSON manifest, in entry order.
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(JSON.stringify(manifest))) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  const fingerprint = `fnv1a32:${(hash >>> 0).toString(16).padStart(8, "0")}`;
  return Object.freeze({
    version, fingerprint, manifest,
    entries: Object.freeze(entries),
    shapes: Object.freeze(entries.map(entry => entry.shape)),
    families: Object.freeze([...families.values()].map(family => Object.freeze({
      ...family, ids: Object.freeze(family.ids),
    }))),
  });
}
