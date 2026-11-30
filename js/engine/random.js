const UINT32 = 2 ** 32;
const multiplier = 6364136223846793005n;

export function seedHex(value) {
  return BigInt.asUintN(64, BigInt(value)).toString(16).padStart(16, "0");
}

export function validSeed(seed) {
  return typeof seed === "string" && /^[0-9a-f]{16}$/.test(seed) && seed.length === 16;
}

export function newSeed() {
  const words = globalThis.crypto.getRandomValues(new Uint32Array(2));
  return seedHex((BigInt(words[0]) << 32n) | BigInt(words[1]));
}

export function pcg32(seed, stream) {
  let state = 0n;
  const increment = BigInt.asUintN(64, (BigInt(stream) << 1n) | 1n);

  function next() {
    const old = state;
    state = BigInt.asUintN(64, old * multiplier + increment);
    const value = Number(BigInt.asUintN(32, ((old >> 18n) ^ old) >> 27n));
    const rotate = Number(old >> 59n);
    return ((value >>> rotate) | (value << ((-rotate) & 31))) >>> 0;
  }

  next();
  state = BigInt.asUintN(64, state + BigInt(seed));
  next();
  return {
    next,
    unit: () => next() / UINT32,
    below(max) {
      if (!Number.isInteger(max) || max < 1 || max > UINT32) throw new RangeError("Invalid random bound");
      const minimum = UINT32 % max;
      let value;
      do { value = next(); } while (value < minimum);
      return value % max;
    },
  };
}

// A deal index and domain select a disjoint PCG stream. No feature probe advances another domain.
const domains = Object.freeze({ objective: 0n, bag: 1n, tie: 2n, opening: 3n, opportunistic: 4n, lineMix: 5n });
export function dealRandom(seed, index, domain) {
  if (!validSeed(seed) || !Number.isSafeInteger(index) || index < 0 || !Object.hasOwn(domains, domain)) {
    throw new TypeError("Invalid deal stream");
  }
  return pcg32(BigInt("0x" + seed), (BigInt(index) << 8n) | domains[domain]);
}
