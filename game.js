/**
 * Cuckoo Solenoid (G0516)
 * Single-screen 2D HTML5 Canvas + JS puzzle-rhythm game.
 * Procedural clockmaker attic graphics + Web Audio SFX, zero external assets.
 */

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = canvas.width;   // 1120
const H = canvas.height;  // 700

const sound = new SoundEngine();

// ---------------------------------------------------------------------------
// 2D Sprite Collision Helpers
// ---------------------------------------------------------------------------
function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function circleRectOverlap(circle, rect) {
  const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;
  return dx * dx + dy * dy <= circle.radius * circle.radius;
}

// ---------------------------------------------------------------------------
// Level Definitions
// ---------------------------------------------------------------------------
const LEVELS = {
  1: {
    id: 1,
    name: "LEVEL 1: APPRENTICE RIG",
    subtitle: "2-Node Solenoid • Learn Chime Rhythm & Timer Extensions",
    nodeCount: 2,
    totalPasses: 3,
    startTimer: 34.0,
    cleanPassBonus: 5.0,
    pendulumFreq: 1.55, // rad/s multiplier (approx 1 beat every ~1.0s)
    sweetSpotThreshold: 0.24,
    hasWeights: false,
    sequences: [
      [0, 1, 0, 1],
      [0, 0, 1, 1],
      [1, 0, 1, 0],
    ],
  },
  2: {
    id: 2,
    name: "LEVEL 2: CUCKOO CASCADE",
    subtitle: "4-Node Solenoid • Dodge Unsynchronized Cast-Iron Weights",
    nodeCount: 4,
    totalPasses: 4,
    startTimer: 40.0,
    cleanPassBonus: 6.0,
    pendulumFreq: 1.85,
    sweetSpotThreshold: 0.22,
    hasWeights: true,
    sequences: [
      [0, 2, 1, 3, 2],
      [3, 1, 0, 2, 3, 1],
      [1, 3, 2, 0, 1, 2],
      [0, 3, 1, 2, 0, 3],
    ],
  },
};

const ADVANCED_LEVEL_NAMES = [
  "BRASSWORKS",
  "GEAR MAZE",
  "WEIGHTFALL",
  "CHIME FOUNDRY",
  "IRON ORRERY",
  "CLOCKMAKER'S TRIAL",
  "MIDNIGHT ESCAPEMENT",
  "MASTER'S SOLENOID",
];

function createSequence(levelId, passIndex, length, nodeCount) {
  const sequence = [];
  for (let step = 0; step < length; step++) {
    let node = (levelId * 17 + passIndex * 11 + step * 7 + Math.floor((step * step) / 3)) % nodeCount;
    if (node === sequence[step - 1]) node = (node + 1) % nodeCount;
    sequence.push(node);
  }
  return sequence;
}

for (let id = 3; id <= 10; id++) {
  const difficulty = id - 2;
  const totalPasses = 4 + Math.floor(difficulty / 2);
  const sequenceLength = 5 + Math.floor(difficulty / 2);
  LEVELS[id] = {
    id,
    name: `LEVEL ${id}: ${ADVANCED_LEVEL_NAMES[id - 3]}`,
    subtitle: `${sequenceLength}-Step Sequence • ${Math.min(7, 5 + Math.floor(difficulty / 3))} Moving Weights`,
    nodeCount: 4,
    totalPasses,
    startTimer: 40 + difficulty * 2,
    cleanPassBonus: 6 + difficulty * 0.4,
    pendulumFreq: 1.85 + difficulty * 0.1,
    sweetSpotThreshold: Math.max(0.1, 0.22 - difficulty * 0.014),
    hasWeights: true,
    weightCount: Math.min(7, 5 + Math.floor(difficulty / 3)),
    sequences: Array.from({ length: totalPasses }, (_, passIndex) =>
      createSequence(id, passIndex, sequenceLength, 4)
    ),
  };
}

// ---------------------------------------------------------------------------
// Custom Game State
// ---------------------------------------------------------------------------
const gameState = {
  screen: "title", // "title" | "playing" | "level_clear" | "win" | "lose"
  paused: false,
  level: 1,
  score: 0,
  bestScore: 0,
  combo: 1,
  maxCombo: 1,
  shotsFired: 0,
  chimeHits: 0,
  weightJams: 0,
  timer: 34.0,
  maxTimer: 60.0,
  passesLeft: 3,
  totalPasses: 3,
  passIndex: 0,
  passClean: true,
  sequence: [],
  sequenceIndex: 0,
  selectedNode: 0,

  // Pendulum & rhythm state
  pendulumTime: 0,
  pendulumAngle: 0,
  inSweetSpot: false,
  wasInSweetSpot: false,
  lastSwingSign: 1,
  chimeFlash: 0,

  // Entities
  carriages: [],
  pinLocks: [],
  weights: [],
  pulses: [],
  particles: [],
  floatingTexts: [],
  dustMotes: [],

  // UI / Feedback
  timerFlash: 0, // >0 green, <0 red
  shakeTime: 0,
  shakeIntensity: 0,
  keys: {},
  draggingNode: null,
  dragOffsetX: 0,
  dragMoved: false,
  pointerPos: { x: -1, y: -1 },
  uiButtons: [],
};

function loadBestScore() {
  try {
    const score = Number(window.localStorage.getItem("cuckooSolenoidBestScore"));
    return Number.isFinite(score) && score > 0 ? score : 0;
  } catch (error) {
    console.warn("Unable to load the saved best score.", error);
    return 0;
  }
}

function saveBestScore() {
  if (gameState.score <= gameState.bestScore) return;
  gameState.bestScore = gameState.score;
  try {
    window.localStorage.setItem("cuckooSolenoidBestScore", String(gameState.bestScore));
  } catch (error) {
    console.warn("Unable to save the best score.", error);
  }
}

gameState.bestScore = loadBestScore();

// ---------------------------------------------------------------------------
// Pre-rendered Clockmaker Attic Backdrop (Offscreen Canvas)
// ---------------------------------------------------------------------------
const bgCanvas = document.createElement("canvas");
bgCanvas.width = W;
bgCanvas.height = H;
const bgCtx = bgCanvas.getContext("2d");

