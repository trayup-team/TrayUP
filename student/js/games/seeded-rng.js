// Keep this LCG identical to app/services/game_service.py SeededRandom.
export function createSeededRandom(seed) {
  let state = Number.parseInt(String(seed), 16) >>> 0;
  return function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createLocalSeed() {
  const bytes = new Uint32Array(1);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else bytes[0] = Math.floor(Math.random() * 0x100000000);
  return bytes[0].toString(16).padStart(8, "0");
}
