import { boardMask, occupancy } from "../engine/masks.js";
import { anchors, boardFeatures, families, meets, playedMask, shapes } from "./analysis.js";

function compare(left, right) {
  return left.rank - right.rank || left.order - right.order;
}

export function planGeometry(board, pool, goal, { beam, beamChecks, slice }) {
  const mask = boardMask(board);
  const starting = occupancy(mask);
  const order = [...new Set(pool.slice(0, slice))].sort((a, b) => a - b);
  const bagRank = new Map(order.map(id => [id, pool.indexOf(id)]));
  let current = [{ mask, peak: 0, moves: [], penalty: 0 }];
  let checks = 0;
  let visit = 0;

  for (let depth = 0; depth < 3; depth++) {
    const finalists = [];
    for (const node of current) {
      for (const id of order) {
        const sameFamily = node.moves.filter(move => families[move.id] === families[id]).length;
        if (node.moves.some(move => move.id === id) || sameFamily >= 2) continue;
        for (const { x, y, mask: placement } of anchors[id]) {
          if (checks === beamChecks) {
            if (depth === 2 && finalists.length) return { status: "found", sequence: finalists[0].moves, checks };
            return { status: "budget", checks };
          }
          checks++;
          if (node.mask & placement) continue;
          const { next, lines } = playedMask(node.mask, placement);
          const peak = Math.max(node.peak, lines);
          const cells = occupancy(next);
          if (depth === 2 && !meets(goal, { peak, occupied: cells }, starting)) continue;
          const penalty = node.penalty + bagRank.get(id) + sameFamily * 16 + Number(id === 0) * 60;
          const coarse = cells * 16 - Math.min(peak, 2) * (goal === "cleanup" ? 28 : 128) + penalty;
          const rank = coarse + Number(cells > starting) * 12;
          if (finalists.length === beam && rank >= finalists.at(-1).rank) continue;
          const moves = [...node.moves, { id, x, y }];
          const signature = moves.map(move => move.id).sort((a, b) => a - b).join(",");
          if (finalists.some(item => item.mask === next && item.peak === peak && item.signature === signature)) continue;
          finalists.push({ mask: next, moves, penalty, peak, signature, rank, order: visit++ });
          finalists.sort(compare);
          if (finalists.length > beam) finalists.pop();
        }
      }
    }
    // Re-rank the bounded shortlist by connected space, isolated holes and intersecting lines.
    for (const node of finalists) {
      const f = boardFeatures(node.mask);
      node.rank += f.isolated * 8 + f.groups * 5 - f.largest - f.readyRows * 3 - f.readyColumns * 3 - f.intersections * 4;
    }
    finalists.sort(compare);
    current = finalists;
  }
  return current.length ? { status: "found", sequence: current[0].moves, checks } : { status: "not-found", checks };
}

const fallbackOrder = shapes.map((_, id) => id).sort((a, b) => shapes[b].cells.length - shapes[a].cells.length || a - b);

export function legalFallback(board) {
  const sequence = [];
  let mask = boardMask(board);
  let checks = 0;
  for (let step = 0; step < 3; step++) {
    const familyUsed = id => sequence.some(move => families[move.id] === families[id]);
    const order = fallbackOrder.filter(id => id && !familyUsed(id))
      .concat(fallbackOrder.filter(id => id && familyUsed(id)), 0);
    let placed = false;
    for (const id of order) {
      const anchor = anchors[id].find(choice => { checks++; return !(choice.mask & mask); });
      if (!anchor) continue;
      sequence.push({ id, x: anchor.x, y: anchor.y });
      mask = playedMask(mask, anchor.mask).next;
      placed = true;
      break;
    }
    if (!placed) return { checks, status: "not-found" };
  }
  return { checks, status: "found", sequence };
}
