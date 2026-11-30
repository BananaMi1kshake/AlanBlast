import { completedLines } from "../js/game.js";
import { generateHandV2 } from "../js/generator.js";
import { createHandVerifier } from "../js/solver.js";
import { HAND_SIZE, SIZE } from "../js/pieces.js";
import { LEGACY_PACK } from "../js/shapes/packs.js";
import { EXPERIMENTAL_PACK } from "../js/shapes/experimental.js";
import { createShapeProfile } from "../js/shapes/weights.js";
import { randomFrom } from "./player-strategies.js";

export const SHAPE_PACKS = Object.freeze({ classic: LEGACY_PACK, lab: EXPERIMENTAL_PACK });
export const MAX_SHAPE_SAMPLES = 1200;
const densities = [0, 0.22, 0.44, 0.66];
const verifyHand = createHandVerifier(EXPERIMENTAL_PACK.shapes);

function sampleBoard(random, density) {
  const board = Array.from({ length: SIZE ** 2 }, () => random() < density ? 0 : null);
  const { rows, columns } = completedLines(board);
  return board.map((color, i) =>
    rows.includes(Math.floor(i / SIZE)) || columns.includes(i % SIZE) ? null : color);
}

export function benchmarkShapes({ pack, seed, samples, weights }, onAccepted) {
  if (!Object.hasOwn(SHAPE_PACKS, pack)) throw new RangeError("Unknown shape pack");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError("Seed must be a 32-bit unsigned integer");
  if (!Number.isInteger(samples) || samples < 1 || samples > MAX_SHAPE_SAMPLES) throw new RangeError("Sample count out of range");
  const catalogue = SHAPE_PACKS[pack];
  const profile = pack === "lab" ? createShapeProfile(catalogue, weights) : null;
  const boards = randomFrom(seed ^ 0xab41421);
  const random = randomFrom(seed);
  const proposals = Array(catalogue.entries.length).fill(0);
  const accepted = Array(proposals.length).fill(0);
  let proposedHands = 0;
  let acceptedHands = 0;
  let timedOutProposals = 0;

  function onProposal(hand) {
    proposedHands++;
    for (const id of hand) proposals[id]++;
  }

  for (let i = 0; i < samples; i++) {
    const board = sampleBoard(boards, densities[i % densities.length]);
    let hand;
    if (profile) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = Array.from({ length: HAND_SIZE }, () => profile.draw(random));
        onProposal(candidate);
        const status = verifyHand(board, candidate, { maxChecks: 120000 });
        if (status === "solvable") {
          hand = candidate;
          break;
        }
        if (status === "timeout") timedOutProposals++;
      }
    } else {
      hand = generateHandV2(board, [], { random, onProposal }).hand;
    }
    if (!hand) continue;
    onAccepted?.(board, hand);
    acceptedHands++;
    for (const id of hand) accepted[id]++;
  }
  return { proposals, accepted, proposedHands, acceptedHands, skipped: samples - acceptedHands, timedOutProposals };
}
