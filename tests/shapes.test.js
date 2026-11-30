import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canPlace } from "../js/game.js";
import { generateHandV2 } from "../js/generator.js";
import { SHAPES, SIZE, drawCandidate } from "../js/pieces.js";
import { createPreviewState, PREVIEW } from "../js/preview-state.js";
import { memoryStorage } from "../js/sandbox.js";
import { createShapePack, distinctTransforms, geometryFromRows, normalizeCells } from "../js/shapes/catalog.js";
import { EXPERIMENTAL_PACK } from "../js/shapes/experimental.js";
import { LEGACY_PACK } from "../js/shapes/packs.js";
import { createShapeProfile } from "../js/shapes/weights.js";
import { CLASSIC_KEY, loadProgress } from "../js/storage.js";
import { canvasFootprint } from "../tools/canvas-renderer.js";
import { randomFrom } from "../tools/player-strategies.js";
import { benchmarkShapes } from "../tools/shape-benchmark.js";
import { referenceSolves } from "./reference-solver.js";

const golden = JSON.parse(readFileSync(new URL("./fixtures/legacy-shapes-v1.json", import.meta.url)));
const maskOf = cells => cells.reduce((mask, [x, y]) => mask + (1n << BigInt(y * 8 + x)), 0n);

test("the classic catalogue preserves the baseline manifest, IDs and exact local masks", () => {
  assert.equal(SHAPES, LEGACY_PACK.shapes);
  assert.equal(LEGACY_PACK.version, golden.version);
  assert.equal(LEGACY_PACK.fingerprint, golden.fingerprint);
  const shapes = LEGACY_PACK.manifest.map(([id, , ...data]) => [id, ...data]);
  assert.deepEqual(shapes, golden.shapes);
  assert.equal(createHash("sha256").update(JSON.stringify(shapes)).digest("hex"), golden.sha256);
  for (const { id, orientation } of LEGACY_PACK.entries) {
    assert.equal(orientation.mask, maskOf(golden.shapes[id][5]));
  }
});

test("seeded production shuffle-bag hands and V2 decisions are unchanged", () => {
  const random = randomFrom(golden.seed);
  let bag = [];
  for (const hand of golden.draws) {
    const next = drawCandidate(bag, random);
    assert.deepEqual(next.hand, hand);
    bag = next.bag;
  }
  for (const [index, expected] of golden.deals.entries()) {
    const boards = randomFrom(index + 17);
    const board = Array.from({ length: 64 }, () => boards() < (index % 4) * .22 ? "mint" : null);
    const proposals = [];
    const result = generateHandV2(board, [], {
      random: randomFrom(golden.seed + index),
      onProposal(hand) {
        assert.ok(hand.every(id => id < 38));
        proposals.push(hand.length);
        hand.fill(-1);
      },
    });
    assert.deepEqual(result, expected);
    assert.ok(proposals.length > 0 && proposals.every(length => length === 3));
  }
});

test("all D4 orbits match independently transformed masks and have exactly one entry per orientation", () => {
  for (const pack of [LEGACY_PACK, EXPERIMENTAL_PACK]) {
    const allMasks = pack.entries.map(entry => entry.orientation.mask);
    assert.equal(new Set(allMasks).size, allMasks.length);
    for (const { key, ids, transforms } of pack.families) {
      const cells = pack.shapes[ids[0]].cells;
      const independent = new Set();
      for (const swapAxes of [false, true]) {
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const points = cells.map(([x, y]) => swapAxes ? [sx * y, sy * x] : [sx * x, sy * y]);
            const x0 = Math.min(...points.map(point => point[0]));
            const y0 = Math.min(...points.map(point => point[1]));
            independent.add(maskOf(points.map(([x, y]) => [x - x0, y - y0])));
          }
        }
      }
      assert.equal(transforms.length, independent.size, key);
      assert.deepEqual(new Set(transforms.map(({ mask }) => mask)), independent, key);
      assert.deepEqual(new Set(ids.map(id => allMasks[id])), independent, key);
      assert.ok(ids.every(id => pack.entries[id].family === key));
    }
  }

  const experimental = EXPERIMENTAL_PACK.entries.slice(38);
  assert.deepEqual(EXPERIMENTAL_PACK.entries.slice(0, 38), LEGACY_PACK.entries);
  assert.deepEqual(experimental.map(({ id }) => id), Array.from({ length: 16 }, (_, i) => i + 38));
  assert.deepEqual(experimental.map(({ orientation }) => orientation.mask.toString(16)), [
    "705", "30103", "507", "30203", "10303", "607", "30302", "703",
    "20303", "706", "30301", "307", "20207", "40704", "70202", "10701",
  ]);
  assert.ok(experimental.every(({ shape }) => shape.cells.length === 5));
});

