import { MAX_BAG } from "./dealers/tickets.js";
import { ENDLESS_MODES } from "./rules/endless.js";
import { validDealState } from "./engine/deal.js";
import { validRotation } from "./material-rotation.js";
import { HAND_SIZE, SHAPES, SIZE } from "./game.js";
import { RULES } from "./scoring.js";
import { DEFAULT_THEME, THEMES, visualProfile } from "./themes.js";

export const CLASSIC_KEY = ENDLESS_MODES.classic.storageKey;
export const RANDOM_KEY = ENDLESS_MODES.random.storageKey;

export function progressRecord(value, mode) {
  return mode === "classic" ? { version: 2, rules: ENDLESS_MODES.classic.rules, ...value } : value;
}

function isScore(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isShape(value) {
  return Number.isInteger(value) && value >= 0 && value < SHAPES.length;
}

function isCell(value) {
  return value === null || isShape(value);
}

export function isSavedGame(value, mode = "random") {
  return value && isScore(value.score)
    && Array.isArray(value.board) && value.board.length === SIZE ** 2 && value.board.every(isCell)
    && Array.isArray(value.hand) && value.hand.length === HAND_SIZE
    && value.hand.every(isCell)
    && Array.isArray(value.bag) && [...value.bag].every(isShape)
    && (mode === "classic" ? value.bag.length <= MAX_BAG
      : value.bag.length < SHAPES.length && new Set(value.bag).size === value.bag.length);
}

export function loadProgress(storage, mode = "random") {
  try {
    const { storageKey, rules } = ENDLESS_MODES[mode];
    const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(storageKey));
    if (mode === "classic" && (saved?.version !== 2 || saved.rules !== rules)) return { game: null, highScore: 0 };
    let game = null;
    if (isSavedGame(saved?.game, mode)) {
      const { combo, comboWindow, hand, exhausted, theme } = saved.game;
      const active = isScore(combo) && combo > 0;
      const window = active ? (isScore(comboWindow) && comboWindow <= RULES.comboWindow
        ? comboWindow : RULES.comboWindow) : 0;
      game = {
        ...saved.game,

        combo: window ? combo : 0,
        comboWindow: window,
        exhausted: exhausted === true && hand.every(id => id === null),
        theme: THEMES.includes(theme) ? theme : DEFAULT_THEME,
        material: visualProfile(saved.game).material,
      };
      if (validDealState(game.deal) && game.deal.rules !== rules) return { game: null, highScore: 0 };
      if (!validDealState(game.deal)) delete game.deal;
      if (!validRotation(game.rotation)) delete game.rotation;
    }
    const highScore = isScore(saved?.highScore) ? saved.highScore : 0;
    return { game, highScore: Math.max(highScore, game?.score ?? 0) };
  } catch {
    return { game: null, highScore: 0 };
  }
}

export function saveProgress(game, highScore, storage, mode = "random") {
  try {
    const target = storage ?? globalThis.localStorage;
    const value = progressRecord({ game, highScore }, mode);
    target.setItem(ENDLESS_MODES[mode].storageKey, target.serialize ? target.serialize(value) : JSON.stringify(value));
  } catch {
    // Private browsing and storage restrictions should not interrupt play.
  }
}
