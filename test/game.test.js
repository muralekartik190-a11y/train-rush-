const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const gameSource = fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const elementIds = Array.from(htmlSource.matchAll(/\bid="([^"]+)"/g), (match) => match[1]);
const referencedElementIds = Array.from(
  gameSource.matchAll(/document\.getElementById\("([^"]+)"\)/g),
  (match) => match[1]
);
const canvasRotations = [];
const canvasTranslations = [];

class FakeElement {
  constructor(id, onFocus) {
    this.id = id;
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.dataset = {};
    this.attributes = {};
    this.listeners = new Map();
    this.classes = new Set();
    this.onFocus = onFocus;
    this.classList = {
      toggle: (name, force) => {
        if (force) this.classes.add(name);
        else this.classes.delete(name);
      },
    };
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatch(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ target: this, ...event });
    }
  }

  closest(selector) {
    return selector === "button" && this.isButton ? this : null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  focus() {
    this.onFocus(this);
  }

  setPointerCapture() {}

  getContext() {
    return context;
  }
}

function createAudioParam() {
  return {
    value: 0,
    setTargetAtTime(value) {
      this.value = value;
    },
    setValueAtTime(value) {
      this.value = value;
    },
    exponentialRampToValueAtTime(value) {
      this.value = value;
    },
  };
}

class FakeAudioContext {
  constructor() {
    this.currentTime = 0;
    this.destination = {};
    this.state = "running";
  }

  createGain() {
    return { gain: createAudioParam(), connect() {}, disconnect() {} };
  }

  createOscillator() {
    return {
      type: "sine",
      frequency: createAudioParam(),
      connect() {},
      disconnect() {},
      start() {},
      stop() {
        if (this.onended) this.onended();
      },
    };
  }

  createBiquadFilter() {
    return { type: "lowpass", frequency: createAudioParam(), connect() {}, disconnect() {} };
  }
}

const context = new Proxy(
  {},
  {
    get(target, property) {
      if (property === "rotate") {
        return (angle) => canvasRotations.push(angle);
      }
      if (property === "translate") {
        return (x, y) => canvasTranslations.push([x, y]);
      }
      if (property === "createLinearGradient" || property === "createRadialGradient") {
        return () => ({ addColorStop() {} });
      }
      if (!(property in target)) {
        target[property] = () => {};
      }
      return target[property];
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  }
);

test("all statically referenced game elements exist in the HTML", () => {
  const missingIds = Array.from(new Set(referencedElementIds))
    .filter((id) => !elementIds.includes(id));
  assert.deepEqual(missingIds, []);
});

test("HTML IDs are unique and ARIA relationships resolve", () => {
  const duplicateIds = elementIds.filter((id, index) => elementIds.indexOf(id) !== index);
  const ariaReferences = Array.from(
    htmlSource.matchAll(/\baria-(?:labelledby|describedby)="([^"]+)"/g),
    (match) => match[1].split(/\s+/)
  ).flat();
  const missingAriaIds = ariaReferences.filter((id) => !elementIds.includes(id));

  assert.deepEqual(duplicateIds, []);
  assert.deepEqual(missingAriaIds, []);
});

test("game canvas is keyboard-focusable and has an accessible name", () => {
  const canvasMarkup = htmlSource.match(/<canvas\b[^>]*\bid="gameCanvas"[^>]*>/);
  assert.ok(canvasMarkup, "game canvas should be present");
  assert.match(canvasMarkup[0], /\btabindex="0"/);
  assert.match(canvasMarkup[0], /\baria-label="[^"]+"/);
});

test("reports unavailable browser audio without breaking the game", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");

  const soundButton = game.elements.get("muteButton");
  assert.equal(soundButton.disabled, true);
  assert.equal(soundButton.textContent, "AUDIO UNAVAILABLE");
  assert.equal(soundButton.attributes["aria-label"], "Audio unavailable");
  assert.equal(game.elements.get("touchControls").hidden, false);
});

