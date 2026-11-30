const keys = ["regular", "line", "allClear", "acceptance"];
const objectives = keys.slice(0, 3);
const profile = (regular, line, allClear, acceptance) => Object.freeze({ regular, line, allClear, acceptance });

export const GENEROUS_PROFILES = Object.freeze({
  balanced: profile(40, 40, 20, 75),
  generous: profile(35, 35, 30, 90),
  veryGenerous: profile(25, 30, 45, 100),
});

export function validProfile(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key) && Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= 100) &&
    objectives.reduce((sum, key) => sum + value[key], 0) === 100;
}

export const generosityId = config => "generosity-v1/" + keys.map(key => config[key]).join("-");
