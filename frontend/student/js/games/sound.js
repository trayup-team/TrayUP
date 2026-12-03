// Zero-asset synthesized retro sound effects (respects global sound mute state).
let audioCtx = null;
let soundEnabled = false;

try {
  soundEnabled = window.localStorage?.getItem("trayup-games-sound") === "on";
} catch (_) {
  soundEnabled = false;
}

export function isSoundEnabled() {
  return soundEnabled;
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  try {
    window.localStorage?.setItem("trayup-games-sound", soundEnabled ? "on" : "off");
  } catch (_) {
    // Ignore storage restrictions.
  }
  return soundEnabled;
}

export function playTone(freq = 520, durationSec = 0.06, type = "triangle", gainValue = 0.06) {
  if (!soundEnabled) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainValue, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  } catch (_) {
    // Ignore audio context autoplay restrictions.
  }
}
