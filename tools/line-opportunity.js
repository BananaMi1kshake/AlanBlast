import { anchors, boardFromMask, playedMask, shapes } from "../js/dealers/analysis.js";
import { boardMask, lineMasks, occupancy } from "../js/engine/masks.js";
import { searchHand } from "../js/solver.js";

// Classify the same complete-tray opportunity for every dealer. An immediate
// anchor counts only if a legal suffix exists after that particular clear.
export function lineOpportunity(board, hand, witness) {
  if (witness?.firstLine === 1) return "immediate";
  const initial = boardMask(board);
  const cells = hand.reduce((total, id) => total + shapes[id].cells.length, 0);
  if (lineMasks.every(line => 8 - occupancy(initial & line) > cells)) return "none";
  let budget = 1800;
  for (const id of new Set(hand)) {
    const rest = hand.slice();
    rest.splice(rest.indexOf(id), 1);
    for (const { mask } of anchors[id]) {
      if (budget <= 0) break;
      budget--;
      if (initial & mask) continue;
      const move = playedMask(initial, mask);
      if (!move.lines) continue;
      const remaining = searchHand(boardFromMask(move.next), rest, { maxChecks: budget });
      if (remaining.status === "solvable") return "immediate";
      budget -= remaining.checks;
    }
  }
  if (witness?.firstLine) return budget > 0 ? "sequential" : "line-immediacy-unknown";
  const line = searchHand(board, hand, { goal: "line", maxChecks: 3600 });
  if (line.status === "solvable") return budget > 0 ? "sequential" : "line-immediacy-unknown";
  return budget <= 0 || line.status === "timeout" ? "unknown" : "none";
}
