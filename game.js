(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Canvas & DOM Initialization
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas ? canvas.getContext("2d") : null;

  const scoreEl = document.getElementById("scoreValue");
  const timerEl = document.getElementById("timerValue");
  const inputEl = document.getElementById("inputValue");
  const levelBadgeEl = document.getElementById("levelBadge");
  const subtitleEl = document.getElementById("gameSubtitle");
  const muteButton = document.getElementById("muteButton");
  const gameMenu = document.getElementById("gameMenu");
  const levelSelectionScreen = document.getElementById("levelSelectionScreen");
  const levelCompletionScreen = document.getElementById("levelCompletionScreen");
  const pauseScreen = document.getElementById("pauseScreen");
  const levelSelectionToggle = document.getElementById("levelSelectionToggle");
  const restartLevelButton = document.getElementById("restartLevelButton");
  const pauseGameButton = document.getElementById("pauseGameButton");
  const completionTitleEl = document.getElementById("completionTitle");
  const completionMessageEl = document.getElementById("completionMessage");
  const completionScoreEl = document.getElementById("completionScore");
  const completionTimeEl = document.getElementById("completionTime");
  const level1Button = document.getElementById("level1Button");
  const level2Button = document.getElementById("level2Button");
  const continueLevel2Button = document.getElementById("continueLevel2Button");
  const resumeGameButton = document.getElementById("resumeGameButton");
  const pauseReturnButton = document.getElementById("pauseReturnButton");
  const completionSelectionButton = document.getElementById("completionSelectionButton");
  const targetHud = document.getElementById("targetHud");
  const target1StatusEl = document.getElementById("target1Status");
  const target2StatusEl = document.getElementById("target2Status");
  const targetMessageEl = document.getElementById("targetMessage");
  const difficultyEl = document.getElementById("difficultyValue");
  const courseProgressEl = document.getElementById("courseProgress");
  const replayCompletedLevelButton = document.getElementById("replayCompletedLevelButton");
  const touchControlsEl = document.getElementById("touchControls");
  const gameAnnouncementEl = document.getElementById("gameAnnouncement");

  if (!canvas || !ctx) {
    console.error("TRAIN CHASE: Unable to initialize #gameCanvas 2D context.");
    return;
  }

  function announceGameEvent(message) {
    gameAnnouncementEl.textContent = message;
  }

  canvas.width = 1000;
  canvas.height = 600;
  const motionPreference = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let prefersReducedMotion = motionPreference ? motionPreference.matches : false;
  if (motionPreference) {
    const updateMotionPreference = (event) => {
      prefersReducedMotion = event.matches;
    };
    if (typeof motionPreference.addEventListener === "function") {
      motionPreference.addEventListener("change", updateMotionPreference);
    } else if (typeof motionPreference.addListener === "function") {
      motionPreference.addListener(updateMotionPreference);
    }
  }

  function focusCanvas() {
    try {
      canvas.focus({ preventScroll: true });
    } catch (_err) {
      canvas.focus();
    }
  }

  // Ensure the canvas has keyboard focus on startup and when clicked
  focusCanvas();
  canvas.addEventListener("pointerdown", focusCanvas);

  // ---------------------------------------------------------------------------
  // Game Configuration
  // ---------------------------------------------------------------------------
  const CONFIG = {
    width: 1000,
    height: 600,
    worldSpeed: 260,
    trackTopY: 368,
    trackBottomY: 394,
    runnerMinY: 442,
    runnerMaxY: 486,
    runnerMinX: 60,
    runnerMaxX: 900,
    gravity: 1950,
    jumpVelocity: -910,
    roofJumpVelocity: -760,
    coyoteTime: 0.1,
    playerSpeedX: 320,
    playerSpeedY: 200,
    playerAccel: 2600,
    playerDecel: 2800,
    playerFootHalfWidth: 7,
    jumpBufferDuration: 0.12,
    obstacleWarningDistance: 280,
    level1StartWorldX: 110,
    level1FinishWorldX: 4200,
    level1IntroDuration: 3.0,
    level1TimeLimit: 45,
    level1FinishBonus: 100,
    targetScore: 250,
    level2StartWorldX: 110,
    level2FinishWorldX: 7600,
    level2WorldSpeed: 295,
    level2TimeLimit: 75,
    level2FinishBonus: 180,
  };

  let audioContext = null;
  let audioBus = null;
  let ambience = null;
  let audioMuted = false;
  let audioUnavailableReported = false;
  let audioResumePending = false;

  function activateAudio() {
    if (audioMuted || audioUnavailableReported) {
      return;
    }

    if (audioContext && audioContext.state === "closed") {
      audioContext = null;
      audioBus = null;
      ambience = null;
      audioResumePending = false;
    }

    if (!audioContext) {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) {
        if (!audioUnavailableReported) {
          console.warn("TRAIN CHASE: Web Audio is unavailable in this browser.");
          audioUnavailableReported = true;
        }
        muteButton.disabled = true;
        muteButton.textContent = "AUDIO UNAVAILABLE";
        muteButton.setAttribute("aria-label", "Audio unavailable");
        return;
      }

      try {
        audioContext = new AudioContextConstructor();
        audioBus = audioContext.createGain();
        audioBus.gain.value = 0.65;
        audioBus.connect(audioContext.destination);
      } catch (error) {
        audioContext = null;
        audioBus = null;
        audioUnavailableReported = true;
        muteButton.disabled = true;
        muteButton.textContent = "AUDIO UNAVAILABLE";
        muteButton.setAttribute("aria-label", "Audio unavailable");
        console.error("TRAIN CHASE: Unable to initialize Web Audio.", error);
        return;
      }
    }

    if (audioContext.state === "running") {
      audioBus.gain.setTargetAtTime(0.65, audioContext.currentTime, 0.035);
      startAmbience();
      return;
    }

    if (audioResumePending) {
      return;
    }

    audioResumePending = true;
    const contextToResume = audioContext;
    contextToResume.resume().then(() => {
      audioResumePending = false;
      if (audioContext === contextToResume && !audioMuted && contextToResume.state === "running") {
        audioBus.gain.setTargetAtTime(0.65, contextToResume.currentTime, 0.035);
        startAmbience();
      }
    }).catch((error) => {
      audioResumePending = false;
      console.error("TRAIN CHASE: Unable to resume audio.", error);
    });
  }

  function startAmbience() {
    if (!audioContext || !audioBus || audioMuted || state.screen !== "playing" || ambience) {
      return;
    }

    const bass = audioContext.createOscillator();
    const railTone = audioContext.createOscillator();
    const ambienceGain = audioContext.createGain();
    const lowPass = audioContext.createBiquadFilter();

    bass.type = "sine";
    bass.frequency.value = 86;
    railTone.type = "sine";
    railTone.frequency.value = 129;
    lowPass.type = "lowpass";
    lowPass.frequency.value = 320;
    ambienceGain.gain.value = 0.1;

    bass.connect(lowPass);
    railTone.connect(lowPass);
    lowPass.connect(ambienceGain);
    ambienceGain.connect(audioBus);
    bass.start();
    railTone.start();
    ambience = { sources: [bass, railTone], nodes: [lowPass, ambienceGain] };
  }

  function stopAmbience() {
    if (!ambience) {
      return;
    }

    ambience.sources.forEach((source) => {
      source.stop();
      source.disconnect();
    });
    ambience.nodes.forEach((node) => node.disconnect());
    ambience = null;
  }

  function playTone(startFrequency, endFrequency, duration, waveform, volume, delay = 0) {
    if (audioMuted) {
      return;
    }
    if (audioContext && audioContext.state === "closed") {
      activateAudio();
    }
    if (!audioContext || !audioBus) {
      return;
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().then(() => {
        if (!audioMuted) {
          playTone(startFrequency, endFrequency, duration, waveform, volume, delay);
        }
      }).catch((error) => {
        console.error("TRAIN CHASE: Unable to resume audio.", error);
      });
      return;
    }
    if (audioContext.state !== "running") {
      return;
    }

    const startAt = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(startFrequency, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), startAt + duration);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(volume, startAt + Math.min(0.02, duration / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(envelope);
    envelope.connect(audioBus);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.01);
  }

  function playSound(effect) {
    switch (effect) {
      case "jump":
        playTone(440, 760, 0.13, "triangle", 0.28);
        break;
      case "landing":
        playTone(360, 190, 0.12, "triangle", 0.3);
        playTone(740, 520, 0.09, "sine", 0.1, 0.025);
        break;
      case "target1":
        playTone(660, 990, 0.16, "sine", 0.28);
        playTone(880, 1180, 0.18, "triangle", 0.18, 0.07);
        break;
      case "target2":
        playTone(740, 1100, 0.14, "sine", 0.28);
        playTone(990, 1480, 0.2, "triangle", 0.18, 0.07);
        break;
      case "collision":
        playTone(180, 62, 0.19, "sawtooth", 0.25);
        break;
      case "win":
        playTone(523, 784, 0.24, "triangle", 0.24);
        playTone(659, 988, 0.25, "triangle", 0.24, 0.12);
        playTone(784, 1175, 0.42, "sine", 0.26, 0.25);
        break;
      case "lose":
        playTone(392, 260, 0.23, "triangle", 0.24);
        playTone(260, 130, 0.32, "sine", 0.24, 0.17);
        break;
      default:
        break;
    }
  }

  function toggleMute() {
    audioMuted = !audioMuted;
    muteButton.setAttribute("aria-pressed", String(audioMuted));
    muteButton.textContent = audioMuted ? "SOUND: OFF" : "SOUND: ON";
    muteButton.setAttribute("aria-label", audioMuted ? "Unmute sound" : "Mute sound");

    if (audioBus && audioContext) {
      audioBus.gain.setTargetAtTime(audioMuted ? 0 : 0.65, audioContext.currentTime, 0.035);
    }
    if (audioMuted) {
      stopAmbience();
    } else {
      activateAudio();
    }
  }

  // ---------------------------------------------------------------------------
  // Input State (Arrow Keys, WASD, Space & Restart)
  // ---------------------------------------------------------------------------
  const keys = {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    KeyW: false,
    KeyS: false,
    KeyA: false,
    KeyD: false,
    KeyP: false,
    Space: false,
    KeyR: false,
    Enter: false,
    Escape: false,
  };

  // Tracks single-frame taps so quick press-and-release strokes are never missed
  const tappedKeys = {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    KeyW: false,
    KeyS: false,
    KeyA: false,
    KeyD: false,
    KeyP: false,
    Space: false,
    KeyR: false,
    Enter: false,
    Escape: false,
  };

  function clearPressedKeys() {
    for (const key of Object.keys(keys)) {
      keys[key] = false;
      tappedKeys[key] = false;
    }
  }

  function createLevel1Obstacles() {
    return [
      { type: "crate", label: "wooden crate", worldX: 520, laneY: 464, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 720, laneY: 448, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 900, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 1620, laneY: 478, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 2000, laneY: 464, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 2760, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 3300, laneY: 450, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 3820, laneY: 476, width: 42, height: 52, laneHalfDepth: 15 },
    ];
  }

  function createLevel2Obstacles() {
    return [
      { type: "barrel", label: "steel barrel", worldX: 510, laneY: 464, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "crate", label: "wooden crate", worldX: 760, laneY: 448, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 1040, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 1480, laneY: 478, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 1720, laneY: 464, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 1980, laneY: 450, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "barrel", label: "steel barrel", worldX: 2380, laneY: 476, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "crate", label: "wooden crate", worldX: 2630, laneY: 464, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 2890, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 3300, laneY: 450, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 3560, laneY: 478, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 3820, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "barrel", label: "steel barrel", worldX: 4250, laneY: 448, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "crate", label: "wooden crate", worldX: 4510, laneY: 464, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 4790, laneY: 478, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 5210, laneY: 464, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 5480, laneY: 450, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 5750, laneY: 464, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 6150, laneY: 478, width: 50, height: 48, laneHalfDepth: 15 },
      { type: "barrel", label: "steel barrel", worldX: 6440, laneY: 464, width: 42, height: 52, laneHalfDepth: 15 },
      { type: "barrier", label: "railway barrier", worldX: 6760, laneY: 448, width: 64, height: 54, laneHalfDepth: 28 },
      { type: "crate", label: "wooden crate", worldX: 7150, laneY: 464, width: 50, height: 48, laneHalfDepth: 15 },
    ];
  }

  function createLevel2Targets() {
    return [
      { id: 1, worldX: 2200, laneY: 464, collected: false },
      { id: 2, worldX: 4050, laneY: 448, collected: false },
    ];
  }

  function createLevel2MovingHazards() {
    return [
      {
        type: "barrier", label: "moving railway barrier", anchorWorldX: 1320,
        baseLaneY: 464, worldRange: 70, laneRange: 10, movementSpeed: 1.15, phase: 0,
        width: 64, height: 54, laneHalfDepth: 28,
      },
      {
        type: "barrel", label: "moving steel barrel", anchorWorldX: 3060,
        baseLaneY: 464, worldRange: 55, laneRange: 17, movementSpeed: 1.4, phase: 1.2,
        width: 42, height: 52, laneHalfDepth: 20,
      },
      {
        type: "barrier", label: "moving railway barrier", anchorWorldX: 4620,
        baseLaneY: 464, worldRange: 85, laneRange: 13, movementSpeed: 0.95, phase: 2.4,
        width: 64, height: 54, laneHalfDepth: 28,
      },
      {
        type: "barrel", label: "moving steel barrel", anchorWorldX: 6500,
        baseLaneY: 464, worldRange: 60, laneRange: 16, movementSpeed: 1.25, phase: 0.6,
        width: 42, height: 52, laneHalfDepth: 20,
      },
    ];
  }

  function createProgressiveObstacles(levelNumber, existingObstacles, movingHazards, targets) {
    const level2 = levelNumber === 2;
    const startX = level2 ? CONFIG.level2StartWorldX : CONFIG.level1StartWorldX;
    const finishX = level2 ? CONFIG.level2FinishWorldX : CONFIG.level1FinishWorldX;
    const sorted = existingObstacles.slice().sort((a, b) => a.worldX - b.worldX);
    const lanes = [464, 448, 478, 464];
    const types = ["crate", "barrel", "barrier", "crate"];
    const added = [];

    for (let i = 0; i < sorted.length - 1; i++) {
      const left = sorted[i];
      const right = sorted[i + 1];
      const gap = right.worldX - left.worldX;
      const midpoint = Math.round((left.worldX + right.worldX) / 2);
      const progress = (midpoint - startX) / (finishX - startX);
      const minimumSpacing = (level2 ? 205 : 330) - progress * (level2 ? 35 : 110);

      if (gap <= minimumSpacing * 2) {
        continue;
      }

      const nearExistingObstacle = existingObstacles.some(
        (obstacle) => Math.abs(obstacle.worldX - midpoint) < 140
      );
      const nearMovingHazard = movingHazards.some(
        (hazard) => Math.abs(hazard.anchorWorldX - midpoint) < 140
      );
      const nearTarget = targets.some((target) => Math.abs(target.worldX - midpoint) < 140);
      if (nearExistingObstacle || nearMovingHazard || nearTarget) {
        continue;
      }

      const index = added.length;
      const type = types[index % types.length];
      added.push({
        type,
        label: type === "crate" ? "wooden crate" : type === "barrel" ? "steel barrel" : "railway barrier",
        worldX: midpoint,
        laneY: lanes[index % lanes.length],
        width: type === "barrier" ? 64 : type === "barrel" ? 42 : 50,
        height: type === "barrier" ? 54 : type === "barrel" ? 52 : 48,
        laneHalfDepth: type === "barrier" ? 28 : 15,
      });
    }

    return added;
  }

  function resolveTrackedKey(event) {
    if (event.code && Object.prototype.hasOwnProperty.call(keys, event.code)) {
      return event.code;
    }

    const key = typeof event.key === "string" ? event.key : "";
    const lower = key.toLowerCase();

    if (key === "ArrowUp" || key === "Up") return "ArrowUp";
    if (key === "ArrowDown" || key === "Down") return "ArrowDown";
    if (key === "ArrowLeft" || key === "Left") return "ArrowLeft";
    if (key === "ArrowRight" || key === "Right") return "ArrowRight";
    if (key === " " || key === "Spacebar") return "Space";
    if (key === "Enter") return "Enter";
    if (key === "Escape") return "Escape";
    if (lower === "w") return "KeyW";
    if (lower === "s") return "KeyS";
    if (lower === "a") return "KeyA";
    if (lower === "d") return "KeyD";
    if (lower === "p") return "KeyP";
    if (lower === "r") return "KeyR";

    return null;
  }

  function handleKeyChange(event, isPressed) {
    const trackedKey = resolveTrackedKey(event);
    if (trackedKey === "KeyP") {
      if (isPressed && !event.repeat) {
        if (state.screen === "playing") {
          pauseCurrentGame();
        } else if (state.screen === "paused") {
          resumeCurrentGame();
        }
      }
      event.preventDefault();
      return;
    }
    if (
      trackedKey === "Escape" &&
      isPressed &&
      !event.repeat &&
      state.screen === "paused"
    ) {
      showStartScreen();
      event.preventDefault();
      return;
    }

    if (event.target instanceof Element && event.target.closest("button")) {
      if (isPressed) {
        activateAudio();
        return;
      }
    }

    if (!trackedKey) {
      return;
    }
    if (isPressed) {
      activateAudio();
    }
    event.preventDefault();
    keys[trackedKey] = isPressed;
    if (isPressed) {
      tappedKeys[trackedKey] = true;
      if (!event.repeat) {
        if (trackedKey === "KeyR") {
          if (state.screen !== "start") {
            resetLevel(state.currentLevel);
          }
        } else if (trackedKey === "Enter" && state.screen === "levelComplete") {
          startLevel2(true);
        } else if (
          trackedKey === "Enter" &&
          (state.screen === "win" || state.screen === "lose")
        ) {
          resetLevel(state.currentLevel);
        } else if (trackedKey === "Escape" && state.screen === "playing") {
          showStartScreen();
        }
      }
    }
  }

  window.addEventListener("keydown", (event) => handleKeyChange(event, true), true);
  window.addEventListener("keyup", (event) => handleKeyChange(event, false), true);
  document.addEventListener("pointerdown", activateAudio);
  muteButton.addEventListener("click", toggleMute);
  window.addEventListener("blur", () => {
    clearPressedKeys();
    if (state.screen === "playing") {
      pauseCurrentGame();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.screen === "playing") {
      clearPressedKeys();
      pauseCurrentGame();
    }
  });

  const touchControls = [
    ["touchMoveLeftButton", "ArrowLeft"],
    ["touchMoveRightButton", "ArrowRight"],
    ["touchLaneUpButton", "KeyW"],
    ["touchLaneDownButton", "ArrowDown"],
    ["touchJumpButton", "Space"],
  ];
  for (const [buttonId, key] of touchControls) {
    const button = document.getElementById(buttonId);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      activateAudio();
      keys[key] = true;
      tappedKeys[key] = true;
      button.setPointerCapture(event.pointerId);
    });

    const releaseKey = () => {
      keys[key] = false;
    };
    button.addEventListener("pointerup", releaseKey);
    button.addEventListener("pointercancel", releaseKey);
    button.addEventListener("lostpointercapture", releaseKey);
    button.addEventListener("click", (event) => {
      if (event.detail === 0) {
        tappedKeys[key] = true;
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    score: 0,
    elapsedSeconds: 0,
    remainingSeconds: CONFIG.level1TimeLimit,
    worldOffset: 0,
    lastTimestamp: null,
    lastDisplayedScore: "",
    lastDisplayedTimer: "",
    lastDisplayedInput: "",
    lastDisplayedProgress: -1,
    currentLevel: 1,
    screen: "start",
    effects: [],
    celebrationTime: 0,

    clouds: [
      { x: 120, y: 82, width: 110, speed: 18 },
      { x: 420, y: 122, width: 145, speed: 14 },
      { x: 760, y: 74, width: 125, speed: 22 },
    ],

    train: {
      baseX: 95,
      worldX: 95,
      deltaX: 0,
      y: 268,
      carriageWidth: 165,
      carriageGap: 22,
      carriageCount: 3, // 3 passenger carriages connected behind the locomotive
      carriageColors: ["#1d4ed8", "#b91c1c", "#0f766e"],
      wheelAngle: 0,
      bobPhase: 0,
      driftPhase: 0,
      smokeTimer: 0,
      smokeParticles: [],
    },

    level: {
      title: "LEVEL 1: STATION EXPRESS",
      startWorldX: CONFIG.level1StartWorldX,
      finishWorldX: CONFIG.level1FinishWorldX,
      introTimer: CONFIG.level1IntroDuration,
      completed: false,
      failed: false,
      hitObstacleLabel: "",
      finishTime: 0,
      finishScore: 0,
    },

    obstacles: createLevel1Obstacles(),
    warnedObstacles: new WeakSet(),
    targets: [],
    movingHazards: [],

    player: {
      x: CONFIG.level1StartWorldX,
      y: 464,
      groundY: 464,
      vx: 0,
      vy: 0,
      velocityY: 0,
      isGrounded: true,
      onCarriageIndex: null,
      jumpKeyHeld: false,
      jumpBufferTimer: 0,
      coyoteTimer: 0,
      coyoteOnCarriage: false,
      landingTimer: 0,
      landingDust: [],
      runCycle: 0,
    },
  };

  function resetLevel(levelNumber, preserveScore = false) {
    const level2 = levelNumber === 2;
    state.currentLevel = level2 ? 2 : 1;
    if (!preserveScore) {
      state.score = 0;
    }
    state.elapsedSeconds = 0;
    state.remainingSeconds = level2 ? CONFIG.level2TimeLimit : CONFIG.level1TimeLimit;
    state.worldOffset = 0;
    state.effects.length = 0;
    state.celebrationTime = 0;
    state.lastDisplayedScore = "";
    state.lastDisplayedTimer = "";
    state.lastDisplayedInput = "";
    state.lastDisplayedProgress = -1;
    state.obstacles = level2 ? createLevel2Obstacles() : createLevel1Obstacles();
    state.targets = level2 ? createLevel2Targets() : [];
    state.movingHazards = level2 ? createLevel2MovingHazards() : [];
    state.obstacles = state.obstacles.concat(
      createProgressiveObstacles(
        state.currentLevel,
        state.obstacles,
        state.movingHazards,
        state.targets
      )
    );
    state.warnedObstacles = new WeakSet();

    state.level.title = level2 ? "LEVEL 2" : "LEVEL 1: STATION EXPRESS";
    state.level.startWorldX = level2 ? CONFIG.level2StartWorldX : CONFIG.level1StartWorldX;
    state.level.finishWorldX = level2 ? CONFIG.level2FinishWorldX : CONFIG.level1FinishWorldX;
    state.level.introTimer = CONFIG.level1IntroDuration;
    state.level.completed = false;
    state.level.failed = false;
    state.level.hitObstacleLabel = "";
    state.level.finishTime = 0;
    state.level.finishScore = 0;

    state.train.baseX = 95;
    state.train.worldX = 95;
    state.train.deltaX = 0;
    state.train.wheelAngle = 0;
    state.train.bobPhase = 0;
    state.train.driftPhase = 0;
    state.train.smokeTimer = 0;
    state.train.smokeParticles.length = 0;

    state.player.x = state.level.startWorldX;
    state.player.y = 464;
    state.player.groundY = 464;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.velocityY = 0;
    state.player.isGrounded = true;
    state.player.onCarriageIndex = null;
    state.player.jumpKeyHeld = false;
    state.player.jumpBufferTimer = 0;
    state.player.coyoteTimer = 0;
    state.player.coyoteOnCarriage = false;
    state.player.landingTimer = 0;
    state.player.landingDust.length = 0;
    state.player.runCycle = 0;

    clearPressedKeys();

    state.screen = "playing";
    announceGameEvent(`Level ${state.currentLevel} started.`);
    activateAudio();
    updateHUD();
    updateGameScreens();
  }

  function startLevel1() {
    resetLevel(1);
  }

  function startLevel2(preserveScore = false) {
    resetLevel(2, preserveScore);
  }

  function showStartScreen() {
    if (state.screen === "start") {
      return;
    }
    state.screen = "start";
    stopAmbience();
    state.level.completed = false;
    state.level.failed = false;
    updateHUD();
    updateGameScreens();
  }

  function pauseCurrentGame() {
    if (state.screen !== "playing") {
      return;
    }

    state.screen = "paused";
    clearPressedKeys();
    state.player.jumpKeyHeld = false;
    state.player.jumpBufferTimer = 0;
    state.player.coyoteTimer = 0;
    state.player.coyoteOnCarriage = false;
    stopAmbience();
    announceGameEvent("Game paused.");
    updateHUD();
    updateGameScreens();
  }

  function resumeCurrentGame() {
    if (state.screen !== "paused") {
      return;
    }

    clearPressedKeys();
    state.screen = "playing";
    announceGameEvent("Game resumed.");
    activateAudio();
    updateHUD();
    updateGameScreens();
  }

  function updateGameScreens() {
    const isStart = state.screen === "start";
    const isResult = state.screen === "levelComplete" ||
      state.screen === "win" ||
      state.screen === "lose";
    const isLevelComplete = state.screen === "levelComplete";
    const isWin = state.screen === "win";
    const isPaused = state.screen === "paused";

    gameMenu.hidden = !isStart && !isResult && !isPaused;
    levelSelectionScreen.hidden = !isStart;
    levelCompletionScreen.hidden = !isResult;
    pauseScreen.hidden = !isPaused;
    levelSelectionToggle.hidden = state.screen !== "playing";
    restartLevelButton.hidden = state.screen !== "playing";
    pauseGameButton.hidden = state.screen !== "playing";
    touchControlsEl.hidden = state.screen !== "playing";

    if (isResult) {
      completionTitleEl.textContent = isLevelComplete
        ? "LEVEL 1 COMPLETE!"
        : isWin
          ? "FINAL VICTORY!"
          : "GAME OVER";
      completionMessageEl.textContent = isLevelComplete
        ? "Great run! Continue on to the harder railway course."
        : isWin
          ? "Congratulations! You conquered the Mountain Pass and collected both targets."
          : state.level.hitObstacleLabel === "time"
            ? "Time ran out before you reached the finish."
            : `Collision: you hit a ${state.level.hitObstacleLabel}.`;
      completionScoreEl.textContent = String(state.level.finishScore).padStart(4, "0");
      completionTimeEl.textContent = formatTime(state.level.finishTime);
      continueLevel2Button.hidden = !isLevelComplete;
      replayCompletedLevelButton.textContent = isWin
        ? "PLAY AGAIN"
        : `RETRY LEVEL ${state.currentLevel}`;
      completionSelectionButton.textContent = "RETURN TO START";
    }

    if (isStart) {
      level1Button.focus();
    } else if (isResult) {
      (isLevelComplete ? continueLevel2Button : replayCompletedLevelButton).focus();
    } else if (isPaused) {
      resumeGameButton.focus();
    } else {
      focusCanvas();
    }
  }

  gameMenu.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || gameMenu.hidden) {
      return;
    }

    const dialogButtons = state.screen === "start"
      ? [level1Button, level2Button]
      : state.screen === "paused"
        ? [resumeGameButton, pauseReturnButton]
        : [continueLevel2Button, replayCompletedLevelButton, completionSelectionButton]
          .filter((button) => !button.hidden);
    const firstButton = dialogButtons[0];
    const lastButton = dialogButtons[dialogButtons.length - 1];

    if (event.shiftKey && document.activeElement === firstButton) {
      event.preventDefault();
      lastButton.focus();
    } else if (!event.shiftKey && document.activeElement === lastButton) {
      event.preventDefault();
      firstButton.focus();
    }
  });

  level1Button.addEventListener("click", () => {
    if (state.screen === "start") {
      startLevel1();
    }
  });
  level2Button.addEventListener("click", () => {
    if (state.screen === "start") {
      startLevel2();
    }
  });
  continueLevel2Button.addEventListener("click", () => {
    if (state.screen === "levelComplete") {
      startLevel2(true);
    }
  });
  replayCompletedLevelButton.addEventListener("click", () => {
    if (
      state.screen === "levelComplete" ||
      state.screen === "win" ||
      state.screen === "lose"
    ) {
      resetLevel(state.currentLevel);
    }
  });
  completionSelectionButton.addEventListener("click", () => {
    if (
      state.screen === "levelComplete" ||
      state.screen === "win" ||
      state.screen === "lose"
    ) {
      showStartScreen();
    }
  });
  levelSelectionToggle.addEventListener("click", () => {
    if (state.screen === "playing") {
      showStartScreen();
    }
  });
  pauseGameButton.addEventListener("click", pauseCurrentGame);
  resumeGameButton.addEventListener("click", resumeCurrentGame);
  pauseReturnButton.addEventListener("click", showStartScreen);
  restartLevelButton.addEventListener("click", () => {
    if (state.screen === "playing") {
      resetLevel(state.currentLevel);
    }
  });

  function getPlayerWorldX() {
    return state.worldOffset + state.player.x;
  }

  function getLevelWorldSpeed() {
    const baseSpeed = state.currentLevel === 2 ? CONFIG.level2WorldSpeed : CONFIG.worldSpeed;
    return baseSpeed * getDifficultyMultiplier();
  }

  function getDifficultyProgress() {
    const courseLength = state.level.finishWorldX - state.level.startWorldX;
    return Math.max(0, Math.min(1, (getPlayerWorldX() - state.level.startWorldX) / courseLength));
  }

  function getDifficultyMultiplier() {
    return 1 + getDifficultyProgress() * 0.15;
  }

  function areAllTargetsCollected() {
    return state.currentLevel !== 2 ||
      (state.targets.length === 2 && state.targets.every((target) => target.collected));
  }

  function updateMovingHazards() {
    const hazardSpeedMultiplier = 1 + getDifficultyProgress() * 0.25;
    for (const hazard of state.movingHazards) {
      const movement = Math.sin(
        state.elapsedSeconds * hazard.movementSpeed * hazardSpeedMultiplier + hazard.phase
      );
      hazard.worldX = hazard.anchorWorldX + movement * hazard.worldRange;
      hazard.laneY = hazard.baseLaneY + movement * hazard.laneRange;
    }
  }

  function announceUpcomingObstacle() {
    const player = state.player;
    const nextObstacle = state.obstacles.concat(state.movingHazards)
      .map((obstacle) => ({
        obstacle,
        screenX: obstacle.worldX - state.worldOffset,
      }))
      .filter(({ obstacle, screenX }) =>
        screenX + obstacle.width >= player.x &&
        screenX <= player.x + CONFIG.obstacleWarningDistance &&
        Math.abs(player.groundY - obstacle.laneY) <= obstacle.laneHalfDepth
      )
      .sort((a, b) => a.screenX - b.screenX)[0];

    if (nextObstacle && !state.warnedObstacles.has(nextObstacle.obstacle)) {
      state.warnedObstacles.add(nextObstacle.obstacle);
      announceGameEvent(
        `Obstacle ahead: ${nextObstacle.obstacle.label}. Jump or shift lanes.`
      );
    }
  }

  function checkTargetCollections() {
    if (state.currentLevel !== 2) {
      return;
    }

    const playerBox = getPlayerHitbox();
    for (const target of state.targets) {
      if (target.collected) {
        continue;
      }

      const screenX = target.worldX - state.worldOffset;
      const targetBox = {
        left: screenX - 18,
        right: screenX + 18,
        top: target.laneY - 420,
        bottom: target.laneY + 8,
      };
      if (boxesOverlap(playerBox, targetBox)) {
        target.collected = true;
        state.score += CONFIG.targetScore;
        const remainingTargets = state.targets.filter((item) => !item.collected).length;
        announceGameEvent(
          remainingTargets === 0
            ? `Target ${target.id} collected. All targets collected; the finish is open.`
            : `Target ${target.id} collected. ${remainingTargets} target${remainingTargets === 1 ? "" : "s"} remaining.`
        );
        spawnEffectBurst(
          screenX,
          target.laneY - 42,
          target.id === 1 ? "#fde047" : "#38bdf8",
          12
        );
        playSound(target.id === 1 ? "target1" : "target2");
        updateHUD();
      }
    }
  }

  function completeCurrentLevel() {
    if (state.level.completed || state.level.failed) {
      return;
    }
    state.score += state.currentLevel === 2 ? CONFIG.level2FinishBonus : CONFIG.level1FinishBonus;
    state.level.finishTime = state.remainingSeconds;
    state.level.finishScore = Math.floor(state.score);
    state.score = state.level.finishScore;
    state.level.completed = true;
    state.player.vx = 0;
    state.player.vy = 0;
    state.train.deltaX = 0;
    state.screen = state.currentLevel === 1 ? "levelComplete" : "win";
    announceGameEvent(
      state.currentLevel === 1
        ? "Level 1 complete. Continue to Level 2 or replay the level."
        : "Level 2 complete. You won Train Chase."
    );
    if (state.currentLevel === 2) {
      state.celebrationTime = 0;
      spawnEffectBurst(state.player.x, state.player.y - 48, "#facc15", 26);
      playSound("win");
    }
    stopAmbience();
    updateGameScreens();
    updateHUD();
  }

  function failCurrentLevel(obstacleLabel) {
    if (state.level.completed || state.level.failed) {
      return;
    }
    state.level.finishTime = state.remainingSeconds;
    state.level.finishScore = Math.floor(state.score);
    state.score = state.level.finishScore;
    state.level.failed = true;
    state.level.hitObstacleLabel = obstacleLabel;
    if (obstacleLabel !== "time") {
      spawnEffectBurst(state.player.x, state.player.y - 36, "#fb7185", 16);
    }
    playSound("lose");
    stopAmbience();
    state.player.vx = 0;
    state.player.vy = 0;
    state.train.deltaX = 0;
    state.screen = "lose";
    announceGameEvent(
      obstacleLabel === "time"
        ? `Time is up. Level ${state.currentLevel} failed.`
        : `Collision with ${obstacleLabel}. Level ${state.currentLevel} failed.`
    );
    updateGameScreens();
    updateHUD();
  }

  // ---------------------------------------------------------------------------
  // Update Logic
  // ---------------------------------------------------------------------------
  function update(dt) {
    if (state.screen === "paused") {
      updateHUD();
      return;
    }

    if (state.level.introTimer > 0) {
      state.level.introTimer = Math.max(0, state.level.introTimer - dt);
    }

    updateClouds(dt);

    if (state.screen === "start") {
      updateVisualEffects(dt);
      updateLandingDust(dt);
      updateTrain(dt);
      updateHUD();
      return;
    }

    if (state.screen !== "playing") {
      state.train.deltaX = 0;
      updateTrainSmoke(dt);
      if (state.screen === "win") {
        state.celebrationTime = Math.min(2.4, state.celebrationTime + dt);
      }
      updateVisualEffects(dt);
      updateLandingDust(dt);
      updateHUD();
      return;
    }

    updateVisualEffects(dt);
    state.elapsedSeconds += dt;
    state.remainingSeconds = Math.max(0, state.remainingSeconds - dt);
    if (state.remainingSeconds === 0) {
      failCurrentLevel("time");
      updateHUD();
      return;
    }
    state.score += dt * 12;
    const worldSpeed = getLevelWorldSpeed();
    state.worldOffset += worldSpeed * dt;

    updateTrain(dt, worldSpeed);
    updateMovingHazards();
    announceUpcomingObstacle();
    updatePlayer(dt);
    checkTargetCollections();
    checkObstacleCollisions();

    // Prevent immediate completion at start; trigger when player reaches finish area
    if (
      !state.level.failed &&
      areAllTargetsCollected() &&
      getPlayerWorldX() >= state.level.finishWorldX &&
      state.elapsedSeconds > 1.0
    ) {
      completeCurrentLevel();
    }

    updateHUD();
  }

  function getPlayerHitbox() {
    const p = state.player;
    return {
      left: p.x - 10,
      right: p.x + 10,
      top: p.y - 72,
      bottom: p.y - 2,
    };
  }

  function getObstacleHitbox(obs) {
    const screenX = obs.worldX - state.worldOffset;
    const insetX = 4;
    const insetTop = 4;
    return {
      left: screenX + insetX,
      right: screenX + obs.width - insetX,
      top: obs.laneY - obs.height + insetTop,
      bottom: obs.laneY,
    };
  }

  function boxesOverlap(a, b) {
    return (
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top
    );
  }

  function checkObstacleCollisions() {
    const player = state.player;
    const playerBox = getPlayerHitbox();

    for (const obs of state.obstacles.concat(state.movingHazards)) {
      const screenX = obs.worldX - state.worldOffset;
      if (screenX + obs.width < 0 || screenX > CONFIG.width) {
        continue;
      }

      // Check lane depth alignment so shifting lanes avoids single-lane obstacles
      if (Math.abs(player.groundY - obs.laneY) > obs.laneHalfDepth) {
        continue;
      }

      const obsBox = getObstacleHitbox(obs);
      if (boxesOverlap(playerBox, obsBox)) {
        playSound("collision");
        failCurrentLevel(obs.label);
        return;
      }
    }
  }

  function updateClouds(dt) {
    if (prefersReducedMotion) {
      return;
    }

    for (const cloud of state.clouds) {
      cloud.x -= cloud.speed * dt;
      if (cloud.x + cloud.width < -20) {
        cloud.x = CONFIG.width + 40;
      }
    }
  }

  function updateTrain(dt, worldSpeed = getLevelWorldSpeed()) {
    const train = state.train;
    const prevBaseX = train.baseX;

    if (!prefersReducedMotion) {
      train.wheelAngle += dt * 9.5;
      train.bobPhase += dt * 11;
      train.driftPhase += dt * 0.75;
    }

    if (state.screen === "playing") {
      train.worldX += worldSpeed * dt;
    }

    // The camera follows the train's world position while its gentle drift stays visible.
    train.baseX = train.worldX - state.worldOffset + Math.sin(train.driftPhase) * 55;
    train.deltaX = train.baseX - prevBaseX;

    // Spawn chimney smoke puffs aligned with locomotive stack
    if (prefersReducedMotion) {
      train.smokeParticles.length = 0;
    } else {
      train.smokeTimer += dt;
      if (train.smokeTimer >= 0.14) {
        train.smokeTimer = 0;
        const locoX = getLocomotiveX();
        train.smokeParticles.push({
          x: locoX + 124,
          y: train.y - 24 + Math.sin(train.bobPhase) * 1.4,
          radius: 8,
          alpha: 0.65,
          vx: -135 - Math.random() * 40,
          vy: -38 - Math.random() * 20,
        });
      }

      updateTrainSmoke(dt);
    }
  }

  function updateTrainSmoke(dt) {
    const train = state.train;
    for (let i = train.smokeParticles.length - 1; i >= 0; i--) {
      const p = train.smokeParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.radius += dt * 14;
      p.alpha -= dt * 0.45;
      if (p.alpha <= 0) {
        train.smokeParticles.splice(i, 1);
      }
    }
  }

  function moveToward(current, target, maxDelta) {
    if (current < target) {
      return Math.min(current + maxDelta, target);
    }
    if (current > target) {
      return Math.max(current - maxDelta, target);
    }
    return target;
  }

  function getTrainBobY() {
    return Math.sin(state.train.bobPhase) * 1.4;
  }

  function getCarriagePlatforms() {
    const train = state.train;
    const topY = train.y + getTrainBobY() + 4;
    const platforms = [];

    for (let i = 0; i < train.carriageCount; i++) {
      const cx = train.baseX + i * (train.carriageWidth + train.carriageGap);
      platforms.push({
        index: i,
        left: cx - 3,
        right: cx + train.carriageWidth + 3,
        topY,
      });
    }

    return platforms;
  }

  function findSupportingPlatform(x, footHalfWidth, platforms) {
    for (const platform of platforms) {
      if (x + footHalfWidth >= platform.left && x - footHalfWidth <= platform.right) {
        return platform;
      }
    }
    return null;
  }

  function updatePlayer(dt) {
    const player = state.player;
    const platforms = getCarriagePlatforms();

    const leftHeld = keys.ArrowLeft || keys.KeyA;
    const rightHeld = keys.ArrowRight || keys.KeyD;
    const upHeld = keys.KeyW;
    const downHeld = keys.ArrowDown || keys.KeyS;

    const moveLeft = leftHeld || tappedKeys.ArrowLeft || tappedKeys.KeyA;
    const moveRight = rightHeld || tappedKeys.ArrowRight || tappedKeys.KeyD;
    const moveUp = upHeld || tappedKeys.KeyW;
    const moveDown = downHeld || tappedKeys.ArrowDown || tappedKeys.KeyS;

    // Jump controls: Spacebar or Up Arrow (no double jump while airborne)
    const jumpDown = keys.Space || keys.ArrowUp;
    const jumpPressed = jumpDown || tappedKeys.Space || tappedKeys.ArrowUp;
    const jumpJustPressed = jumpPressed && !player.jumpKeyHeld;
    player.jumpKeyHeld = jumpDown;
    player.jumpBufferTimer = jumpJustPressed
      ? CONFIG.jumpBufferDuration
      : Math.max(0, player.jumpBufferTimer - dt);
    if (player.isGrounded) {
      player.coyoteTimer = CONFIG.coyoteTime;
      player.coyoteOnCarriage = player.onCarriageIndex !== null;
    } else {
      player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
      if (player.coyoteTimer === 0) {
        player.coyoteOnCarriage = false;
      }
    }

    let inputX = 0;
    let inputY = 0;

    if (moveLeft) inputX -= 1;
    if (moveRight) inputX += 1;
    if (moveUp) inputY -= 1;
    if (moveDown) inputY += 1;

    // Carry the player along with the moving carriage roof they stand on
    if (player.isGrounded && player.onCarriageIndex !== null) {
      player.x += state.train.deltaX;
    }

    // Smooth horizontal acceleration & deceleration
    if (!leftHeld && !rightHeld && inputX !== 0) {
      player.vx = inputX * CONFIG.playerSpeedX * 0.65;
    } else {
      const targetVx = inputX * CONFIG.playerSpeedX;
      const rateX = inputX !== 0 ? CONFIG.playerAccel : CONFIG.playerDecel;
      player.vx = moveToward(player.vx, targetVx, rateX * dt);
    }

    player.x += player.vx * dt;

    // Allow shifting railway ground lane when standing on the railway path
    if (player.isGrounded && player.onCarriageIndex === null) {
      if (!upHeld && !downHeld && inputY !== 0) {
        player.vy = inputY * CONFIG.playerSpeedY * 0.65;
      } else {
        const targetVy = inputY * CONFIG.playerSpeedY;
        const rateY = inputY !== 0 ? CONFIG.playerAccel : CONFIG.playerDecel;
        player.vy = moveToward(player.vy, targetVy, rateY * dt);
      }
      player.groundY += player.vy * dt;
    } else {
      player.vy = 0;
    }

    // Keep player inside canvas and trackside path bounds
    if (player.x <= CONFIG.runnerMinX) {
      player.x = CONFIG.runnerMinX;
      if (player.vx < 0) player.vx = 0;
    } else if (player.x >= CONFIG.runnerMaxX) {
      player.x = CONFIG.runnerMaxX;
      if (player.vx > 0) player.vx = 0;
    }

    if (player.groundY <= CONFIG.runnerMinY) {
      player.groundY = CONFIG.runnerMinY;
      if (player.vy < 0) player.vy = 0;
    } else if (player.groundY >= CONFIG.runnerMaxY) {
      player.groundY = CONFIG.runnerMaxY;
      if (player.vy > 0) player.vy = 0;
    }

    // Keep player locked to carriage roof or begin falling if they step off the edge
    if (player.isGrounded && player.onCarriageIndex !== null) {
      const currentPlatform = platforms[player.onCarriageIndex];
      const stillOnCarriage =
        currentPlatform &&
        player.x + CONFIG.playerFootHalfWidth >= currentPlatform.left &&
        player.x - CONFIG.playerFootHalfWidth <= currentPlatform.right;

      if (stillOnCarriage) {
        player.y = currentPlatform.topY;
        player.velocityY = 0;
      } else {
        player.onCarriageIndex = null;
        player.isGrounded = false;
        player.velocityY = 0;
      }
    } else if (player.isGrounded) {
      player.y = player.groundY;
    }

    // Start jump only when grounded (on railway or carriage roof)
    if (player.jumpBufferTimer > 0 && (player.isGrounded || player.coyoteTimer > 0)) {
      const onRoof = player.onCarriageIndex !== null || player.coyoteOnCarriage;
      player.velocityY = onRoof ? CONFIG.roofJumpVelocity : CONFIG.jumpVelocity;
      player.isGrounded = false;
      player.onCarriageIndex = null;
      player.jumpBufferTimer = 0;
      player.coyoteTimer = 0;
      player.coyoteOnCarriage = false;
      player.landingTimer = 0;
      playSound("jump");
    }

    // Apply gravity and check one-way carriage roof or railway ground landing
    if (!player.isGrounded) {
      const prevY = player.y;
      player.velocityY += CONFIG.gravity * dt;
      player.y += player.velocityY * dt;

      // Only land on carriage roofs when falling from above (never from underneath)
      if (player.velocityY >= 0) {
        for (const platform of platforms) {
          const overlapsX =
            player.x + CONFIG.playerFootHalfWidth >= platform.left &&
            player.x - CONFIG.playerFootHalfWidth <= platform.right;
          const crossedTopFromAbove =
            prevY <= platform.topY + 6 && player.y >= platform.topY;

          if (overlapsX && crossedTopFromAbove) {
            player.y = platform.topY;
            player.velocityY = 0;
            player.isGrounded = true;
            player.onCarriageIndex = platform.index;
            player.landingTimer = 0.12;
            spawnLandingDust(player.x, player.y);
            playSound("landing");
            break;
          }
        }
      }

      // Land smoothly on the railway ground if still airborne
      if (!player.isGrounded && player.y >= player.groundY) {
        player.y = player.groundY;
        player.velocityY = 0;
        player.isGrounded = true;
        player.onCarriageIndex = null;
        player.landingTimer = 0.12;
        spawnLandingDust(player.x, player.y);
      }
    } else if (player.landingTimer > 0) {
      player.landingTimer = Math.max(0, player.landingTimer - dt);
    }

    // Update subtle landing dust particles
    updateLandingDust(dt);

    if (player.isGrounded && !prefersReducedMotion) {
      const speedRatio = player.vx / CONFIG.playerSpeedX;
      const cycleSpeed = 12 + speedRatio * 3.5;
      player.runCycle += dt * cycleSpeed;
    } else if (prefersReducedMotion) {
      player.runCycle = 0;
    }

    for (const key of Object.keys(tappedKeys)) {
      tappedKeys[key] = false;
    }
  }

  function updateLandingDust(dt) {
    const dust = state.player.landingDust;
    if (prefersReducedMotion) {
      dust.length = 0;
      return;
    }

    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.alpha -= dt * 2.6;
      d.radius += dt * 8;
      if (d.alpha <= 0) {
        dust.splice(i, 1);
      }
    }
  }

  function spawnLandingDust(x, y) {
    if (prefersReducedMotion) {
      return;
    }

    const offsets = [-12, -4, 5, 13];
    for (const offset of offsets) {
      state.player.landingDust.push({
        x: x + offset,
        y: y + 2,
        vx: offset * 4 - 45,
        vy: -14 - Math.random() * 16,
        radius: 3 + Math.random() * 2,
        alpha: 0.55,
      });
    }
  }

  function spawnEffectBurst(x, y, color, count) {
    if (prefersReducedMotion) {
      return;
    }

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 55 + Math.random() * 105;
      const life = 0.35 + Math.random() * 0.3;
      state.effects.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        radius: 2 + Math.random() * 2.5,
        life,
        maxLife: life,
        color,
      });
    }
  }

  function updateVisualEffects(dt) {
    if (prefersReducedMotion) {
      state.effects.length = 0;
      return;
    }

    for (let i = state.effects.length - 1; i >= 0; i--) {
      const effect = state.effects[i];
      effect.life -= dt;
      if (effect.life <= 0) {
        state.effects.splice(i, 1);
        continue;
      }

      effect.x += effect.vx * dt;
      effect.y += effect.vy * dt;
      effect.vy += 170 * dt;
    }
  }

  function drawVisualEffects() {
    ctx.save();
    for (const effect of state.effects) {
      ctx.globalAlpha = Math.max(0, effect.life / effect.maxLife);
      ctx.fillStyle = effect.color;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, effect.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function updateHUD() {
    const progressPercent = Math.floor(getDifficultyProgress() * 100);
    if (progressPercent !== state.lastDisplayedProgress) {
      courseProgressEl.setAttribute("aria-valuenow", String(progressPercent));
      courseProgressEl.textContent = `${progressPercent}%`;
      state.lastDisplayedProgress = progressPercent;
    }

    if (levelBadgeEl) {
      levelBadgeEl.textContent = `LEVEL ${state.currentLevel}`;
      levelBadgeEl.dataset.level = String(state.currentLevel);
    }

    if (subtitleEl) {
      subtitleEl.textContent =
        state.currentLevel === 2
          ? "Mountain Pass - Cross the Bridge and Reach the Finish"
          : "Station Express - Reach the Finish Gate";
    }

    if (difficultyEl) {
      if (state.screen === "start") {
        difficultyEl.textContent = "READY";
      } else {
        const progress = getDifficultyProgress();
        const stage = progress < 0.34 ? "STEADY" : progress < 0.67 ? "RISING" : "HIGH";
        difficultyEl.textContent = `${getDifficultyMultiplier().toFixed(2)}x ${stage}`;
      }
    }

    targetHud.hidden = state.currentLevel !== 2 || state.screen === "start";
    if (state.currentLevel === 2) {
      const targetStatuses = [target1StatusEl, target2StatusEl];
      state.targets.forEach((target, index) => {
        const statusEl = targetStatuses[index];
        statusEl.textContent = target.collected ? "COMPLETE" : "INCOMPLETE";
        statusEl.classList.toggle("is-complete", target.collected);
      });
      targetMessageEl.hidden = !areAllTargetsCollected();
    }

    if (scoreEl) {
      const nextScore = String(Math.floor(state.score)).padStart(4, "0");
      if (nextScore !== state.lastDisplayedScore) {
        scoreEl.textContent = nextScore;
        state.lastDisplayedScore = nextScore;
      }
    }

    if (timerEl) {
      const nextTimer = formatTime(state.remainingSeconds);
      timerEl.classList.toggle("is-low", state.screen === "playing" && state.remainingSeconds <= 10);
      if (nextTimer !== state.lastDisplayedTimer) {
        timerEl.textContent = nextTimer;
        state.lastDisplayedTimer = nextTimer;
      }
    }

    if (inputEl) {
      if (state.screen === "start") {
        inputEl.textContent = "SELECT A LEVEL";
        state.lastDisplayedInput = inputEl.textContent;
        return;
      }

      if (state.screen === "paused") {
        inputEl.textContent = "PAUSED";
        state.lastDisplayedInput = inputEl.textContent;
        return;
      }

      if (state.screen === "lose") {
        const failedText = state.level.hitObstacleLabel === "time"
          ? "TIME UP! PRESS R TO RESTART"
          : "COLLISION! PRESS R TO RESTART";
        if (state.lastDisplayedInput !== failedText) {
          inputEl.textContent = failedText;
          state.lastDisplayedInput = failedText;
        }
        return;
      }

      if (state.screen === "levelComplete" || state.screen === "win") {
        const completedText = state.screen === "levelComplete"
          ? "LEVEL 1 COMPLETE - ENTER: LEVEL 2"
          : "FINAL VICTORY";
        if (state.lastDisplayedInput !== completedText) {
          inputEl.textContent = completedText;
          state.lastDisplayedInput = completedText;
        }
        return;
      }

      const active = [];
      if (keys.KeyW) active.push("LANE UP");
      if (keys.ArrowDown || keys.KeyS) active.push("LANE DOWN");
      if (keys.ArrowLeft || keys.KeyA) active.push("LEFT");
      if (keys.ArrowRight || keys.KeyD) active.push("RIGHT");
      if (keys.Space || keys.ArrowUp) active.push("JUMP");

      const nextInput = active.length > 0 ? active.join(" + ") : "READY";
      if (nextInput !== state.lastDisplayedInput) {
        inputEl.textContent = nextInput;
        state.lastDisplayedInput = nextInput;
      }
    }
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const mins = String(Math.floor(total / 60)).padStart(2, "0");
    const secs = String(total % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function getLocomotiveX() {
    const train = state.train;
    return train.baseX + train.carriageCount * (train.carriageWidth + train.carriageGap);
  }

  // ---------------------------------------------------------------------------
  // Rendering Helpers & Logic
  // ---------------------------------------------------------------------------
  function drawRoundedRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }

  function render() {
    ctx.clearRect(0, 0, CONFIG.width, CONFIG.height);

    drawSkyAndHorizon();
    drawDistantSkyline();
    drawLevel2Bridge();
    drawMidgroundTrees();
    drawRailwayPolesAndSignals();
    drawTrackBedAndRails();
    drawTracksidePath();
    drawStartArea();
    drawFinishArea();
    drawTrain();
    drawObstacles();
    drawTargets();
    drawPlayer();
    drawVisualEffects();
    drawLevelProgressBar();
    drawLevelIntroBanner();
    drawLevelCompleteOverlay();
    drawCollisionOverlay();
  }

  function drawObstacles() {
    ctx.save();
    ctx.globalAlpha = 1;

    // Draw visible static railway obstacles sorted by laneY for proper depth
    const visible = state.obstacles.concat(state.movingHazards)
      .map((obs) => ({ obs, screenX: obs.worldX - state.worldOffset }))
      .filter(({ obs, screenX }) => screenX + obs.width >= -20 && screenX <= CONFIG.width + 20)
      .sort((a, b) => a.obs.laneY - b.obs.laneY);

    for (const { obs, screenX } of visible) {
      // Ground shadow under obstacle
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(
        screenX + obs.width / 2,
        obs.laneY + 3,
        obs.width * 0.54,
        7,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      if (obs.type === "crate") {
        drawWoodenCrate(screenX, obs.laneY - obs.height, obs.width, obs.height);
      } else if (obs.type === "barrier") {
        drawRailwayBarrier(screenX, obs.laneY - obs.height, obs.width, obs.height);
      } else if (obs.type === "barrel") {
        drawRailwayBarrel(screenX, obs.laneY - obs.height, obs.width, obs.height);
      }

      const label = obs.label.indexOf("moving ") === 0
        ? "MOVING"
        : obs.type === "crate" ? "CRATE" : obs.type === "barrel" ? "BARREL" : "BARRIER";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(screenX + obs.width / 2 - 26, obs.laneY - obs.height - 18, 52, 14);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, screenX + obs.width / 2, obs.laneY - obs.height - 5);
    }

    ctx.restore();
  }

  function drawTargets() {
    if (state.currentLevel !== 2) {
      return;
    }

    for (const target of state.targets) {
      const screenX = target.worldX - state.worldOffset;
      if (screenX < -50 || screenX > CONFIG.width + 50) {
        continue;
      }

      const centerY = target.laneY - 42;
      const pulse = prefersReducedMotion
        ? 1
        : 0.88 + Math.sin(state.elapsedSeconds * 4 + target.id) * 0.12;
      const color = target.collected ? "#22c55e" : "#facc15";

      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = target.collected ? "rgba(34, 197, 94, 0.2)" : "rgba(56, 189, 248, 0.24)";
      ctx.beginPath();
      ctx.arc(screenX, centerY, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(screenX, centerY + 18);
      ctx.lineTo(screenX, target.laneY - 5);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(screenX, centerY - 18);
      ctx.lineTo(screenX + 16, centerY);
      ctx.lineTo(screenX, centerY + 18);
      ctx.lineTo(screenX - 16, centerY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(target.collected ? "✓" : String(target.id), screenX, centerY);

      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fillRect(screenX - 36, centerY - 42, 72, 16);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 10px sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(`TARGET ${target.id}`, screenX, centerY - 34);
      ctx.restore();
    }
  }

  function drawWoodenCrate(x, y, width, height) {
    // High-contrast golden timber body
    ctx.fillStyle = "#d97706";
    drawRoundedRect(x, y, width, height, 4);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Top sunlit bevel
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(x + 3, y + 2, width - 6, 4);

    // Inner recessed wood panel
    ctx.fillStyle = "#92400e";
    ctx.fillRect(x + 7, y + 7, width - 14, height - 14);

    // Diagonal brace plank
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + height - 8);
    ctx.lineTo(x + width - 8, y + 8);
    ctx.stroke();

    // Frame border & corner nails
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 6, y + 6, width - 12, height - 12);

    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(x + 3, y + 3, 3, 3);
    ctx.fillRect(x + width - 6, y + 3, 3, 3);
    ctx.fillRect(x + 3, y + height - 6, 3, 3);
    ctx.fillRect(x + width - 6, y + height - 6, 3, 3);
  }

  function drawRailwayBarrier(x, y, width, height) {
    // Steel support legs with feet
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x + 8, y + 14, 7, height - 14);
    ctx.fillRect(x + width - 15, y + 14, 7, height - 14);
    ctx.fillStyle = "#64748b";
    ctx.fillRect(x + 5, y + height - 5, 13, 5);
    ctx.fillRect(x + width - 18, y + height - 5, 13, 5);

    // Warning crossbar plank
    ctx.fillStyle = "#ef4444";
    drawRoundedRect(x, y + 9, width, 18, 4);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // High-contrast white hazard stripes
    ctx.fillStyle = "#f8fafc";
    for (let sx = 7; sx < width - 11; sx += 16) {
      ctx.fillRect(x + sx, y + 11, 7, 14);
    }

    // Glowing amber beacon lamp on top
    ctx.fillStyle = "rgba(250, 204, 21, 0.42)";
    ctx.beginPath();
    ctx.arc(x + width / 2, y + 4, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(x + width / 2, y + 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRailwayBarrel(x, y, width, height) {
    // Curved cylindrical hazard drum body
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 7);
    ctx.quadraticCurveTo(x, y + height / 2, x + 4, y + height - 5);
    ctx.quadraticCurveTo(x + width / 2, y + height + 1, x + width - 4, y + height - 5);
    ctx.quadraticCurveTo(x + width, y + height / 2, x + width - 4, y + 7);
    ctx.quadraticCurveTo(x + width / 2, y + 1, x + 4, y + 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Circular top and bottom rims make the barrel read clearly as a drum
    ctx.fillStyle = "#fca5a5";
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + 7, width / 2 - 4, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // High-visibility yellow center hazard band
    ctx.fillStyle = "#fde047";
    ctx.fillRect(x + 2, y + 18, width - 4, 15);

    // Vertical specular sheen & metal drum ribs
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    ctx.fillRect(x + 5, y + 6, 5, height - 10);

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x - 1, y + 14, width + 2, 3);
    ctx.fillRect(x - 1, y + 35, width + 2, 3);

    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + height - 5, width / 2 - 4, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawStartArea() {
    const screenX = state.level.startWorldX - state.worldOffset;
    if (screenX < -180 || screenX > CONFIG.width + 180) {
      return;
    }

    // Checkered starting strip painted on the trackside path
    for (let row = 0; row < 5; row++) {
      ctx.fillStyle = row % 2 === 0 ? "#f8fafc" : "#f59e0b";
      ctx.fillRect(screenX - 8, 434 + row * 12, 16, 12);
    }

    // Starting station sign post behind the running path
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(screenX - 4, 344, 8, 78);
    ctx.fillStyle = "#0f172a";
    drawRoundedRect(screenX - 38, 326, 76, 28, 6);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("START", screenX, 345);
    ctx.textAlign = "left";
  }

  function drawFinishArea() {
    const screenX = state.level.finishWorldX - state.worldOffset;
    if (screenX < -220 || screenX > CONFIG.width + 220) {
      return;
    }

    // Checkered finish line across the trackside running path
    for (let row = 0; row < 7; row++) {
      ctx.fillStyle = row % 2 === 0 ? "#f8fafc" : "#0f172a";
      ctx.fillRect(screenX - 10, 434 + row * 12, 10, 12);
      ctx.fillStyle = row % 2 === 0 ? "#0f172a" : "#f8fafc";
      ctx.fillRect(screenX, 434 + row * 12, 10, 12);
    }

    // Finish station gantry post behind the path (never occludes player)
    ctx.fillStyle = "#334155";
    ctx.fillRect(screenX - 5, 316, 10, 106);

    // Checkered finish signboard
    ctx.fillStyle = "#0f172a";
    drawRoundedRect(screenX - 48, 294, 96, 32, 6);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#22c55e";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FINISH", screenX, 315);
    ctx.textAlign = "left";

    // Glowing finish beacon lamp
    ctx.fillStyle = "rgba(34, 197, 94, 0.3)";
    ctx.beginPath();
    ctx.arc(screenX, 284, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(screenX, 284, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLevelProgressBar() {
    const totalSpan = state.level.finishWorldX - state.level.startWorldX;
    const progress = Math.max(
      0,
      Math.min(1, (getPlayerWorldX() - state.level.startWorldX) / totalSpan)
    );

    const barW = 360;
    const barX = (CONFIG.width - barW) / 2;
    const barY = 16;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    drawRoundedRect(barX - 18, barY - 6, barW + 36, 30, 8);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Label
    ctx.fillStyle = state.currentLevel === 2 ? "#38bdf8" : "#f59e0b";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(`LEVEL ${state.currentLevel}`, barX - 8, barY + 13);

    // Track bar
    const trackX = barX + 54;
    const trackW = barW - 104;
    ctx.fillStyle = "#334155";
    drawRoundedRect(trackX, barY + 6, trackW, 6, 3);

    // Filled progress
    ctx.fillStyle = "#22c55e";
    drawRoundedRect(trackX, barY + 6, Math.max(6, trackW * progress), 6, 3);

    // Runner marker dot
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(trackX + trackW * progress, barY + 9, 5, 0, Math.PI * 2);
    ctx.fill();

    // Percentage
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${Math.floor(progress * 100)}%`, barX + barW + 8, barY + 13);
    ctx.textAlign = "left";
    ctx.restore();
  }

  function drawLevelIntroBanner() {
    if (state.level.introTimer <= 0 || state.level.completed || state.level.failed) {
      return;
    }

    const alpha = Math.min(1, state.level.introTimer / 0.7);
    const boxW = 430;
    const boxH = 82;
    const boxX = (CONFIG.width - boxW) / 2;
    const boxY = 64;

    ctx.save();
    ctx.globalAlpha = alpha;

    const accent = state.currentLevel === 2 ? "#38bdf8" : "#f59e0b";
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    drawRoundedRect(boxX, boxY, boxW, boxH, 10);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(state.level.title, CONFIG.width / 2, boxY + 33);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "14px sans-serif";
    ctx.fillText(
      state.currentLevel === 2
        ? "The Challenge Gets Harder!"
        : "Run, jump onto carriages, and reach the Finish Line!",
      CONFIG.width / 2,
      boxY + 60
    );

    ctx.restore();
  }

  function drawLevelEndOverlay(accentColor, title, message, hint, showResults = true) {
    const boxW = 460;
    const boxH = 190;
    const boxX = (CONFIG.width - boxW) / 2;
    const boxY = 90;

    ctx.save();

    ctx.fillStyle = "rgba(11, 17, 24, 0.92)";
    drawRoundedRect(boxX, boxY, boxW, boxH, 14);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = accentColor;
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(title, CONFIG.width / 2, boxY + 48);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "15px sans-serif";
    ctx.fillText(message, CONFIG.width / 2, boxY + 82);

    if (showResults) {
      ctx.fillStyle = "#f59e0b";
      ctx.font = "bold 17px monospace";
      ctx.fillText(
        `SCORE: ${String(state.level.finishScore).padStart(4, "0")}   |   TIME LEFT: ${formatTime(state.level.finishTime)}`,
        CONFIG.width / 2,
        boxY + 120
      );
    }

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "14px sans-serif";
    ctx.fillText(hint, CONFIG.width / 2, boxY + 158);

    ctx.restore();
  }

  function drawLevelCompleteOverlay() {
    if (!state.level.completed) {
      return;
    }
    const level2 = state.currentLevel === 2;
    drawLevelEndOverlay(
      "#22c55e",
      `LEVEL ${state.currentLevel} COMPLETE!`,
      level2
        ? "You conquered the Mountain Pass and reached the finish!"
        : "You raced past the Station Express and crossed the Finish Line!",
      level2 ? "Press R or Enter to Replay Level 2" : "Press Enter for Level 2 | R to Replay Level 1",
      false
    );
  }

  function drawCollisionOverlay() {
    if (!state.level.failed) {
      return;
    }
    drawLevelEndOverlay(
      "#ef4444",
      `CRASH! LEVEL ${state.currentLevel} FAILED`,
      state.level.hitObstacleLabel === "time"
        ? "Time ran out before you reached the finish."
        : `You hit a ${state.level.hitObstacleLabel}! Jump over obstacles or shift lanes.`,
      `Press R or Enter to Restart Level ${state.currentLevel}`,
      false
    );
  }

  function drawSkyAndHorizon() {
    const level2 = state.currentLevel === 2;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 355);
    skyGrad.addColorStop(0, level2 ? "#071a2b" : "#0b1322");
    skyGrad.addColorStop(0.5, level2 ? "#16445a" : "#1d324c");
    skyGrad.addColorStop(0.84, level2 ? "#287c88" : "#9a4a33");
    skyGrad.addColorStop(1, level2 ? "#b9a16a" : "#e08438");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CONFIG.width, 360);

    // Subtle twilight stars near the upper sky
    ctx.fillStyle = "rgba(248, 250, 252, 0.45)";
    const stars = [
      [95, 42],
      [210, 68],
      [340, 35],
      [510, 56],
      [660, 38],
      [890, 64],
    ];
    for (const [sx, sy] of stars) {
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Level 2 uses a cool moonlit horizon instead of Level 1's sunset.
    const sunGrad = ctx.createRadialGradient(800, 290, 12, 800, 290, 165);
    sunGrad.addColorStop(0, level2 ? "rgba(186, 230, 253, 0.78)" : "rgba(254, 240, 138, 0.78)");
    sunGrad.addColorStop(0.42, level2 ? "rgba(56, 189, 248, 0.3)" : "rgba(245, 158, 11, 0.3)");
    sunGrad.addColorStop(1, level2 ? "rgba(56, 189, 248, 0)" : "rgba(245, 158, 11, 0)");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(610, 110, 380, 250);

    // Drifting clouds
    ctx.fillStyle = "rgba(241, 245, 249, 0.16)";
    for (const cloud of state.clouds) {
      drawRoundedRect(cloud.x, cloud.y, cloud.width, 24, 12);
      drawRoundedRect(cloud.x + 22, cloud.y - 12, cloud.width * 0.55, 22, 11);
    }

    // Layer 1: Far misty mountain peaks (slowest parallax)
    const farMountainOffset = (state.worldOffset * 0.07) % 480;
    ctx.fillStyle = level2 ? "#16445a" : "#1d2f45";
    ctx.beginPath();
    ctx.moveTo(-480 - farMountainOffset, 345);
    for (let x = -480; x <= CONFIG.width + 480; x += 240) {
      const drawX = x - farMountainOffset;
      ctx.lineTo(drawX + 120, 228);
      ctx.lineTo(drawX + 240, 325);
    }
    ctx.lineTo(CONFIG.width, 365);
    ctx.lineTo(-480 - farMountainOffset, 365);
    ctx.closePath();
    ctx.fill();

    // Layer 2: Rolling midground hills
    const hillOffset = (state.worldOffset * 0.15) % 400;
    ctx.fillStyle = level2 ? "#173b49" : "#162436";
    ctx.beginPath();
    ctx.moveTo(-400 - hillOffset, 330);
    for (let x = -400; x <= CONFIG.width + 400; x += 200) {
      const drawX = x - hillOffset;
      ctx.quadraticCurveTo(drawX + 100, 260, drawX + 200, 330);
    }
    ctx.lineTo(CONFIG.width, 365);
    ctx.lineTo(-400 - hillOffset, 365);
    ctx.closePath();
    ctx.fill();
  }

  function drawDistantSkyline() {
    // Layer 3: Railway depot buildings, station house & water tower
    const tileWidth = 540;
    const skylineOffset = (state.worldOffset * 0.28) % tileWidth;

    for (let base = -skylineOffset; base < CONFIG.width + tileWidth; base += tileWidth) {
      ctx.fillStyle = state.currentLevel === 2 ? "#123342" : "#101b29";

      // Warehouse / engine shed with pitched roof
      ctx.fillRect(base + 28, 304, 112, 48);
      ctx.beginPath();
      ctx.moveTo(base + 22, 304);
      ctx.lineTo(base + 84, 280);
      ctx.lineTo(base + 146, 304);
      ctx.closePath();
      ctx.fill();

      // Railway water tower with cross-bracing
      ctx.fillRect(base + 202, 294, 6, 58);
      ctx.fillRect(base + 228, 294, 6, 58);
      ctx.fillRect(base + 204, 318, 28, 3);
      drawRoundedRect(base + 194, 262, 48, 34, 4);
      ctx.beginPath();
      ctx.moveTo(base + 191, 264);
      ctx.lineTo(base + 218, 248);
      ctx.lineTo(base + 245, 264);
      ctx.closePath();
      ctx.fill();

      // Brick-style station block & tall signal box
      ctx.fillRect(base + 305, 296, 102, 56);
      ctx.fillRect(base + 299, 290, 114, 7);
      ctx.fillRect(base + 436, 270, 48, 82);
      ctx.beginPath();
      ctx.moveTo(base + 430, 270);
      ctx.lineTo(base + 460, 252);
      ctx.lineTo(base + 490, 270);
      ctx.closePath();
      ctx.fill();

      // Warm lit depot & signal box windows
      ctx.fillStyle =
        state.currentLevel === 2 ? "rgba(103, 232, 249, 0.48)" : "rgba(251, 191, 36, 0.38)";
      ctx.fillRect(base + 46, 316, 14, 12);
      ctx.fillRect(base + 74, 316, 14, 12);
      ctx.fillRect(base + 102, 316, 14, 12);
      ctx.fillRect(base + 322, 310, 16, 14);
      ctx.fillRect(base + 350, 310, 16, 14);
      ctx.fillRect(base + 378, 310, 16, 14);
      ctx.fillRect(base + 446, 280, 28, 14);
    }
  }

  function drawLevel2Bridge() {
    if (state.currentLevel !== 2) {
      return;
    }

    const tileWidth = 820;
    const offset = (state.worldOffset * 0.2) % tileWidth;
    for (let base = -offset - tileWidth; base < CONFIG.width + tileWidth; base += tileWidth) {
      ctx.fillStyle = "#123746";
      ctx.fillRect(base + 22, 248, tileWidth - 44, 18);
      ctx.fillStyle = "#287183";
      ctx.fillRect(base + 22, 266, tileWidth - 44, 7);

      ctx.strokeStyle = "#0b2a38";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(base + 34, 249);
      ctx.lineTo(base + 120, 294);
      ctx.lineTo(base + 210, 249);
      ctx.lineTo(base + 300, 294);
      ctx.lineTo(base + 390, 249);
      ctx.lineTo(base + 480, 294);
      ctx.lineTo(base + 570, 249);
      ctx.lineTo(base + 660, 294);
      ctx.lineTo(base + 786, 249);
      ctx.stroke();

      ctx.fillStyle = "#1b5363";
      ctx.fillRect(base + 38, 266, 24, 84);
      ctx.fillRect(base + 758, 266, 24, 84);
      ctx.fillStyle = "#4a8790";
      ctx.fillRect(base + 30, 345, 40, 6);
      ctx.fillRect(base + 750, 345, 40, 6);
    }
  }

  function drawMidgroundTrees() {
    // Layer 4: Trees & shrubbery scrolling faster than distant buildings
    const tileWidth = 360;
    const treeOffset = (state.worldOffset * 0.45) % tileWidth;

    for (let base = -treeOffset; base < CONFIG.width + tileWidth; base += tileWidth) {
      // Pine tree
      drawPineTree(base + 48, 350, 1.0);
      // Leafy deciduous tree
      drawLeafyTree(base + 148, 350, 0.95);
      // Smaller pine tree
      drawPineTree(base + 252, 350, 0.82);

      // Low trackside shrubs
      ctx.fillStyle = "#164e3a";
      drawRoundedRect(base + 86, 338, 38, 14, 7);
      ctx.fillStyle = "#1e6b4f";
      drawRoundedRect(base + 286, 336, 46, 16, 8);
    }
  }

  function drawPineTree(cx, groundY, scale) {
    const trunkW = 8 * scale;
    const trunkH = 22 * scale;
    ctx.fillStyle = "#4a3222";
    ctx.fillRect(cx - trunkW / 2, groundY - trunkH, trunkW, trunkH);

    const tiers = [
      { yOffset: 16, width: 40, height: 28, color: "#144936" },
      { yOffset: 34, width: 32, height: 26, color: "#1a5c44" },
      { yOffset: 50, width: 22, height: 24, color: "#227254" },
    ];

    for (const tier of tiers) {
      const topY = groundY - (tier.yOffset + tier.height) * scale;
      const baseY = groundY - tier.yOffset * scale;
      const halfW = (tier.width * scale) / 2;

      ctx.fillStyle = tier.color;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(cx + halfW, baseY);
      ctx.lineTo(cx - halfW, baseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawLeafyTree(cx, groundY, scale) {
    const trunkW = 9 * scale;
    const trunkH = 30 * scale;
    ctx.fillStyle = "#523726";
    ctx.fillRect(cx - trunkW / 2, groundY - trunkH, trunkW, trunkH);

    ctx.fillStyle = "#16533d";
    ctx.beginPath();
    ctx.arc(cx - 10 * scale, groundY - 36 * scale, 15 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 11 * scale, groundY - 35 * scale, 14 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1f6e50";
    ctx.beginPath();
    ctx.arc(cx, groundY - 46 * scale, 18 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRailwayPolesAndSignals() {
    // Layer 5: Overhead catenary masts & dedicated railway signals
    const spacing = 260;
    const scrolled = state.worldOffset * 0.68;
    const firstPoleIndex = Math.floor(scrolled / spacing);
    const poleOffset = scrolled % spacing;

    for (let i = 0; i * spacing - poleOffset < CONFIG.width + spacing; i++) {
      const x = i * spacing - poleOffset;
      const worldPoleIndex = firstPoleIndex + i;

      // Sagging catenary wire to the next pole
      ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, 178);
      ctx.quadraticCurveTo(x + spacing * 0.5, 192, x + spacing + 4, 178);
      ctx.stroke();

      // Upper support wire
      ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 4, 168);
      ctx.lineTo(x + spacing + 4, 168);
      ctx.stroke();

      // Steel catenary mast
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x, 165, 8, 195);
      ctx.fillRect(x - 10, 175, 28, 5);

      // Dedicated multi-aspect railway signal post every 2nd pole
      if (worldPoleIndex % 2 === 0) {
        const sigX = x + 36;
        // Signal relay box & base
        ctx.fillStyle = "#334155";
        ctx.fillRect(sigX - 6, 330, 18, 22);
        // Striped signal mast
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(sigX, 224, 6, 126);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(sigX, 248, 6, 14);
        ctx.fillRect(sigX, 280, 6, 14);
        ctx.fillRect(sigX, 312, 6, 14);

        // Signal head housing (top amber/red/green aspects)
        ctx.fillStyle = "#0f172a";
        drawRoundedRect(sigX - 6, 200, 18, 42, 6);

        // Red & amber unlit lenses
        ctx.fillStyle = "#451a1a";
        ctx.beginPath();
        ctx.arc(sigX + 3, 210, 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#453211";
        ctx.beginPath();
        ctx.arc(sigX + 3, 221, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Active glowing green aspect
        ctx.fillStyle = "rgba(34, 197, 94, 0.28)";
        ctx.beginPath();
        ctx.arc(sigX + 3, 232, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#22c55e";
        ctx.beginPath();
        ctx.arc(sigX + 3, 232, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawTrackBedAndRails() {
    // Sloped gravel embankment ballast
    const ballastGrad = ctx.createLinearGradient(0, 346, 0, 420);
    ballastGrad.addColorStop(0, "#3b3632");
    ballastGrad.addColorStop(0.25, "#2b2826");
    ballastGrad.addColorStop(1, "#1c1917");
    ctx.fillStyle = ballastGrad;
    ctx.fillRect(0, 348, CONFIG.width, 72);

    // Top shoulder bevel & bottom embankment lip
    ctx.fillStyle = "#57534e";
    ctx.fillRect(0, 348, CONFIG.width, 3);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 417, CONFIG.width, 3);

    // Grass tufts along upper embankment border (scrolled with world)
    const grassSpacing = 120;
    const grassOffset = state.worldOffset % grassSpacing;
    ctx.fillStyle = "#226748";
    for (let x = -grassOffset; x < CONFIG.width + grassSpacing; x += grassSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, 349);
      ctx.lineTo(x + 4, 341);
      ctx.lineTo(x + 8, 349);
      ctx.lineTo(x + 12, 343);
      ctx.lineTo(x + 16, 349);
      ctx.closePath();
      ctx.fill();
    }

    // Multi-tone gravel pebbles scrolling across the ballast bed
    const gravelSpacing = 56;
    const gravelOffset = state.worldOffset % gravelSpacing;
    for (let x = -gravelOffset; x < CONFIG.width + gravelSpacing; x += gravelSpacing) {
      ctx.fillStyle = "#44403c";
      ctx.fillRect(x + 6, 355, 9, 4);
      ctx.fillRect(x + 28, 408, 11, 4);
      ctx.fillStyle = "#57534e";
      ctx.fillRect(x + 22, 359, 6, 3);
      ctx.fillRect(x + 10, 410, 7, 3);
    }

    // Perspective wooden sleepers (narrower at far rail, wider at near rail)
    const tieSpacing = 44;
    const tieOffset = state.worldOffset % tieSpacing;
    const topY = CONFIG.trackTopY - 5;
    const bottomY = CONFIG.trackBottomY + 11;

    for (let x = -tieOffset; x < CONFIG.width + tieSpacing; x += tieSpacing) {
      // Sleeper shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.moveTo(x + 4, topY + 2);
      ctx.lineTo(x + 18, topY + 2);
      ctx.lineTo(x + 23, bottomY + 3);
      ctx.lineTo(x + 1, bottomY + 3);
      ctx.closePath();
      ctx.fill();

      // Main timber body with perspective slant
      ctx.fillStyle = "#5c3d28";
      ctx.beginPath();
      ctx.moveTo(x + 2, topY);
      ctx.lineTo(x + 15, topY);
      ctx.lineTo(x + 20, bottomY);
      ctx.lineTo(x - 2, bottomY);
      ctx.closePath();
      ctx.fill();

      // Wood grain highlight & dark weathered center streak
      ctx.fillStyle = "#7c5338";
      ctx.fillRect(x + 3, topY, 11, 4);
      ctx.fillStyle = "#432b1c";
      ctx.fillRect(x + 6, topY + 9, 4, 24);

      // Steel tie-plates & rail fastener bolts
      ctx.fillStyle = "#334155";
      ctx.fillRect(x + 2, CONFIG.trackTopY - 1, 13, 5);
      ctx.fillRect(x, CONFIG.trackBottomY - 1, 17, 5);
    }

    // Twin parallel steel rails (far rail slightly thinner for perspective)
    drawRail(CONFIG.trackTopY, 5);
    drawRail(CONFIG.trackBottomY, 7);

    // Trackside distance mileposts
    const postSpacing = 440;
    const postOffset = state.worldOffset % postSpacing;
    for (let x = -postOffset; x < CONFIG.width + postSpacing; x += postSpacing) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(x, 398, 6, 22);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(x - 6, 392, 18, 11);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(x - 3, 396, 12, 3);
    }
  }

  function drawRail(y, thickness) {
    // Rail rust/shadow web
    ctx.fillStyle = "#475569";
    ctx.fillRect(0, y + 2, CONFIG.width, thickness);
    // Steel body
    ctx.fillStyle = "#64748b";
    ctx.fillRect(0, y, CONFIG.width, thickness - 1);
    // Bright top rail crown
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, y, CONFIG.width, 2);

    // Rail expansion joints (fishplates) scrolling along the rail
    const jointSpacing = 220;
    const jointOffset = state.worldOffset % jointSpacing;
    ctx.fillStyle = "#334155";
    for (let x = -jointOffset; x < CONFIG.width + jointSpacing; x += jointSpacing) {
      ctx.fillRect(x, y + 1, 12, thickness);
    }
  }

  function drawTrain() {
    const train = state.train;
    const bobY = getTrainBobY();
    const { carriageWidth, carriageGap, carriageCount, carriageColors } = train;
    const trainY = train.y + bobY;

    // Render smoke behind/above locomotive
    for (const p of train.smokeParticles) {
      ctx.fillStyle = `rgba(226, 232, 240, ${p.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw trailing passenger carriages (left to right) with consistent spacing
    for (let i = 0; i < carriageCount; i++) {
      const cx = train.baseX + i * (carriageWidth + carriageGap);
      const color = carriageColors[i % carriageColors.length];
      drawCarriage(cx, trainY, carriageWidth, color, i + 1);
      drawCarriageConnector(cx + carriageWidth, trainY, carriageGap);
    }

    // Draw front locomotive aligned to the same rail height
    const locoX = getLocomotiveX();
    drawLocomotive(locoX, trainY);
  }

  function drawCarriageConnector(x, y, gap) {
    // Vestibule accordion connector + steel drawbar coupling
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x - 1, y + 20, gap + 2, 54);
    ctx.fillStyle = "#475569";
    ctx.fillRect(x + Math.round(gap * 0.25), y + 22, 3, 50);
    ctx.fillRect(x + Math.round(gap * 0.65), y + 22, 3, 50);
    ctx.fillStyle = "#334155";
    ctx.fillRect(x, y + 74, gap, 8);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y + 74, gap, 8);
  }

  function drawCarriage(x, y, width, bodyColor, carNumber) {
    const height = 84;

    // Main carriage body with crisp cartoon outline
    ctx.fillStyle = bodyColor;
    drawRoundedRect(x, y + 10, width, height, 6);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Lower chassis frame
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 4, y + 86, width - 8, 8);

    // Roof cap & vents
    ctx.fillStyle = "#334155";
    drawRoundedRect(x - 3, y + 4, width + 6, 12, 4);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.fillRect(x + 34, y, 22, 5);
    ctx.fillRect(x + width - 56, y, 22, 5);

    // Accent stripe
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x + 1, y + 66, width - 2, 7);

    // Framed lit passenger windows with subtle glass gleam
    for (let w = 0; w < 3; w++) {
      const wx = x + 14 + w * 36;
      ctx.fillStyle = "#0f172a";
      drawRoundedRect(wx - 2, y + 24, 28, 28, 5);
      ctx.fillStyle = "#fde68a";
      drawRoundedRect(wx, y + 26, 24, 24, 4);
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.fillRect(wx + 3, y + 29, 5, 16);
    }

    // Carriage boarding door
    const doorX = x + width - 38;
    ctx.fillStyle = "#0f172a";
    drawRoundedRect(doorX, y + 20, 26, 66, 3);
    ctx.fillStyle = "#1e293b";
    drawRoundedRect(doorX + 2, y + 22, 22, 62, 2);
    // Door upper window
    ctx.fillStyle = "#fde68a";
    drawRoundedRect(doorX + 6, y + 27, 14, 18, 2);
    // Door handle & boarding step
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(doorX + 5, y + 52, 4, 8);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(doorX + 1, y + 88, 24, 5);

    // Carriage number badge
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(x + 8, y + 75, 26, 13);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`0${carNumber}`, x + 13, y + 85);

    // Wheel bogies aligned to the same rail contact line (y + 117)
    drawWheel(x + 30, y + 104, 13);
    drawWheel(x + 62, y + 104, 13);
    drawWheel(x + width - 62, y + 104, 13);
    drawWheel(x + width - 30, y + 104, 13);
  }

  function drawLocomotive(x, y) {
    // Headlight beam
    const beamGrad = ctx.createLinearGradient(x + 168, y + 54, x + 360, y + 54);
    beamGrad.addColorStop(0, "rgba(254, 240, 138, 0.45)");
    beamGrad.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(x + 168, y + 48);
    ctx.lineTo(x + 360, y + 12);
    ctx.lineTo(x + 360, y + 98);
    ctx.lineTo(x + 168, y + 62);
    ctx.closePath();
    ctx.fill();

    // Rear cab with cartoon outline
    ctx.fillStyle = "#991b1b";
    drawRoundedRect(x, y - 4, 62, 98, 5);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Cab roof
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x - 5, y - 10, 72, 10);
    ctx.strokeRect(x - 5, y - 10, 72, 10);

    // Cab window & cab side door
    ctx.fillStyle = "#fef08a";
    drawRoundedRect(x + 14, y + 12, 32, 26, 4);
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fillRect(x + 17, y + 15, 6, 18);
    ctx.fillStyle = "#7f1d1d";
    drawRoundedRect(x + 18, y + 44, 22, 40, 3);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x + 33, y + 60, 4, 6);

    // Boiler cylinder with cartoon outline
    ctx.fillStyle = "#1e293b";
    drawRoundedRect(x + 60, y + 18, 104, 66, 8);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Steam dome & boiler brass bands
    ctx.fillStyle = "#334155";
    drawRoundedRect(x + 80, y + 6, 22, 14, 6);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x + 84, y + 18, 6, 66);
    ctx.fillRect(x + 128, y + 18, 6, 66);

    // Chimney stack
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 116, y - 14, 18, 34);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x + 112, y - 18, 26, 6);

    // Headlight lamp
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(x + 166, y + 55, 7, 0, Math.PI * 2);
    ctx.fill();

    // Chassis & Cowcatcher
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - 2, y + 84, 168, 12);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(x + 162, y + 84);
    ctx.lineTo(x + 186, y + 104);
    ctx.lineTo(x + 158, y + 104);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Locomotive wheels & animated connecting rod
    drawWheel(x + 28, y + 102, 15);
    drawWheel(x + 74, y + 102, 15);
    drawWheel(x + 122, y + 102, 15);

    const rodOffsetX = Math.cos(state.train.wheelAngle) * 7;
    const rodOffsetY = Math.sin(state.train.wheelAngle) * 7;
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + 28 + rodOffsetX, y + 102 + rodOffsetY);
    ctx.lineTo(x + 122 + rodOffsetX, y + 102 + rodOffsetY);
    ctx.stroke();
  }

  function drawWheel(cx, cy, radius) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.train.wheelAngle);

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating spokes
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-radius + 3, 0);
    ctx.lineTo(radius - 3, 0);
    ctx.moveTo(0, -radius + 3);
    ctx.lineTo(0, radius - 3);
    ctx.stroke();

    // Center axle hub
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTracksidePath() {
    // Foreground running path alongside the tracks
    const groundGrad = ctx.createLinearGradient(0, 420, 0, CONFIG.height);
    groundGrad.addColorStop(0, "#334155");
    groundGrad.addColorStop(0.18, "#475569");
    groundGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, 420, CONFIG.width, CONFIG.height - 420);

    // Platform curb stones scrolling along the track edge
    const curbSpacing = 60;
    const curbOffset = state.worldOffset % curbSpacing;
    ctx.fillStyle = "#64748b";
    ctx.fillRect(0, 420, CONFIG.width, 6);
    ctx.fillStyle = "#1e293b";
    for (let x = -curbOffset; x < CONFIG.width + curbSpacing; x += curbSpacing) {
      ctx.fillRect(x, 420, 2, 6);
    }

    // Yellow safety line near platform edge
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(0, 429, CONFIG.width, 4);

    // Scrolling lane dashes so player speed is visually clear
    const dashSpacing = 90;
    const dashOffset = state.worldOffset % dashSpacing;
    ctx.fillStyle = "rgba(226, 232, 240, 0.16)";
    for (let x = -dashOffset; x < CONFIG.width + dashSpacing; x += dashSpacing) {
      ctx.fillRect(x, 466, 42, 4);
    }
  }

  function drawPlayer() {
    const p = state.player;
    const platforms = getCarriagePlatforms();
    const footY = p.y;
    const landingSquash =
      !prefersReducedMotion && p.isGrounded && p.landingTimer > 0
        ? Math.sin((p.landingTimer / 0.12) * Math.PI) * 4
        : 0;
    const celebrating = state.screen === "win" && state.celebrationTime < 2.4;
    const strideBounce = !prefersReducedMotion && p.isGrounded
      ? Math.abs(Math.sin(p.runCycle)) * 3 - landingSquash
      : 0;
    const celebrationBounce = !prefersReducedMotion && celebrating
      ? Math.max(0, Math.sin(state.celebrationTime * 8)) * 8
      : 0;

    // Project ground shadow onto carriage roof when above/on a carriage, else railway ground
    const platformBelow = findSupportingPlatform(
      p.x,
      CONFIG.playerFootHalfWidth,
      platforms
    );
    const shadowSurfaceY =
      platformBelow && footY <= platformBelow.topY + 2
        ? platformBelow.topY + 2
        : p.groundY + 4;
    const heightAboveSurface = Math.min(0, footY - shadowSurfaceY);

    ctx.save();
    ctx.globalAlpha = 1;

    // Ground shadow scales with height above the supporting surface
    const jumpScale = Math.max(0.45, 1 + heightAboveSurface / 180);
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.beginPath();
    ctx.ellipse(p.x, shadowSurfaceY, 22 * jumpScale, 7 * jumpScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dust puffs on landing
    for (const d of p.landingDust) {
      ctx.fillStyle = `rgba(226, 232, 240, ${d.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.translate(p.x, footY - strideBounce - celebrationBounce);

    // Smooth forward lean scaled by horizontal movement & jump phase
    const jumpLean = !p.isGrounded ? (p.velocityY < 0 ? 0.07 : -0.03) : 0;
    const lean = 0.07 + (p.vx / CONFIG.playerSpeedX) * 0.08 + jumpLean;
    ctx.rotate(lean);

    // Trailing bright amber scarf reacts to running or vertical jump velocity
    const scarfWave = prefersReducedMotion
      ? 0
      : p.isGrounded
        ? Math.sin(p.runCycle * 1.4) * 5
        : Math.max(-10, Math.min(12, -p.velocityY * 0.018));
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, -52);
    ctx.quadraticCurveTo(-19, -54 + scarfWave, -30, -46 + scarfWave * 0.65);
    ctx.stroke();

    // Back leg & back arm (jumping pose while airborne, running cycle on ground)
    if (celebrating) {
      drawRunnerLeg(p.runCycle + Math.PI, "#1e3a5f", "#cbd5e1");
      drawArticulatedArm(1, -49, -11, -63, -17, -77, "#0284c7", "#fcd34d");
    } else if (!p.isGrounded) {
      drawJumpLimbsBack(p.velocityY);
    } else {
      drawRunnerLeg(p.runCycle + Math.PI, "#1e3a5f", "#cbd5e1", landingSquash);
      drawRunnerArm(p.runCycle, "#0284c7", "#fcd34d");
    }

    // Torso: bright sky-blue cartoon runner jacket with crisp outline
    ctx.fillStyle = "#0ea5e9";
    drawRoundedRect(-11, -55, 24, 32, 7);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // High-visibility yellow chest stripe & collar
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-10, -40, 22, 6);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-4, -55, 10, 4);

    // Dark athletic shorts/belt waist
    ctx.fillStyle = "#0f172a";
    drawRoundedRect(-10, -28, 22, 8, 3);

    // Front leg & front arm
    if (celebrating) {
      drawRunnerLeg(p.runCycle, "#1e293b", "#ef4444");
      drawArticulatedArm(1, -49, 12, -63, 18, -77, "#38bdf8", "#fde68a");
    } else if (!p.isGrounded) {
      drawJumpLimbsFront(p.velocityY);
    } else {
      drawRunnerLeg(p.runCycle, "#1e293b", "#ef4444", landingSquash);
      drawRunnerArm(p.runCycle + Math.PI, "#38bdf8", "#fde68a");
    }

    // Neck
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(-1, -60, 8, 7);

    // Cartoon head with dark outline
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(4, -68, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Hair tuft at back of neck
    ctx.fillStyle = "#451a03";
    ctx.beginPath();
    ctx.arc(-6, -68, 5, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eye & confident smile
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(10, -69, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(10.5, -70, 1.2, 1.2);

    ctx.strokeStyle = "#7c2d12";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(9, -64, 4, 0.1, Math.PI * 0.75);
    ctx.stroke();

    // Bright crimson runner cap & visor
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(4, -71, 12, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#dc2626";
    drawRoundedRect(4, -73, 15, 4.5, 2);

    ctx.restore();
  }

  function drawRunnerLeg(phase, pantColor, shoeColor, landingSquash = 0) {
    const hipX = 0;
    const hipY = -23;
    const kneeX = Math.sin(phase) * 10 + landingSquash * 0.5;
    const kneeY = -13 - Math.max(0, Math.cos(phase)) * 3 + landingSquash * 0.6;
    const footX = kneeX + Math.sin(phase - 0.55) * 10;
    const footY = -3 - Math.max(0, -Math.sin(phase)) * 4 + landingSquash * 0.4;

    drawArticulatedLeg(hipX, hipY, kneeX, kneeY, footX, footY, pantColor, shoeColor);
  }

  function drawArticulatedLeg(hipX, hipY, kneeX, kneeY, footX, footY, pantColor, shoeColor) {
    // Articulated thigh and calf
    ctx.strokeStyle = pantColor;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY);
    ctx.stroke();

    // Cartoon sneaker with white sole
    ctx.fillStyle = shoeColor;
    drawRoundedRect(footX - 4, footY - 3, 13, 6, 3);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(footX - 3, footY + 1, 11, 2);
  }

  function drawJumpLimbsBack(velocityY) {
    const rising = velocityY < 0;
    const kick = prefersReducedMotion ? 0 : Math.sin(state.elapsedSeconds * 10) * 3;
    // Back leg trails behind during ascent, tucks slightly for landing
    const kneeX = rising ? -10 - kick : -5 + kick;
    const kneeY = rising ? -14 : -13;
    const footX = rising ? -18 - kick : -11 + kick;
    const footY = rising ? -7 : -4;
    drawArticulatedLeg(0, -23, kneeX, kneeY, footX, footY, "#1e3a5f", "#cbd5e1");

    // Back arm reaches down/back for jump balance
    const elbowX = -8;
    const elbowY = rising ? -39 : -41;
    const handX = -15;
    const handY = rising ? -33 : -37;
    drawArticulatedArm(1, -49, elbowX, elbowY, handX, handY, "#0284c7", "#fcd34d");
  }

  function drawJumpLimbsFront(velocityY) {
    const rising = velocityY < 0;
    const kick = prefersReducedMotion
      ? 0
      : Math.sin(state.elapsedSeconds * 10 + Math.PI) * 3;
    // Front knee tucks high while rising, extends downward to meet ground when falling
    const kneeX = rising ? 12 + kick : 9 - kick;
    const kneeY = rising ? -19 : -14;
    const footX = rising ? 8 + kick : 11 - kick;
    const footY = rising ? -9 : -3;
    drawArticulatedLeg(0, -23, kneeX, kneeY, footX, footY, "#1e293b", "#ef4444");

    // Front arm pumps upward during jump ascent
    const elbowX = 10;
    const elbowY = rising ? -46 : -41;
    const handX = 16;
    const handY = rising ? -58 : -47;
    drawArticulatedArm(1, -49, elbowX, elbowY, handX, handY, "#38bdf8", "#fde68a");
  }

  function drawRunnerArm(phase, sleeveColor, handColor) {
    const shoulderX = 1;
    const shoulderY = -49;
    const elbowX = shoulderX + Math.sin(phase) * 8;
    const elbowY = -37 + Math.cos(phase) * 2;
    const handX = elbowX + 7 + Math.sin(phase) * 3;
    const handY = elbowY - 7;

    drawArticulatedArm(
      shoulderX,
      shoulderY,
      elbowX,
      elbowY,
      handX,
      handY,
      sleeveColor,
      handColor
    );
  }

  function drawArticulatedArm(
    shoulderX,
    shoulderY,
    elbowX,
    elbowY,
    handX,
    handY,
    sleeveColor,
    handColor
  ) {
    // Articulated upper arm and forearm
    ctx.strokeStyle = sleeveColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Cartoon hand
    ctx.fillStyle = handColor;
    ctx.beginPath();
    ctx.arc(handX, handY, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------------------------------------------------------------------------
  // Main Game Loop
  // ---------------------------------------------------------------------------
  function gameLoop(timestamp) {
    if (state.lastTimestamp === null) {
      state.lastTimestamp = timestamp;
    }

    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    window.requestAnimationFrame(gameLoop);
  }

  // Kick off loop
  updateHUD();
  updateGameScreens();
  window.requestAnimationFrame(gameLoop);
})();