test("mute control updates its pressed state and accessible label", () => {
  const game = createGame({ audioAvailable: true });
  game.elements.get("level1Button").dispatch("click");
  const soundButton = game.elements.get("muteButton");

  soundButton.dispatch("click");
  assert.equal(soundButton.attributes["aria-pressed"], "true");
  assert.equal(soundButton.attributes["aria-label"], "Unmute sound");
  assert.equal(soundButton.textContent, "SOUND: OFF");

  soundButton.dispatch("click");
  assert.equal(soundButton.attributes["aria-pressed"], "false");
  assert.equal(soundButton.attributes["aria-label"], "Mute sound");
  assert.equal(soundButton.textContent, "SOUND: ON");
});

test("starting a level preserves the selected mute preference", () => {
  const game = createGame({ audioAvailable: true });
  const soundButton = game.elements.get("muteButton");
  soundButton.dispatch("click");

  game.elements.get("level1Button").dispatch("click");

  assert.equal(soundButton.textContent, "SOUND: OFF");
  assert.equal(soundButton.attributes["aria-pressed"], "true");
  assert.equal(soundButton.attributes["aria-label"], "Unmute sound");
});

function createGame({
  reducedMotion = false,
  audioAvailable = false,
  legacyMotionEvents = false,
} = {}) {
  const elements = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  let scheduledFrame;
  let timestamp = 0;
  let focusedElementId;
  let motionChangeListener;

  for (const id of elementIds) {
    elements.set(id, new FakeElement(id, (focusedElement) => {
      focusedElementId = focusedElement.id;
    }));
  }

  const document = {
    hidden: false,
    getElementById(id) {
      return elements.get(id) || null;
    },
    addEventListener(type, listener) {
      documentListeners.set(type, listener);
    },
  };
  Object.defineProperty(document, "activeElement", {
    get() {
      return elements.get(focusedElementId);
    },
  });
  const window = {
    AudioContext: audioAvailable ? FakeAudioContext : undefined,
    webkitAudioContext: undefined,
    matchMedia() {
      const mediaQuery = { matches: reducedMotion };
      if (legacyMotionEvents) {
        mediaQuery.addListener = (listener) => {
          motionChangeListener = listener;
        };
      } else {
        mediaQuery.addEventListener = (type, listener) => {
          if (type === "change") motionChangeListener = listener;
        };
      }
      return mediaQuery;
    },
    addEventListener(type, listener) {
      windowListeners.set(type, listener);
    },
    requestAnimationFrame(callback) {
      scheduledFrame = callback;
    },
  };

  document.getElementById("gameCanvas").getContext = () => context;
  vm.runInNewContext(gameSource, {
    document,
    window,
    Element: FakeElement,
    console: { error() {}, warn() {} },
  });

  return {
    elements,
    get focusedElementId() {
      return focusedElementId;
    },
    frame() {
      const callback = scheduledFrame;
      assert.equal(typeof callback, "function", "game loop should schedule the next frame");
      scheduledFrame = undefined;
      timestamp += 50;
      callback(timestamp);
    },
    key(type, code, key = code, targetId = "gameCanvas") {
      windowListeners.get(type)({
        code,
        key,
        repeat: false,
        target: document.getElementById(targetId),
        preventDefault() {},
      });
    },
    blur() {
      windowListeners.get("blur")();
    },
    visibilityChange(hidden) {
      document.hidden = hidden;
      documentListeners.get("visibilitychange")();
    },
    setReducedMotion(matches) {
      motionChangeListener({ matches });
    },
  };
}

test("starts each level with its own HUD and target state", () => {
  const game = createGame();
  assert.equal(game.focusedElementId, "level1Button");
  game.elements.get("level1Button").dispatch("click");
  assert.equal(game.elements.get("gameMenu").hidden, true);
  assert.equal(game.focusedElementId, "gameCanvas");
  assert.equal(game.elements.get("touchControls").hidden, false);
  assert.equal(game.elements.get("timerValue").textContent, "00:45");
  assert.equal(game.elements.get("gameAnnouncement").textContent, "Level 1 started.");

  game.elements.get("levelSelectionToggle").dispatch("click");
  game.elements.get("level2Button").dispatch("click");
  assert.equal(game.elements.get("levelBadge").textContent, "LEVEL 2");
  assert.equal(game.elements.get("timerValue").textContent, "01:15");
  assert.equal(game.elements.get("targetHud").hidden, false);
  assert.equal(game.elements.get("target1Status").textContent, "INCOMPLETE");
  assert.equal(game.elements.get("gameAnnouncement").textContent, "Level 2 started.");
});

