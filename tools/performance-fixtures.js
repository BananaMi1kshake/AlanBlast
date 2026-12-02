import { createGame } from "../js/game.js";

const rowFinish = [0, 7, 0];
const normalMoves = [[0, 1, 2], [1, 4, 4], [2, 6, 6]];
export const PERFORMANCE_FIXTURES = Object.freeze({
  empty: { label: "Idle empty board", instructions: "Leave the board untouched for 10 seconds." },
  dense: { label: "Idle dense board", instructions: "Leave the occupied board untouched for 10 seconds." },
  textured: { label: "Continuous drag", instructions: "Sweep the tray pieces left and right over the board without dropping for 10 seconds." },
  valid: { label: "Ordinary valid placements", instructions: "Place the three single cells in separate empty areas.", moves: normalMoves },
  invalid: { label: "Invalid placement attempts", instructions: "Drop the single cell on an occupied square repeatedly. The tray stays unchanged.",
    moves: Array.from({ length: 8 }, () => [0, 0, 0]), accepts: 0 },
  single: { label: "Single-line clear", instructions: "Drop the single cell into the rightmost gap in the top row.", moves: [rowFinish] },
  cross: { label: "Intersecting row and column", instructions: "Drop the single cell into the top-right gap to clear the row and column.", moves: [rowFinish] },
  all: { label: "Full-board clear and theme change", instructions: "Drop the single cell into the top-right gap. Observe the full-clear and new theme.", moves: [rowFinish] },
  rapid: { label: "Rapid consecutive placements", instructions: "Clear the top row, then immediately drop the remaining singles into empty squares.",
    moves: [rowFinish, [1, 3, 3], [2, 4, 4]], spacing: 45 },
  cold: { label: "Cold worker refill", instructions: "Place all three singles. Loading this fixture closes the worker.", moves: normalMoves },
  warm: { label: "Warm worker refill", instructions: "Place all three singles once to warm the worker. Reload the fixture, then record and repeat.", moves: normalMoves },
  background: { label: "Background and foreground", instructions: "Record, switch away for five seconds, return and drag. Hidden time is excluded from frame samples." },
});

export function performanceFixture(name, material = "classic", deal) {
  const game = { ...createGame(), material, fixedAppearance: name !== "all", hand: [0, 0, 0], ...(deal && { deal }) };
  if (["single", "cross", "all", "rapid", "invalid", "textured"].includes(name)) {
    for (let i = 0; i < 7; i++) game.board[i] = [0, 1, 7, 9, 17][i % 5];
  }
  if (name === "cross" || name === "all") game.hand = [0, 25, 26];
  if (["single", "cross", "rapid"].includes(name)) game.board[25] = 9;
  if (name === "cross") {
    for (let y = 1; y < 8; y++) game.board[y * 8 + 7] = 17;
  }
  if (name === "textured") {
    game.hand = [25, 26, 8];
    for (let i = 32; i < 56; i++) if (i % 3 !== 0) game.board[i] = [0, 1, 7, 9, 17][i % 5];
  }
  if (name === "dense") {
    for (let i = 0; i < 64; i++) if ((i + Math.floor(i / 8) * 2) % 5 !== 0) game.board[i] = i % 5;
  }
  return game;
}
