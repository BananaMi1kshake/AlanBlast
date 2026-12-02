import assert from "node:assert/strict";
import test from "node:test";
import { SHAPES, canPlace } from "../js/game.js";
import { createPlacementAssistance, nearBoard } from "../js/placement-assistance.js";
import { graphicsScale, loadGraphics } from "../js/graphics.js";
import { atlasUrl, TILE_COLORS, TILE_PALETTES, TILE_STRIDE } from "../js/canvas-tiles.js";
import { MATERIALS } from "../js/themes.js";
import { readFile } from "node:fs/promises";

test("assistance keeps shape orientation, radius, visibility and row-major tie breaking for all 38 shapes", () => {
  const board = Array.from({ length: 64 }, (_, i) => (i * 17 + 3) % 19 < 5 ? 0 : null);
  for (const shape of SHAPES) {
    const assistance = createPlacementAssistance(2, 0);
    assistance.prepare(board, shape);
    for (let y = -2; y <= 8; y++) {
      for (let x = -2; x <= 8; x++) {
        assistance.nearest(x, y, false);
        const expected = Array.from({ length: 64 }, (_, i) => i)
          .filter(i => canPlace(board, shape, i % 8, Math.floor(i / 8)))
          .map(i => [i, (x - i % 8) ** 2 + (y - Math.floor(i / 8)) ** 2])
          .filter(([, d]) => d <= 4).sort((a, b) => a[1] - b[1])[0]?.[0] ?? -1;
        assert.equal(assistance.nearest(x, y, true), expected, `${shape.name} at ${x},${y}`);
        assert.equal(assistance.nearest(x, y, false), -1);
      }
    }
  }
  assert.equal(nearBoard(SHAPES[0], 3, 8), false);
  assert.equal(nearBoard(SHAPES[0], -1, 1), true);
  assert.equal(nearBoard(SHAPES[0], 3, -3), false);
});

test("assistance hysteresis retains a nearby anchor and invalidates it with the changed board", () => {
  const piece = SHAPES[0];
  const hint = createPlacementAssistance();
  const board = Array(64).fill(0);
  board[9] = board[11] = null;
  hint.prepare(board, piece);
  assert.equal(hint.nearest(3, 1, true), 11);
  assert.equal(hint.nearest(2, 1, true), 11);
  hint.prepare(board.map((value, i) => i === 11 ? 0 : value), piece);
  assert.equal(hint.nearest(2, 1, true), 9);
  assert.equal(hint.nearest(3.1, 1, true), -1);
});

test("display settings keep default assistance and graphics separate from existing saves", () => {
  assert.deepEqual(loadGraphics({ getItem: () => null }), { graphics: "auto", assistance: true });
  assert.deepEqual(loadGraphics({ getItem: () => '{"graphics":"dom","assistance":false}' }), { graphics: "dom", assistance: false });
  assert.deepEqual(["light", "auto", "high", "native"].map(mode => graphicsScale(mode, 3)), [1, 1.5, 2, 3]);
  assert.equal(graphicsScale("auto", 1), 1);
  assert.equal(graphicsScale("auto", 3, true), 1);
});

test("each approved material has a same-origin WebP atlas with all palette and shape colors", async () => {
  for (const name of Object.keys(MATERIALS)) {
    const asset = await readFile(atlasUrl(name));
    assert.equal(asset.toString("ascii", 0, 4), "RIFF");
    assert.equal(asset.toString("ascii", 8, 12), "WEBP");
    assert.equal(asset.toString("ascii", 12, 16), "VP8X");
    assert.equal(asset.readUIntLE(24, 3) + 1, TILE_COLORS.length * TILE_STRIDE);
    assert.equal(asset.readUIntLE(27, 3) + 1, TILE_PALETTES.length * TILE_STRIDE);
  }
  assert.equal(atlasUrl("../../invalid"), null);
});