test("shape packs and their nested geometry and manifests are frozen", () => {
  function assertFrozen(value) {
    if (value === null || typeof value !== "object") return;
    assert.ok(Object.isFrozen(value));
    Object.values(value).forEach(assertFrozen);
  }
  assertFrozen(LEGACY_PACK);
  assertFrozen(EXPERIMENTAL_PACK);
  assert.throws(() => { SHAPES[0].cells[0][0] = 7; }, TypeError);
});

test("geometry rejects malformed and disconnected pieces and permits an enclosed hole", () => {
  for (const input of [null, [], Array(1), [[0]], [[0, 0, 0]], [[0, .1]], [[Infinity, 0]],
    [[Number.MAX_SAFE_INTEGER + 1, 0]], [[0, 0], [0, 0]], [[0, 0], [1, 1]], [[0, 0], [8, 0]]]) {
    assert.throws(() => normalizeCells(input));
  }
  for (const rows of [[], [""], ["...."], ["##", "#"], ["##", "#\n"], [".#", ".#"], ["#X"], ["#", "."], ["#.", ".#"]]) {
    assert.throws(() => geometryFromRows(rows));
  }
  assert.deepEqual(normalizeCells([[9, -7], [9, -8], [8, -8]]).cells, [[0, 0], [1, 0], [1, 1]]);
  const ring = geometryFromRows(["###", "#.#", "###"]);
  assert.equal(ring.cells.length, 8);
  assert.equal(ring.mask, 0x70507n);
  assert.equal(distinctTransforms(ring.cells).length, 1);
});

test("pack validation rejects duplicates, mixed and incomplete families, and reused extension versions", () => {
  const cell = ["dot", "Dot", "mint", [[0, 0]]];
  const horizontal = ["bar", "Bar", "sky", [[0, 0], [1, 0]]];
  const vertical = ["bar", "Bar", "sky", [[0, 0], [0, 1]]];
  assert.throws(() => createShapePack("test-v1", [cell, [...cell.slice(0, 3), [[3, 4]]]]), /duplicate/i);
  assert.throws(() => createShapePack("test-v1", [horizontal, ["other", ...vertical.slice(1)]]), /another family/);
  assert.throws(() => createShapePack("test-v1", [horizontal, ["bar", ...cell.slice(1)]]), /declared family/);
  assert.throws(() => createShapePack("test-v1", [horizontal]), /missing shape orientations/i);
  assert.throws(() => createShapePack(LEGACY_PACK.version, [], LEGACY_PACK), /new pack version/);
  assert.equal(createShapePack("test-v1", [horizontal, vertical]).entries.length, 2);
});

test("family weights are independent of orientation counts and intra-family weighting", () => {
  const pack = EXPERIMENTAL_PACK;
  const defaults = createShapeProfile(pack);
  assert.equal(defaults.familyShares.single, 1 / 17);
  assert.equal(defaults.familyShares["pentomino-p"], 1 / 17);
  assert.equal(defaults.shares[42], 1 / (17 * 8));
  const options = { familyWeights: { "pentomino-p": 3 }, orientationWeights: { 42: 8, 43: 0 } };
  const profile = createShapeProfile(pack, options);
  assert.equal(profile.familyShares["pentomino-p"], 3 / 19);
  assert.equal(profile.shares[42], (3 / 19) * (8 / 14));
  assert.equal(profile.shares[43], 0);
  assert.equal(profile.shares[44], (3 / 19) / 14);

  const sequence = () => {
    const rng = randomFrom(915);
    return Array.from({ length: 6000 }, () => profile.draw(rng));
  };
  const first = sequence();
  assert.deepEqual(first, sequence());
  assert.ok(first.every(id => id !== 43));
  const pShare = first.filter(id => id >= 42 && id <= 49).length / first.length;
  assert.ok(Math.abs(pShare - 3 / 19) < .02);
  const reduced = createShapeProfile(pack, { familyWeights: { single: 0 }, orientationWeights: { 0: 0 } });
  assert.equal(reduced.shares[0], 0);
  assert.notEqual(reduced.draw(() => 0), 0);
});

