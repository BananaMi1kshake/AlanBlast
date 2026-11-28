import assert from "node:assert/strict";
import { SHAPES, SIZE } from "../js/pieces.js";
import { generateOpening, referenceOpening } from "../tools/classic-openings.js";
import { occupied, randomFrom, summary } from "../tools/player-strategies.js";
import { clearLines, referenceSolves } from "../tests/reference-solver.js";

export function replayOpening(board, trays) {
  let cells = board;
  let firstAllClear;
  let firstMoveLines = 0;
  let openingMaxLines = 0;
  let move = 0;
  for (const { hand, sequence } of trays) {
    const rest = [...hand];
    for (const { id, x, y } of sequence) {
      const slot = rest.indexOf(id);
      assert.ok(slot >= 0);
      rest.splice(slot, 1);
      const after = cells.slice();
      for (const [dx, dy] of SHAPES[id].cells) {
        assert.ok(x + dx >= 0 && x + dx < SIZE && y + dy >= 0 && y + dy < SIZE);
        const index = (y + dy) * SIZE + x + dx;
        assert.equal(after[index], null);
        after[index] = id;
      }
      let lines = 0;
      for (let i = 0; i < SIZE; i++) {
        lines += Number(after.slice(i * SIZE, (i + 1) * SIZE).every(cell => cell !== null));
        lines += Number(Array.from({ length: SIZE }, (_, y) => after[y * SIZE + i]).every(cell => cell !== null));
      }
      cells = clearLines(after);
      move++;
      if (move === 1) firstMoveLines = lines;
      if (move <= 3) openingMaxLines = Math.max(openingMaxLines, lines);
      if (occupied(cells) === 0) firstAllClear ??= move;
    }
    assert.deepEqual(rest, []);
  }
  return { firstMoveLines, openingMaxLines, firstAllClear };
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const random = randomFrom(0x83d009);
  const counts = {};
  const patterns = new Set();
  const timing = [];
  const shapeCounts = Array(SHAPES.length).fill(0);
  const opportunities = { immediateLine: 0, openingMultiLine: 0, firstHandAllClear: 0, secondHandAllClear: 0 };
  let fallback = 0;
  for (let i = 0; i < 10000; i++) {
    const start = performance.now();
    const opening = generateOpening({ random });
    timing.push(performance.now() - start);
    const n = occupied(opening.board);
    const range = { empty: [0, 0], light: [8, 16], medium: [17, 26], dense: [27, 36] }[opening.band];
    assert.ok(n >= range[0] && n <= range[1]);
    assert.equal(opening.score, 0);
    assert.equal(opening.combo, 0);
    assert.equal(opening.comboWindow, 0);
    assert.deepEqual(clearLines(opening.board), opening.board);
    assert.ok(referenceSolves(opening.board, opening.hand));
    fallback += Number(opening.fallback);
    counts[opening.band] = (counts[opening.band] ?? 0) + 1;
    patterns.add(opening.board.map(cell => Number(cell !== null)).join(""));
    for (const id of opening.hand) shapeCounts[id]++;
    if (!n) continue;
    assert.deepEqual(opening.witness[0].hand, opening.hand);
    const recorded = replayOpening(opening.board, opening.witness);
    assert.ok(recorded.openingMaxLines > 0);
    assert.ok(recorded.firstAllClear <= 6);
    opportunities.immediateLine += Number(recorded.firstMoveLines > 0);
    opportunities.openingMultiLine += Number(recorded.openingMaxLines > 1);
    opportunities.firstHandAllClear += Number(recorded.firstAllClear <= 3);
    opportunities.secondHandAllClear += Number(recorded.firstAllClear > 3);
  }
  const fixture = referenceOpening();
  console.log(JSON.stringify({ cases: 10000, counts, patterns: patterns.size, fallback, opportunities,
    shapeCounts, generationMs: summary(timing), fixture: {
      occupied: occupied(fixture.board), hand: fixture.hand,
      completion: referenceSolves(fixture.board, fixture.hand),
      line: referenceSolves(fixture.board, fixture.hand, { goal: "line" }),
      allClear: referenceSolves(fixture.board, fixture.hand, { goal: "allClear" }),
    } }, null, 2));
}
