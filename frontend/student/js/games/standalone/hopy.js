/* Client-side script for TrayUP student (hopy). */
(function () {
"use strict";

const W = 540, H = 850, HALF_W = 25;
const BASE_GRAVITY = 1550, BASE_STEER = 760, BASE_BOUNCE = -960;
const SPRITE_DATA = {"robot": "/assets/games/hopy/sprites/robot.png", "platform": "/assets/games/hopy/sprites/platform.png", "spring": "/assets/games/hopy/sprites/spring.png", "thorn": "/assets/games/hopy/sprites/thorn.png", "crumble": "/assets/games/hopy/sprites/crumble.png"};
const AUDIO_DATA = {"quack": "/assets/games/hopy/audio/quack.mp3", "hee": "/assets/games/hopy/audio/hee.mp3", "aaye": "/assets/games/hopy/audio/aaye.mp3", "start": "/assets/games/hopy/audio/start.mp3", "siren": "/assets/games/hopy/audio/siren.mp3", "cat": "/assets/games/hopy/audio/cat.mp3", "fall": "/assets/games/hopy/audio/fall.mp3", "drunk": "/assets/games/hopy/audio/drunk.mp3"};
const DEATH_LINES = ["You made the tutorial look like a final boss.", "That hop had all the commitment of a New Year's resolution.", "Bro aimed for the platform and hit disappointment.", "Your robot has filed for a transfer to a better player.", "You're making the floor look popular.", "You jumped like the platform owed you an apology.", "That was less a leap and more a resignation letter.", "Your vertical limit is measured in regrets.", "You've got the airtime of a dropped phone.", "The platform was two pixels away. Two.", "You made physics look personal.", "Bro treated the launch button like a suggestion.", "Your robot's final words were \"worth a shot.\" They weren't.", "You gave up mid-jump. That's a new one.", "Even the loading screen outlasted you.", "Your run had a beginning, a middle, and no point.", "The floor says thanks for the free real estate.", "You hopped like the ground was a rumor.", "That was a perfect arc — straight into regret.", "Your reflexes are on airplane mode.", "Bro got outplayed by a rectangle.", "You've unlocked \"participation in gravity.\"", "Your robot died confused and slightly damp.", "Someone check if the jump button is even connected.", "You played like the screen was a screensaver.", "That was a speedrun of the first three seconds.", "Your best move was the menu.", "Bro fell so fast the platform got whiplash.", "You gave the abyss a hug. It hugged back.", "Your technique is \"flail and hope.\" It's not working.", "You've got the survival instincts of a bowling pin.", "That jump had no plan and still failed the plan.", "Bro didn't jump, bro leaked downward.", "Your robot would like to speak to HR.", "The platform existed. You chose otherwise.", "You're the reason the tutorial has a tutorial.", "Your record is being held for its own safety.", "That was a beautiful dive into nowhere.", "Bro said \"yeet\" and meant it literally.", "Your jump arc was a cry for help with math.", "You've turned hopping into a medical condition.", "The pit didn't even have to try.", "Your robot's warranty is now a souvenir.", "Bro timed that like a broken clock — wrong twice a day.", "You made gravity look like a personal vendetta.", "That was the shortest career in gaming history.", "Your strategy was confidence. That was the whole strategy.", "Bro hit the ground before the sound effect loaded.", "You've achieved terminal velocity and terminal embarrassment.", "The floor has a restraining order now.", "Your robot lasted one frame too long, honestly.", "Bro got clapped by static geometry.", "You jumped like you were paid per miss.", "Your run was a PSA about gravity.", "The platform was a suggestion. You declined.", "You've got the timing of a microwave on fire.", "Bro's whole build is \"fall with style.\"", "Your robot has entered the \"why bother\" phase.", "That hop was sponsored by despair.", "You're not bad, you're just consistently horizontal.", "Your robot needs a hug and a new operator.", "Bro fumbled a two-button game. Two.", "You gave up before the jump even landed. Impressive.", "The abyss says you're a regular now.", "Your jump height is a rounding error.", "Bro played like the floor called dibs.", "You've unlocked \"immediate regret, no waiting.\"", "Your robot's last thought was \"bold of me to try.\"", "That was a masterclass in choosing the wrong moment.", "The platform saw you coming and still won.", "You've got the grace of a dropped toolbox.", "Bro didn't stick the landing. Bro didn't stick the takeoff.", "Your run was confidence followed by data.", "You jumped into the void with commitment, at least.", "The floor appreciates your loyalty.", "Bro's jump had 0% success and 100% effort. Tragic.", "You've made \"up\" look difficult.", "Your robot has requested reassignment to a puddle.", "That was not a jump, that was a resignation.", "You played like the platforms were a conspiracy theory.", "Bro's airtime is measured in milliseconds and shame.", "You've unlocked \"floor: the early access.\"", "Your jump timing is a work of abstract art.", "The pit has named a wing after you.", "Bro jumped like the sky owed him money and refused to pay.", "You've made a two-second run feel like a documentary.", "Your robot died doing what it loved: nothing productive.", "That was the hop equivalent of a shrug.", "You've got the altitude of a speed bump.", "Bro didn't even finish the thought.", "Your run was a warning label, not a game.", "The floor says thanks for keeping it company.", "Bro's reflexes are in another time zone.", "You've unlocked \"gravity: the director's cut.\"", "Your robot has filed for early retirement, permanently.", "That was a perfect demonstration of \"not it.\"", "You jumped like the button was a rumor.", "Bro got out-hopped by a loading bar.", "Your record is in a sealed envelope for everyone's sake.", "The platform was right there. This is a pattern now.", "Bro's jump had the arc of a bad decision.", "You've made falling look like a hobby.", "Your robot would like a refund on its legs.", "That was a short story titled \"Anyway, I Tried.\"", "Bro achieved lift-off for exactly no one.", "You've unlocked \"hop: the tragic prequel.\"", "Your reflexes arrived, saw the situation, and left.", "The floor didn't even flinch.", "Bro got humbled by a single polygon.", "You've got the jump range of a houseplant.", "Your run was a brief internship at failure.", "Bro jumped into the void and called it a day.", "You've made easy mode feel theoretical.", "Your robot's obituary is one line and it's a typo.", "That was a masterclass in premature celebration.", "Bro's whole career is \"down.\"", "You've unlocked \"physics: the personal attack.\"", "Your timing is a cry for help in pixel form.", "The platform says you're not its type.", "Bro fell like the ground had a magnet and a grudge.", "You've turned hopping into an extreme sport with no upside.", "Bro's jump was a hostile act against his own robot.", "You've got the momentum of a parked car.", "That was a short hop and a long talk with yourself.", "Bro's run was a cameo.", "Your robot's last words were a dial tone.", "The floor didn't just hug you—it kept you.", "Your warranty expired before your will did.", "Born to hop, destined for the recycling bin—and the bin said no.", "Your spare parts will be recycled into something with a future.", "Speedrunning natural selection—and finally winning something.", "The platform was two pixels away. Your next of kin has been notified.", "Bro's obituary: \"Fell short.\" Literally.", "You gave the abyss a hug. The abyss is now your emergency contact.", "That was less a jump and more a formal resignation from living.", "The pit says you're a regular now. It has a loyalty card.", "Your robot has filed for early retirement—six feet early.", "Bro got out-hopped by mortality.", "You've unlocked \"hop: the posthumous edition.\"", "Your reflex arc is a flatline.", "The floor didn't even flinch. It's seen your kind before.", "Bro's jump had the arc of a eulogy.", "You achieved terminal velocity and terminal everything else.", "Your record is being held for the reading of the will.", "The platform saw you coming and still won. The platform is not sorry.", "Bro's run was a cameo in his own funeral.", "Your robot's final words were \"worth a shot.\" The shot was not worth it.", "You've turned hopping into a medical condition with a prognosis.", "The abyss has named a wing after you. The wing is the morgue.", "Bro fell like the ground had a magnet, a grudge, and a plan.", "Your jump was a cry for help. Help declined.", "The floor missed you. Now it doesn't have to.", "Bro's airtime is measured in milliseconds and memorial services.", "You've got the altitude of a tombstone.", "That was a short hop and a long obituary.", "Bro's reflexes are sponsored by the afterlife.", "You've unlocked \"gravity: the funeral edition.\"", "Your robot has requested a new body and a new next of kin.", "Bro's jump was a love letter to the floor. The floor kept it.", "You've made falling look like a family tradition.", "The pit says hi and thanks for the permanent residency.", "Bro's run was a warning label with a toe tag.", "Your timing is a cry for help in pixel form. The pixels called for help.", "The platform was closer than your remaining lifespan.", "Bro fell with the confidence of someone who'd already made peace.", "You've made the floor look ambitious. The floor is now your landlord.", "Bro didn't jump; he negotiated with gravity and lost the deposit.", "Bro's whole career is \"down,\" and also \"done.\"", "You've unlocked \"hop: the early grave edition, now with extra grave.\"", "Your reflexes showed up just to watch the end.", "Bro got outplayed by the concept of up and the reality of down.", "You've made the floor look like a finish line. It is. Yours.", "Bro's jump had no notes, only condolences.", "That was a short career and a long silence. The silence is for you.", "Bro's robot has entered the find-out phase. It found out.", "You've got the survival rate of a screen door in a hurricane. The hurricane won.", "Your run was a puff of smoke and a shrug. The smoke was your robot.", "Bro fell so hard the screen shook out of respect. It was a moment of silence.", "You've unlocked \"hop: no survivors, including the hopper.\"", "Your reflexes are on a coffee break. The break is permanent.", "Bro's robot would like a moment of silence. It got one. It's dead.", "You've made gravity look like a hobby of yours. It's a lifestyle now.", "That was a perfect run if the goal was down and the reward was a funeral.", "Bro's jump was short, sad, and oddly confident. The confidence was posthumous.", "Your robot has requested an operator with depth perception and a conscience.", "Bro's run was a cameo in someone else's game. The someone else is the grim reaper.", "You've unlocked \"hop: the tragedy in one act, no intermission, no refunds.\"", "Your timing is a bold interpretation of \"now.\" The now was too late.", "Bro fell like the ground was a personal goal, and the goal was met.", "You've made the platform feel unappreciated. The platform is fine. You're not.", "That was a brief attempt and a lasting embarrassment. The embarrassment outlived you.", "Bro's robot has entered the find-out phase. It's in the found-out phase now. It's in the ground.", "You've got the jump distance of a dropped napkin. The napkin had a family.", "Bro's run was a short story with a bad ending and no sequel.", "You've unlocked \"hop: no survivors.\" You are the no survivors.", "Your reflexes are fast, your judgment is faster, and your funeral is fastest.", "Bro's jump was a negotiation with gravity that ended in tears and a small ceremony.", "You've made the floor look like a career choice. It's a lifelong one now.", "Bro's robot has requested a new game and a new start. It got a new game. It's called \"the afterlife.\"", "Please stop playing our game.", "Not even your mom is proud of you.", "Maybe the reason dad went for the milk?", "A masterclass in rapid downward acceleration.", "Wow, congratulations on discovering the spacebar.", "My grandma's Wi-Fi router jumps higher than that.", "Did gravity offend you personally?", "Tremendous performance. Truly inspiring.", "You spent more time on the title screen than in the air.", "The platforms were right there, bro. Literally right there.", "10/10 form on that immediate plunge.", "Bro didn't even leave the launch pad.", "Did you play with your eyes closed?", "Gravity: 1, You: 0.", "Bro didn't even try.", "L + ratio + fell down.", "Your lifespan was shorter than a free trial.", "Speedrunning natural selection, are we?", "The floor missed you. Thanks for giving it a hug.", "Your warranty expired before you even hit the ground.", "Born to hop, destined to become scrap metal in 3 seconds.", "Your primary function appears to be terminal velocity.", "Don't worry, your spare parts will be recycled into a smarter robot.", "Even lemmings put up more of a fight.", "That wasn't a jump, that was a calculated cry for help.", "500 points! Here's your medal made of participation ribbons.", "So close to being average, yet so far.", "Bro thought he was him for exactly 8 seconds.", "Look at you, surviving past the tutorial. Want a cookie?", "Almost made it to a respectable score. Almost.", "You dodged three platforms just to faceplant into the fourth. Genius.", "The spikes didn't even have to move to get you.", "Halfway to decent, 100% to disappointed.", "Bro conquered 500 points and decided his work here was done.", "That was definitely one of the runs of all time.", "Skill issue. Not even close to 1500.", "Bro fell off right when it mattered.", "Choked before reaching a real score.", "You climbed just high enough for the fall to really hurt.", "All that struggle just to become a stain at altitude.", "Congratulations! You delayed the inevitable by a whole 20 seconds.", "Hope is dangerous. Gravity cured it quickly.", "Imagine fighting for your life only to choke before 1500.", "You gave your fans 10 seconds of false hope.", "The spikes were getting lonely anyway. Thanks for dropping in.", "A tragic, prolonged waste of electricity.", "Your death was recorded for quality assurance. Nobody will watch it.", "You fought bravely. You died stupidly.", "1500+! I'd tell you to go outside, but you probably forgot what the sun looks like.", "Alright show-off, save some altitude for the rest of us.", "NASA called, they want their satellite back.", "Okay, fine, you're cracked. Now please take a shower.", "1500+ score? Bro found the sweat button.", "Legitimate gamer detected. Insane height!", "Respect earned. You actually reached the stratosphere.", "A godly ascent. Still died at the end though.", "1500+! Even Icarus is taking notes on your spectacular incineration.", "You flew so high your asphyxiation was scientifically impressive.", "You died among the stars. Still dead, but at least with a view.", "Astronomers discovered a new crater today. It has your face on it.", "Peak performance. A shame there was nobody alive up here to see it.", "They'll put your name in the history books... under 'Unsolved Disappearances'.", "Ascended beyond mortal limits, straight into the cosmic incinerator."];
const MEME_TEXTS = ["cap", "go touch grass vro", "sheesh", "you're cooked vro", "really?", "calculated?", "blaming the lag?", "nice aim lol", "don't choke now", "voided warranty", "0% survival odds", "inevitable", "prolonging the pain", "don't look down", "scrap metal incoming", "sigma", "let him cook", "gigachad", "get ratioed", "hop hop hop", "main character energy", "bro really did that"];

const COLOR_SCHEMES = [
  { bg: [8, 9, 12], a1: "#6366f1", a2: "#38bdf8" },
  { bg: [10, 13, 20], a1: "#818cf8", a2: "#2dd4bf" },
  { bg: [6, 18, 14], a1: "#10b981", a2: "#6ee7b7" },
  { bg: [15, 10, 28], a1: "#a855f7", a2: "#f472b6" },
  { bg: [4, 4, 7], a1: "#c084fc", a2: "#38bdf8" }
];

const PLAT = { NORMAL: 0, MOVING: 1, CRUMBLE: 2, RAINBOW: 3, THORN: 4, MEME: 5 };
const MODE_NAMES = ["BUTTONS", "SWIPE", "GYRO"];

// Load real Godot sprites & pre-tint platform variants
const imgs = {};
const tinted = {};
function makeTinted(img, hex) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 104;
  c.height = img.naturalHeight || 20;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = hex;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(img, 0, 0);
  return c;
}
Object.entries(SPRITE_DATA).forEach(([k, src]) => {
  const im = new Image();
  im.onload = () => {
    if (k === "platform") {
      tinted[PLAT.NORMAL] = makeTinted(im, "#f8fafc");
      tinted[PLAT.MOVING] = makeTinted(im, "#34d399");
      tinted[PLAT.MEME] = makeTinted(im, "#fbbf24");
    } else if (k === "crumble") {
      tinted[PLAT.CRUMBLE] = makeTinted(im, "#d6d3d1");
    }
  };
  im.src = src;
  imgs[k] = im;
});

// Real Godot MP3 audio pool (WebAudio + HTMLAudio fallback)
let audioCtx = null;
const buffers = {};
let audioReady = false;
let soundOn = true;
function unlockAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  if (!audioReady) {
    audioReady = true;
    Object.entries(AUDIO_DATA).forEach(([k, uri]) => {
      fetch(uri)
        .then((r) => r.arrayBuffer())
        .then((ab) => audioCtx && audioCtx.decodeAudioData(ab))
        .then((buf) => { if (buf) buffers[k] = buf; })
        .catch(() => {});
    });
  }
}
function playSfx(key, rate) {
  if (!soundOn) return;
  unlockAudio();
  const r = rate || 1.0;
  if (audioCtx && buffers[key]) {
    try {
      const s = audioCtx.createBufferSource();
      s.buffer = buffers[key];
      s.playbackRate.value = r;
      const g = audioCtx.createGain();
      g.gain.value = 0.85;
      s.connect(g); g.connect(audioCtx.destination);
      s.start(0);
      return;
    } catch (_) {}
  }
  try {
    const a = new Audio(AUDIO_DATA[key]);
    a.playbackRate = r;
    a.volume = 0.85;
    a.play().catch(() => {});
  } catch (_) {}
}
const BOUNCE_POOL = ["quack", "hee", "aaye"];
function playBounceSfx() {
  let k = BOUNCE_POOL[Math.floor(score / 100) % BOUNCE_POOL.length];
  if (Math.random() < 0.22) k = BOUNCE_POOL[Math.floor(Math.random() * BOUNCE_POOL.length)];
  const pitch = Math.min(1.85, Math.max(0.95, 1.0 + Math.floor(combo / 3) * 0.07));
  playSfx(k, pitch);
}

