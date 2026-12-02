import { loadDaily } from "./challenges.js";
import { EXPANDED_MATERIALS } from "./material-library.js";
import { ALL_MATERIALS, LEGACY_MATERIALS } from "./material-rotation.js";
import { WORLDS } from "./themes.js";

export const LEGACY_PROFILE_KEY = "alanblox.profile.v1";
export const PROFILE_KEY = "alanblox.profile.v2";
const endlessStats = Object.freeze({ started: "Games started", completed: "Games completed", blocks: "Blocks placed",
  lines: "Lines cleared", allClears: "Full-board clears", combo: "Highest combo",
  simultaneous: "Largest simultaneous clear", points: "Total score earned", bestRun: "Best newly recorded run" });

export const STAT_NAMES = Object.freeze({
  classic: endlessStats,
  random: endlessStats,
  adventure: { attempts: "Total attempts", gems: "Gems collected", lines: "Lines cleared", combo: "Highest combo" },
  daily: { attempts: "Total attempts", wins: "Successful runs", gems: "Gems collected", lines: "Lines cleared",
    combo: "Highest combo", bestRun: "Best score across days" },
});
export const MATERIAL_ORDER = [...LEGACY_MATERIALS, ...ALL_MATERIALS.filter(id => !LEGACY_MATERIALS.includes(id))];

export const ACHIEVEMENTS = [
  ["first-line", "First Line", "Clear a line in Classic or Random.", p => p.classic.lines >= 1],
  ["multi-line", "Double Take", "Clear at least two lines together in Classic or Random.", p => p.classic.simultaneous >= 2],
  ["all-clear", "Clean Slate", "Clear the entire board in Classic or Random.", p => p.classic.allClears >= 1],
  ...[10, 25, 50].map(value => ["combo-" + value, "Combo " + value, "Reach a combo of " + value + " in Classic or Random.", p => p.classic.combo >= value]),
  ...[10000, 50000, 100000].map(value => ["score-" + value, value.toLocaleString("en-US") + " Points",
    "Reach " + value.toLocaleString("en-US") + " points in one Classic or Random run.", p => p.classic.bestRun >= value]),
  ["all-materials", "Material Collector", "Discover the original eight materials.", p => LEGACY_MATERIALS.every(id => p.materials.includes(id))],
  ["first-world", "Ocean Explorer", "Complete the first tour's Ocean levels.", (p, context) => context.firstWorld === true],
  ["campaign", "Grand Tour", "Complete every released Adventure level.", (p, context) => context.campaign === true],
  ["first-daily", "Daily Debut", "Complete a Daily Challenge.", p => p.daily.wins >= 1],
];

export const freshProfile = () => ({
  version: 2,
  ...Object.fromEntries(Object.entries(STAT_NAMES).map(([mode, fields]) =>
    [mode, Object.fromEntries(Object.keys(fields).map(field => [field, 0]))])),
  materials: ["classic"], achievements: [],
});

export function loadProfile(storage = globalThis.localStorage) {
  const profile = freshProfile();
  try {
    const current = storage.getItem(PROFILE_KEY);
    const saved = JSON.parse(current ?? storage.getItem(LEGACY_PROFILE_KEY));
    const data = current === null && saved?.version === 1 ? migrateProfile(saved) : saved;
    if (data?.version !== 2) return profile;
    for (const mode of Object.keys(STAT_NAMES)) {
      for (const key of Object.keys(STAT_NAMES[mode])) {
        const value = data[mode]?.[key];
        if (Number.isSafeInteger(value) && value >= 0) profile[mode][key] = value;
      }
    }
    const materials = Array.isArray(data.materials) ? data.materials : [];
    profile.materials.push(...MATERIAL_ORDER.slice(1).filter(id => materials.includes(id)));
    const achievements = Array.isArray(data.achievements) ? data.achievements : [];
    profile.achievements = ACHIEVEMENTS.map(([id]) => id).filter(id => achievements.includes(id));
  } catch { /* Local play can continue with a fresh profile. */ }
  return profile;
}

export function migrateProfile(legacy) {
  return { ...legacy, version: 2, random: legacy.classic, classic: freshProfile().classic };
}

