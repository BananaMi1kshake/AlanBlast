import { readFileSync } from "node:fs";
import { boardMask, occupancy, lineMasks } from "../js/engine/masks.js";
import { shortAllClear } from "../js/dealers/clear-cover.js";
import { dealGenerous, GENEROUS_PROFILES } from "../js/dealers/generous.js";
import { referenceWitness } from "../tests/reference-solver.js";
import { searchHand } from "../js/solver.js";
import { SHAPES } from "../js/pieces.js";
import { boardFeatures } from "../js/dealers/analysis.js";
import { summary } from "../tools/player-strategies.js";
import { comparisonSeed } from "../tools/dealer-comparison.js";
import assert from "node:assert/strict";

for (const file of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(file));
  const samples = Object.values(data.result).flatMap(policy => policy.audits);
  const direct = {};
  const fixedTray = {};
  const ablation = { noOverride: 0, generous: 0 };
  const all = [];
  const clearable = [];
  let deeperFound = 0;
  let deeperUnknown = 0;
  let deeperRuledOut = 0;
  for (const [index, { board, hand, status }] of samples.entries()) {
    fixedTray[status] = (fixedTray[status] ?? 0) + 1;
    if (status === "timeout") {
      const deep = searchHand(board, hand, { goal: "allClear", maxChecks: 96000 });
      deeperFound += Number(deep.status === "solvable");
      deeperUnknown += Number(deep.status === "timeout");
      deeperRuledOut += Number(deep.status === "unmet");
      if (deep.sequence) assert.ok(referenceWitness(board, hand, deep.sequence)?.firstClear);
    }
    const candidate = shortAllClear(board, SHAPES.map((_, id) => id), 1600);
    const screen = board.every(cell => cell === null) ? "empty" : candidate.status;
    direct[screen] = (direct[screen] ?? 0) + 1;
    if (candidate.sequence) assert.ok(referenceWitness(board, candidate.sequence.map(x => x.id), candidate.sequence)?.firstClear);
    const mask = boardMask(board);
    const { occupied, groups, isolated } = boardFeatures(mask);
    const features = { occupied, groups, isolated, ready: Math.max(...lineMasks.map(line => occupancy(mask & line))) };
    all.push(features);
    if (screen === "found") clearable.push(features);
    const config = GENEROUS_PROFILES.generous;
    const job = { board, bag: [], seed: comparisonSeed(index), index: 0 };
    for (const [key, current] of [["noOverride", { ...config, acceptance: 0 }], ["generous", config]]) {
      const result = dealGenerous({ ...job, config: current });
      ablation[key] += Number(Boolean(result.stats?.firstClear));
    }
  }
  const metrics = rows => Object.fromEntries(Object.keys(all[0] ?? {}).map(key => [key, summary(rows.map(row => row[key]))]));
  console.log(JSON.stringify({ dealer: data.dealer, opening: data.start, samples: samples.length, fixedTray,
    deeperFound, deeperUnknown, deeperRuledOut, direct, ablation, all: metrics(all), clearable: metrics(clearable) }));
}