// Deterministic skyline for Biome 1 (exact biome_background.gd seed=42)
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; };
}
const skylineBuildings = [];
(function initSkyline() {
  const r = lcg(42);
  let cx = 10;
  while (cx < 530) {
    const bw = 48 + r() * 34;
    const bh = 160 + r() * 200;
    const hasAnt = r() > 0.4;
    const wins = [];
    const cols = Math.floor(bw / 14), rows = Math.floor(bh / 22);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (r() > 0.55) wins.push([col * 14 + 8, row * 22 + 12]);
      }
    }
    skylineBuildings.push({ x: cx, w: bw, h: bh, hasAnt, wins });
    cx += bw + 6 + r() * 10;
  }
})();

// DOM refs
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const hudTop = document.getElementById("hud-top");
const hudScore = document.getElementById("hud-score");
const hudBest = document.getElementById("hud-best");
const hudBanners = document.getElementById("hud-banners");
const touchBar = document.getElementById("touch-bar");
const padLeft = document.getElementById("pad-left");
const padRight = document.getElementById("pad-right");
const screenTitle = document.getElementById("screen-title");
const screenPause = document.getElementById("screen-pause");
const screenDeath = document.getElementById("screen-death");
const titleBest = document.getElementById("title-best");
const btnPauseMode = document.getElementById("btn-pause-mode");
const btnPauseMute = document.getElementById("btn-pause-mute");
const deathNewBest = document.getElementById("death-new-best");
const deathScore = document.getElementById("death-score");
const deathBest = document.getElementById("death-best");
const deathRoast = document.getElementById("death-roast");