function buildBackdrop() {
  // Deep walnut attic gradient
  const grad = bgCtx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#1a100a");
  grad.addColorStop(0.5, "#26170e");
  grad.addColorStop(1, "#120a06");
  bgCtx.fillStyle = grad;
  bgCtx.fillRect(0, 0, W, H);

  // Vertical carved wood planks
  for (let x = 0; x < W; x += 56) {
    bgCtx.fillStyle = x % 112 === 0 ? "rgba(0,0,0,0.18)" : "rgba(255,200,140,0.03)";
    bgCtx.fillRect(x, 0, 54, H);
    bgCtx.fillStyle = "rgba(0,0,0,0.35)";
    bgCtx.fillRect(x + 54, 0, 2, H);

    // Subtle wood grain lines
    bgCtx.strokeStyle = "rgba(18, 9, 4, 0.25)";
    bgCtx.lineWidth = 1;
    for (let g = 0; g < 3; g++) {
      const gx = x + 12 + g * 15;
      bgCtx.beginPath();
      bgCtx.moveTo(gx, 0);
      bgCtx.bezierCurveTo(gx + 4, H * 0.33, gx - 4, H * 0.66, gx + 2, H);
      bgCtx.stroke();
    }
  }

  // Attic angled timber rafters at top corners
  bgCtx.fillStyle = "#170d07";
  bgCtx.beginPath();
  bgCtx.moveTo(0, 0);
  bgCtx.lineTo(260, 0);
  bgCtx.lineTo(0, 190);
  bgCtx.closePath();
  bgCtx.fill();

  bgCtx.beginPath();
  bgCtx.moveTo(W, 0);
  bgCtx.lineTo(W - 260, 0);
  bgCtx.lineTo(W, 190);
  bgCtx.closePath();
  bgCtx.fill();

  // Warm attic lantern glow in center
  const lantern = bgCtx.createRadialGradient(W * 0.56, H * 0.44, 30, W * 0.56, H * 0.44, 520);
  lantern.addColorStop(0, "rgba(255, 182, 76, 0.14)");
  lantern.addColorStop(0.5, "rgba(196, 118, 40, 0.05)");
  lantern.addColorStop(1, "rgba(0, 0, 0, 0.55)");
  bgCtx.fillStyle = lantern;
  bgCtx.fillRect(0, 0, W, H);

  // Carved divider between Pendulum Bay (left) and Solenoid Rig (right)
  bgCtx.fillStyle = "#1c1008";
  bgCtx.fillRect(226, 64, 14, H - 108);
  bgCtx.strokeStyle = "#6e4b26";
  bgCtx.lineWidth = 2;
  bgCtx.strokeRect(227, 65, 12, H - 110);

  // Brass corner rivets on divider
  [85, 360, 630].forEach((ry) => {
    bgCtx.fillStyle = "#c99a49";
    bgCtx.beginPath();
    bgCtx.arc(233, ry, 3.5, 0, Math.PI * 2);
    bgCtx.fill();
  });
}
buildBackdrop();

// Initialize ambient dust motes
for (let i = 0; i < 36; i++) {
  gameState.dustMotes.push({
    x: Math.random() * W,
    y: 70 + Math.random() * (H - 120),
    r: 0.8 + Math.random() * 1.8,
    vx: (Math.random() - 0.5) * 10,
    vy: -4 - Math.random() * 8,
    alpha: 0.15 + Math.random() * 0.35,
  });
}

// ---------------------------------------------------------------------------
// Level Initialization
// ---------------------------------------------------------------------------
function startLevel(levelNum, resetScore = false) {
  const cfg = LEVELS[levelNum];
  if (resetScore) {
    gameState.score = 0;
    gameState.maxCombo = 1;
    gameState.shotsFired = 0;
    gameState.chimeHits = 0;
    gameState.weightJams = 0;
  }

  gameState.screen = "playing";
  gameState.paused = false;
  gameState.level = levelNum;
  gameState.combo = 1;
  gameState.timer = cfg.startTimer;
  gameState.passesLeft = cfg.totalPasses;
  gameState.totalPasses = cfg.totalPasses;
  gameState.passIndex = 0;
  gameState.passClean = true;
  gameState.sequence = [...cfg.sequences[0]];
  gameState.sequenceIndex = 0;
  gameState.selectedNode = gameState.sequence[0];

  gameState.pendulumTime = 0;
  gameState.pendulumAngle = 0;
  gameState.inSweetSpot = false;
  gameState.wasInSweetSpot = false;
  gameState.chimeFlash = 0;
  gameState.timerFlash = 0;
  gameState.shakeTime = 0;

  gameState.pulses = [];
  gameState.particles = [];
  gameState.floatingTexts = [];
  gameState.draggingNode = null;

  // Layout Solenoid Carriages & Pin-Locks inside the main rig (x: 256..1096)
  const rigLeft = 266;
  const rigRight = 1086;
  const rigWidth = rigRight - rigLeft;
  const n = cfg.nodeCount;
  const laneWidth = rigWidth / n;

  gameState.carriages = [];
  gameState.pinLocks = [];

  for (let i = 0; i < n; i++) {
    const centerX = rigLeft + laneWidth * (i + 0.5);
    const trackHalf = n === 2 ? 125 : 74;
    const lockWidth = n === 2 ? 160 : 128;

    gameState.pinLocks.push({
      nodeIndex: i,
      x: centerX - lockWidth / 2,
      y: 108,
      w: lockWidth,
      h: 52,
      centerX,
      hitFlash: 0,
      wrongFlash: 0,
    });

    gameState.carriages.push({
      nodeIndex: i,
      x: centerX,
      y: 568,
      w: 82,
      h: 58,
      trackMinX: centerX - trackHalf,
      trackMaxX: centerX + trackHalf,
      recoil: 0,
      glow: 0,
    });
  }

  // Spawn unsynchronized cast-iron cuckoo weights for advanced levels
  gameState.weights = [];
  if (cfg.hasWeights) {
    const weightConfigs = [
      { lane: 0, offsetX: -12, baseY: 230, amp: 145, speed: 1.55, phase: 0.2 },
      { lane: 1, offsetX: 16, baseY: 250, amp: 155, speed: 2.05, phase: 1.9 },
      { lane: 2, offsetX: -18, baseY: 225, amp: 150, speed: 1.72, phase: 3.4 },
      { lane: 3, offsetX: 10, baseY: 245, amp: 145, speed: 2.28, phase: 4.8 },
      // Extra wandering mid-weight between lanes 1 & 2
      { lane: 1.5, offsetX: 0, baseY: 210, amp: 135, speed: 1.35, phase: 2.6 },
      { lane: 0.5, offsetX: 0, baseY: 270, amp: 125, speed: 1.9, phase: 0.9 },
      { lane: 2.5, offsetX: 0, baseY: 260, amp: 140, speed: 2.15, phase: 5.5 },
    ];

    weightConfigs.slice(0, cfg.weightCount || 5).forEach((wc, idx) => {
      const wx = rigLeft + laneWidth * (wc.lane + 0.5) + wc.offsetX;
      gameState.weights.push({
        id: idx,
        x: wx - 22,
        y: wc.baseY,
        w: 44,
        h: 64,
        baseX: wx - 22,
        swayAmp: idx === 4 ? 52 : 24,
        swaySpeed: 0.9 + idx * 0.22,
        baseY: wc.baseY,
        amp: wc.amp,
        speed: wc.speed * (1 + Math.max(0, levelNum - 2) * 0.045),
        phase: wc.phase,
        hitFlash: 0,
      });
    });
  }
}

// ---------------------------------------------------------------------------
// Gameplay Actions
// ---------------------------------------------------------------------------
function fireSolenoid(nodeIndex) {
  if (gameState.screen !== "playing" || gameState.paused) return;
  const carriage = gameState.carriages[nodeIndex];
  if (!carriage) return;

  sound.ensureContext();
  gameState.selectedNode = nodeIndex;

  const supercharged = gameState.inSweetSpot;
  gameState.shotsFired++;
  carriage.recoil = 10;
  carriage.glow = 1.0;

  gameState.pulses.push({
    x: carriage.x,
    y: carriage.y - 26,
    radius: supercharged ? 15 : 12,
    vy: supercharged ? -690 : -560,
    nodeIndex,
    supercharged,
    trail: [],
  });

  sound.playPulse(supercharged);
  spawnParticles(
    carriage.x,
    carriage.y - 28,
    supercharged ? "#ffd86b" : "#5be7ff",
    supercharged ? 14 : 8,
    120
  );
}