function combinedEndless(profile) {
  const all = {};
  for (const key of Object.keys(endlessStats)) {
    const a = profile.classic[key];
    const b = profile.random[key];
    all[key] = ["combo", "simultaneous", "bestRun"].includes(key) ? Math.max(a, b) : a + b;
  }
  return { ...profile, classic: all };
}

function saveProfile(profile, storage) {
  try { storage.setItem(PROFILE_KEY, storage.serialize ? storage.serialize(profile) : JSON.stringify(profile)); } catch { /* Storage might be unavailable. */ }
}

export function adventureProgress(levels, completed) {
  const complete = new Set(completed);
  const worlds = Object.keys(WORLDS).filter(world => {
    const entries = levels.filter(level => level.world === world);
    return entries.length && entries.every(level => complete.has(level.id));
  });
  const firstWorld = levels.filter(level => level.world === "mint" && !level.chapter);
  return { worlds, levelCount: complete.size, firstWorld: firstWorld.length > 0 && firstWorld.every(level => complete.has(level.id)),
    campaign: levels.length > 0 && levels.every(level => complete.has(level.id)) };
}

function addMaterial(profile, material) {
  if (!profile.materials.includes(material)) profile.materials.push(material);
}

function expandedDiscoveries(profile, context) {
  const shared = combinedEndless(profile);
  for (const [id, rule] of Object.entries(EXPANDED_MATERIALS)) {
    if (rule.earns(shared, context)) addMaterial(profile, id);
  }
}

export function completedDailyDates(storage) {
  return Object.values(loadDaily(storage).days).filter(entry => Array.isArray(entry?.best) && entry.best.length).length;
}

function updateAchievements(profile, context) {
  const shared = combinedEndless(profile);
  const earned = ACHIEVEMENTS.filter(([id, , , earned]) => !profile.achievements.includes(id) && earned(shared, context));
  profile.achievements.push(...earned.map(([id]) => id));
  return earned.map(([, title]) => title);
}

// The old campaign already recorded real completions. These can restore cosmetics,
// while lifetime totals start with Phase 7's committed events.
export function restoreDiscoveries(levels, completed, storage = globalThis.localStorage) {
  const profile = loadProfile(storage);
  const previous = profile.materials.length;
  for (const level of levels) {
    if (completed.includes(level.id)) addMaterial(profile, level.material);
  }
  expandedDiscoveries(profile, { levelCount: completed.length, dailyDates: completedDailyDates(storage) });
  if (profile.materials.length !== previous) saveProfile(profile, storage);
  return profile;
}

export function recordGameplay(mode, event, context = {}, storage = globalThis.localStorage) {
  const profile = loadProfile(storage);
  const stats = profile[mode];
  const endless = mode === "classic" || mode === "random";
  if (event.type === "start") {
    if (endless) stats.started++;
    else stats.attempts++;
  } else if (event.type === "end") {
    stats.completed++;
  } else {
    const { result, shape } = event;
    const lines = result.rows.length + result.columns.length;
    stats.lines += lines;
    stats.combo = Math.max(stats.combo, result.game.combo);
    if (endless) {
      stats.blocks += shape.cells.length;
      stats.points += result.points;
      stats.simultaneous = Math.max(stats.simultaneous, lines);
      stats.bestRun = Math.max(stats.bestRun, result.game.score);
      if (event.over) stats.completed++;
      if (result.fullBoardClear) {
        stats.allClears++;
        const discovery = LEGACY_MATERIALS[profile.classic.allClears + profile.random.allClears];
        if (discovery) addMaterial(profile, discovery);
      }
    } else {
      stats.gems += result.gemsCollected.length;
      if (mode === "adventure" && result.won) addMaterial(profile, result.game.material);
      if (mode === "daily" && result.won) {
        stats.wins++;
        stats.bestRun = Math.max(stats.bestRun, result.game.score);
      }
    }
  }
  expandedDiscoveries(profile, context);
  const unlocked = updateAchievements(profile, context);
  saveProfile(profile, storage);
  return unlocked;
}
