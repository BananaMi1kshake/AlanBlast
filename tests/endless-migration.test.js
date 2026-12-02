import assert from "node:assert/strict";
import test from "node:test";
import { exportBackup, prepareImport, resetProgress } from "../js/backup.js";
import { createClassicSession } from "../js/classic.js";
import { classicDeal } from "../js/engine/deal.js";
import { createGame } from "../js/game.js";
import { freshProfile, LEGACY_PROFILE_KEY, loadProfile, recordGameplay } from "../js/profile.js";
import { ENDLESS_MODES } from "../js/rules/endless.js";
import { memoryStorage } from "../js/sandbox.js";
import { CLASSIC_KEY, RANDOM_KEY, loadProgress, saveProgress } from "../js/storage.js";

function legacyProfile() {
  const { random, ...old } = freshProfile();
  return { ...old, version: 1, classic: { ...old.classic, started: 9, bestRun: 230, allClears: 1 },
    achievements: ["all-clear"], materials: ["classic", "yarn"] };
}

test("legacy trays, board, seed, deal index, combo and personal best belong only to Random", () => {
  const storage = memoryStorage();
  const oldGame = { ...createGame(), hand: [37, 0, null], bag: [3, 5, 21],
    combo: 4, comboWindow: 2, score: 150,
    deal: { rules: ENDLESS_MODES.random.rules, seed: "000000000000002a", index: 6 } };
  oldGame.board[0] = 25;
  saveProgress(oldGame, 230, storage, "random");
  const original = storage.getItem(RANDOM_KEY);
  storage.setItem(LEGACY_PROFILE_KEY, JSON.stringify(legacyProfile()));
  const classic = createClassicSession(storage, undefined, "classic");
  assert.equal(classic.best, 0);
  assert.equal(classic.game.combo, 0);
  assert.equal(classic.prepareDeal().rules, ENDLESS_MODES.classic.rules);
  classic.persist();
  recordGameplay("classic", { type: "start" }, {}, storage);
  assert.equal(loadProgress(storage, "classic").highScore, 0);
  assert.deepEqual(createClassicSession(storage, undefined, "random").game, oldGame);
  assert.equal(loadProgress(storage, "random").highScore, 230);
  assert.equal(storage.getItem(RANDOM_KEY), original);
  assert.equal(JSON.parse(storage.getItem(CLASSIC_KEY)).version, 2);
  const profile = loadProfile(storage);
  assert.equal(profile.classic.started, 1);
  assert.equal(profile.classic.bestRun, 0);
  assert.equal(profile.random.started, 9);
  assert.equal(profile.random.bestRun, 230);
  assert.deepEqual(profile.achievements, ["all-clear"]);
  assert.ok(profile.materials.includes("yarn"));
});

test("the previous production V2 replay and pending deal identity are retained in Random", () => {
  const storage = memoryStorage();
  const old = { ...createGame(), bag: [0, 17, 23],
    deal: { rules: ENDLESS_MODES.random.rules, seed: "000000000000002a", index: 4 } };
  saveProgress(old, 42, storage);
  const play = createClassicSession(storage, undefined, "random");
  const job = play.prepareDeal();
  assert.deepEqual(job, { ...old.deal, board: old.board, bag: old.bag });
  assert.ok(play.applyDeal(classicDeal(job)));
  play.persist();
  assert.equal(loadProgress(storage, "random").game.deal.index, 5);
  assert.deepEqual(loadProgress(storage, "classic"), { game: null, highScore: 0 });
});

test("backup v1 migrates to Random and backup v2 round-trips both independent records", () => {
  const storage = memoryStorage();
  saveProgress({ ...createGame(), score: 80, hand: [4, 5, 6] }, 300, storage, "random");
  const old = JSON.parse(exportBackup([], [], storage));
  old.version = 1;
  old.data.classic = old.data.random;
  delete old.data.random;
  old.data.profile = legacyProfile();

  const restored = memoryStorage();
  prepareImport(JSON.stringify(old), [], [], restored)();
  assert.equal(loadProgress(restored, "random").highScore, 300);
  assert.equal(loadProfile(restored).random.bestRun, 230);
  assert.equal(loadProgress(restored, "classic").highScore, 0);
  saveProgress({ ...createGame(), score: 2, hand: [0, 1, 3], bag: [7, 7, 37] }, 18, restored, "classic");
  const both = exportBackup([], [], restored);
  const clone = memoryStorage();
  prepareImport(both, [], [], clone)();
  assert.deepEqual(JSON.parse(exportBackup([], [], clone)), JSON.parse(both));
  assert.equal(loadProgress(clone, "classic").highScore, 18);
  assert.equal(loadProgress(clone, "random").highScore, 300);
  const invalid = JSON.parse(both);
  invalid.data.classic.game.deal = { rules: ENDLESS_MODES.random.rules, seed: "000000000000002a", index: 4 };
  assert.throws(() => prepareImport(JSON.stringify(invalid), [], [], clone), /Classic save/);
  clone.setItem(LEGACY_PROFILE_KEY, JSON.stringify(old.data.profile));
  resetProgress(clone);
  assert.equal(loadProgress(clone, "random").highScore, 0);
  assert.equal(loadProgress(clone, "classic").highScore, 0);
  assert.equal(loadProfile(clone).random.started, 0);
});
