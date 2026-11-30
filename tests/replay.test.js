import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createClassicSession } from "../js/classic.js";
import { exportBackup, prepareImport } from "../js/backup.js";
import { classicDeal } from "../js/engine/deal.js";
import { encodeState, replay } from "../js/engine/replay.js";
import { createGame } from "../js/game.js";
import { memoryStorage } from "../js/sandbox.js";
import { loadProgress, saveProgress } from "../js/storage.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/replay-v1.json", import.meta.url)));
const deal = { rules: fixture.rules, seed: fixture.seed, index: 0 };

test("a canonical replay reconstructs the full board, score and deal index from the seed and actions", () => {
  const result = replay(fixture);
  assert.equal(result.accepted, 12);
  assert.equal(result.score, fixture.score);
  assert.equal(result.game.deal.index, 5);
  assert.equal(createHash("sha256").update(encodeState(result.game)).digest("hex"), fixture.sha256);
  assert.throws(() => replay({ ...fixture, moves: [...fixture.moves, { slot: 0, x: 8, y: 0 }] }), /illegal/i);
});

test("dispatched, interrupted, committed and revealed deals survive the exact persistence boundaries", () => {
  const storage = memoryStorage();
  saveProgress({ ...createGame(), deal }, 200, storage);
  const before = createClassicSession(storage);
  const job = before.prepareDeal();
  before.persist();
  const expected = classicDeal(job);
  const interrupted = createClassicSession(storage);
  const retried = interrupted.prepareDeal();
  assert.deepEqual(retried, job);
  assert.deepEqual(classicDeal(retried), expected);
  assert.equal(interrupted.applyDeal({ kind: "unresolved", identity: expected.identity }), false);
  assert.equal(interrupted.applyDeal({ ...expected, identity: "wrong run" }), false);
  assert.equal(interrupted.applyDeal(expected), true);
  assert.equal(interrupted.applyDeal(expected), false);
  interrupted.persist();
  const committed = createClassicSession(storage);
  assert.deepEqual(committed.game, interrupted.game);
  assert.equal(committed.prepareDeal(), null);
  assert.equal(committed.game.deal.index, 1);
  assert.equal(committed.best, 200);
});

test("old saves pin a new stream only at a fresh deal and portable backups round-trip pending identity", () => {
  const storage = memoryStorage();
  saveProgress({ ...createGame(), hand: [0, null, null], bag: [3, 4, 5] }, 8, storage);
  const migrated = createClassicSession(storage);
  assert.equal(migrated.game.deal, undefined);
  assert.equal(migrated.prepareDeal(), null);
  assert.ok(migrated.play(0, 0, 0));
  const pending = migrated.prepareDeal();
  migrated.persist();
  const clone = memoryStorage();
  prepareImport(exportBackup([], [], storage), [], [], clone)();
  assert.deepEqual(createClassicSession(clone).prepareDeal(), pending);
  saveProgress({ ...migrated.game, deal: { ...deal, rules: "v4" } }, 8, storage);
  assert.equal(loadProgress(storage).game.deal, undefined);
  const polluted = JSON.parse(exportBackup([], [], clone));
  polluted.data.classic.game.deal.rules = "v4";
  assert.throws(() => prepareImport(JSON.stringify(polluted), [], [], storage), /Classic save/);
});