test("invalid and unusable weight profiles fail before sampling", () => {
  const check = options => assert.throws(() => createShapeProfile(EXPERIMENTAL_PACK, options));
  for (const value of [-1, 0.5, "2", Infinity, NaN, null, undefined, 1001]) {
    check({ familyWeights: { single: value } });
    check({ orientationWeights: { 42: value } });
  }
  check({ familyWeights: null });
  check({ familyWeights: new Map() });
  check({ orientationWeights: [] });
  check({ orientationWeights: { 54: 1 } });
  check({ familyWeights: { unknown: 1 } });
  check({ familyWeights: Object.fromEntries(EXPERIMENTAL_PACK.families.map(family => [family.key, 0])) });
  check({ orientationWeights: { 0: 0 } });
});

test("experimental orientations agree at every corner in placement, DOM preview flags and Canvas geometry", () => {
  const preview = createPreviewState();
  const flags = new Uint8Array(SIZE ** 2);
  for (const { shape } of EXPERIMENTAL_PACK.entries.slice(38)) {
    for (const x of [0, SIZE - shape.width]) {
      for (const y of [0, SIZE - shape.height]) {
        const canvasIndices = canvasFootprint(shape, 10 + x * 7, 11 + y * 7, 7)
          .map(([px, py]) => (px - 10) / 7 + ((py - 11) / 7) * SIZE);
        const board = Array(SIZE ** 2).fill(0);
        canvasIndices.forEach(index => { board[index] = null; });
        assert.ok(canPlace(board, shape, x, y));
        assert.ok(preview(board, shape, x, y, flags));
        assert.deepEqual([...flags.keys()].filter(i => flags[i] & PREVIEW.valid), canvasIndices);
        const blocked = board.slice();
        blocked[canvasIndices[0]] = 0;
        assert.equal(preview(blocked, shape, x, y, flags), false);
        assert.deepEqual([...flags.keys()].filter(i => flags[i] & PREVIEW.invalid), canvasIndices);
        assert.equal(canPlace(board, shape, x === 0 ? -1 : x + 1, y), false);
        assert.equal(canPlace(board, shape, x, y === 0 ? -1 : y + 1), false);
      }
    }
  }
});

test("worker benchmark returns reproducible proposal and acceptance frequencies for both packs", () => {
  for (const [pack, { shapes }] of [["classic", LEGACY_PACK], ["lab", EXPERIMENTAL_PACK]]) {
    const options = { pack, seed: 9179, samples: 180 };
    const results = benchmarkShapes(options, (board, hand) => {
      assert.equal(hand.length, 3);
      assert.ok(referenceSolves(board, hand, { shapes }), `impossible hand on ${pack}: ${hand}`);
    });
    assert.deepEqual(results, benchmarkShapes(options));
    assert.equal(results.acceptedHands + results.skipped, options.samples);
    assert.equal(results.proposals.reduce((a, b) => a + b), 3 * results.proposedHands);
    assert.equal(results.accepted.reduce((a, b) => a + b), 3 * results.acceptedHands);
    assert.ok(results.proposedHands > results.acceptedHands);
    if (pack === "lab") assert.ok(results.accepted.slice(38).every(count => count > 0));
  }

  const familyWeights = Object.fromEntries(EXPERIMENTAL_PACK.families.map(({ key }) => [key, key === "pentomino-u" ? 1 : 0]));
  const skewed = benchmarkShapes({ pack: "lab", seed: 9179, samples: 80, weights: {
    familyWeights, orientationWeights: { 39: 0, 40: 0, 41: 0 },
  } });
  assert.equal(skewed.proposals[38], 3 * skewed.proposedHands);
  assert.equal(skewed.accepted[38], 3 * skewed.acceptedHands);
  assert.ok(skewed.acceptedHands > 0);
});

test("existing saves keep all classic IDs and cannot accept lab IDs", () => {
  const storage = memoryStorage();
  const game = {
    board: Array.from({ length: 64 }, (_, i) => i < 38 ? i : null),
    hand: [37, null, 0], bag: Array.from({ length: 37 }, (_, i) => 37 - i), score: 45,
  };
  const load = saved => {
    storage.setItem(CLASSIC_KEY, JSON.stringify({ game: saved, highScore: 999 }));
    return loadProgress(storage);
  };
  assert.deepEqual(load(game), {
    game: { ...game, combo: 0, comboWindow: 0, exhausted: false, theme: "mint", material: "classic" },
    highScore: 999,
  });
  for (const changed of [{ hand: [0, 38, null] }, { bag: [53] }, { board: [38, ...game.board.slice(1)] }]) {
    assert.deepEqual(load({ ...game, ...changed }), { game: null, highScore: 999 });
  }
});