let bestScore = Number(localStorage.getItem("hopy_best_score") || 0);
let controlMode = Number(localStorage.getItem("hopy_control_mode") || 0) % 3;

const keys = { left: false, right: false };
let touchLeft = false, touchRight = false, swipeSteer = 0, dragging = false, lastDragX = 0, gyroSteer = 0;

let state = "title"; // title, playing, paused, dead
let score = 0, combo = 0;
let currentBiome = 0, targetBiome = 0, biomeFade = 1.0;
let bgRgb = [...COLOR_SCHEMES[0].bg];
let animTime = 0, satX = -60, shootTimer = 0, shootActive = false, shootProg = 0, shootStart = [100, 120];

let reachedDrunk = false, reachedInvert = false, nextRandomScore = 1200;
let drunkWarn = 0, drunkLeft = 0, invertWarn = 0, invertLeft = 0, drunkTimer = 0;
let memeCardText = "", memeCardTimer = 0;

let camY = H / 2, startY = H / 2 + 80, highestSpawnedY = H / 2 + 180;
let platformCount = 0, lastSpawnX = W / 2, platsSinceSpike = 10;
let shake = 0, flashCol = null, flashAlpha = 0;
let robot = null, platforms = [], spikeBalls = [], particles = [];
const stars = Array.from({ length: 48 }, () => ({
  x: Math.random() * W, y: Math.random() * H, r: Math.random() < 0.3 ? 2 : 1, a: 0.25 + Math.random() * 0.6, s: 0.12 + Math.random() * 0.3
}));

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function syncModeUI() {
  const name = MODE_NAMES[controlMode];
  btnPauseMode.textContent = `CONTROL: ${name}`;
  touchBar.style.display = (state === "playing" && controlMode === 0) ? "flex" : "none";
}
function cycleControlMode() {
  controlMode = (controlMode + 1) % 3;
  localStorage.setItem("hopy_control_mode", String(controlMode));
  if (controlMode === 2 && typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
    DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  syncModeUI();
}
window.addEventListener("deviceorientation", (e) => {
  if (typeof e.gamma === "number") {
    const dead = 1.5, maxT = 18.0;
    if (Math.abs(e.gamma) < dead) gyroSteer = 0;
    else gyroSteer = clamp((e.gamma - Math.sign(e.gamma) * dead) / (maxT - dead), -1, 1);
  }
});

function effGravity() { return BASE_GRAVITY + clamp(score / 1000, 0, 1) * 280; }
function effSteer() { return BASE_STEER + clamp(score / 1000, 0, 1) * 180; }
function effBounce() {
  const d = clamp(score / 1000, 0, 1);
  let v = d <= 0 ? BASE_BOUNCE : -Math.sqrt(2 * effGravity() * 297);
  if (drunkLeft > 0) v *= 1.10;
  return v;
}

function spawnParticles(x, y, col, count, spd) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(40, spd || 200);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.22, 0.55), max: 0.55, sz: rand(3, 6), col });
  }
}