test("exposes changing course progress to assistive technology", () => {
  const game = createGame();
  const progress = game.elements.get("courseProgress");
  assert.equal(progress.attributes["aria-valuenow"], "0");

  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    game.frame();
  }
  assert.ok(Number(progress.attributes["aria-valuenow"]) > 0);
  assert.match(progress.textContent, /^\d+%$/);
});

test("restarting a level resets accessible course progress", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    game.frame();
  }
  assert.ok(Number(game.elements.get("courseProgress").attributes["aria-valuenow"]) > 0);

  game.elements.get("restartLevelButton").dispatch("click");

  assert.equal(game.elements.get("courseProgress").attributes["aria-valuenow"], "0");
  assert.equal(game.elements.get("courseProgress").textContent, "0%");
});

test("announces an approaching obstacle before the collision zone", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  for (let frame = 0; frame < 12; frame++) {
    game.frame();
  }

  assert.equal(
    game.elements.get("gameAnnouncement").textContent,
    "Obstacle ahead: wooden crate. Jump or shift lanes."
  );
  assert.equal(game.elements.get("gameMenu").hidden, true);
});

test("keyboard movement updates the controls HUD and score", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.key("keydown", "ArrowRight");
  game.frame();
  game.frame();

  assert.equal(game.elements.get("inputValue").textContent, "RIGHT");
  game.key("keyup", "ArrowRight");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "READY");

  const progressingGame = createGame();
  progressingGame.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    progressingGame.frame();
  }
  assert.notEqual(progressingGame.elements.get("scoreValue").textContent, "0000");
  assert.equal(progressingGame.elements.get("timerValue").textContent, "00:44");
});

test("releases held keyboard movement when keyup happens over a button", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.elements.get("muteButton").isButton = true;

  game.key("keydown", "ArrowRight");
  game.key("keyup", "ArrowRight", "ArrowRight", "muteButton");
  game.frame();

  assert.equal(game.elements.get("inputValue").textContent, "READY");
  game.key("keydown", "KeyP", "p", "muteButton");
  assert.equal(game.elements.get("pauseScreen").hidden, false);
});

test("resolves keyboard keys when the browser omits event.code", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");

  game.key("keydown", "", "a");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "LEFT");

  game.key("keyup", "", "a");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "READY");
});

test("restarting restores the selected level's initial timer and score", () => {
  const game = createGame();
  game.elements.get("level2Button").dispatch("click");
  game.frame();
  game.frame();

  game.key("keydown", "KeyR", "r");
  assert.equal(game.elements.get("timerValue").textContent, "01:15");
  assert.equal(game.elements.get("scoreValue").textContent, "0000");
  assert.equal(game.elements.get("target1Status").textContent, "INCOMPLETE");
});

test("restart button resets the active level and restores gameplay focus", () => {
  const game = createGame();
  game.elements.get("level2Button").dispatch("click");
  game.frame();

  game.elements.get("restartLevelButton").dispatch("click");

  assert.equal(game.elements.get("timerValue").textContent, "01:15");
  assert.equal(game.elements.get("scoreValue").textContent, "0000");
  assert.equal(game.elements.get("target1Status").textContent, "INCOMPLETE");
  assert.equal(game.focusedElementId, "gameCanvas");
  assert.equal(game.elements.get("gameAnnouncement").textContent, "Level 2 started.");
});

test("moves focus into the result dialog after a collision", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 50; frame++) {
    game.frame();
  }

  assert.equal(game.elements.get("completionTitle").textContent, "GAME OVER");
  assert.equal(game.focusedElementId, "replayCompletedLevelButton");
  assert.equal(
    game.elements.get("gameAnnouncement").textContent,
    "Collision with wooden crate. Level 1 failed."
  );

  game.elements.get("completionSelectionButton").dispatch("click");
  assert.equal(game.focusedElementId, "level1Button");
});

test("collision result keeps the final score and timer stable", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 50; frame++) {
    game.frame();
  }
  const finalScore = game.elements.get("scoreValue").textContent;
  const finalTime = game.elements.get("timerValue").textContent;

  for (let frame = 0; frame < 20; frame++) {
    game.frame();
  }

  assert.equal(game.elements.get("scoreValue").textContent, finalScore);
  assert.equal(game.elements.get("timerValue").textContent, finalTime);
  assert.equal(game.elements.get("completionTitle").textContent, "GAME OVER");
});

