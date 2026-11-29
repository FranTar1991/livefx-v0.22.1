const assert = require("node:assert/strict");
const path = require("node:path");

const compiled = process.argv[2];
const { DetectionRegistry } = require(path.join(compiled, "core/detection/detection-registry.js"));
const { DetectionService } = require(path.join(compiled, "core/detection/detection-service.js"));
const { AudioPatternDetector } = require(path.join(compiled, "core/detection/audio-pattern-detector.js"));
const { EffectRegistry } = require(path.join(compiled, "core/effects/effect-registry.js"));
const { EffectService } = require(path.join(compiled, "core/effects/effect-service.js"));
const { EventBus } = require(path.join(compiled, "shared/event-bus.js"));
const { validateDetectionRules, DETECTION_RULES } = require(path.join(compiled, "shared/detection-config.js"));
const { classifyFacialExpression, findDemonFacePose } = require(path.join(compiled, "renderer/services/demon-face-tracker.js"));
const { classifyHandGesture, classifyTwoHandCrossed, classifyHandOverMouth } = require(path.join(compiled, "renderer/services/hand-gesture-tracker.js"));

function feature(at, rms, peak, zeroCrossingRate = 0.12) {
  return { at, rms, peak, zeroCrossingRate };
}

function feedFrames(detector, start, count, step, frame) {
  const all = [];
  for (let i = 0; i < count; i += 1) all.push(...detector.process(feature(start + i * step, frame.rms, frame.peak, frame.zeroCrossingRate)));
  return all;
}

function makeHand() {
  return Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65, z: 0 }));
}

function setPoint(hand, index, x, y, z = 0) { hand[index] = { x, y, z }; }

function makeVictorySign() {
  const hand = makeHand();
  setPoint(hand, 0, .5, .9);
  setPoint(hand, 5, .4, .6); setPoint(hand, 6, .39, .42); setPoint(hand, 8, .38, .2);
  setPoint(hand, 9, .55, .6); setPoint(hand, 10, .55, .42); setPoint(hand, 12, .56, .2);
  setPoint(hand, 13, .64, .64); setPoint(hand, 14, .63, .62); setPoint(hand, 16, .62, .65);
  setPoint(hand, 17, .72, .67); setPoint(hand, 18, .7, .65); setPoint(hand, 20, .68, .68);
  setPoint(hand, 3, .4, .63); setPoint(hand, 4, .42, .65);
  return hand;
}

function makeThumbsUp() {
  const hand = makeHand();
  setPoint(hand, 0, .5, .9);
  setPoint(hand, 2, .39, .67); setPoint(hand, 3, .35, .54); setPoint(hand, 4, .34, .3);
  for (const [mcp, pip, tip, x] of [[5,6,8,.42],[9,10,12,.5],[13,14,16,.59],[17,18,20,.67]]) {
    setPoint(hand, mcp, x, .64); setPoint(hand, pip, x, .7); setPoint(hand, tip, x, .76);
  }
  return hand;
}

