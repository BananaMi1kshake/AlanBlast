import { createGame } from "../js/game.js";

export function performanceFixture(name, material = "classic") {
  const game = { ...createGame(), material, fixedAppearance: true, hand: [0, 25, 26] };
  for (let i = 0; i < 7; i++) game.board[i] = [0, 1, 7, 9, 17][i % 5];
  if (name === "cross") {
    for (let y = 1; y < 8; y++) game.board[y * 8 + 7] = 17;
    game.board[25] = 9;
  }
  if (name === "textured") {
    game.hand = [25, 26, 8];
    game.board[7] = null;
    for (let i = 32; i < 56; i++) if (i % 3 !== 0) game.board[i] = [0, 1, 7, 9, 17][i % 5];
  }
  return game;
}