test("replay button restarts a failed level and returns focus to gameplay", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 50; frame++) {
    game.frame();
  }

  game.elements.get("replayCompletedLevelButton").dispatch("click");

  assert.equal(game.elements.get("gameMenu").hidden, true);
  assert.equal(game.elements.get("timerValue").textContent, "00:45");
  assert.equal(game.elements.get("scoreValue").textContent, "0000");
  assert.equal(game.focusedElementId, "gameCanvas");
  assert.equal(game.elements.get("gameAnnouncement").textContent, "Level 1 started.");
});

test("keeps keyboard focus inside the visible menu dialog", () => {
  const game = createGame();
  const menu = game.elements.get("gameMenu");

  menu.dispatch("keydown", {
    key: "Tab",
    shiftKey: true,
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "level2Button");

  menu.dispatch("keydown", {
    key: "Tab",
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "level1Button");

  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 50; frame++) {
    game.frame();
  }
  menu.dispatch("keydown", {
    key: "Tab",
    shiftKey: true,
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "completionSelectionButton");

  menu.dispatch("keydown", {
    key: "Tab",
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "replayCompletedLevelButton");
});

test("Escape returns to the level menu and restores its focus", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.key("keydown", "Escape");

  assert.equal(game.elements.get("levelSelectionScreen").hidden, false);
  assert.equal(game.elements.get("touchControls").hidden, true);
  assert.equal(game.focusedElementId, "level1Button");
});

test("return-to-start button hides Level 2 controls and restores menu focus", () => {
  const game = createGame();
  game.elements.get("level2Button").dispatch("click");
  assert.equal(game.elements.get("targetHud").hidden, false);

  game.elements.get("levelSelectionToggle").dispatch("click");

  assert.equal(game.elements.get("levelSelectionScreen").hidden, false);
  assert.equal(game.elements.get("targetHud").hidden, true);
  assert.equal(game.elements.get("touchControls").hidden, true);
  assert.equal(game.focusedElementId, "level1Button");
});

test("Escape returns to the start screen from the pause dialog", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.key("keydown", "KeyP", "p");

  game.key("keydown", "Escape", "Escape", "resumeGameButton");

  assert.equal(game.elements.get("pauseScreen").hidden, true);
  assert.equal(game.elements.get("levelSelectionScreen").hidden, false);
  assert.equal(game.focusedElementId, "level1Button");
});

test("pause freezes the HUD and resume returns focus to gameplay", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    game.frame();
  }
  const pausedScore = game.elements.get("scoreValue").textContent;
  const pausedTimer = game.elements.get("timerValue").textContent;

  game.key("keydown", "KeyP", "p");
  assert.equal(game.elements.get("pauseScreen").hidden, false);
  assert.equal(game.elements.get("inputValue").textContent, "PAUSED");
  assert.equal(game.focusedElementId, "resumeGameButton");
  assert.equal(game.elements.get("touchControls").hidden, true);
  const menu = game.elements.get("gameMenu");

  menu.dispatch("keydown", {
    key: "Tab",
    shiftKey: true,
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "pauseReturnButton");
  menu.dispatch("keydown", {
    key: "Tab",
    preventDefault() {},
  });
  assert.equal(game.focusedElementId, "resumeGameButton");

  for (let frame = 0; frame < 20; frame++) {
    game.frame();
  }
  assert.equal(game.elements.get("scoreValue").textContent, pausedScore);
  assert.equal(game.elements.get("timerValue").textContent, pausedTimer);

  game.key("keyup", "KeyP", "p");
  game.key("keydown", "KeyP", "p");
  assert.equal(game.elements.get("pauseScreen").hidden, true);
  assert.equal(game.elements.get("pauseGameButton").hidden, false);
  assert.equal(game.focusedElementId, "gameCanvas");
  assert.equal(game.elements.get("gameAnnouncement").textContent, "Game resumed.");
});

test("pause and resume buttons control gameplay and restore canvas focus", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");

  game.elements.get("pauseGameButton").dispatch("click");
  assert.equal(game.elements.get("pauseScreen").hidden, false);
  assert.equal(game.focusedElementId, "resumeGameButton");

  game.elements.get("resumeGameButton").dispatch("click");
  assert.equal(game.elements.get("pauseScreen").hidden, true);
  assert.equal(game.focusedElementId, "gameCanvas");
});