function makePlatform(x, y, type, scaleX) {
  const diff = clamp(score / 1000, 0, 1);
  const dir = Math.random() > 0.5 ? 1 : -1;
  const baseSpeed = rand(145 + diff * 55, 245 + diff * 85);
  // Unique patrol bounds per tile so they don't all bounce off the exact same robotic walls
  const padL = rand(62, 135);
  const padR = rand(62, 135);
  const leftLimit = Math.min(x - 40, padL);
  const rightLimit = Math.max(x + 40, W - padR);
  const p = {
    x, y, w: Math.round(104 * (scaleX || 1)), h: 20, scaleX: scaleX || 1,
    type, dir,
    speed: baseSpeed,
    baseSpeed,
    vx: dir * baseSpeed * rand(0.7, 1.15),
    targetSpeed: baseSpeed,
    thinkT: rand(0.35, 1.25),
    pauseT: 0,
    wavePhase: rand(0, Math.PI * 2),
    waveFreq: rand(2.2, 4.8),
    leftLimit: clamp(leftLimit, 58, W / 2 - 30),
    rightLimit: clamp(rightLimit, W / 2 + 30, W - 58),
    isMovingThorn: false, isErratic: false, hasJuked: false, jukeT: 0, jukeStartX: x, jukeTargetX: x,
    broken: false, crumbleT: 0
  };
  platforms.push(p);
  return p;
}

function pickType() {
  if (platformCount <= 3) return PLAT.NORMAL;
  if (platformCount === 4) return PLAT.MOVING;
  const d = clamp(score / 1000, 0, 1), r = Math.random();
  const m = 0.24 + d * 0.08, c = 0.10 + d * 0.03, s = 0.16;
  const t = score >= 500 ? 0.18 + d * 0.07 : score >= 300 ? 0.06 + d * 0.02 : 0.02;
  const me = 0.05;
  if (r < m) return PLAT.MOVING;
  if (r < m + c) return PLAT.CRUMBLE;
  if (r < m + c + s) return PLAT.RAINBOW;
  if (r < m + c + s + t) return PLAT.THORN;
  if (r < m + c + s + t + me) return PLAT.MEME;
  return PLAT.NORMAL;
}

function erraticChance() { return Math.sin(score * 0.024) >= 0 ? 0.52 : 0.16; }

function centerBiasedX(minX, maxX) {
  const cx = W / 2, roll = Math.random();
  if (roll < 0.48) return lastSpawnX < cx ? rand(cx + 40, maxX) : rand(minX, cx - 40);
  if (roll < 0.70) return lastSpawnX < cx ? rand(maxX - 45, maxX) : rand(minX, minX + 45);
  return rand(cx - 75, cx + 75);
}

function isAboveAnyPlatform(cx, cy) {
  for (const p of platforms) {
    if (p.broken) continue;
    if (cy <= p.y + 40 && cy >= p.y - 280) {
      if (p.type === PLAT.MOVING) {
        if (cx >= p.leftLimit - 50 && cx <= p.rightLimit + 50) return true;
      } else if (Math.abs(cx - p.x) < p.w / 2 + 25) return true;
    }
  }
  return false;
}

function spawnNext() {
  platformCount++;
  const type = pickType();
  let willSpike = false;
  if (score >= 200 && type !== PLAT.THORN && platsSinceSpike >= 2) {
    const ch = score >= 500 ? 0.42 + clamp((score - 500) / 1000, 0, 1) * 0.15 : 0.30 + clamp((score - 200) / 300, 0, 1) * 0.12;
    if (Math.random() < ch) willSpike = true;
  }
  let gap = rand(100, 145);
  if (type === PLAT.CRUMBLE) gap = rand(90, 120);
  else if (type === PLAT.RAINBOW) gap = rand(115, 140);
  else if (willSpike) gap = rand(160, 175);
  highestSpawnedY -= gap;

  const minX = 90, maxX = W - 90, cx = W / 2;
  const spawnX = centerBiasedX(minX, maxX);
  const diff = clamp(score / 1000, 0, 1);
  let sx = 1.0;
  if (platformCount > 6) {
    const sr = Math.random();
    if (sr < 0.15 + diff * 0.15) sx = 0.95;
    else if (sr < 0.40) sx = 1.10;
  }

  const prevX = lastSpawnX;
  if (type === PLAT.THORN) {
    const safeType = Math.random() < 0.35 ? PLAT.MOVING : PLAT.NORMAL;
    const safe = makePlatform(spawnX, highestSpawnedY, safeType, sx);
    if (safeType === PLAT.NORMAL && platformCount > 4 && Math.random() < erraticChance()) safe.isErratic = true;
    let tx = spawnX < cx ? rand(cx + 65, maxX) : rand(minX, cx - 65);
    if (Math.abs(tx - spawnX) < 140) tx = spawnX < cx ? cx + 120 : cx - 120;
    const thorn = makePlatform(tx, highestSpawnedY, PLAT.THORN, sx);
    if (score >= 500 && Math.random() < 0.55) { thorn.isMovingThorn = true; thorn.baseSpeed = rand(135, 225); thorn.speed = thorn.baseSpeed; thorn.targetSpeed = thorn.baseSpeed; thorn.vx = thorn.dir * thorn.baseSpeed; }
    lastSpawnX = spawnX;
  } else {
    const p = makePlatform(spawnX, highestSpawnedY, type, sx);
    if (type === PLAT.NORMAL && platformCount > 4 && Math.random() < erraticChance()) p.isErratic = true;
    lastSpawnX = spawnX;
  }

  if (willSpike) {
    const by = highestSpawnedY + gap * 0.28;
    const midX = (prevX + spawnX) / 2;
    const cands = [midX, midX + 25, midX - 25, cx, cx - 35, cx + 35, spawnX + 95, spawnX - 95];
    let placed = false;
    for (const bx of cands) {
      if (bx < 40 || bx > W - 40) continue;
      if (Math.abs(bx - spawnX) < 55 || Math.abs(bx - prevX) < 55) continue;
      if (isAboveAnyPlatform(bx, by)) continue;
      spikeBalls.push({
        x: bx, y: by, initX: bx, initY: by, t: Math.random() * Math.PI * 2, rot: 0,
        hSpeed: score >= 500 && Math.random() < 0.40 ? rand(45, 75) : 0,
        hRange: rand(40, 75), dir: Math.random() > 0.5 ? 1 : -1
      });
      placed = true; break;
    }
    platsSinceSpike = placed ? 0 : platsSinceSpike + 1;
  } else if (score >= 200) platsSinceSpike++;
}

function startGame() {
  unlockAudio();
  playSfx("start", 1.0);
  state = "playing";
  score = 0; combo = 0;
  currentBiome = 0; targetBiome = 0; biomeFade = 1.0;
  bgRgb = [...COLOR_SCHEMES[0].bg];
  reachedDrunk = false; reachedInvert = false; nextRandomScore = 1200;
  drunkWarn = 0; drunkLeft = 0; invertWarn = 0; invertLeft = 0; drunkTimer = 0;
  memeCardText = ""; memeCardTimer = 0;
  shake = 0; flashAlpha = 0;
  platforms = []; spikeBalls = []; particles = [];
  platformCount = 0; platsSinceSpike = 10;

  camY = H / 2;
  robot = {
    x: W / 2, y: H / 2 + 80, vx: 0, vy: BASE_BOUNCE,
    rot: 0, flipT: 0, sx: 1, sy: 1, squashT: 0.16,
    dead: false, fallDeath: false, fallT: 0, lastBounce: -1
  };
  startY = robot.y;
  highestSpawnedY = H / 2 + 180;
  lastSpawnX = W / 2;
  makePlatform(W / 2, highestSpawnedY, PLAT.NORMAL, 1.6);
  for (let i = 0; i < 12; i++) spawnNext();

  screenTitle.classList.add("hidden");
  screenPause.classList.add("hidden");
  screenDeath.classList.add("hidden");
  hudTop.style.display = "flex";
  canvas.classList.remove("drunk-wobble");
  syncModeUI();
  renderHud();
}

