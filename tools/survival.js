// Standard Kaplan–Meier accounting, with stops from solver/transport limits
// censored at their last accepted move. The game-over event is observed.
export function survivalAtCap(sessions, cap) {
  const timeline = new Map();
  for (const { moves, stop } of sessions) {
    const row = timeline.get(moves) ?? { events: 0, censored: 0 };
    if (stop === "blocked" || stop === "impossible") row.events++;
    else row.censored++;
    timeline.set(moves, row);
  }
  let atRisk = sessions.length;
  let probability = 1;
  let observedUntil = 0;
  let restrictedMean = 0;
  let gameOvers = 0;
  let median = null;
  for (const [time, { events, censored }] of [...timeline].sort(([a], [b]) => a - b)) {
    restrictedMean += (time - observedUntil) * probability;
    probability *= (atRisk - events) / atRisk;
    gameOvers += events;
    atRisk -= events + censored;
    observedUntil = time;
    if (median === null && probability <= .5) median = time;
  }
  const estimable = observedUntil === cap || probability === 0;
  return { median, gameOvers, cap, survivalAtCap: estimable ? probability : null,
    restrictedMean: estimable ? restrictedMean + (cap - observedUntil) * probability : null };
}