test("pause return button restores the level-selection dialog", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.elements.get("pauseGameButton").dispatch("click");

  game.elements.get("pauseReturnButton").dispatch("click");

  assert.equal(game.elements.get("pauseScreen").hidden, true);
  assert.equal(game.elements.get("levelSelectionScreen").hidden, false);
  assert.equal(game.focusedElementId, "level1Button");
});

test("window blur pauses gameplay and stops the timer", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    game.frame();
  }
  const score = game.elements.get("scoreValue").textContent;
  const timer = game.elements.get("timerValue").textContent;

  game.blur();
  assert.equal(game.elements.get("pauseScreen").hidden, false);
  for (let frame = 0; frame < 20; frame++) {
    game.frame();
  }
  assert.equal(game.elements.get("scoreValue").textContent, score);
  assert.equal(game.elements.get("timerValue").textContent, timer);
});

test("hiding the document pauses gameplay and stops the timer", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  for (let frame = 0; frame < 22; frame++) {
    game.frame();
  }
  const score = game.elements.get("scoreValue").textContent;
  const timer = game.elements.get("timerValue").textContent;

  game.visibilityChange(true);
  assert.equal(game.elements.get("pauseScreen").hidden, false);
  for (let frame = 0; frame < 20; frame++) {
    game.frame();
  }
  assert.equal(game.elements.get("scoreValue").textContent, score);
  assert.equal(game.elements.get("timerValue").textContent, timer);
});

test("touch movement controls stay active only while pressed", () => {
  const game = createGame();
  assert.equal(game.elements.get("touchControls").hidden, true);
  game.elements.get("level1Button").dispatch("click");
  const moveRight = game.elements.get("touchMoveRightButton");

  moveRight.dispatch("pointerdown", {
    pointerId: 1,
    preventDefault() {},
  });
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "RIGHT");

  moveRight.dispatch("pointerup");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "READY");
});

test("pointer cancellation releases active touch movement", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  const moveLeft = game.elements.get("touchMoveLeftButton");

  moveLeft.dispatch("pointerdown", {
    pointerId: 1,
    preventDefault() {},
  });
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "LEFT");

  moveLeft.dispatch("pointercancel");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "READY");
});

test("lost pointer capture releases active touch movement", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  const moveRight = game.elements.get("touchMoveRightButton");

  moveRight.dispatch("pointerdown", {
    pointerId: 2,
    preventDefault() {},
  });
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "RIGHT");

  moveRight.dispatch("lostpointercapture");
  game.frame();
  assert.equal(game.elements.get("inputValue").textContent, "READY");
});

test("keyboard activation of touch jump control starts a jump", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();

  game.elements.get("touchJumpButton").dispatch("click", { detail: 0 });
  game.frame();

  assert.ok(
    canvasTranslations[canvasTranslations.length - 1][1] < 464,
    "keyboard activation should trigger the touch jump action"
  );
});

test("reduced-motion preference freezes decorative train rotation", () => {
  const game = createGame({ reducedMotion: true });
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  canvasRotations.length = 0;
  game.frame();

  assert.equal(canvasRotations.some((angle) => angle > 0.07), false);
  for (let frame = 0; frame < 20; frame++) {
    game.frame();
  }
  assert.notEqual(game.elements.get("scoreValue").textContent, "0000");

  const standardMotionGame = createGame();
  standardMotionGame.elements.get("level1Button").dispatch("click");
  standardMotionGame.frame();
  canvasRotations.length = 0;
  standardMotionGame.frame();

  assert.equal(canvasRotations.some((angle) => angle > 0.07), true);
});

test("updates gameplay motion when the system preference changes", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.setReducedMotion(true);
  canvasRotations.length = 0;
  game.frame();

  assert.equal(canvasRotations.some((angle) => angle > 0.07), false);

  game.setReducedMotion(false);
  canvasRotations.length = 0;
  game.frame();
  assert.equal(canvasRotations.some((angle) => angle > 0.07), true);
});