let deathBag = [];
let lastDeathLine = "";
function nextDeathLine() {
  if (!deathBag.length) {
    deathBag = DEATH_LINES.slice();
    for (let i = deathBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = deathBag[i]; deathBag[i] = deathBag[j]; deathBag[j] = tmp;
    }
    if (deathBag.length > 1 && deathBag[deathBag.length - 1] === lastDeathLine) {
      const swap = deathBag[0];
      deathBag[0] = deathBag[deathBag.length - 1];
      deathBag[deathBag.length - 1] = swap;
    }
  }
  lastDeathLine = deathBag.pop();
  return lastDeathLine;
}

function endGame() {
  if (state === "dead") return;
  state = "dead";
  playSfx("cat", 1.0);
  const isNewBest = score > bestScore && score > 0;
  if (score > bestScore) {
    bestScore = score;
    localStorage.setItem("hopy_best_score", String(bestScore));
  }
  deathScore.textContent = String(score);
  deathBest.textContent = String(bestScore);
  titleBest.textContent = "BEST RECORD: " + bestScore;
  deathNewBest.classList.toggle("hidden", !isNewBest);
  deathRoast.textContent = nextDeathLine();
  touchBar.style.display = "none";
  canvas.classList.remove("drunk-wobble");
  screenDeath.classList.remove("hidden");
}

function killInstant() {
  if (robot.dead) return;
  robot.dead = true;
  shake = 16; flashCol = "rgba(255, 38, 38, 0.6)"; flashAlpha = 1;
  spawnParticles(robot.x, robot.y, "#f43f5e", 22, 280);
  setTimeout(endGame, 400);
}

function startFallDeath() {
  if (robot.dead) return;
  robot.dead = true; robot.fallDeath = true;
  robot.vx = rand(-60, 60); robot.vy = Math.max(robot.vy, 450);
  playSfx("fall", 1.0);
}

function bounceRobot(mult, nowSec) {
  if (nowSec - robot.lastBounce < 0.08) return;
  robot.lastBounce = nowSec;
  robot.vy = effBounce() * mult;
  robot.squashT = 0.16;
  combo++;
  if (mult > 1.1) {
    robot.flipT = 0.45;
    playSfx("hee", 1.35);
    shake = Math.max(shake, 7.5);
    spawnParticles(robot.x, robot.y + 20, "#38bdf8", 18, 250);
    spawnParticles(robot.x, robot.y + 20, "#fbbf24", 12, 220);
  } else {
    playBounceSfx();
    shake = Math.max(shake, 2.2);
    spawnParticles(robot.x, robot.y + 22, "#00f2ff", 8, 130);
  }
}

function renderHud() {
  hudScore.textContent = String(score);
  hudBest.textContent = "BEST: " + bestScore;
  let html = "";
  if (drunkWarn > 0) html += `<div class="warn-card">DRUNK BUFF INCOMING · ${Math.ceil(drunkWarn)}s</div>`;
  else if (drunkLeft > 0) html += `<div class="active-pill drunk">DRUNK BUFF (+10% JUMP) · ${drunkLeft.toFixed(1)}s</div>`;
  if (invertWarn > 0) html += `<div class="warn-card">-999 SOCIAL CREDIT · INVERTING CONTROLS IN ${Math.ceil(invertWarn)}s</div>`;
  else if (invertLeft > 0) html += `<div class="active-pill invert">CONTROLS INVERTED · ${invertLeft.toFixed(1)}s</div>`;
  if (memeCardTimer > 0 && memeCardText) html += `<div class="meme-card">${memeCardText}</div>`;
  if (combo >= 3 && state === "playing") html += `<div class="combo-badge">&#9733; &times;${combo} SUPER COMBO! &#9733;</div>`;
  hudBanners.innerHTML = html;
}

