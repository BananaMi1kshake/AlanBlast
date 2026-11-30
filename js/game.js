import { createState } from "./engine/state.js";
import { place } from "./engine/transition.js";
import { DEFAULT_THEME, nextTheme, visualProfile } from "./themes.js";

export { HAND_SIZE, SHAPES, SIZE } from "./pieces.js";
export { needsHand, canPlace, isGameOver, completedLines } from "./engine/state.js";

export function createGame() {
  return { ...createState(), theme: DEFAULT_THEME, material: visualProfile({ theme: DEFAULT_THEME }).material };
}

export function placePiece(game, slot, x, y) {
  const result = place(game, slot, x, y);
  if (!result) return null;
  const theme = result.fullBoardClear ? nextTheme(game.theme) : game.theme;
  const material = visualProfile(result.fullBoardClear ? { theme } : game).material;
  return { ...result, game: { ...result.game, theme, material } };
}
