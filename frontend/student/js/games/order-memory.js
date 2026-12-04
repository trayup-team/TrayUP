import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

const ITEMS = ["Chai", "Samosa", "Maggi", "Dosa", "Idli", "Coffee"];
const ROUND_LENGTHS = [3, 4, 5, 6, 7, 8];

function createSequences(seed) {
  const random = createSeededRandom(seed);
  return ROUND_LENGTHS.map((length) =>
    Array.from({ length }, () => Math.min(ITEMS.length - 1, Math.floor(random() * ITEMS.length)))
  );
}

export function startOrderMemory(root, { seed, onGameOver, onScore, isPaused }) {
  const sequenceEl = root.querySelector("[data-memory-sequence]");
  const choicesEl = root.querySelector("[data-memory-choices]");
  const hintEl = root.querySelector("[data-game-hint]");
  const scoreEl = root.querySelector("[data-game-score]");
  const roundEl = root.querySelector("[data-memory-round]");
  const sequences = createSequences(seed);
  const selections = [];
  const gameStartedAt = performance.now();
  let lastTapElapsed = -100;
  let round = 0;
  let position = 0;
  let accepting = false;
  let finished = false;
  const timers = [];

  function elapsed() {
    return Math.max(0, Math.round(performance.now() - gameStartedAt));
  }

  function finish(message) {
    if (finished) return;
    finished = true;
    accepting = false;
    timers.forEach(clearTimeout);
    choicesEl.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    hintEl.textContent = message;
    onGameOver({
      selections: selections.slice(),
      elapsed_ms: Math.max(1, elapsed()),
      client_score: Number(scoreEl.textContent || 0)
    });
  }

  function showChoices() {
    sequenceEl.textContent = "Your turn — repeat the order";
    accepting = true;
    choicesEl.querySelectorAll("button").forEach((button) => { button.disabled = false; });
    hintEl.textContent = "Tap the canteen items (or press keys 1–6) in exact order.";
  }

  function showRound() {
    if (round >= sequences.length) {
      finish(`Perfect memory! You completed all ${sequences.length} rounds.`);
      return;
    }
    position = 0;
    accepting = false;
    roundEl.textContent = `Round ${round + 1} of ${sequences.length}`;
    const names = sequences[round].map((index) => ITEMS[index]);
    sequenceEl.textContent = names.join("  →  ");
    hintEl.textContent = "Memorise the order…";
    choicesEl.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    timers.push(setTimeout(() => {
      sequenceEl.textContent = "Get ready…";
      timers.push(setTimeout(showChoices, 550));
    }, Math.max(1600, 2600 - (round * 120))));
  }

  function choose(index) {
    if (!accepting || finished || Boolean(isPaused?.())) return;
    const nowElapsed = elapsed();
    if (position > 0 && nowElapsed - lastTapElapsed < 45) return;
    lastTapElapsed = nowElapsed;

    const entry = { round, item: index, elapsed_ms: nowElapsed };
    selections.push(entry);
    const expected = sequences[round][position];
    if (index !== expected) {
      playTone(190, 0.16, "sawtooth", 0.07);
      scoreEl.textContent = String(selections.length - 1);
      finish(`Not quite! You remembered ${selections.length - 1} items correctly.`);
      return;
    }
    position += 1;
    const newScore = selections.length;
    scoreEl.textContent = String(newScore);
    onScore?.(newScore);
    playTone(480 + (position * 45), 0.06, "sine", 0.06);

    if (position >= sequences[round].length) {
      round += 1;
      if (round >= sequences.length) {
        finish("Perfect memory! You completed every order.");
      } else {
        accepting = false;
        choicesEl.querySelectorAll("button").forEach((button) => { button.disabled = true; });
        hintEl.textContent = "Round complete! Get ready for the next order.";
        timers.push(setTimeout(showRound, 650));
      }
    }
  }

  function onKeyDown(event) {
    const digit = Number.parseInt(event.key, 10);
    if (digit >= 1 && digit <= ITEMS.length) {
      choose(digit - 1);
    }
  }

  choicesEl.innerHTML = ITEMS.map((item, index) => `
    <button type="button" class="memory-choice" data-memory-item="${index}" disabled>
      <span>${item}</span><small style="display:block;font-size:11px;opacity:.65;font-weight:600">[${index + 1}]</small>
    </button>
  `).join("");
  const onClick = (event) => {
    const button = event.target.closest("[data-memory-item]");
    if (!button) return;
    choose(Number(button.dataset.memoryItem));
  };
  choicesEl.addEventListener("click", onClick);
  window.addEventListener("keydown", onKeyDown);
  showRound();

  return () => {
    finished = true;
    accepting = false;
    timers.forEach(clearTimeout);
    choicesEl.removeEventListener("click", onClick);
    window.removeEventListener("keydown", onKeyDown);
  };
}