function step(dt, nowSec) {
  animTime += dt;
  if (biomeFade < 1) biomeFade = Math.min(1, biomeFade + dt * 0.6);
  if (targetBiome === 3 || currentBiome === 3) {
    satX += dt * 18;
    if (satX > 600) satX = -60;
  }
  if (targetBiome === 4 || currentBiome === 4) {
    shootTimer += dt;
    if (!shootActive && shootTimer > 3.5) {
      shootTimer = 0; shootActive = true; shootProg = 0;
      shootStart = [rand(40, 380), rand(60, 280)];
    }
    if (shootActive) {
      shootProg += dt * 2.2;
      if (shootProg >= 1) shootActive = false;
    }
  }

  if (state !== "playing") return;

  // Modifier pipeline
  if (drunkWarn > 0) {
    drunkWarn -= dt;
    if (drunkWarn <= 0) {
      drunkWarn = 0; drunkLeft = 8.0;
      playSfx("drunk", 1.0);
      canvas.classList.add("drunk-wobble");
    }
  } else if (drunkLeft > 0) {
    drunkLeft = Math.max(0, drunkLeft - dt);
    if (drunkLeft === 0) canvas.classList.remove("drunk-wobble");
  }
  if (invertWarn > 0) {
    invertWarn -= dt;
    if (invertWarn <= 0) { invertWarn = 0; invertLeft = 5.0; }
  } else if (invertLeft > 0) {
    invertLeft = Math.max(0, invertLeft - dt);
  }
  if (memeCardTimer > 0) memeCardTimer = Math.max(0, memeCardTimer - dt);

  // Smooth bg color
  const tb = COLOR_SCHEMES[targetBiome].bg;
  for (let i = 0; i < 3; i++) bgRgb[i] += (tb[i] - bgRgb[i]) * Math.min(1, dt * 2.0);
  shake = shake > 0.05 ? shake * Math.max(0, 1 - 12 * dt) : 0;
  flashAlpha = Math.max(0, flashAlpha - dt * 2.5);

  if (robot.fallDeath) {
    robot.vy += BASE_GRAVITY * 1.4 * dt;
    robot.x += robot.vx * dt; robot.y += robot.vy * dt;
    robot.rot += 15 * dt; robot.fallT += dt;
    if (robot.fallT >= 1.55) { shake = 8; endGame(); }
    return;
  }
  if (robot.dead) { robot.rot += 15 * dt; return; }

  const prevY = robot.y;
  robot.vy += effGravity() * dt;

  let axis = 0;
  if (keys.left || touchLeft) axis -= 1;
  if (keys.right || touchRight) axis += 1;
  if (axis === 0 && controlMode === 1) axis = swipeSteer;
  if (axis === 0 && controlMode === 2) axis = Math.abs(gyroSteer) > 0.02 ? gyroSteer : swipeSteer;
  if (!dragging) swipeSteer *= Math.max(0, 1 - 4.2 * dt);

  if (invertLeft > 0) axis = -axis;
  let sway = 0;
  if (drunkLeft > 0) { drunkTimer += dt * 3.2; sway = Math.sin(drunkTimer) * 90; }
  robot.vx = axis * effSteer() + sway;
  robot.x += robot.vx * dt;
  robot.y += robot.vy * dt;

  if (robot.x <= -HALF_W) robot.x = W + HALF_W;
  else if (robot.x >= W + HALF_W) robot.x = -HALF_W;

  if (robot.flipT > 0) {
    robot.flipT = Math.max(0, robot.flipT - dt);
    robot.rot += Math.PI * 4.4 * dt;
  } else {
    const tRot = axis * 0.15 + (drunkLeft > 0 ? Math.sin(drunkTimer * 1.8) * 0.18 : 0);
    robot.rot += (tRot - robot.rot) * Math.min(1, dt * 14);
  }
  if (robot.squashT > 0) {
    robot.squashT = Math.max(0, robot.squashT - dt);
    const u = robot.squashT / 0.16;
    robot.sx = 1 + Math.sin(u * Math.PI) * 0.24;
    robot.sy = 1 - Math.sin(u * Math.PI) * 0.24;
  } else { robot.sx = 1; robot.sy = 1; }

  for (const p of platforms) {
    if (p.broken) { p.crumbleT += dt; p.y += 180 * dt; continue; }
    if (p.type === PLAT.MOVING || p.isMovingThorn) {
      // Human-like organic motion: smooth momentum, random speed bursts, hesitations & mid-flight fake-outs
      p.thinkT -= dt;
      if (p.pauseT > 0) {
        p.pauseT -= dt;
        p.vx += (0 - p.vx) * Math.min(1, dt * 11);
      } else {
        if (p.thinkT <= 0) {
          const mood = Math.random();
          if (mood < 0.22 && p.x > p.leftLimit + 35 && p.x < p.rightLimit - 35) {
            // Fake-out reversal mid-flight
            p.dir = -p.dir;
            p.targetSpeed = p.baseSpeed * rand(1.05, 1.55);
            p.thinkT = rand(0.45, 1.1);
          } else if (mood < 0.42) {
            // Sudden sprint burst
            p.targetSpeed = p.baseSpeed * rand(1.3, 1.7);
            p.thinkT = rand(0.3, 0.75);
          } else if (mood < 0.56) {
            // Brief human hesitation before darting off
            p.pauseT = rand(0.1, 0.26);
            if (Math.random() < 0.45) p.dir = -p.dir;
            p.targetSpeed = p.baseSpeed * rand(1.1, 1.5);
            p.thinkT = rand(0.55, 1.25);
          } else {
            // Natural pace variation
            p.targetSpeed = p.baseSpeed * rand(0.75, 1.35);
            p.thinkT = rand(0.5, 1.35);
          }
        }
        const organicWave = 1 + Math.sin(nowSec * p.waveFreq + p.wavePhase) * 0.16;
        const desiredVx = p.dir * p.targetSpeed * organicWave;
        p.vx += (desiredVx - p.vx) * Math.min(1, dt * 6.5);
      }
      p.x += p.vx * dt;
      if (p.x <= p.leftLimit) {
        p.x = p.leftLimit;
        p.dir = 1;
        p.vx = Math.abs(p.vx) * rand(0.55, 0.95);
        p.targetSpeed = p.baseSpeed * rand(0.9, 1.45);
      } else if (p.x >= p.rightLimit) {
        p.x = p.rightLimit;
        p.dir = -1;
        p.vx = -Math.abs(p.vx) * rand(0.55, 0.95);
        p.targetSpeed = p.baseSpeed * rand(0.9, 1.45);
      }
    }
    if (p.isErratic && !p.hasJuked) {
      if (p.jukeT > 0) {
        p.jukeT += dt;
        const u = clamp((p.jukeT - 0.06) / 0.16, 0, 1);
        if (u > 0) p.x = p.jukeStartX + (p.jukeTargetX - p.jukeStartX) * (1 - Math.pow(1 - u, 3));
        if (u >= 1) { p.hasJuked = true; p.jukeT = 0; }
      } else {
        const dy = p.y - robot.y, dx = Math.abs(p.x - robot.x);
        if (dy > 20 && dy < 165 && dx < 110 && robot.vy > -100) {
          p.jukeT = 0.001; p.jukeStartX = p.x;
          let dir = p.x < W / 2 ? 1 : -1;
          if (Math.random() < 0.35) dir = -dir;
          p.jukeTargetX = clamp(p.x + rand(100, 155) * dir, p.leftLimit, p.rightLimit);
        }
      }
    }

    if (robot.vy >= -20) {
      const footPrev = prevY + 24, footNow = robot.y + 24, top = p.y - 10;
      const hw = p.type === PLAT.THORN ? 44 * p.scaleX + 8 : p.w / 2 + 16;
      if (footPrev <= top + 18 && footNow >= top - 4 && Math.abs(robot.x - p.x) <= hw) {
        robot.y = p.y - 28;
        if (p.type === PLAT.THORN) { killInstant(); return; }
        if (p.type === PLAT.RAINBOW) bounceRobot(1.5, nowSec);
        else if (p.type === PLAT.CRUMBLE) {
          bounceRobot(1.0, nowSec); p.broken = true; shake = Math.max(shake, 4);
          spawnParticles(p.x, p.y, "#d6d3d1", 12, 180);
        } else if (p.type === PLAT.MEME) {
          bounceRobot(1.0, nowSec);
          playSfx("aaye", 1.0);
          memeCardText = MEME_TEXTS[Math.floor(Math.random() * MEME_TEXTS.length)];
          memeCardTimer = 1.6;
        } else bounceRobot(1.0, nowSec);
        break;
      }
    }
  }

  for (const sb of spikeBalls) {
    sb.t += dt * 3.2;
    sb.y = sb.initY + Math.sin(sb.t) * 14;
    sb.rot += 2.4 * dt;
    if (sb.hSpeed > 0) {
      sb.x += sb.hSpeed * sb.dir * dt;
      if (sb.x > sb.initX + sb.hRange) { sb.x = sb.initX + sb.hRange; sb.dir = -1; }
      else if (sb.x < sb.initX - sb.hRange) { sb.x = sb.initX - sb.hRange; sb.dir = 1; }
    }
    const dx = robot.x - sb.x, dy = robot.y - sb.y;
    if (dx * dx + dy * dy < 34 * 34) { killInstant(); return; }
  }

  if (robot.y < camY) camY += (robot.y - camY) * Math.min(1, 8.5 * dt);

  const ns = Math.max(0, Math.floor((startY - robot.y) / 10));
  if (ns > score) {
    score = ns;
    const nb = Math.min(Math.floor(score / 250), COLOR_SCHEMES.length - 1);
    if (nb !== targetBiome) { currentBiome = targetBiome; targetBiome = nb; biomeFade = 0; }
    if (score >= 500 && !reachedDrunk) { reachedDrunk = true; drunkWarn = 3.0; }
    if (score >= 700 && !reachedInvert) { reachedInvert = true; invertWarn = 3.0; playSfx("siren", 1.0); }
    if (reachedInvert && score >= nextRandomScore) {
      nextRandomScore += 500;
      if (drunkWarn <= 0 && drunkLeft <= 0 && invertWarn <= 0 && invertLeft <= 0) {
        if (Math.random() < 0.5) drunkWarn = 3.0;
        else { invertWarn = 3.0; playSfx("siren", 1.0); }
      }
    }
  }

  while (highestSpawnedY > camY - H / 2 - 750) spawnNext();
  const cullY = camY + H / 2 + 160;
  platforms = platforms.filter((p) => p.y < cullY && (!p.broken || p.crumbleT < 0.45));
  spikeBalls = spikeBalls.filter((b) => b.y < cullY);

  if (robot.y > camY + H / 2 + 15) startFallDeath();

  for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 420 * dt; pt.life -= dt; }
  particles = particles.filter((pt) => pt.life > 0);
  renderHud();
}