function getChimeAccuracy() {
  if (gameState.shotsFired <= 0) return 0;
  return Math.round((gameState.chimeHits / gameState.shotsFired) * 100);
}

function advanceSequence(hitLock, pulse) {
  const cfg = LEVELS[gameState.level];

  if (pulse.supercharged) {
    gameState.chimeHits++;
    gameState.combo = Math.min(8, gameState.combo + 1);
    gameState.maxCombo = Math.max(gameState.maxCombo, gameState.combo);
    const pts = 150 * gameState.combo;
    gameState.score += pts;
    saveBestScore();
    addFloatingText(hitLock.centerX, hitLock.y + 68, `CHIME x${gameState.combo}! +${pts}`, "#ffd86b");
  } else {
    gameState.combo = 1;
    const pts = 75;
    gameState.score += pts;
    saveBestScore();
    addFloatingText(hitLock.centerX, hitLock.y + 68, `OFF-BEAT +${pts}`, "#9fd8e6");
  }

  hitLock.hitFlash = 1.0;
  sound.playPinLockHit(hitLock.nodeIndex, gameState.combo, pulse.supercharged);
  spawnParticles(pulse.x, hitLock.y + hitLock.h, "#ffd86b", 16, 160);

  gameState.sequenceIndex++;

  if (gameState.sequenceIndex >= gameState.sequence.length) {
    // Pass completed!
    gameState.passesLeft--;
    gameState.passIndex++;

    if (gameState.passClean) {
      gameState.timer = Math.min(gameState.maxTimer, gameState.timer + cfg.cleanPassBonus);
      gameState.timerFlash = 1.0;
      gameState.score += 300 * gameState.combo;
      saveBestScore();
      addFloatingText(
        670,
        280,
        `CLEAN PASS! +${cfg.cleanPassBonus.toFixed(1)}s`,
        "#7dff9b",
        26
      );
    } else {
      addFloatingText(670, 280, "PASS COMPLETE (JAMMED — NO BONUS)", "#ffb370", 20);
    }

    sound.playPassComplete();

    if (gameState.passesLeft <= 0) {
      // Level Cleared!
      sound.playWin();
      if (gameState.level >= 10) {
        gameState.screen = "win";
      } else {
        gameState.screen = "level_clear";
      }
      return;
    }

    // Load next pass sequence
    const nextSeq = cfg.sequences[gameState.passIndex % cfg.sequences.length];
    gameState.sequence = [...nextSeq];
    gameState.sequenceIndex = 0;
    gameState.passClean = true;
  }

  // Auto-select the next target's carriage for smooth keyboard play
  if (gameState.draggingNode === null) {
    gameState.selectedNode = gameState.sequence[gameState.sequenceIndex];
  }
}

function spawnParticles(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.3 + Math.random() * 0.7) * speed;
    gameState.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 0.35 + Math.random() * 0.35,
      maxLife: 0.7,
      r: 2 + Math.random() * 3,
      color,
    });
  }
}

function addFloatingText(x, y, text, color, size = 18) {
  gameState.floatingTexts.push({
    x,
    y,
    text,
    color,
    size,
    life: 1.15,
    maxLife: 1.15,
  });
}

// ---------------------------------------------------------------------------
// Update Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();

function update(dt) {
  // Ambient dust motes always drift
  for (const m of gameState.dustMotes) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    if (m.y < 64) {
      m.y = H - 50;
      m.x = Math.random() * W;
    }
    if (m.x < 0) m.x = W;
    if (m.x > W) m.x = 0;
  }

  // Pendulum animates on Title and Playing screens
  const cfg = LEVELS[gameState.level];
  const freq = gameState.screen === "playing" ? cfg.pendulumFreq : 1.35;
  if (!gameState.paused) gameState.pendulumTime += dt * freq;
  const sinVal = Math.sin(gameState.pendulumTime);
  gameState.pendulumAngle = sinVal * 0.56; // ±32 degrees

  if (gameState.screen !== "playing" || gameState.paused) return;

  // Timer countdown
  gameState.timer -= dt;
  if (gameState.timer <= 0) {
    gameState.timer = 0;
    gameState.screen = "lose";
    sound.playLose();
    return;
  }

  // Pendulum sweet-spot detection (near bottom center of swing)
  const norm = Math.abs(sinVal);
  gameState.inSweetSpot = norm <= cfg.sweetSpotThreshold;

  if (gameState.inSweetSpot && !gameState.wasInSweetSpot) {
    gameState.chimeFlash = 1.0;
    sound.playChimeCue(gameState.combo);
  }
  // Tick on swing extremes
  const swingSign = sinVal >= 0 ? 1 : -1;
  if (swingSign !== gameState.lastSwingSign) {
    sound.playTick(swingSign < 0);
    gameState.lastSwingSign = swingSign;
  }
  gameState.wasInSweetSpot = gameState.inSweetSpot;

  // Keyboard carriage movement (A/D or Left/Right)
  const moveSpeed = 340;
  const sel = gameState.carriages[gameState.selectedNode];
  if (sel) {
    if (gameState.keys["KeyA"] || gameState.keys["ArrowLeft"]) {
      sel.x = Math.max(sel.trackMinX, sel.x - moveSpeed * dt);
    }
    if (gameState.keys["KeyD"] || gameState.keys["ArrowRight"]) {
      sel.x = Math.min(sel.trackMaxX, sel.x + moveSpeed * dt);
    }
  }

  // Update carriages
  for (const c of gameState.carriages) {
    c.recoil = Math.max(0, c.recoil - 45 * dt);
    c.glow = Math.max(0, c.glow - 2.4 * dt);
  }

  // Update pin-locks
  for (const lock of gameState.pinLocks) {
    lock.hitFlash = Math.max(0, lock.hitFlash - 2.6 * dt);
    lock.wrongFlash = Math.max(0, lock.wrongFlash - 2.6 * dt);
  }

  // Update unsynchronized cuckoo weights (Level 2)
  const t = performance.now() * 0.001;
  for (const w of gameState.weights) {
    const verticalOsc = (Math.sin(t * w.speed + w.phase) + 1) * 0.5; // 0..1
    w.y = w.baseY + verticalOsc * w.amp;
    w.x = w.baseX + Math.sin(t * w.swaySpeed + w.phase * 1.3) * w.swayAmp;
    w.hitFlash = Math.max(0, w.hitFlash - 3 * dt);
  }

  // Update pulses & 2D Sprite Collisions
  const targetNode = gameState.sequence[gameState.sequenceIndex];
  for (let i = gameState.pulses.length - 1; i >= 0; i--) {
    const p = gameState.pulses[i];
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 7) p.trail.shift();
    p.y += p.vy * dt;

    let removed = false;

    // 1. Check 2D collision with Cast-Iron Cuckoo Weights
    for (const w of gameState.weights) {
      if (circleRectOverlap(p, w)) {
        w.hitFlash = 1.0;
        gameState.combo = 1;
        gameState.passClean = false;
        gameState.shakeTime = 0.22;
        gameState.shakeIntensity = 6;
        sound.playWeightJam();
        spawnParticles(p.x, p.y, "#ff6842", 18, 190);
        addFloatingText(p.x, p.y, "WEIGHT JAM! COMBO LOST", "#ff6d52", 17);
        gameState.pulses.splice(i, 1);
        removed = true;
        break;
      }
    }
    if (removed) continue;

    // 2. Check 2D collision with Pin-Locks
    for (const lock of gameState.pinLocks) {
      if (circleRectOverlap(p, lock)) {
        if (lock.nodeIndex === targetNode) {
          advanceSequence(lock, p);
        } else {
          lock.wrongFlash = 1.0;
          gameState.combo = 1;
          gameState.passClean = false;
          sound.playMiss();
          spawnParticles(p.x, p.y, "#ff5c5c", 10, 120);
          addFloatingText(lock.centerX, lock.y + 68, "WRONG PIN-LOCK!", "#ff7070", 16);
        }
        gameState.pulses.splice(i, 1);
        removed = true;
        break;
      }
    }
    if (removed) continue;

    // 3. Missed off top of rig
    if (p.y < 76) {
      gameState.combo = 1;
      gameState.passClean = false;
      sound.playMiss();
      addFloatingText(p.x, 96, "MISSED!", "#ff8c70", 15);
      gameState.pulses.splice(i, 1);
    }
  }

  // Update particles
  for (let i = gameState.particles.length - 1; i >= 0; i--) {
    const pt = gameState.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) gameState.particles.splice(i, 1);
  }

  // Update floating texts
  for (let i = gameState.floatingTexts.length - 1; i >= 0; i--) {
    const ft = gameState.floatingTexts[i];
    ft.y -= 34 * dt;
    ft.life -= dt;
    if (ft.life <= 0) gameState.floatingTexts.splice(i, 1);
  }

  // Decay flashes
  gameState.chimeFlash = Math.max(0, gameState.chimeFlash - 3.2 * dt);
  if (gameState.timerFlash > 0) gameState.timerFlash = Math.max(0, gameState.timerFlash - 1.6 * dt);
  if (gameState.shakeTime > 0) gameState.shakeTime = Math.max(0, gameState.shakeTime - dt);
}

