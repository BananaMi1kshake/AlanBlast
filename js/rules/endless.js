export const ENDLESS_MODES = Object.freeze({
  classic: Object.freeze({ title: "Classic", rules: "clear-priority-v1", storageKey: "alanblox.classic.v2" }),
  random: Object.freeze({ title: "Random", rules: "classic-v2-pcg-v1", storageKey: "alanblox.save.v1" }),
});

export const CLEAR_LIMITS = Object.freeze({
  cover: 1800, wide: 6200, immediate: 2600, sequential: 4600, sequenceCover: 1300,
  setup: 4200, suffix: 1100, beam: 3, slice: 12,
});