function drawBiome(idx, alpha) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (idx === 0) {
    const pulse = 0.10 + Math.sin(animTime * 2) * 0.04;
    ctx.strokeStyle = `rgba(99, 102, 241, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(30, H - 180, W - 60, 180);
    ctx.strokeStyle = "rgba(64, 71, 107, 0.28)";
    [[20,2],[26,1],[W-20,2],[W-26,1]].forEach(([x,lw]) => {
      ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    });
    ctx.strokeStyle = "rgba(99, 102, 241, 0.45)"; ctx.lineWidth = 2;
    for (let y = (animTime * 30) % 120; y < H; y += 120) {
      ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(26, y); ctx.moveTo(W - 26, y); ctx.lineTo(W - 14, y); ctx.stroke();
    }
  } else if (idx === 1) {
    const baseY = H - 60 - ((camY * 0.08) % 40);
    for (const b of skylineBuildings) {
      const by = baseY - b.h;
      ctx.fillStyle = "rgba(13, 18, 31, 0.65)";
      ctx.fillRect(b.x, by, b.w, b.h + 100);
      ctx.strokeStyle = "rgba(38, 51, 82, 0.35)"; ctx.lineWidth = 1;
      ctx.strokeRect(b.x, by, b.w, b.h + 100);
      if (b.hasAnt) {
        const ax = b.x + b.w / 2;
        ctx.strokeStyle = "rgba(46, 212, 191, 0.55)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(ax, by); ctx.lineTo(ax, by - 28); ctx.stroke();
        const ba = 0.5 + Math.sin(animTime * 4 + b.x) * 0.5;
        ctx.fillStyle = `rgba(255, 64, 89, ${ba})`;
        ctx.beginPath(); ctx.arc(ax, by - 28, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      for (const [wx, wy] of b.wins) {
        if (by + wy < baseY) {
          ctx.fillStyle = Math.floor(wx + wy) % 2 === 0 ? "rgba(46, 212, 191, 0.38)" : "rgba(130, 140, 247, 0.32)";
          ctx.fillRect(b.x + wx, by + wy, 4, 6);
        }
      }
    }
  } else if (idx === 2) {
    const segs = 24, st = W / segs, top = [], bot = [];
    for (let i = 0; i <= segs; i++) {
      const x = i * st;
      const y1 = 220 + Math.sin(x * 0.014 + animTime * 1.2) * 28 + Math.cos(x * 0.022 - animTime * 0.9) * 16;
      const y2 = y1 + 75 + Math.sin(x * 0.01 + animTime * 0.5) * 20;
      top.push([x, y1]); bot.push([x, y2]);
    }
    ctx.fillStyle = "rgba(15, 186, 130, 0.16)";
    ctx.beginPath(); top.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(110, 232, 184, 0.28)"; ctx.lineWidth = 2;
    ctx.beginPath(); top.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
    ctx.strokeStyle = "rgba(31, 89, 71, 0.14)";
    ctx.lineWidth = 18; ctx.beginPath(); ctx.moveTo(30, 440 + Math.sin(animTime * 0.4) * 12); ctx.lineTo(W - 60, 440 + Math.sin(animTime * 0.4) * 12); ctx.stroke();
    ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(80, 620 + Math.cos(animTime * 0.3) * 15); ctx.lineTo(W - 40, 620 + Math.cos(animTime * 0.3) * 15); ctx.stroke();
  } else if (idx === 3) {
    ctx.strokeStyle = "rgba(245, 115, 181, 0.18)"; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(W / 2, H + 280, 434, Math.PI + 0.5, Math.PI * 2 - 0.5); ctx.stroke();
    ctx.strokeStyle = "rgba(168, 84, 247, 0.35)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(W / 2, H + 280, 420, Math.PI + 0.5, Math.PI * 2 - 0.5); ctx.stroke();
    const sy = 160 + Math.sin(animTime * 0.8) * 14;
    ctx.fillStyle = "rgba(217, 224, 242, 0.65)"; ctx.fillRect(satX - 8, sy - 6, 16, 12);
    ctx.fillStyle = "rgba(130, 140, 247, 0.55)"; ctx.fillRect(satX - 26, sy - 4, 15, 8); ctx.fillRect(satX + 11, sy - 4, 15, 8);
    ctx.fillStyle = `rgba(255, 76, 102, ${0.5 + Math.sin(animTime * 5) * 0.5})`;
    ctx.beginPath(); ctx.arc(satX, sy - 8, 2, 0, Math.PI * 2); ctx.fill();
  } else if (idx === 4) {
    ctx.fillStyle = "rgba(191, 133, 252, 0.12)";
    ctx.beginPath(); ctx.arc(W * 0.35, H * 0.28, 110 * (1 + Math.sin(animTime * 0.9) * 0.08), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(56, 189, 247, 0.10)";
    ctx.beginPath(); ctx.arc(W * 0.72, H * 0.55, 130 * (1 + Math.cos(animTime * 0.7) * 0.08), 0, Math.PI * 2); ctx.fill();
    if (shootActive) {
      const dx = 0.8, dy = 0.6;
      const p1x = shootStart[0] + dx * shootProg * 220, p1y = shootStart[1] + dy * shootProg * 220;
      const sa = 1 - Math.abs(shootProg - 0.5) * 2;
      ctx.strokeStyle = `rgba(255,255,255,${sa})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p1x - dx * 45, p1y - dy * 45); ctx.lineTo(p1x, p1y); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPlatform(p) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (p.broken) ctx.globalAlpha = Math.max(0, 1 - p.crumbleT * 2.5);
  const jx = (p.jukeT > 0 && p.jukeT < 0.08) ? Math.sin(p.jukeT * 180) * 3.5 : 0;
  const dx = p.x + jx, dy = p.y;

  if (p.type === PLAT.THORN && imgs.thorn && imgs.thorn.complete) {
    const w = imgs.thorn.naturalWidth * 0.25 * p.scaleX, h = imgs.thorn.naturalHeight * 0.25;
    ctx.drawImage(imgs.thorn, dx - w / 2, dy - h / 2, w, h);
  } else if (p.type === PLAT.RAINBOW && imgs.spring && imgs.spring.complete) {
    const w = imgs.spring.naturalWidth * 0.50 * p.scaleX, h = imgs.spring.naturalHeight * 0.50;
    ctx.drawImage(imgs.spring, dx - w / 2, dy - h / 2, w, h);
  } else if (p.type === PLAT.CRUMBLE && tinted[PLAT.CRUMBLE]) {
    const c = tinted[PLAT.CRUMBLE], w = c.width * 0.55 * p.scaleX, h = c.height * 0.55;
    ctx.drawImage(c, dx - w / 2, dy - h / 2, w, h);
  } else if (tinted[p.type]) {
    const c = tinted[p.type], w = c.width * 0.185 * p.scaleX, h = c.height * 0.22;
    ctx.drawImage(c, dx - w / 2, dy - h / 2, w, h);
  } else {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(dx - p.w / 2, dy - p.h / 2, p.w, p.h);
  }
  ctx.restore();
}