async function run() {
  // Registry architecture and active rules (Super Saiyan scream + arms crossed, Evil Transformation, Victory stop).
  assert.equal(DETECTION_RULES.length, 4, "3 effect rules (2 Super Saiyan triggers + Evil) plus 1 stop action");
  assert.deepEqual(validateDetectionRules(), []);
  const invalidCooldowm = DETECTION_RULES.map(rule => rule.id === "voice.sustained-yell"
    ? { ...rule, cooldownMs: -1 }
    : rule);
  assert.ok(validateDetectionRules(invalidCooldowm).some(error => error.includes("cooldownMs")),
    "rule thresholds must be validated from the modular detection configuration");
  const registry = new DetectionRegistry();
  const rules = registry.listSummaries();
  assert.equal(rules.filter(rule => rule.method === "voice").length, 1);
  assert.equal(rules.filter(rule => rule.method === "facial").length, 0);
  assert.equal(rules.filter(rule => rule.method === "gesture").length, 3);
  assert.equal(rules.filter(rule => rule.effectId).length, 3);
  assert.equal(rules.filter(rule => rule.action).length, 1, "the Victory Sign is one stop-only action");
  assert.equal(rules.some(rule => /winner|smart/i.test(rule.name)), false,
    "Winner and Smart effects are removed; Voice detection is acoustic-only");
  assert.deepEqual(DETECTION_RULES.filter(rule => rule.method === "voice" && rule.trigger.kind === "audio-pattern").map(rule => rule.id), [
    "voice.sustained-yell"
  ]);
  assert.equal(rules.filter(rule => rule.durationMs === null).length, 3);
  assert.equal(rules.filter(rule => rule.category === "start-effects").length, 2);
  assert.equal(rules.filter(rule => rule.category === "stop-effects").length, 1);

  // Every enabled effect has a cue implemented by the audio engine.
  const audioCueCases = new Set(["clap", "party", "crickets", "horror", "fire", "ice", "suspense", "demon", "heart", "super-saiyan", "sad", "happy", "thumbs-up", "thumbs-down"]);
  const effectRegistry = new EffectRegistry();
  const effectDefinitions = effectRegistry.list();
  assert.deepEqual(effectDefinitions.map(effect => effect.id), ["super-saiyan"]);
  assert.deepEqual(effectRegistry.list({ includeDisabled: true }).map(effect => effect.id).sort(), ["demon-transformation", "super-saiyan"]);
  assert.equal(effectRegistry.get("demon-transformation")?.enabled, false);
  assert.ok(effectDefinitions.every(effect => effect.audioCue && audioCueCases.has(effect.audioCue)));
  effectRegistry.setEnabled("demon-transformation", true);

  // Detection policy and lifecycle: configured duration overrides presentation defaults.
  const bus = new EventBus();
  const events = [];
  bus.subscribe(event => events.push(event));
  const effectService = new EffectService(effectRegistry, bus);
  const detection = new DetectionService(registry, effectService);
  assert.equal(detection.activate("voice.sustained-yell", "yell:1", .95, 1000).triggered, true);
  assert.equal(events.at(-1).effectId, "super-saiyan");
  assert.equal(events.at(-1).durationMs, null);
  assert.equal(effectService.activeIndefiniteCount(), 1);
  assert.equal(detection.activate("voice.sustained-yell", "yell:1", .95, 1100).reason, "duplicate");
  assert.equal(detection.activate("voice.sustained-yell", "yell:2", .95, 2000).reason, "cooldown");
  assert.equal(detection.activate("gesture.arms-crossed", "arms:dup", .95, 2050).reason, "indefinite-active", "same transformation must not re-trigger while active");
  assert.equal(detection.activate("gesture.hand-over-mouth", "mouth:1", .98, 2100).reason, "indefinite-active", "another indefinite transformation must not start while Super Saiyan is active");
  assert.equal(effectService.activeIndefiniteCount(), 1);
  const triggeredBeforeStop = events.filter(event => event.type === "effect.triggered").length;
  assert.equal(detection.activate("gesture.stop-indefinite-effects", "victory:1", .95, 3000).triggered, true);
  assert.equal(events.filter(event => event.type === "effect.triggered").length, triggeredBeforeStop, "the stop action must not create an effect");
  assert.equal(effectService.hasActiveEffect("super-saiyan"), false, "Victory Sign must deactivate Super Saiyan");
  assert.equal(effectService.activeIndefiniteCount(), 0);
  assert.equal(detection.activate("gesture.arms-crossed", "arms:1", .95, 3100).triggered, true, "crossed-arms gesture also activates Super Saiyan");
  assert.equal(events.at(-1).effectId, "super-saiyan");
  assert.equal(events.at(-1).ruleId, "gesture.arms-crossed");
  assert.equal(events.at(-1).durationMs, null);
  assert.equal(detection.activate("gesture.stop-indefinite-effects", "victory:2", .95, 4300).triggered, true);
  assert.equal(effectService.activeIndefiniteCount(), 0);
  assert.equal(detection.activate("gesture.hand-over-mouth", "mouth:2", .98, 5700).triggered, true, "after stopping, another indefinite transformation can start");
  assert.equal(effectService.activeIndefiniteCount(), 1);
  assert.equal(detection.activate("gesture.hand-over-mouth", "mouth:low", .4, 9500).reason, "low-confidence");
  assert.equal(effectRegistry.setEnabled("demon-transformation", false)?.enabled, false);
  assert.equal(detection.activate("gesture.hand-over-mouth", "mouth:disabled", .98, 9600).reason, "effect-disabled", "disabled effects must be blocked by DetectionService");
  assert.equal(effectRegistry.setEnabled("demon-transformation", true)?.enabled, true);

  // Acoustic classifier synthetic signals: sustained yell and exhale.
  const yellDetector = new AudioPatternDetector();
  for (let t = 1000; t <= 1200; t += 40) {
    assert.deepEqual(yellDetector.process(feature(t, .09, .22, .09)), [], "short bursts must not trigger sustained yell");
  }
  let yellMatches = [];
  for (let t = 2000; t <= 2800; t += 40) {
    yellMatches.push(...yellDetector.process(feature(t, .09, .22, .09)));
  }
  assert.deepEqual(yellMatches.map(match => match.ruleId), ["voice.sustained-yell"]);

  const exhaleDetector = new AudioPatternDetector();
  let exhaleDetected = false;
  for (let t = 1000; t <= 1280; t += 40) {
    if (exhaleDetector.detectExhale(feature(t, .04, .11, .34))) exhaleDetected = true;
  }
  assert.equal(exhaleDetected, true, "sustained unvoiced breath energy triggers exhale detection");

  // Facial classifier remains intact and returns null while facial rules are inactive.
  const blendshapes = values => Object.entries(values).map(([categoryName, score]) => ({ categoryName, score }));
  assert.equal(classifyFacialExpression(blendshapes({ mouthSmileLeft: .85, mouthSmileRight: .84, cheekSquintLeft: .52, cheekSquintRight: .5 })), null);

  // Face anchors include a stable mouth center/width used by the animated smile.
  const landmarks = Array.from({ length: 478 }, () => ({ x: .5, y: .5, z: 0 }));
  landmarks[127] = { x: .34, y: .45 }; landmarks[356] = { x: .66, y: .45 };
  landmarks[10] = { x: .5, y: .2 }; landmarks[13] = { x: .5, y: .61 }; landmarks[14] = { x: .5, y: .63 };
  landmarks[61] = { x: .43, y: .62 }; landmarks[291] = { x: .57, y: .62 };
  landmarks[33] = { x: .41, y: .42 }; landmarks[133] = { x: .47, y: .42 };
  landmarks[362] = { x: .53, y: .42 }; landmarks[263] = { x: .59, y: .42 };
  const facePose = findDemonFacePose(landmarks, true);
  assert.ok(facePose && facePose.mouth.width > .1, "face pose exposes mouth anchor for large smile overlay");

  // Gesture classifier identifies thumbs-up, victory-sign, 5-fingers, and arms-crossed.
  assert.equal(classifyHandGesture(makeThumbsUp())?.gesture, "thumbs-up");
  const thumbsDown = makeHand();
  setPoint(thumbsDown, 0, .5, .3);
  setPoint(thumbsDown, 2, .39, .53); setPoint(thumbsDown, 3, .35, .66); setPoint(thumbsDown, 4, .34, .9);
  for (const [mcp, pip, tip, x] of [[5,6,8,.42],[9,10,12,.5],[13,14,16,.59],[17,18,20,.67]]) {
    setPoint(thumbsDown, mcp, x, .56); setPoint(thumbsDown, pip, x, .5); setPoint(thumbsDown, tip, x, .44);
  }
  assert.equal(classifyHandGesture(thumbsDown)?.gesture, "thumbs-down");
  assert.equal(classifyHandGesture(makeVictorySign())?.gesture, "victory-sign");
  const mouthHand = makeHand();
  setPoint(mouthHand, 9, .5, .62);
  assert.equal(classifyHandOverMouth([mouthHand], { x: .5, y: .62, width: .12 }, true)?.gesture, "hand-over-mouth");
  const leftHand = makeHand(); setPoint(leftHand, 0, .35, .6);
  const rightHand = makeHand(); setPoint(rightHand, 0, .65, .6);
  assert.equal(classifyTwoHandCrossed([leftHand, rightHand], [[{ categoryName: "Left", score: .95 }], [{ categoryName: "Right", score: .95 }]])?.gesture, "arms-crossed");

  // Victory Sign stops all indefinite transformations (Evil Transformation and Super Saiyan).
  const isolatedBus = new EventBus();
  const isolatedEvents = [];
  isolatedBus.subscribe(event => isolatedEvents.push(event));
  const isolatedEffects = new EffectService(effectRegistry, isolatedBus);
  const isolatedDetection = new DetectionService(registry, isolatedEffects);
  isolatedEffects.trigger("demon-transformation", null);
  isolatedDetection.activate("gesture.stop-indefinite-effects", "victory:isolated:1", .95, 9000);
  assert.equal(isolatedEffects.activeIndefiniteCount(), 0);
  isolatedEffects.trigger("super-saiyan", null);
  isolatedDetection.activate("gesture.stop-indefinite-effects", "victory:isolated:2", .95, 11000);
  assert.equal(isolatedEffects.activeIndefiniteCount(), 0);
  assert.equal(isolatedEvents.filter(event => event.type === "effect.stopped").length, 2);

  console.log("[PASS] Detection system: registry, categories, duration policy, sound contract, stop action, acoustic patterns, facial blendshapes, and hand gestures.");
}

run().catch(error => {
  console.error("[FAIL] Detection system test:", error);
  process.exitCode = 1;
});
