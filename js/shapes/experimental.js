import { createShapePack, distinctTransforms, geometryFromRows } from "./catalog.js";
import { LEGACY_PACK } from "./packs.js";

const prototypes = [
  ["pentomino-u", "U pentomino", "sun", ["#.#", "###"]],
  ["pentomino-p", "P pentomino", "mint", ["##", "##", "#."]],
  ["pentomino-t", "T pentomino", "lilac", ["###", ".#.", ".#."]],
];

const orientations = prototypes.flatMap(([key, name, color, rows]) =>
  distinctTransforms(geometryFromRows(rows).cells).map(geometry => [key, name, color, geometry.cells]));

export const EXPERIMENTAL_PACK = createShapePack("lab-pentomino-v1", orientations, LEGACY_PACK);