function drawSpikeBall(sb) {
  ctx.save();
  ctx.translate(sb.x, sb.y);
  ctx.rotate(sb.rot);
  ctx.fillStyle = "rgba(255, 26, 51, 0.18)";
  ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const ang = i * (Math.PI / 4);
    const tx = Math.cos(ang) * 25, ty = Math.sin(ang) * 25;
    const lx = Math.cos(ang - 0.28) * 13.5, ly = Math.sin(ang - 0.28) * 13.5;
    const rx = Math.cos(ang + 0.28) * 13.5, ry = Math.sin(ang + 0.28) * 13.5;
    ctx.fillStyle = "rgb(46, 46, 61)";
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); ctx.lineTo(rx, ry); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgb(255, 38, 64)";
    ctx.beginPath();
    ctx.moveTo(lx + (tx - lx) * 0.45, ly + (ty - ly) * 0.45);
    ctx.lineTo(tx, ty);
    ctx.lineTo(rx + (tx - rx) * 0.45, ry + (ty - ry) * 0.45);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "rgb(31, 33, 46)";
  ctx.beginPath(); ctx.arc(0, 0, 14.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgb(102, 115, 140)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgb(255, 38, 64)";
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgb(255, 179, 191)";
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.beginPath(); ctx.arc(-2, -2, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawRobot(r) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(r.x, r.y);
  ctx.rotate(r.rot);
  const fs = r.fallDeath ? Math.max(0.08, 1 - r.fallT * 0.6) : 1;
  ctx.scale(1.35 * r.sx * fs, 1.35 * r.sy * fs);
  if (r.vy < -120 && !r.dead) {
    ctx.fillStyle = "rgba(0, 242, 255, 0.85)";
    ctx.beginPath(); ctx.moveTo(-6, 21); ctx.lineTo(0, 29 + Math.random() * 4); ctx.lineTo(6, 21); ctx.closePath(); ctx.fill();
  }
  if (imgs.robot && imgs.robot.complete) {
    const rw = imgs.robot.naturalWidth, rh = imgs.robot.naturalHeight;
    ctx.drawImage(imgs.robot, -rw / 2, -rh / 2, rw, rh);
  }
  ctx.restore();
}

function render() {
  const [r, g, b] = bgRgb.map(Math.round);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, W, H);

  if (biomeFade < 1 && currentBiome !== targetBiome) {
    drawBiome(currentBiome, 1 - biomeFade);
    drawBiome(targetBiome, biomeFade);
  } else drawBiome(targetBiome, 1);

  for (const st of stars) {
    const sy = ((st.y - camY * st.s) % H + H) % H;
    ctx.fillStyle = `rgba(226, 232, 240, ${st.a})`;
    ctx.fillRect(st.x, sy, st.r, st.r);
  }

  ctx.save();
  const sx = (Math.random() * 2 - 1) * shake, sy = (Math.random() * 2 - 1) * shake;
  ctx.translate(W / 2 + sx, H / 2 + sy);
  if (drunkLeft > 0) {
    const breath = 1 + Math.sin(drunkTimer * 1.4) * 0.06;
    ctx.scale(breath, breath);
    ctx.rotate(Math.sin(drunkTimer * 0.9) * 0.055);
  }
  ctx.translate(-W / 2, -camY);

  for (const p of platforms) drawPlatform(p);
  for (const sb of spikeBalls) drawSpikeBall(sb);
  if (robot) drawRobot(robot);
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.col;
    ctx.fillRect(pt.x - pt.sz / 2, pt.y - pt.sz / 2, pt.sz, pt.sz);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (flashAlpha > 0 && flashCol) {
    ctx.save(); ctx.globalAlpha = flashAlpha; ctx.fillStyle = flashCol; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
}

// Events
document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
  if (e.key === " " || e.key === "Enter") {
    if (state === "title" || state === "dead") { e.preventDefault(); startGame(); }
  }
  if (e.key === "Escape" || e.key === "p" || e.key === "P") {
    if (state === "playing") { state = "paused"; screenPause.classList.remove("hidden"); }
    else if (state === "paused") { state = "playing"; screenPause.classList.add("hidden"); }
  }
});
document.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
});

function bindPad(el, left) {
  const dn = (e) => { e.preventDefault(); if (left) touchLeft = true; else touchRight = true; el.classList.add("active"); };
  const up = (e) => { e.preventDefault(); if (left) touchLeft = false; else touchRight = false; el.classList.remove("active"); };
  el.addEventListener("pointerdown", dn); el.addEventListener("pointerup", up);
  el.addEventListener("pointerleave", up); el.addEventListener("pointercancel", up);
}
bindPad(padLeft, true); bindPad(padRight, false);

canvas.addEventListener("pointerdown", (e) => {
  if (state !== "playing") return;
  dragging = true; lastDragX = e.clientX;
  if (controlMode === 0) {
    const rect = canvas.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 2) touchLeft = true; else touchRight = true;
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging || state !== "playing") return;
  if (controlMode !== 0) {
    swipeSteer = clamp(swipeSteer + (e.clientX - lastDragX) / 18, -1, 1);
    lastDragX = e.clientX;
  }
});
const upAll = () => { dragging = false; touchLeft = false; touchRight = false; };
canvas.addEventListener("pointerup", upAll); canvas.addEventListener("pointercancel", upAll);

document.getElementById("btn-start").addEventListener("click", startGame);

      const btnHopyExit = document.getElementById("btn-hopy-exit");
      const hopyExitFill = document.getElementById("hopy-exit-fill");
      const hopyExitLbl = document.getElementById("hopy-exit-lbl");
      if (btnHopyExit && hopyExitFill && hopyExitLbl) {
        let hHold = false, hStart = 0, hRaf = 0;
        const cancelHopyExit = () => {
          hHold = false; hStart = 0;
          if (hRaf) { cancelAnimationFrame(hRaf); hRaf = 0; }
          hopyExitFill.style.width = "0%";
          hopyExitLbl.textContent = "Exit";
        };
        const stepHopyExit = (now) => {
          if (!hHold) return;
          const elapsed = now - hStart;
          hopyExitFill.style.width = Math.min(100, (elapsed / 2000) * 100).toFixed(1) + "%";
          if (elapsed >= 2000) {
            hHold = false;
            hopyExitLbl.textContent = "Exiting...";
            window.location.href = "/games";
            return;
          }
          hRaf = requestAnimationFrame(stepHopyExit);
        };
        btnHopyExit.addEventListener("contextmenu", (e) => e.preventDefault());
        btnHopyExit.addEventListener("pointerdown", (e) => {
          e.preventDefault(); e.stopPropagation();
          if (hHold) return;
          hHold = true; hStart = performance.now();
          if (btnHopyExit.setPointerCapture && e.pointerId !== undefined) {
            try { btnHopyExit.setPointerCapture(e.pointerId); } catch (_) {}
          }
          hRaf = requestAnimationFrame(stepHopyExit);
        });
        btnHopyExit.addEventListener("pointerup", cancelHopyExit);
        btnHopyExit.addEventListener("pointercancel", cancelHopyExit);
        btnHopyExit.addEventListener("pointerleave", cancelHopyExit);
      }

      document.getElementById("btn-retry").addEventListener("click", startGame);
document.getElementById("btn-pause").addEventListener("click", () => {
  if (state === "playing") { state = "paused"; screenPause.classList.remove("hidden"); }
});
document.getElementById("btn-resume").addEventListener("click", () => {
  state = "playing"; screenPause.classList.add("hidden");
});
document.getElementById("btn-pause-restart").addEventListener("click", startGame);
btnPauseMode.addEventListener("click", cycleControlMode);
btnPauseMute.addEventListener("click", () => {
  soundOn = !soundOn;
  btnPauseMute.textContent = "SOUND: " + (soundOn ? "ON" : "OFF");
});

titleBest.textContent = "BEST RECORD: " + bestScore;
syncModeUI();
let last = performance.now();
(function loop(ts) {
  const dt = Math.min(0.04, (ts - last) / 1000);
  last = ts;
  step(dt, ts / 1000);
  render();
  requestAnimationFrame(loop);
})(last);
    })();
