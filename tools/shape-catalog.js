import { LEGACY_PACK } from "../js/shapes/packs.js";
import { EXPERIMENTAL_PACK } from "../js/shapes/experimental.js";
import { createShapeProfile, MAX_SHAPE_WEIGHT } from "../js/shapes/weights.js";
import { HAND_SIZE } from "../js/pieces.js";
import { makePiece } from "../js/view.js";

const byId = id => document.getElementById(id);
const packs = { classic: LEGACY_PACK, lab: EXPERIMENTAL_PACK };
const weights = { familyWeights: {}, orientationWeights: {} };
const families = byId("families");
const orientations = byId("orientations");
const filter = byId("filter");
const run = byId("run");
const status = byId("run-info");
const packSelect = byId("pack");
const seed = byId("seed");
const samples = byId("samples");
const cleanStatus = "Run a benchmark to see observed frequencies.";
const wholePercent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 });
let pack;
let result;
let worker;
let rows;
let cards;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function weightControl(group, key, value) {
  if (pack === LEGACY_PACK) return value;
  const input = element("input");
  input.type = "number";
  input.min = 0;
  input.max = MAX_SHAPE_WEIGHT;
  input.step = 1;
  input.required = true;
  input.value = weights[group][key] ?? 1;
  input.setAttribute("aria-label", `${group === "familyWeights" ? "Family" : "Orientation"} ${key} weight`);
  input.addEventListener("input", () => {
    weights[group][key] = input.valueAsNumber;
    clearResults();
  });
  return input;
}

function shapeCard(entry) {
  const { id, shape, orientation, family } = entry;
  const card = element("article");
  card.className = "shape-card";
  card.dataset.shapeId = id;
  card.dataset.family = family;
  const visual = element("div");
  visual.className = "shape-visual";
  visual.setAttribute("aria-hidden", "true");
  visual.append(makePiece(shape));
  const info = element("div");
  info.className = "shape-info";
  const stats = element("dl");
  stats.append(element("dt", "Weight"));
  const weight = element("dd");
  weight.append(weightControl("orientationWeights", id, 1));
  stats.append(weight);
  const values = ["Draw share", "Proposed", "Accepted"].map(label => {
    const value = element("dd");
    stats.append(element("dt", label), value);
    return value;
  });
  info.append(element("h3", `#${id} ${shape.name}`),
    element("p", `${family} · ${shape.width}×${shape.height}`),
    element("p", `${orientation.rotation}°${orientation.reflected ? " · mirrored" : ""}`),
    element("code", shape.cells.map(([x, y]) => `(${x},${y})`).join(" ")), stats);
  card.append(visual, info);
  return { card, values };
}

function familyRow(family) {
  const row = element("tr");
  const name = element("th", family.key);
  name.scope = "row";
  const turns = family.transforms.filter(orientation => !orientation.reflected).length;
  const weight = element("td");
  weight.append(weightControl("familyWeights", family.key, family.ids.length));
  row.append(name, element("td", `${turns} / ${family.transforms.length - turns}`), weight);
  const values = Array.from({ length: 3 }, () => {
    const value = element("td");
    row.append(value);
    return value;
  });
  return { row, values };
}

function updateStats() {
  let profile;
  let error;
  if (pack === EXPERIMENTAL_PACK) {
    try {
      profile = createShapeProfile(pack, weights);
    } catch (invalid) {
      error = invalid.message;
    }
  }
  const share = (ids, nominal) => profile ? ids.reduce((sum, id) => sum + profile.shares[id], 0) : nominal;
  function observed(counts, hands, ids) {
    if (!result) return "—";
    const count = ids.reduce((sum, id) => sum + counts[id], 0);
    return `${count} · ${hands ? wholePercent.format(count / (HAND_SIZE * hands)) : "—"}`;
  }
  function fill(values, ids) {
    values[0].textContent = error ? "—" : wholePercent.format(share(ids, ids.length / pack.entries.length));
    values[1].textContent = observed(result?.proposals, result?.proposedHands, ids);
    values[2].textContent = observed(result?.accepted, result?.acceptedHands, ids);
  }
  pack.families.forEach((family, i) => fill(rows[i].values, family.ids));
  cards.forEach(({ values }, id) => fill(values, [id]));
  run.disabled = Boolean(error || worker);
  return error;
}

function clearResults() {
  worker?.terminate();
  worker = null;
  result = null;
  status.textContent = updateStats() ?? cleanStatus;
}

function selectPack() {
  pack = packs[packSelect.value];
  byId("pack-info").textContent =
    `${pack.version} · ${pack.fingerprint} · ${pack.entries.length} orientations · ${pack.families.length} families. ` +
    (pack === LEGACY_PACK ? "V2 weights are fixed." : "Set family and orientation weights independently.");
  filter.replaceChildren(new Option("All families", ""),
    ...pack.families.map(({ key }) => new Option(key, key)));
  rows = pack.families.map(familyRow);
  cards = pack.entries.map(shapeCard);
  families.replaceChildren(...rows.map(({ row }) => row));
  orientations.replaceChildren(...cards.map(({ card }) => card));
  clearResults();
}

filter.addEventListener("change", () => {
  for (const { card } of cards) card.hidden = Boolean(filter.value && filter.value !== card.dataset.family);
});
packSelect.addEventListener("change", selectPack);
seed.addEventListener("input", clearResults);
samples.addEventListener("input", clearResults);

byId("benchmark").addEventListener("submit", event => {
  event.preventDefault();
  clearResults();
  if (run.disabled) return;
  const pending = new Worker("./lab-worker.js", { type: "module" });
  worker = pending;
  updateStats();
  status.textContent = "Measuring seeded boards…";
  function finish(data) {
    if (worker !== pending) return;
    pending.terminate();
    worker = null;
    result = data.shapeBenchmark;
    updateStats();
    status.textContent = data.shapeBenchmarkError ??
      `${result.proposedHands} proposed · ${result.acceptedHands} accepted · skipped ${result.skipped} of ${samples.valueAsNumber}` +
      (pack === EXPERIMENTAL_PACK ? ` · proposal timeouts ${result.timedOutProposals}` : "");
  }
  pending.addEventListener("message", ({ data }) => finish(data), { once: true });
  pending.addEventListener("error", () => finish({ shapeBenchmarkError: "The benchmark worker could not run." }), { once: true });
  pending.postMessage({ action: "shape-catalog", options: {
    pack: packSelect.value, seed: seed.valueAsNumber, samples: samples.valueAsNumber, weights,
  } });
});

selectPack();
byId("local-only").hidden = true;
byId("catalogue-content").hidden = false;
