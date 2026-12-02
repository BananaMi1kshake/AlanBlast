import { ENDLESS_MODES } from "./rules/endless.js";
import { validDealState } from "./engine/deal.js";
import { validRotation } from "./material-rotation.js";
import { replayLevel } from "./adventure.js";
import { ADVENTURE_KEY, isUnlocked, loadAdventure } from "./adventure-storage.js";
import { DAILY_KEY, TUTORIAL_KEY, dailyLevel, dailyResult, emptyDaily, loadDaily, tutorialStatus } from "./challenges.js";
import { ACHIEVEMENTS, LEGACY_PROFILE_KEY, loadProfile, MATERIAL_ORDER, migrateProfile, PROFILE_KEY, STAT_NAMES } from "./profile.js";
import { RULES } from "./scoring.js";
import { loadSettings, SETTINGS_KEY, APPEARANCE_MODES } from "./settings.js";
import { isSavedGame, loadProgress, progressRecord, CLASSIC_KEY, RANDOM_KEY } from "./storage.js";
import { THEMES, MATERIALS, PALETTES } from "./themes.js";

export { APP_VERSION } from "./build-info.js";
export const BACKUP_LIMIT = 2 * 1024 * 1024;
export const BACKUP_NOTICE = "alanblox.backup-change";
const FORMAT = "alanblox-backup";
const KEYS = { classic: CLASSIC_KEY, random: RANDOM_KEY, adventure: ADVENTURE_KEY, daily: DAILY_KEY, profile: PROFILE_KEY,
  settings: SETTINGS_KEY, tutorial: TUTORIAL_KEY };

const count = value => Number.isSafeInteger(value) && value >= 0;
const shape = (object, keys) => object && typeof object === "object" && !Array.isArray(object)
  && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
const uniqueKnown = (values, allowed) => Array.isArray(values)
  && new Set(values).size === values.length && values.every(value => allowed.includes(value));
const validHistory = moves => Array.isArray(moves) && moves.length <= 90 && moves.every(move =>
  shape(move, ["slot", "x", "y"]) && ["slot", "x", "y"].every(key => Number.isInteger(move[key])));

function cleanEndless({ game, highScore }) {
  if (!game) return { game, highScore };
  const { board, hand, bag, score, combo, comboWindow, exhausted, theme, material } = game;
  const value = { board, hand, bag, score, combo, comboWindow, exhausted, theme, material };
  if (validDealState(game.deal)) value.deal = { ...game.deal };
  if (validRotation(game.rotation)) value.rotation = { pool: game.rotation.pool, bag: game.rotation.bag, seed: game.rotation.seed };
  if (typeof game.record === "boolean") value.record = game.record;
  if (typeof game.fixedAppearance === "boolean") value.fixedAppearance = game.fixedAppearance;
  if (Object.hasOwn(PALETTES, game.palette)) value.palette = game.palette;
  return { game: value, highScore };
}

function validEndless(value, mode) {
  if (!shape(value, ["game", "highScore"]) || !count(value.highScore)) return false;
  const { game, highScore } = value;
  if (game === null) return true;
  if (!isSavedGame(game, mode)) return false;
  const cleaned = cleanEndless(value).game;
  return (!Object.hasOwn(game, "deal") ||
    (validDealState(game.deal) && game.deal.rules === ENDLESS_MODES[mode].rules))
    && Object.keys(game).every(key => Object.hasOwn(cleaned, key))
    && highScore >= game.score && count(game.combo) && count(game.comboWindow) && game.comboWindow <= RULES.comboWindow
    && (game.combo > 0) === (game.comboWindow > 0)
    && typeof game.exhausted === "boolean" && (!game.exhausted || game.hand.every(id => id === null))
    && THEMES.includes(game.theme) && Object.hasOwn(MATERIALS, game.material);
}

function validAdventure(value, levels) {
  if (!shape(value, ["version", "completed", "current"]) || value.version !== 1
    || !uniqueKnown(value.completed, levels.map(level => level.id))
    || value.completed.some(id => !isUnlocked(levels, value.completed, id))) return false;
  if (value.current === null) return true;
  const { levelId, history } = value.current;
  if (!shape(value.current, ["levelId", "history"]) || !isUnlocked(levels, value.completed, levelId)
    || !validHistory(history)) return false;
  const run = replayLevel(levels.find(level => level.id === levelId), history);
  return run && (run.status !== "won" || value.completed.includes(levelId));
}

function validDailyEntry(day, value, levels) {
  const level = dailyLevel(levels, day);
  if (!level || !shape(value, ["history", "best"]) || !validHistory(value.history)) return false;
  const run = dailyResult(level, value.history);
  if (!run) return false;
  if (value.best === null) return run.status !== "won";
  if (!validHistory(value.best)) return false;
  const best = dailyResult(level, value.best);
  return best?.status === "won" && (run.status !== "won" || best.game.score > run.game.score
    || (best.game.score === run.game.score && best.history.length <= run.history.length));
}

