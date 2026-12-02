import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { survivalAtCap } from "../tools/survival.js";
import { dealers } from "../tools/dealer-comparison.js";
import { randomFrom, summary } from "../tools/player-strategies.js";

const directory = process.argv[2];
if (!directory) throw new Error("Pass the directory of simulation JSON reports");
const files = readdirSync(directory).filter(name =>
  /^(v2|v3|v4[a-c]|random|clearPriority|balanced|generous|veryGenerous)-(empty|varied)\.json$/.test(name));
const data = new Map(files.map(name => {
  const run = JSON.parse(readFileSync(join(directory, name)));
  return [`${run.dealer}-${run.start}`, run];
}));

const matched = dealers.filter(dealer => data.has(`${dealer}-empty`) || data.has(`${dealer}-varied`));
const baseline = matched.includes("random") ? "random" : "v2";
assert.ok(matched.includes(baseline), "Random or V2 is required as a comparison baseline");
for (const dealer of matched) assert.ok(["empty", "varied"].every(opening => data.has(`${dealer}-${opening}`)),
  "Each dealer requires both openings");

const total = (rows, field) => rows.reduce((sum, row) => sum + (row[field] ?? 0), 0);
const per100 = (n, moves) => moves ? 100 * n / moves : null;
const rates = ["nonOpeningOpportunities", "nonOpeningClears"];
const profiles = Object.keys(data.get(`${baseline}-empty`).result);
const groups = Object.fromEntries(profiles.map(policy => [policy, [policy]]));
if (profiles.includes("greedy") && profiles.includes("cleanup")) {
  groups.weak = ["random", ...(profiles.includes("casual") ? ["casual"] : []), "greedy"];
  groups.middle = ["combo", "cleanup"];
  groups.strong = ["solver", "allClear"];
}
groups.all = profiles;

function cohort(run, policies) {
  const sessions = policies.flatMap(policy => run.result[policy].sessions);
  const fields = [...rates, "nonOpeningMoves", "nonOpeningUnknown", "moves"];
  const bySeed = Object.fromEntries(sessions.map(({ seed }) => [seed, Object.fromEntries(fields.map(key => [key, 0]))]));
  for (const session of sessions) for (const key of fields) bySeed[session.seed][key] += session[key];
  return { sessions, bySeed };
}

function difference(candidate, base) {
  const seeds = Object.keys(base);
  assert.deepEqual(Object.keys(candidate), seeds, "Dealer reports must share the cohort");
  const bootstrap = randomFrom(0x47bd103);
  const results = Object.fromEntries(rates.map(field => [field, []]));
  for (let i = 0; i < 2000; i++) {
    const sample = Array.from({ length: seeds.length }, () => seeds[Math.floor(bootstrap() * seeds.length)]);
    const rowsA = sample.map(seed => candidate[seed]);
    const rowsB = sample.map(seed => base[seed]);
    const denominatorA = total(rowsA, "nonOpeningMoves"), denominatorB = total(rowsB, "nonOpeningMoves");
    if (!denominatorA || !denominatorB) continue;
    for (const field of rates) results[field].push(per100(total(rowsA, field), denominatorA) - per100(total(rowsB, field), denominatorB));
  }
  return Object.fromEntries(Object.entries(results).map(([field, values]) => {
    values.sort((a, b) => a - b);
    return [field, { draws: values.length, low: values[Math.floor(values.length * .025)] ?? null,
      high: values[Math.floor((values.length - 1) * .975)] ?? null }];
  }));
}

const report = {};
for (const opening of ["empty", "varied"]) {
  report[opening] = {};
  for (const [name, policies] of Object.entries(groups)) {
    const reference = cohort(data.get(`${baseline}-${opening}`), policies);
    const v3Run = data.get(`v3-${opening}`);
    const v3 = v3Run && cohort(v3Run, policies);
    report[opening][name] = Object.fromEntries(matched.map(dealer => {
      const run = data.get(`${dealer}-${opening}`);
      const { sessions, bySeed } = cohort(run, policies);
      const moves = total(sessions, "nonOpeningMoves");
      const opportunities = total(sessions, "nonOpeningOpportunities");
      const actual = total(sessions, "nonOpeningClears");
      const stops = {};
      for (const { stop } of sessions) stops[stop] = (stops[stop] ?? 0) + 1;
      const gaps = sessions.flatMap(({ clears }) => clears.slice(1).map((move, i) => move - clears[i]));
      const openingOpportunity = sessions.filter(session => session.openingOpportunity === "solvable").length;
      const openingUnknown = sessions.filter(session => session.openingOpportunity === "timeout").length;
      return [dealer, { sessions: sessions.length, stops, moves, opportunities, actual,
        allMoves: total(sessions, "moves"), openingOpportunity, openingUnknown,
        unknown: total(sessions, "nonOpeningUnknown"),
        openingClears: total(sessions, "openingClears"), immediate: total(sessions, "immediateOpportunities"),
        nonOpeningDeals: total(sessions, "nonOpeningDeals"),
        opportunitiesPer100Deals: per100(opportunities, total(sessions, "nonOpeningDeals")), opportunitiesPer100: per100(opportunities, moves),
        actualPer100: per100(actual, moves), recurrence: { intervals: gaps.length, ...summary(gaps) },
        score: summary(sessions.map(row => row.score)), observedMoves: summary(sessions.map(row => row.moves)), survival: survivalAtCap(sessions, run.cap),
        combo: summary(sessions.map(row => row.maxCombo)),
        [baseline === "random" ? "delta95AgainstRandom" : "delta95AgainstV2"]:
          dealer === baseline ? null : difference(bySeed, reference.bySeed),
        delta95AgainstV3: v3 && !["v2", "v3"].includes(dealer) ? difference(bySeed, v3.bySeed) : null,
      }];
    }));
  }
}
console.log(JSON.stringify(report, null, 2));