test("supports legacy motion preference change listeners", () => {
  const game = createGame({ legacyMotionEvents: true });
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.setReducedMotion(true);
  canvasRotations.length = 0;
  game.frame();

  assert.equal(canvasRotations.some((angle) => angle > 0.07), false);
});

test("jump and lane controls change the runner's vertical position", () => {
  const jumpingGame = createGame();
  jumpingGame.elements.get("level1Button").dispatch("click");
  jumpingGame.frame();
  jumpingGame.key("keydown", "Space", " ");
  jumpingGame.frame();
  assert.ok(canvasTranslations[canvasTranslations.length - 1][1] < 464);

  const laneGame = createGame();
  laneGame.elements.get("level1Button").dispatch("click");
  laneGame.frame();
  laneGame.key("keydown", "KeyW", "w");
  laneGame.frame();
  assert.ok(canvasTranslations[canvasTranslations.length - 1][1] < 464);
});

test("jumping over the first crate avoids a collision", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  for (let frame = 0; frame < 15; frame++) {
    game.frame();
  }
  game.key("keydown", "Space", " ");
  game.frame();
  for (let frame = 0; frame < 15; frame++) {
    game.frame();
  }

  assert.equal(game.elements.get("gameMenu").hidden, true);
  assert.equal(game.elements.get("inputValue").textContent, "JUMP");
});

test("shifting lanes avoids an obstacle outside the runner's lane depth", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.key("keydown", "KeyW", "w");
  for (let frame = 0; frame < 32; frame++) {
    game.frame();
  }

  assert.equal(game.elements.get("gameMenu").hidden, true);
  assert.equal(game.elements.get("inputValue").textContent, "LANE UP");
});

test("buffers a jump pressed just before landing", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.key("keydown", "Space", " ");
  game.frame();
  game.key("keyup", "Space", " ");
  game.frame();

  let playerY = canvasTranslations[canvasTranslations.length - 1][1];
  for (let frame = 0; frame < 30 && playerY > 274; frame++) {
    game.frame();
    playerY = canvasTranslations[canvasTranslations.length - 1][1];
  }
  assert.ok(playerY > 270 && playerY < 274, "runner should be landing on the carriage roof");

  game.key("keydown", "Space", " ");
  game.frame();
  game.frame();

  assert.ok(
    canvasTranslations[canvasTranslations.length - 1][1] < 450,
    "buffered input should launch the runner after landing"
  );
});

test("allows a brief jump grace period after leaving a carriage", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.key("keydown", "Space", " ");
  game.frame();
  game.key("keyup", "Space", " ");
  game.frame();

  let playerY = canvasTranslations[canvasTranslations.length - 1][1];
  let previousY = playerY;
  let stableRoofFrames = 0;
  for (let frame = 0; frame < 30 && stableRoofFrames < 2; frame++) {
    game.frame();
    playerY = canvasTranslations[canvasTranslations.length - 1][1];
    stableRoofFrames = playerY < 300 && Math.abs(playerY - previousY) < 2.5
      ? stableRoofFrames + 1
      : 0;
    previousY = playerY;
  }
  assert.ok(stableRoofFrames >= 2, "runner should land on the carriage roof");

  game.key("keydown", "ArrowRight");
  let steppedOff = false;
  for (let frame = 0; frame < 80 && !steppedOff; frame++) {
    previousY = canvasTranslations[canvasTranslations.length - 1][1];
    game.frame();
    playerY = canvasTranslations[canvasTranslations.length - 1][1];
    steppedOff = playerY < 300 && playerY - previousY > 3;
  }
  assert.equal(steppedOff, true, "runner should step off the carriage");

  game.key("keyup", "ArrowRight");
  game.key("keydown", "Space", " ");
  game.frame();
  assert.ok(
    canvasTranslations[canvasTranslations.length - 1][1] < playerY - 15,
    "jump grace period should launch the runner back up"
  );
});

test("does not allow a second jump before landing", () => {
  const game = createGame();
  game.elements.get("level1Button").dispatch("click");
  game.frame();
  game.key("keydown", "Space", " ");
  game.frame();
  game.key("keyup", "Space", " ");
  game.frame();
  game.key("keydown", "Space", " ");
  game.frame();

  assert.ok(
    canvasTranslations[canvasTranslations.length - 1][1] > 330,
    "a midair press should not restart the jump velocity"
  );
});
