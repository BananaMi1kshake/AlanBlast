import { RULES } from "../js/scoring.js";

export const SCORE_MODELS = Object.freeze({
  current: { label: "Current", pairPoints: 5, bonus: 100 },
  quadratic100: { label: "Quadratic + 100", quadratic: true, bonus: 100 },
  quadratic300: { label: "Quadratic + 300", quadratic: true, bonus: 300 },
  quadratic500: { label: "Quadratic + 500", quadratic: true, bonus: 500 },
  pairs7: { label: "Seven per line pair", pairPoints: 7, bonus: 100 },
});

const maximum = Number.MAX_SAFE_INTEGER;
const safe = value => Math.min(maximum, value);
export function moveFacts(before, move) {
  const { rows, columns, cleared, game, fullBoardClear } = move;
  const lines = rows.length + columns.length;
  const occupied = board => board.filter(cell => cell !== null).length;
  const blocks = cleared.length + occupied(game.board) - occupied(before.board);
  return { lines, blocks, fullBoardClear };
}

export function experimentalAward({ blocks, lines, fullBoardClear }, progress, model) {
  const window = lines ? RULES.comboWindow : Math.max(0, progress.comboWindow - 1);
  const combo = lines ? safe(progress.combo + 1) : window ? progress.combo : 0;
  const base = model.quadratic ? RULES.linePoints * lines ** 2
    : RULES.linePoints * lines + model.pairPoints * lines * (lines - 1) / 2;
  const extra = safe(base * Math.max(0, combo - 1));
  const bonus = fullBoardClear ? model.bonus : 0;
  return { blocks, base, extra, bonus, points: safe(blocks + base + extra + bonus), combo, comboWindow: window };
}

export function replayScores(facts, model, from = { combo: 0, comboWindow: 0, score: 0 }) {
  let progress = from;
  let awarded = 0;
  const totals = { blocks: 0, base: 0, extra: 0, bonus: 0, lines: 0 };
  const progression = [];
  for (const move of facts) {
    const { blocks, base, extra, bonus, points, combo, comboWindow } = experimentalAward(move, progress, model);
    progress = { score: safe(progress.score + points), combo, comboWindow };
    awarded = safe(awarded + points);
    totals.blocks = safe(totals.blocks + blocks);
    totals.base = safe(totals.base + base);
    totals.extra = safe(totals.extra + extra);
    totals.bonus = safe(totals.bonus + bonus);
    totals.lines += move.lines;
    progression.push(progress.score);
  }
  return { total: progress.score, awarded, ...totals, progression,
    pointsPerMove: facts.length ? awarded / facts.length : 0,
    pointsPerLine: totals.lines ? awarded / totals.lines : null };
}