// ---------------------------------------------------------------------------
// Procedural Drawing Helpers
// ---------------------------------------------------------------------------
function drawBrassGear(cx, cy, radius, teeth, angle, fill = "#6a4b21", stroke = "#b9893c") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  ctx.beginPath();
  const outerR = radius + 6;
  const innerR = radius;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.25) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.55) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.8) / teeth) * Math.PI * 2;
    ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  // Inner hub & spokes
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.58, 0, Math.PI * 2);
  ctx.fillStyle = "#1d110a";
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  for (let s = 0; s < 4; s++) {
    const sa = (s * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(sa) * radius * 0.6, Math.sin(sa) * radius * 0.6);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = stroke;
  ctx.fill();
  ctx.restore();
}

function drawPendulumBay() {
  const pivotX = 122;
  const pivotY = 175;
  const rodLen = 225;

  // Carved clock hood around pendulum bay
  ctx.save();
  ctx.fillStyle = "rgba(18, 10, 5, 0.72)";
  ctx.strokeStyle = "#7a5329";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(22, 82, 194, 550, 10);
  ctx.fill();
  ctx.stroke();

  // Bay title
  ctx.fillStyle = "#e6c27a";
  ctx.font = "bold 13px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("CHIME PENDULUM", pivotX, 108);

  // Carved cuckoo door & pop-out brass cuckoo on chime/clean pass
  const peek = Math.max(gameState.chimeFlash, gameState.timerFlash);
  ctx.fillStyle = "#2b190d";
  ctx.strokeStyle = "#8a6230";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(pivotX - 18, 118, 36, 22, 4);
  ctx.fill();
  ctx.stroke();
  if (peek > 0.08) {
    ctx.save();
    ctx.translate(pivotX, 129 - peek * 4);
    ctx.fillStyle = "#ffe082";
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(8, -4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e87a24";
    ctx.beginPath();
    ctx.moveTo(12, -4);
    ctx.lineTo(18, -2);
    ctx.lineTo(12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Decorative brass gear behind pivot
  drawBrassGear(pivotX, pivotY, 34, 14, gameState.pendulumTime * 0.4, "#4b3316", "#9f7634");

  // Sweet-spot arc at bottom of swing
  const arcR = rodLen;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, arcR, Math.PI * 0.5 - 0.58, Math.PI * 0.5 + 0.58);
  ctx.strokeStyle = "rgba(140, 105, 58, 0.35)";
  ctx.lineWidth = 10;
  ctx.stroke();

  // Highlighted Chime Sweet-Spot zone
  const sweetHalf = 0.14;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, arcR, Math.PI * 0.5 - sweetHalf, Math.PI * 0.5 + sweetHalf);
  ctx.strokeStyle = gameState.inSweetSpot ? "#ffe066" : "rgba(255, 200, 75, 0.55)";
  ctx.lineWidth = gameState.inSweetSpot ? 14 : 10;
  ctx.stroke();

  // Pendulum rod & bob
  const bobX = pivotX + Math.sin(gameState.pendulumAngle) * rodLen;
  const bobY = pivotY + Math.cos(gameState.pendulumAngle) * rodLen;

  ctx.strokeStyle = "#d4a652";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(bobX, bobY);
  ctx.stroke();

  // Bob glow when in sweet-spot
  if (gameState.inSweetSpot) {
    const g = ctx.createRadialGradient(bobX, bobY, 4, bobX, bobY, 38);
    g.addColorStop(0, "rgba(255, 224, 102, 0.85)");
    g.addColorStop(1, "rgba(255, 200, 60, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bobX, bobY, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brass bob disc
  const bobGrad = ctx.createRadialGradient(bobX - 6, bobY - 6, 3, bobX, bobY, 22);
  bobGrad.addColorStop(0, "#fff0a8");
  bobGrad.addColorStop(0.5, "#d49b38");
  bobGrad.addColorStop(1, "#704914");
  ctx.fillStyle = bobGrad;
  ctx.beginPath();
  ctx.arc(bobX, bobY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f2cf7e";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Sweet-spot status indicator lamp
  const lampY = 478;
  ctx.fillStyle = gameState.inSweetSpot ? "#ffe066" : "#3a2715";
  ctx.beginPath();
  ctx.roundRect(48, lampY, 148, 36, 8);
  ctx.fill();
  ctx.strokeStyle = gameState.inSweetSpot ? "#fff5b8" : "#755229";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = gameState.inSweetSpot ? "#241406" : "#b59668";
  ctx.font = "bold 14px Georgia, serif";
  ctx.fillText(gameState.inSweetSpot ? "★ CHIME NOW! ★" : "WAIT FOR CHIME", pivotX, lampY + 23);

  // Rhythm beat bar for peripheral timing
  ctx.fillStyle = "#b59668";
  ctx.font = "12px Georgia, serif";
  ctx.fillText("Pulse on gold chime", pivotX, 540);
  ctx.fillText("to build Combo x1–x8", pivotX, 558);
  ctx.fillText("Clean Pass = +Time", pivotX, 586);
  ctx.restore();
}

function drawSequenceBar() {
  const barX = 480;
  const barY = 72;
  const seq = gameState.sequence;
  const stepW = 36;
  const totalW = seq.length * stepW + 24;
  const startX = 676 - totalW / 2;

  ctx.save();
  ctx.fillStyle = "rgba(15, 9, 5, 0.85)";
  ctx.strokeStyle = "#8a6230";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(startX, barY, totalW, 28, 6);
  ctx.fill();
  ctx.stroke();

  ctx.font = "bold 13px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  seq.forEach((nodeIdx, idx) => {
    const cx = startX + 26 + idx * stepW;
    const cy = barY + 14;
    const done = idx < gameState.sequenceIndex;
    const active = idx === gameState.sequenceIndex;

    ctx.beginPath();
    ctx.arc(cx, cy, active ? 11 : 9, 0, Math.PI * 2);
    if (done) {
      ctx.fillStyle = "#3f7a4d";
    } else if (active) {
      ctx.fillStyle = gameState.inSweetSpot ? "#ffe066" : "#4de3ff";
    } else {
      ctx.fillStyle = "#382516";
    }
    ctx.fill();
    ctx.strokeStyle = active ? "#ffffff" : "#8a6432";
    ctx.lineWidth = active ? 2 : 1;
    ctx.stroke();

    ctx.fillStyle = active ? "#140b05" : "#f5e3be";
    ctx.fillText(String(nodeIdx + 1), cx, cy + 1);
  });
  ctx.restore();
}

function drawPinLocks() {
  const targetNode = gameState.sequence[gameState.sequenceIndex];

  for (const lock of gameState.pinLocks) {
    const isTarget = gameState.screen === "playing" && lock.nodeIndex === targetNode;

    ctx.save();
    // Vertical dashed guide from target pin-lock
    if (isTarget) {
      ctx.strokeStyle = gameState.inSweetSpot
        ? "rgba(255, 224, 102, 0.35)"
        : "rgba(77, 227, 255, 0.22)";
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lock.centerX, lock.y + lock.h);
      ctx.lineTo(lock.centerX, 550);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Brass catch-plate housing
    const grad = ctx.createLinearGradient(lock.x, lock.y, lock.x, lock.y + lock.h);
    if (lock.hitFlash > 0) {
      grad.addColorStop(0, "#fff2a6");
      grad.addColorStop(1, "#e6a732");
    } else if (lock.wrongFlash > 0) {
      grad.addColorStop(0, "#ff7a7a");
      grad.addColorStop(1, "#8c2222");
    } else if (isTarget) {
      grad.addColorStop(0, "#d49b3b");
      grad.addColorStop(1, "#7d5118");
    } else {
      grad.addColorStop(0, "#5c3f21");
      grad.addColorStop(1, "#2f1e0e");
    }

    ctx.fillStyle = grad;
    ctx.strokeStyle = isTarget ? (gameState.inSweetSpot ? "#ffe066" : "#4de3ff") : "#8a6230";
    ctx.lineWidth = isTarget ? 3 : 1.5;
    ctx.beginPath();
    ctx.roundRect(lock.x, lock.y, lock.w, lock.h, 8);
    ctx.fill();
    ctx.stroke();

    // Pin-lock keyhole / receiver core
    ctx.fillStyle = "#160d06";
    ctx.beginPath();
    ctx.roundRect(lock.centerX - 24, lock.y + 10, 48, 32, 6);
    ctx.fill();

    ctx.fillStyle = isTarget ? (gameState.inSweetSpot ? "#ffe066" : "#4de3ff") : "#9e7b49";
    ctx.font = "bold 18px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`#${lock.nodeIndex + 1}`, lock.centerX, lock.y + 27);
    ctx.restore();
  }
}

function drawWeights() {
  for (const w of gameState.weights) {
    const cx = w.x + w.w / 2;
    ctx.save();

    // Iron chain from top beam down to weight
    ctx.strokeStyle = "#6e737b";
    ctx.lineWidth = 3;
    for (let cy = 66; cy < w.y; cy += 12) {
      ctx.beginPath();
      ctx.ellipse(cx, cy + 5, 4, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Danger aura
    if (w.hitFlash > 0) {
      ctx.fillStyle = `rgba(255, 90, 50, ${w.hitFlash * 0.6})`;
      ctx.beginPath();
      ctx.arc(cx, w.y + w.h / 2, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cast-iron pinecone cuckoo weight body
    const wg = ctx.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
    wg.addColorStop(0, w.hitFlash > 0 ? "#8a3a2a" : "#4f545c");
    wg.addColorStop(0.5, "#2b2f36");
    wg.addColorStop(1, "#16181c");

    ctx.fillStyle = wg;
    ctx.strokeStyle = w.hitFlash > 0 ? "#ff6d52" : "#7e8591";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, w.y);
    ctx.lineTo(w.x + w.w, w.y + 18);
    ctx.lineTo(w.x + w.w - 6, w.y + w.h - 10);
    ctx.lineTo(cx, w.y + w.h);
    ctx.lineTo(w.x + 6, w.y + w.h - 10);
    ctx.lineTo(w.x, w.y + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Scale texture lines
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    for (let row = 18; row < w.h - 14; row += 12) {
      ctx.beginPath();
      ctx.moveTo(w.x + 6, w.y + row);
      ctx.lineTo(w.x + w.w - 6, w.y + row);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSolenoidCarriages() {
  for (const c of gameState.carriages) {
    const isSelected = gameState.selectedNode === c.nodeIndex;
    const drawY = c.y + c.recoil;

    // Brass horizontal track rail
    ctx.save();
    ctx.fillStyle = "#3a2614";
    ctx.fillRect(c.trackMinX - 30, c.y + 22, c.trackMaxX - c.trackMinX + 60, 10);
    ctx.strokeStyle = "#9c7338";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c.trackMinX - 30, c.y + 22, c.trackMaxX - c.trackMinX + 60, 10);

    // Track end stops
    ctx.fillStyle = "#b88940";
    ctx.fillRect(c.trackMinX - 34, c.y + 16, 6, 22);
    ctx.fillRect(c.trackMaxX + 28, c.y + 16, 6, 22);

    // Selection indicator + vertical aiming beam preview
    if (isSelected) {
      let blockedY = 160;
      let isBlocked = false;
      for (const w of gameState.weights) {
        if (c.x + 12 >= w.x && c.x - 12 <= w.x + w.w && w.y + w.h > blockedY) {
          blockedY = Math.max(blockedY, w.y + w.h);
          isBlocked = true;
        }
      }

      ctx.save();
      ctx.setLineDash([4, 7]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = isBlocked
        ? "rgba(255, 102, 78, 0.55)"
        : gameState.inSweetSpot
          ? "rgba(255, 224, 102, 0.45)"
          : "rgba(77, 227, 255, 0.3)";
      ctx.beginPath();
      ctx.moveTo(c.x, drawY - c.h / 2 - 8);
      ctx.lineTo(c.x, blockedY);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = gameState.inSweetSpot ? "#ffe066" : "#4de3ff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(c.x - c.w / 2 - 7, drawY - c.h / 2 - 7, c.w + 14, c.h + 14, 10);
      ctx.stroke();
    }

    // Carriage brass chassis
    const cg = ctx.createLinearGradient(c.x - c.w / 2, drawY - c.h / 2, c.x + c.w / 2, drawY + c.h / 2);
    cg.addColorStop(0, "#8c612b");
    cg.addColorStop(1, "#452d12");
    ctx.fillStyle = cg;
    ctx.strokeStyle = "#d4a652";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(c.x - c.w / 2, drawY - c.h / 2, c.w, c.h, 8);
    ctx.fill();
    ctx.stroke();

    // Copper solenoid coil windings in center
    const coilW = 34;
    const coilH = 38;
    const coilX = c.x - coilW / 2;
    const coilY = drawY - coilH / 2 - 8;
    ctx.fillStyle = "#b85d28";
    ctx.strokeStyle = "#e88b4f";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(coilX, coilY, coilW, coilH, 4);
    ctx.fill();
    ctx.stroke();

    // Copper wire ridges
    ctx.strokeStyle = "#6e3010";
    for (let wy = coilY + 6; wy < coilY + coilH - 4; wy += 6) {
      ctx.beginPath();
      ctx.moveTo(coilX + 2, wy);
      ctx.lineTo(coilX + coilW - 2, wy);
      ctx.stroke();
    }

    // Emitter tip glow
    ctx.fillStyle = gameState.inSweetSpot ? "#ffe066" : "#5be7ff";
    ctx.beginPath();
    ctx.arc(c.x, coilY - 2, 6 + c.glow * 4, 0, Math.PI * 2);
    ctx.fill();

    // Key number badge
    ctx.fillStyle = "#160d06";
    ctx.beginPath();
    ctx.arc(c.x, drawY + 18, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe6b0";
    ctx.font = "bold 13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(c.nodeIndex + 1), c.x, drawY + 19);

    ctx.restore();
  }
}

function drawRhythmGauge() {
  const cfg = LEVELS[gameState.level];
  const gaugeW = 300;
  const gaugeH = 10;
  const gx = 676 - gaugeW / 2;
  const gy = 506;
  const sweetW = gaugeW * cfg.sweetSpotThreshold;
  const needleNorm = Math.sin(gameState.pendulumTime); // -1..1
  const needleX = 676 + needleNorm * (gaugeW / 2 - 6);

  ctx.save();
  ctx.fillStyle = "rgba(18, 10, 5, 0.85)";
  ctx.strokeStyle = "#7a5329";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(gx, gy, gaugeW, gaugeH, 5);
  ctx.fill();
  ctx.stroke();

  // Golden sweet-spot center zone
  ctx.fillStyle = gameState.inSweetSpot ? "rgba(255, 224, 102, 0.9)" : "rgba(255, 200, 75, 0.35)";
  ctx.fillRect(676 - sweetW / 2, gy + 1, sweetW, gaugeH - 2);

  // Live needle
  ctx.fillStyle = gameState.inSweetSpot ? "#ffffff" : "#5be7ff";
  ctx.beginPath();
  ctx.arc(needleX, gy + gaugeH / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPulses() {
  for (const p of gameState.pulses) {
    ctx.save();
    // Trail
    for (let i = 0; i < p.trail.length; i++) {
      const tr = p.trail[i];
      const alpha = ((i + 1) / p.trail.length) * 0.45;
      ctx.fillStyle = p.supercharged
        ? `rgba(255, 218, 92, ${alpha})`
        : `rgba(91, 231, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, p.radius * ((i + 1) / p.trail.length) * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer magnetic halo
    const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.radius * 1.9);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, p.supercharged ? "#ffd859" : "#4de3ff");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawHUD() {
  // Top HUD bar
  ctx.save();
  ctx.fillStyle = "rgba(16, 9, 5, 0.92)";
  ctx.fillRect(0, 0, W, 64);
  ctx.strokeStyle = "#8a6230";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(W, 64);
  ctx.stroke();

  const cfg = LEVELS[gameState.level];
  ctx.textBaseline = "middle";

  // Left: Level & Score
  ctx.textAlign = "left";
  ctx.fillStyle = "#e6c27a";
  ctx.font = "bold 16px Georgia, serif";
  ctx.fillText(cfg.name, 20, 22);
  ctx.fillStyle = "#c9a66b";
  ctx.font = "14px Georgia, serif";
  ctx.fillText(`Score: ${gameState.score}  •  Best: ${gameState.bestScore}`, 20, 46);

  ctx.fillStyle = "#8f7654";
  ctx.font = "9px Georgia, serif";
  ctx.fillText("CAMPAIGN", 20, 59);
  for (let level = 1; level <= 10; level++) {
    ctx.fillStyle = level <= gameState.level ? "#d4a652" : "#49351f";
    ctx.fillRect(83 + (level - 1) * 13, 56, 10, 6);
  }

  // Center: Countdown Timer
  ctx.textAlign = "center";
  const lowTime = gameState.timer <= 8.0;
  let timerColor = "#f7e3b5";
  if (gameState.timerFlash > 0) timerColor = "#7dff9b";
  else if (lowTime) timerColor = Math.floor(performance.now() / 220) % 2 === 0 ? "#ff6452" : "#ffb5a8";

  ctx.fillStyle = timerColor;
  ctx.font = "bold 28px Georgia, serif";
  ctx.fillText(`${gameState.timer.toFixed(1)}s`, W / 2, 33);

  // Right: Combo, Combo Meter, Passes Left, Buttons
  const statsRightX = W - 362;
  ctx.textAlign = "right";
  ctx.fillStyle = gameState.combo > 1 ? "#ffe066" : "#d9c29c";
  ctx.font = "bold 17px Georgia, serif";
  ctx.fillText(`Combo: x${gameState.combo}`, statsRightX, 18);

  // Combo meter bar (x1 to x8)
  const meterW = 92;
  const meterX = statsRightX - meterW;
  const meterY = 29;
  ctx.fillStyle = "#2b1b0e";
  ctx.fillRect(meterX, meterY, meterW, 6);
  ctx.fillStyle = gameState.combo > 1 ? "#ffd859" : "#6b5030";
  ctx.fillRect(meterX, meterY, (meterW * gameState.combo) / 8, 6);
  ctx.strokeStyle = "#8a6230";
  ctx.lineWidth = 1;
  ctx.strokeRect(meterX, meterY, meterW, 6);

  ctx.fillStyle = "#a8e6b4";
  ctx.font = "14px Georgia, serif";
  ctx.fillText(`Passes Left: ${gameState.passesLeft}/${gameState.totalPasses}`, statsRightX, 50);

  // Interactive HUD buttons (Restart & Mute)
  gameState.uiButtons = [];
  drawButton(W - 342, 14, 100, 36, gameState.paused ? "Resume (P)" : "Pause (P)", () => {
    gameState.paused = !gameState.paused;
    gameState.draggingNode = null;
    gameState.keys = {};
    sound.playPause(gameState.paused);
  });
  drawButton(W - 230, 14, 100, 36, "Restart (R)", () => startLevel(gameState.level, gameState.level === 1));
  drawButton(W - 118, 14, 98, 36, sound.muted ? "Muted (M)" : "Sound (M)", () => sound.toggleMute());

  // Bottom Controls Bar
  ctx.fillStyle = "rgba(16, 9, 5, 0.92)";
  ctx.fillRect(0, H - 44, W, 44);
  ctx.strokeStyle = "#8a6230";
  ctx.beginPath();
  ctx.moveTo(0, H - 44);
  ctx.lineTo(W, H - 44);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#cbb084";
  ctx.font = "14px Georgia, serif";
  ctx.fillText(
    "Click Node or 1–4 / Space: Pulse   |   A / D or ← / → or Drag: Slide   |   P: Pause   |   R: Restart   |   M: Mute",
    W / 2,
    H - 21
  );
  ctx.restore();
}

function drawButton(x, y, w, h, label, onClick, primary = false) {
  gameState.uiButtons.push({ x, y, w, h, onClick });
  const hovered =
    gameState.pointerPos.x >= x &&
    gameState.pointerPos.x <= x + w &&
    gameState.pointerPos.y >= y &&
    gameState.pointerPos.y <= y + h;

  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    grad.addColorStop(0, hovered ? "#f0ba4d" : "#d9a23b");
    grad.addColorStop(1, hovered ? "#a87122" : "#8c5b19");
  } else {
    grad.addColorStop(0, hovered ? "#664324" : "#4a3019");
    grad.addColorStop(1, hovered ? "#362110" : "#26170b");
  }
  ctx.fillStyle = grad;
  ctx.strokeStyle = primary ? "#ffe082" : hovered ? "#d4a652" : "#9c7338";
  ctx.lineWidth = primary ? 2 : 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = primary ? "#1a0e04" : "#f2dec0";
  ctx.font = primary ? "bold 16px Georgia, serif" : "bold 13px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

function drawOverlayModal(title, subtitle, lines, buttons) {
  ctx.save();
  ctx.fillStyle = "rgba(10, 6, 3, 0.78)";
  ctx.fillRect(0, 0, W, H);

  const mw = 600;
  const mh = 390;
  const mx = (W - mw) / 2;
  const my = (H - mh) / 2;

  const grad = ctx.createLinearGradient(mx, my, mx, my + mh);
  grad.addColorStop(0, "#332012");
  grad.addColorStop(1, "#190f08");
  ctx.fillStyle = grad;
  ctx.strokeStyle = "#cfa04d";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 14);
  ctx.fill();
  ctx.stroke();

  // Inner brass trim
  ctx.strokeStyle = "rgba(230, 185, 100, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx + 10, my + 10, mw - 20, mh - 20, 10);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe082";
  ctx.font = "bold 36px Georgia, serif";
  ctx.fillText(title, W / 2, my + 62);

  ctx.fillStyle = "#d4b483";
  ctx.font = "italic 16px Georgia, serif";
  ctx.fillText(subtitle, W / 2, my + 98);

  ctx.fillStyle = "#f5e6cc";
  ctx.font = "16px Georgia, serif";
  lines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, my + 150 + idx * 32);
  });

  gameState.uiButtons = [];
  const totalBtnW = buttons.reduce((acc, b) => acc + b.w, 0) + (buttons.length - 1) * 18;
  let bx = W / 2 - totalBtnW / 2;
  const by = my + mh - 74;
  buttons.forEach((b) => {
    drawButton(bx, by, b.w, 44, b.label, b.onClick, b.primary);
    bx += b.w + 18;
  });

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Render Loop
// ---------------------------------------------------------------------------
function render() {
  ctx.save();

  // Screen shake on weight jam
  if (gameState.shakeTime > 0) {
    const sx = (Math.random() - 0.5) * gameState.shakeIntensity * 2;
    const sy = (Math.random() - 0.5) * gameState.shakeIntensity * 2;
    ctx.translate(sx, sy);
  }

  // 1. Pre-rendered attic backdrop
  ctx.drawImage(bgCanvas, 0, 0);

  // 2. Animated background brass gears
  const t = performance.now() * 0.001;
  drawBrassGear(350, 290, 56, 18, t * 0.25, "rgba(74,50,22,0.45)", "rgba(150,110,50,0.38)");
  drawBrassGear(442, 342, 38, 12, -t * 0.375, "rgba(74,50,22,0.45)", "rgba(150,110,50,0.38)");
  drawBrassGear(960, 270, 62, 20, -t * 0.2, "rgba(74,50,22,0.45)", "rgba(150,110,50,0.38)");

  // 3. Dust motes
  for (const m of gameState.dustMotes) {
    ctx.fillStyle = `rgba(255, 224, 150, ${m.alpha})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Pendulum-chime bay
  drawPendulumBay();

  // 5. Playfield entities
  if (gameState.screen !== "title") {
    drawSequenceBar();
    drawPinLocks();
    drawWeights();
    drawRhythmGauge();
    drawSolenoidCarriages();
    drawPulses();

    // Particles
    for (const pt of gameState.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating texts
    for (const ft of gameState.floatingTexts) {
      ctx.globalAlpha = Math.min(1, ft.life / ft.maxLife + 0.2);
      ctx.fillStyle = ft.color;
      ctx.font = `bold ${ft.size}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Low-timer danger vignette
    if (gameState.screen === "playing" && !gameState.paused && gameState.timer <= 8.0) {
      const pulseAlpha = 0.14 + 0.1 * Math.sin(performance.now() * 0.009);
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.65);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, `rgba(210, 42, 24, ${pulseAlpha.toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 64, W, H - 108);
    }

    drawHUD();
  }

  // 6. Screen Overlays
  if (gameState.paused) {
    drawOverlayModal(
      "CLOCK PAUSED",
      "The clockwork is safely waiting",
      ["Press P or choose Resume to continue."],
      [
        { label: "Resume (P)", w: 170, primary: true, onClick: () => { gameState.paused = false; } },
        { label: "Restart Level", w: 180, primary: false, onClick: () => startLevel(gameState.level) },
      ]
    );
  } else if (gameState.screen === "title") {
    drawOverlayModal(
      "CUCKOO SOLENOID",
      "Clockmaker Attic Edition • G0516",
      [
        "Fire magnetic pulses (Click / 1–4 / Space) at highlighted Pin-Locks.",
        "Time pulses with the Pendulum Chime to build Combo multipliers.",
        "Slide carriages (A/D, ←/→, or Drag) around falling cuckoo weights!",
        "Complete clean passes to extend the countdown timer.",
      ],
      [
        {
          label: "Play Level 1 (Intro)",
          w: 205,
          primary: true,
          onClick: () => startLevel(1, true),
        },
        {
          label: "Play Level 2 (Advanced)",
          w: 225,
          primary: false,
          onClick: () => startLevel(2, true),
        },
      ]
    );
  } else if (gameState.screen === "level_clear") {
    const nextLevel = LEVELS[gameState.level + 1];
    drawOverlayModal(
      `LEVEL ${gameState.level} COMPLETE!`,
      `${LEVELS[gameState.level].name.replace(`LEVEL ${gameState.level}: `, "")} Calibrated`,
      [
        `Score: ${gameState.score}   •   Max Combo: x${gameState.maxCombo}`,
        `Chime Accuracy: ${getChimeAccuracy()}%   •   Time Remaining: ${gameState.timer.toFixed(1)}s`,
        `Next: ${nextLevel.name} • ${nextLevel.subtitle}`,
      ],
      [
        {
          label: `Start Level ${gameState.level + 1}`,
          w: 190,
          primary: true,
          onClick: () => startLevel(gameState.level + 1, false),
        },
        {
          label: "Replay Level 1",
          w: 170,
          primary: false,
          onClick: () => startLevel(1, true),
        },
      ]
    );
  } else if (gameState.screen === "win") {
    drawOverlayModal(
      "GRAND CLOCKWORK VICTORY!",
      "You Mastered the Cuckoo Solenoid",
      [
        `Final Score: ${gameState.score}   •   Best: ${gameState.bestScore}`,
        `Peak Combo: x${gameState.maxCombo}   •   Chime Accuracy: ${getChimeAccuracy()}%`,
        `Time Remaining: ${gameState.timer.toFixed(1)}s`,
        "The full ten-level campaign is complete!",
      ],
      [
        {
          label: "Play Again (Level 1)",
          w: 210,
          primary: true,
          onClick: () => startLevel(1, true),
        },
        {
          label: "Replay Level 10",
          w: 175,
          primary: false,
          onClick: () => startLevel(10, false),
        },
      ]
    );
  } else if (gameState.screen === "lose") {
    drawOverlayModal(
      "THE CLOCK STOPPED",
      "Time Expired Before Calibration Finished",
      [
        `Reached: Level ${gameState.level}   •   Score: ${gameState.score}`,
        `Passes Remaining: ${gameState.passesLeft}   •   Max Combo: x${gameState.maxCombo}   •   Accuracy: ${getChimeAccuracy()}%`,
        "Press R anytime for an instant restart.",
      ],
      [
        {
          label: "Retry Level (R)",
          w: 195,
          primary: true,
          onClick: () => startLevel(gameState.level, gameState.level === 1),
        },
        {
          label: "Title Screen",
          w: 165,
          primary: false,
          onClick: () => {
            gameState.screen = "title";
          },
        },
      ]
    );
  }

  ctx.restore();
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------------------
// Input Handling (Mouse / Drag / Keyboard)
// ---------------------------------------------------------------------------
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  };
}

canvas.addEventListener("pointerdown", (e) => {
  sound.ensureContext();
  const pos = getCanvasPos(e);

  // Check UI buttons first
  for (const btn of gameState.uiButtons) {
    if (pos.x >= btn.x && pos.x <= btn.x + btn.w && pos.y >= btn.y && pos.y <= btn.y + btn.h) {
      btn.onClick();
      return;
    }
  }

  if (gameState.screen !== "playing" || gameState.paused) return;

  // Check solenoid carriages for drag or click-to-pulse
  for (const c of gameState.carriages) {
    if (
      pos.x >= c.x - c.w / 2 - 8 &&
      pos.x <= c.x + c.w / 2 + 8 &&
      pos.y >= c.y - c.h / 2 - 14 &&
      pos.y <= c.y + c.h / 2 + 12
    ) {
      gameState.draggingNode = c.nodeIndex;
      gameState.selectedNode = c.nodeIndex;
      gameState.dragOffsetX = pos.x - c.x;
      gameState.dragMoved = false;
      return;
    }
  }
});

window.addEventListener("pointermove", (e) => {
  const pos = getCanvasPos(e);
  gameState.pointerPos = pos;
  if (gameState.draggingNode === null || gameState.screen !== "playing" || gameState.paused) return;
  const c = gameState.carriages[gameState.draggingNode];
  if (!c) return;

  const newX = Math.max(c.trackMinX, Math.min(c.trackMaxX, pos.x - gameState.dragOffsetX));
  if (Math.abs(newX - c.x) > 3) {
    gameState.dragMoved = true;
  }
  c.x = newX;
});

window.addEventListener("pointerup", () => {
  if (gameState.draggingNode !== null) {
    if (!gameState.dragMoved && gameState.screen === "playing") {
      fireSolenoid(gameState.draggingNode);
    }
    gameState.draggingNode = null;
  }
});

window.addEventListener("keydown", (e) => {
  if (
    e.repeat &&
    ["KeyM", "KeyP", "KeyR", "Space", "Digit1", "Digit2", "Digit3", "Digit4",
      "Numpad1", "Numpad2", "Numpad3", "Numpad4"].includes(e.code)
  ) {
    return;
  }

  sound.ensureContext();
  gameState.keys[e.code] = true;

  if (e.code === "KeyM") {
    sound.toggleMute();
    return;
  }

  if ((e.code === "KeyP" || e.code === "Escape") && gameState.screen === "playing") {
    gameState.paused = !gameState.paused;
    gameState.draggingNode = null;
    gameState.keys = {};
    sound.playPause(gameState.paused);
    return;
  }

  if (e.code === "Escape" && (gameState.screen === "lose" || gameState.screen === "win")) {
    gameState.screen = "title";
    return;
  }

  if (e.code === "KeyR") {
    if (gameState.screen === "title" || gameState.screen === "win") {
      startLevel(1, true);
    } else {
      startLevel(gameState.level, gameState.level === 1);
    }
    return;
  }

  if (gameState.screen === "title") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "Digit1" || e.code === "Numpad1") {
      e.preventDefault();
      startLevel(1, true);
      return;
    }
    if (e.code === "Digit2" || e.code === "Numpad2") {
      e.preventDefault();
      startLevel(2, true);
      return;
    }
  }

  if (gameState.screen === "level_clear" && (e.code === "Enter" || e.code === "Space")) {
    e.preventDefault();
    startLevel(gameState.level + 1, false);
    return;
  }

  if (gameState.screen !== "playing" || gameState.paused) return;

  if (e.code === "Space") {
    e.preventDefault();
    fireSolenoid(gameState.selectedNode);
  } else if (e.code === "Digit1" || e.code === "Numpad1") {
    fireSolenoid(0);
  } else if (e.code === "Digit2" || e.code === "Numpad2") {
    fireSolenoid(1);
  } else if (e.code === "Digit3" || e.code === "Numpad3") {
    fireSolenoid(2);
  } else if (e.code === "Digit4" || e.code === "Numpad4") {
    fireSolenoid(3);
  } else if (e.code === "Tab") {
    e.preventDefault();
    gameState.selectedNode = (gameState.selectedNode + 1) % gameState.carriages.length;
  }
});

window.addEventListener("keyup", (e) => {
  gameState.keys[e.code] = false;
});