function validProfile(value, version) {
  const modes = Object.keys(STAT_NAMES).filter(mode => version === 2 || mode !== "random");
  return shape(value, ["version", "materials", "achievements", ...modes]) && value.version === version
    && uniqueKnown(value.materials, MATERIAL_ORDER) && value.materials.includes("classic")
    && uniqueKnown(value.achievements, ACHIEVEMENTS.map(([id]) => id))
    && modes.every(mode => shape(value[mode], Object.keys(STAT_NAMES[mode])) && Object.values(value[mode]).every(count));
}

function validSettings(value, materials) {
  const toggles = ["sound", "vibration", "reducedMotion"];
  return shape(value, [...toggles, "volume", "materialMode", "favoriteMaterial"])
    && toggles.every(key => typeof value[key] === "boolean")
    && Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 1
    && APPEARANCE_MODES.includes(value.materialMode) && materials.includes(value.favoriteMaterial);
}

export function exportBackup(levels, challengeLevels, storage = globalThis.localStorage) {
  // Read through the normal Phase 7 loaders so older data exports in the documented format.
  const classic = cleanEndless(loadProgress(storage, "classic"));
  const random = cleanEndless(loadProgress(storage, "random"));
  const restored = loadAdventure(levels, storage);
  const current = restored.current;
  const adventure = { version: 1, completed: restored.completed,
    current: current && { levelId: current.levelId, history: current.run.history } };
  const daily = emptyDaily();
  for (const [day, value] of Object.entries(loadDaily(storage).days)) {
    if (validDailyEntry(day, value, challengeLevels)) daily.days[day] = value;
  }
  const profile = loadProfile(storage);
  const settings = loadSettings(storage);
  if (!profile.materials.includes(settings.favoriteMaterial)) settings.favoriteMaterial = "classic";
  return JSON.stringify({ format: FORMAT, version: 2, data: {
    classic, random, adventure, daily, profile, settings, tutorial: tutorialStatus(storage),
  } }, null, 2);
}

export function parseBackup(text, levels, challengeLevels) {
  if (typeof text !== "string" || text.length > BACKUP_LIMIT) throw Error("This backup is too large.");
  let backup;
  try { backup = JSON.parse(text); } catch { throw Error("Choose a valid AlanBlox JSON backup."); }
  if (backup?.format !== FORMAT || ![1, 2].includes(backup.version)) throw Error("This AlanBlox backup format or version is unsupported.");
  const { data, version } = backup;
  const legacy = version === 1;
  if (!shape(data, Object.keys(KEYS).filter(key => !legacy || key !== "random"))) {
    throw Error("Required sections are missing or unfamiliar.");
  }
  if (!validEndless(legacy ? data.classic : data.random, "random")) throw Error("The Random save is invalid.");
  if (!legacy && !validEndless(data.classic, "classic")) throw Error("The Classic save is invalid.");
  if (!validAdventure(data.adventure, levels)) throw Error("The Adventure save is invalid.");
  const daily = data.daily;
  if (!shape(daily, ["version", "challengeVersion", "days"]) || daily.version !== 1
    || daily.challengeVersion !== emptyDaily().challengeVersion || !daily.days || typeof daily.days !== "object"
    || Array.isArray(daily.days) || !Object.entries(daily.days).every(([day, value]) => validDailyEntry(day, value, challengeLevels))) {
    throw Error("The Daily Challenge history is invalid or uses an unfamiliar rotation.");
  }
  if (!validProfile(data.profile, version)) throw Error("The statistics, discoveries, or achievements are invalid.");
  if (!validSettings(data.settings, data.profile.materials)) throw Error("The settings are invalid.");
  if (![null, "completed", "skipped"].includes(data.tutorial)) throw Error("The tutorial flag is invalid.");
  return legacy ? { ...data, random: data.classic, classic: { game: null, highScore: 0 },
    profile: migrateProfile(data.profile) } : data;
}

function replace(values, storage) {
  const before = new Map(Object.keys(values).map(key => [key, storage.getItem(key)]));
  const changed = [];
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
      changed.push(key);
    }
  } catch {
    for (const key of changed.reverse()) {
      const value = before.get(key);
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    }
    throw Error("The browser could not save the changes. Check that local storage is available.");
  }
  try { storage.setItem(BACKUP_NOTICE, String(Date.now())); } catch { /* Other windows can reload manually. */ }
}

export function prepareImport(text, levels, challenges, storage = globalThis.localStorage) {
  const data = parseBackup(text, levels, challenges);
  const values = Object.fromEntries(Object.entries(KEYS).map(([field, key]) =>
    [key, field === "tutorial" ? data[field] : JSON.stringify(field === "classic" ? progressRecord(data[field], field) : data[field])]));
  return () => replace(values, storage);
}

export function resetProgress(storage = globalThis.localStorage) {
  const settings = loadSettings(storage);
  settings.materialMode = "automatic";
  settings.favoriteMaterial = "classic";
  replace({ [CLASSIC_KEY]: null, [RANDOM_KEY]: null, [ADVENTURE_KEY]: null, [DAILY_KEY]: null,
    [PROFILE_KEY]: null, [LEGACY_PROFILE_KEY]: null, [TUTORIAL_KEY]: null, [SETTINGS_KEY]: JSON.stringify(settings) }, storage);
}
