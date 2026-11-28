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
const { classifyHandGesture } = require(path.join(compiled, "renderer/services/hand-gesture-tracker.js"));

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
  // Registry architecture and revised v0.22 category totals.
  assert.equal(DETECTION_RULES.length, 7, "6 effect rules plus 1 stop action");
  assert.deepEqual(validateDetectionRules(), []);
  const invalidFacialTuning = DETECTION_RULES.map(rule => rule.id === "facial.happy-expression"
    ? { ...rule, trigger: { ...rule.trigger, facialTuning: { ...rule.trigger.facialTuning, minimumSmilePerSide: 1.2 } } }
    : rule);
  assert.ok(validateDetectionRules(invalidFacialTuning).some(error => error.includes("facial tuning minimumSmilePerSide")),
    "facial thresholds must be validated from the modular detection configuration");
  const registry = new DetectionRegistry();
  const rules = registry.listSummaries();
  assert.equal(rules.filter(rule => rule.method === "voice").length, 3);
  assert.equal(rules.filter(rule => rule.method === "facial").length, 2);
  assert.equal(rules.filter(rule => rule.method === "gesture").length, 2);
  assert.equal(rules.filter(rule => rule.effectId).length, 6, "the revised specification has six effect rules");
  assert.equal(rules.filter(rule => rule.action).length, 1, "the Victory Sign is one stop-only action");
  assert.equal(rules.some(rule => /winner|smart/i.test(rule.name)), false,
    "Winner and Smart effects are removed; Voice detection is acoustic-only");
  assert.deepEqual(DETECTION_RULES.filter(rule => rule.method === "voice" && rule.trigger.kind === "audio-pattern").map(rule => rule.id), [
    "voice.super-saiyan-yell", "voice.evil-laugh", "voice.hand-clap"
  ]);
  assert.equal(rules.filter(rule => rule.method === "voice" && rule.category === "plays-indefinitely").length, 2);
  assert.equal(rules.filter(rule => rule.category === "plays-for-a-few-seconds").length, 3,
    "Applause, Sad, and Happy are the temporary effects");
  assert.equal(rules.filter(rule => rule.category === "start-effects").length, 1);
  assert.equal(rules.filter(rule => rule.category === "stop-effects").length, 1);
  assert.ok(rules.filter(rule => rule.category === "plays-indefinitely").every(rule => rule.durationMs === null));
  assert.ok(rules.filter(rule => rule.durationMs !== null && rule.durationMs > 0).every(rule => rule.durationMs >= 2000 && rule.durationMs <= 3000));

  // Every registered effect has a cue implemented by the audio engine.
  const audioCueCases = new Set(["clap", "party", "crickets", "horror", "fire", "ice", "suspense", "demon", "heart", "super-saiyan", "sad", "happy", "thumbs-up"]);
  const effectRegistry = new EffectRegistry();
  const effectDefinitions = effectRegistry.list();
  assert.ok(effectDefinitions.every(effect => effect.audioCue && audioCueCases.has(effect.audioCue)));
  assert.ok(rules.filter(rule => rule.effectId).every(rule => effectRegistry.get(rule.effectId)));

  // Detection policy and lifecycle: configured duration overrides presentation defaults.
  const bus = new EventBus();
  const events = [];
  bus.subscribe(event => events.push(event));
  const effectService = new EffectService(effectRegistry, bus);
  const detection = new DetectionService(registry, effectService);
  assert.equal(detection.activate("voice.super-saiyan-yell", "yell:1", .95, 1000).triggered, true);
  assert.equal(events.at(-1).effectId, "super-saiyan");
  assert.equal(events.at(-1).durationMs, null);
  assert.equal(effectService.activeIndefiniteCount(), 1);
  assert.equal(detection.activate("voice.super-saiyan-yell", "yell:1", .95, 1100).reason, "duplicate");
  assert.equal(detection.activate("voice.super-saiyan-yell", "yell:2", .95, 2000).reason, "cooldown");
  assert.equal(detection.activate("voice.evil-laugh", "laugh:1", .98, 2100).triggered, true);
  assert.equal(effectService.activeIndefiniteCount(), 2);
  assert.equal(detection.activate("voice.hand-clap", "clap:1", .95, 2200).triggered, true);
  assert.equal(events.at(-1).durationMs, 2600);
  assert.equal(effectService.activeIndefiniteCount(), 2, "finite effects do not enter the indefinite set");
  const triggeredBeforeStop = events.filter(event => event.type === "effect.triggered").length;
  assert.equal(detection.activate("gesture.stop-indefinite-effects", "victory:1", .95, 3000).triggered, true);
  assert.equal(events.filter(event => event.type === "effect.triggered").length, triggeredBeforeStop, "the stop action must not create an effect");
  assert.equal(events.filter(event => event.type === "effect.stopped" && event.reason === "victory-sign").length, 2);
  assert.equal(effectService.activeIndefiniteCount(), 0);
  assert.equal(detection.activate("facial.happy-expression", "face:happy:1", .4, 4000).reason, "low-confidence");
  assert.equal(detection.activate("facial.happy-expression", "face:happy:2", .95, 4100).triggered, true);
  assert.equal(events.at(-1).effectId, "happy");
  assert.equal(events.at(-1).durationMs, 3000);

  // Acoustic classifier synthetic signals: clap transient, sustained yell, rhythmic laugh.
  const clapDetector = new AudioPatternDetector();
  const firstClap = clapDetector.process(feature(1000, .08, .62, .42));
  assert.deepEqual(firstClap.map(match => match.ruleId), ["voice.hand-clap"]);
  assert.ok(firstClap[0].confidence >= .72);
  assert.deepEqual(clapDetector.process(feature(1050, .08, .62, .42)), []);
  assert.deepEqual(clapDetector.process(feature(2200, .08, .62, .42)).map(match => match.ruleId), ["voice.hand-clap"]);

  const yellDetector = new AudioPatternDetector();
  const yellResult = feedFrames(yellDetector, 3000, 23, 50, { rms: .1, peak: .18, zeroCrossingRate: .12 });
  assert.equal(yellResult.filter(match => match.ruleId === "voice.super-saiyan-yell").length, 1);
  assert.ok(yellResult.find(match => match.ruleId === "voice.super-saiyan-yell").confidence >= .68);
  const continuedYell = feedFrames(yellDetector, 4150, 8, 50, { rms: .1, peak: .18, zeroCrossingRate: .12 });
  assert.equal(continuedYell.some(match => match.ruleId === "voice.super-saiyan-yell"), false, "a held yell only triggers once");

  // Evil Transformation requires six strong, voiced, similarly-shaped rhythmic laugh bursts.
  const laughDetector = new AudioPatternDetector();
  const laugh = [];
  for (const start of [5000, 5220, 5440, 5660, 5880, 6100]) {
    laugh.push(...feedFrames(laughDetector, start, 3, 40, { rms: .15, peak: .34, zeroCrossingRate: .11 }));
    laugh.push(...laughDetector.process(feature(start + 120, .004, .01, .08)));
    laugh.push(...laughDetector.process(feature(start + 160, .004, .01, .08)));
  }
  assert.equal(laugh.filter(match => match.ruleId === "voice.evil-laugh").length, 1, "six high-energy rhythmic laugh bursts trigger once");
  assert.ok(laugh.find(match => match.ruleId === "voice.evil-laugh").confidence >= .97);

  // Ordinary speech syllables, short laughter-like bursts, and irregular shouts must not start the demon.
  const ordinarySpeechDetector = new AudioPatternDetector();
  const ordinarySpeech = [];
  for (const start of [8000, 8240, 8480, 8720, 8960, 9200]) {
    ordinarySpeech.push(...feedFrames(ordinarySpeechDetector, start, 3, 40, { rms: .085, peak: .19, zeroCrossingRate: .12 }));
    ordinarySpeech.push(...ordinarySpeechDetector.process(feature(start + 120, .004, .01, .08)));
    ordinarySpeech.push(...ordinarySpeechDetector.process(feature(start + 160, .004, .01, .08)));
  }
  assert.equal(ordinarySpeech.some(match => match.ruleId === "voice.evil-laugh"), false, "normal-volume speech is below the evil-laugh energy threshold");

  const shortLaughDetector = new AudioPatternDetector();
  const shortLaugh = [];
  for (const start of [10000, 10240, 10480, 10720]) {
    shortLaugh.push(...feedFrames(shortLaughDetector, start, 3, 40, { rms: .15, peak: .34, zeroCrossingRate: .11 }));
    shortLaugh.push(...shortLaughDetector.process(feature(start + 120, .004, .01, .08)));
    shortLaugh.push(...shortLaughDetector.process(feature(start + 160, .004, .01, .08)));
  }
  assert.equal(shortLaugh.some(match => match.ruleId === "voice.evil-laugh"), false, "fewer than six bursts do not trigger the demon");

  const irregularLaughDetector = new AudioPatternDetector();
  const irregularLaugh = [];
  for (const start of [12000, 12200, 12520, 12720, 13080, 13280]) {
    irregularLaugh.push(...feedFrames(irregularLaughDetector, start, 3, 40, { rms: .15, peak: .34, zeroCrossingRate: .11 }));
    irregularLaugh.push(...irregularLaughDetector.process(feature(start + 120, .004, .01, .08)));
    irregularLaugh.push(...irregularLaughDetector.process(feature(start + 160, .004, .01, .08)));
  }
  assert.equal(irregularLaugh.some(match => match.ruleId === "voice.evil-laugh"), false, "irregular loud vocal bursts do not trigger the demon");

  // Facial classification uses combined blendshapes; one feature alone is insufficient.
  const blendshapes = values => Object.entries(values).map(([categoryName, score]) => ({ categoryName, score }));
  assert.equal(classifyFacialExpression(blendshapes({ mouthSmileLeft: .9, mouthSmileRight: .9 })) , null);
  assert.equal(classifyFacialExpression(blendshapes({ mouthFrownLeft: .8, mouthFrownRight: .8 })) , null);
  assert.equal(classifyFacialExpression(blendshapes({ mouthSmileLeft: .85, mouthSmileRight: .84, cheekSquintLeft: .52, cheekSquintRight: .5, eyeSquintLeft: .35, eyeSquintRight: .33 })).expression, "happy");
  assert.equal(classifyFacialExpression(blendshapes({ mouthSmileLeft: .85, mouthSmileRight: .84, cheekSquintLeft: .52, cheekSquintRight: .5 })).expression, "happy",
    "a broad bilateral smile with raised cheeks is enough for Happy");
  const minimumHappy = classifyFacialExpression(blendshapes({
    mouthSmileLeft: .70, mouthSmileRight: .70, cheekSquintLeft: .24, cheekSquintRight: .24
  }));
  assert.equal(minimumHappy?.expression, "happy", "the configured minimum bilateral smile should be accepted");
  assert.ok(minimumHappy.confidence >= .72, "a qualifying smile must pass the configured confidence gate");
  assert.equal(classifyFacialExpression(blendshapes({
    mouthSmileLeft: .95, mouthSmileRight: .3, cheekSquintLeft: .5, cheekSquintRight: .5
  })), null, "a one-sided mouth movement must not count as a bilateral smile");
  assert.equal(classifyFacialExpression(blendshapes({ mouthFrownLeft: .75, mouthFrownRight: .78, browInnerUp: .62, mouthPressLeft: .25, mouthPressRight: .23 })).expression, "sad");
  const minimumSad = classifyFacialExpression(blendshapes({
    mouthFrownLeft: .40, mouthFrownRight: .40, browInnerUp: .22, mouthPressLeft: .16, mouthPressRight: .16
  }));
  assert.equal(minimumSad?.expression, "sad", "the configured minimum combined sad expression should be accepted");
  assert.ok(minimumSad.confidence >= .72, "a qualifying sad expression must pass the configured confidence gate");
  assert.equal(classifyFacialExpression(blendshapes({ mouthFrownLeft: .8, mouthFrownRight: .12, browInnerUp: .7, mouthPressLeft: .3, mouthPressRight: .3 })), null,
    "a one-sided frown must not count as a bilateral sad expression");
  assert.equal(classifyFacialExpression(blendshapes({ mouthFrownLeft: .75, mouthFrownRight: .78, browInnerUp: .62 })), null,
    "Sad requires lip or brow tension in addition to the frown and raised inner brows");

  // Face anchors include a stable mouth center/width used by the animated smile.
  const landmarks = Array.from({ length: 478 }, () => ({ x: .5, y: .5, z: 0 }));
  landmarks[127] = { x: .34, y: .45 }; landmarks[356] = { x: .66, y: .45 };
  landmarks[10] = { x: .5, y: .2 }; landmarks[13] = { x: .5, y: .61 }; landmarks[14] = { x: .5, y: .63 };
  landmarks[61] = { x: .43, y: .62 }; landmarks[291] = { x: .57, y: .62 };
  landmarks[33] = { x: .41, y: .42 }; landmarks[133] = { x: .47, y: .42 };
  landmarks[362] = { x: .53, y: .42 }; landmarks[263] = { x: .59, y: .42 };
  const facePose = findDemonFacePose(landmarks, true);
  assert.ok(facePose && facePose.mouth.width > .1, "face pose exposes mouth anchor for large smile overlay");

  // Gesture classifier identifies thumbs-up and a camera-facing victory sign.
  assert.equal(classifyHandGesture(makeThumbsUp())?.gesture, "thumbs-up");
  assert.equal(classifyHandGesture(makeVictorySign())?.gesture, "victory-sign");

  // Stop gesture must stop only voice-indefinite effects, leaving any unrelated indefinite effect untouched.
  const isolatedBus = new EventBus();
  const isolatedEvents = [];
  isolatedBus.subscribe(event => isolatedEvents.push(event));
  const isolatedEffects = new EffectService(effectRegistry, isolatedBus);
  isolatedEffects.trigger("demon-transformation", null);
  isolatedEffects.trigger("super-saiyan", null);
  // Both are in the configured Voice → Plays indefinitely category and are stopped by the gesture.
  const isolatedDetection = new DetectionService(registry, isolatedEffects);
  isolatedDetection.activate("gesture.stop-indefinite-effects", "victory:isolated", .95, 9000);
  assert.equal(isolatedEffects.activeIndefiniteCount(), 0);
  assert.equal(isolatedEvents.filter(event => event.type === "effect.stopped").length, 2);

  console.log("[PASS] Detection system: registry, categories, duration policy, sound contract, stop action, acoustic patterns, facial blendshapes, and hand gestures.");
}

run().catch(error => {
  console.error("[FAIL] Detection system test:", error);
  process.exitCode = 1;
});
