import { r as TongueFrame, u as OneEuroFilter } from "./tongue-C2pQI_N3.js";
// src/engine/petFaceCompensation.ts
function clamp$2(v, lo, hi) {
	return Math.max(lo, Math.min(hi, v));
}
function lerp(a, b, t) {
	return a + (b - a) * t;
}
function remapDeadzone(value, floor, ceil) {
	if (value <= floor) return 0;
	if (ceil <= floor) return 1;
	return clamp$2((value - floor) / (ceil - floor), 0, 1);
}
function applySoftDeadzone(value, deadzone, innerSlope = .14) {
	const abs = Math.abs(value);
	const sign = value < 0 ? -1 : 1;
	if (abs <= deadzone) return value * innerSlope;
	const innerEnd = deadzone * innerSlope;
	return sign * clamp$2(innerEnd + (abs - deadzone) / Math.max(.001, 1 - deadzone) * (1 - innerEnd), 0, 1);
}
/**
* Compute Live2D eye-open and pupil gaze parameters from raw ARKit blendshapes.
* In `petMode`, applies per-eye downward-gaze blink deadzone compensation,
* smart symmetric blink alignment (keeping intentional single-eye winks intact),
* and soft gaze centering so looking down-right at a desktop pet stays natural.
*/
function computeEyeAndGazeParams(input) {
	const gazeXSign = input.mirror ? 1 : -1;
	const eyeSens = input.eyeSensitivity;
	const rawGazeX = (input.lookOutR - input.lookInR + (input.lookInL - input.lookOutL)) * .95;
	const rawGazeY = (input.lookUp - input.lookDown) * 1.35;
	if (!input.petMode) {
		const rawEyeOpenL = clamp$2(1 - input.blinkL * 1.38 * eyeSens + input.wideL * .42, 0, 1.25);
		const rawEyeOpenR = clamp$2(1 - input.blinkR * 1.38 * eyeSens + input.wideR * .42, 0, 1.25);
		return {
			eyeLOpen: input.mirror ? rawEyeOpenR : rawEyeOpenL,
			eyeROpen: input.mirror ? rawEyeOpenL : rawEyeOpenR,
			gazeX: clamp$2(rawGazeX * eyeSens * gazeXSign, -1, 1),
			gazeY: clamp$2(rawGazeY * eyeSens, -1, 1),
			rawGazeX,
			rawGazeY
		};
	}
	const lookDownL = input.lookDownL ?? input.lookDown;
	const lookDownR = input.lookDownR ?? input.lookDown;
	const calBlinkL = clamp$2(input.calibrationBlinkL ?? input.calibrationBlink ?? 0, 0, .28);
	const calBlinkR = clamp$2(input.calibrationBlinkR ?? input.calibrationBlink ?? 0, 0, .28);
	const blinkFloorL = clamp$2(.16 + lookDownL * .2 + calBlinkL * .35, .16, .36);
	const blinkFloorR = clamp$2(.16 + lookDownR * .2 + calBlinkR * .35, .16, .36);
	const blinkCeil = .58;
	let adjBlinkL = remapDeadzone(input.blinkL, blinkFloorL, blinkCeil);
	let adjBlinkR = remapDeadzone(input.blinkR, blinkFloorR, blinkCeil);
	const syncStrength = 1 - clamp$2((Math.abs(adjBlinkL - adjBlinkR) - .22) / .24, 0, 1);
	if (syncStrength > 0) {
		const minB = Math.min(adjBlinkL, adjBlinkR);
		const maxB = Math.max(adjBlinkL, adjBlinkR);
		const targetBlink = lerp(minB, maxB, clamp$2((maxB - .22) / .35, 0, 1));
		adjBlinkL = lerp(adjBlinkL, targetBlink, syncStrength);
		adjBlinkR = lerp(adjBlinkR, targetBlink, syncStrength);
	}
	const rawEyeOpenL = clamp$2(1 - adjBlinkL * 1.15 * eyeSens + input.wideL * .34, 0, 1.2);
	const rawEyeOpenR = clamp$2(1 - adjBlinkR * 1.15 * eyeSens + input.wideR * .34, 0, 1.2);
	const centeredGazeX = input.calibrationGazeX !== void 0 ? rawGazeX - input.calibrationGazeX : rawGazeX;
	const centeredGazeY = input.calibrationGazeY !== void 0 ? rawGazeY - input.calibrationGazeY : rawGazeY + .36;
	const gazeX = clamp$2(applySoftDeadzone(clamp$2(centeredGazeX * .85 * eyeSens, -1, 1), .24) * gazeXSign, -1, 1);
	const gazeY = clamp$2(applySoftDeadzone(clamp$2(centeredGazeY * .82 * eyeSens, -1, 1), .24), -1, 1);
	return {
		eyeLOpen: input.mirror ? rawEyeOpenR : rawEyeOpenL,
		eyeROpen: input.mirror ? rawEyeOpenL : rawEyeOpenR,
		gazeX,
		gazeY,
		rawGazeX,
		rawGazeY
	};
}
// src/engine/trackingMouth.ts
/**
* Turns face-tracking blendshapes (ARKit names) into the fine mouth, nose and tongue parameters.
* This is input shaping only: a dead zone so a resting face reads as exactly 0, then a gain.
* A phone's depth camera separates these channels cleanly; a webcam guesses them from a flat
* picture, so it gets wider dead zones and is told to ignore what an open or puckered mouth
* leaks into them.
*/
const unit = (v) => Number.isFinite(v) ? v <= 0 ? 0 : v >= 1 ? 1 : v : 0;
/** 0 up to `deadZone`, then rising to 1 at an input of 1 (before `gain`). */
function shaped(raw, deadZone, gain) {
	return raw <= deadZone ? 0 : unit((raw - deadZone) / (1 - deadZone) * gain);
}
/** The stronger of two cues plus a share of the weaker, capped at 1. */
function blended(a, b, share) {
	return Math.min(1, Math.max(a, b) + Math.min(a, b) * share);
}
const shaping = (deadZone, gain) => ({
	deadZone,
	gain
});
const CHANNELS = {
	iphone: {
		press: shaping(.04, 1.25),
		shrug: shaping(.05, 1.22),
		upperUp: shaping(.04, 1.35),
		lowerDown: shaping(.04, 1.3),
		sneer: shaping(.05, 1.35),
		skew: shaping(.06, .32)
	},
	webcam: {
		press: shaping(.16, 1.05),
		shrug: shaping(.18, 1),
		upperUp: shaping(.08, 1.25),
		lowerDown: shaping(.08, 1.2),
		sneer: shaping(.1, 1.22),
		skew: shaping(.12, .32)
	}
};
/** Largest sideways pull a lopsided lip or sneer adds to ParamMouthX. */
const SKEW_LIMIT = .28;
/**
* @param shapes      blendshape values by ARKit name; missing ones count as 0
* @param sensitivity the user's mouth sensitivity (1 = as tracked)
* @param screenRight +1 when the user's screen-right maps to +ParamMouthX, -1 when not mirrored
*/
function fineMouthFromTracking(shapes, source, sensitivity, screenRight) {
	const read = (name) => {
		const v = shapes[name];
		return typeof v === "number" ? unit(v) : 0;
	};
	const mean = (a, b) => (read(a) + read(b)) * .5;
	const sens = Number.isFinite(sensitivity) ? Math.max(0, sensitivity) : 1;
	const ch = CHANNELS[source];
	const webcam = source === "webcam";
	let press = blended(mean("mouthPressLeft", "mouthPressRight"), mean("mouthRollUpper", "mouthRollLower"), .35);
	let shrug = blended(read("mouthShrugLower"), Math.max(read("mouthShrugUpper") * .85, read("jawForward") * .75), .3);
	if (webcam) {
		press *= 1 - Math.min(.65, read("jawOpen") * .85);
		shrug = Math.max(0, shrug - read("mouthPucker") * .25);
	}
	const lopsided = (webcam ? -1 : 1) * ((read("mouthUpperUpLeft") - read("mouthUpperUpRight")) * .65 + (read("noseSneerLeft") - read("noseSneerRight")) * .35);
	const skew = shaped(Math.abs(lopsided), ch.skew.deadZone, ch.skew.gain * sens);
	return {
		mouthPress: shaped(press, ch.press.deadZone, ch.press.gain * sens),
		mouthShrug: shaped(shrug, ch.shrug.deadZone, ch.shrug.gain * sens),
		mouthUpperUp: shaped(mean("mouthUpperUpLeft", "mouthUpperUpRight"), ch.upperUp.deadZone, ch.upperUp.gain * sens),
		mouthLowerDown: shaped(mean("mouthLowerDownLeft", "mouthLowerDownRight"), ch.lowerDown.deadZone, ch.lowerDown.gain * sens),
		noseSneer: shaped(mean("noseSneerLeft", "noseSneerRight"), ch.sneer.deadZone, ch.sneer.gain * sens),
		mouthSkewX: skew === 0 ? 0 : Math.sign(lopsided) * Math.min(SKEW_LIMIT, skew) * screenRight
	};
}
/** Tracked tongue below this is speech, not a tongue stuck out. */
const TONGUE_DEAD_ZONE = .08;
const TONGUE_GAIN = 1.25;
/** ParamMouthTongueOut from the tracked tongueOut blendshape. */
function tongueFromTracking(tongueOut, sensitivity) {
	if (!Number.isFinite(tongueOut) || tongueOut <= TONGUE_DEAD_ZONE) return 0;
	const sens = Number.isFinite(sensitivity) ? Math.max(0, sensitivity) : 1;
	return unit((tongueOut - TONGUE_DEAD_ZONE) / .92 * TONGUE_GAIN * sens) + 0;
}
const tongueScratch = new TongueFrame();
/** The mouth opening to send along with a tongue: one on its way out parts the lips at least a little. */
function mouthOpenWithTongue(mouthOpen, tongue) {
	const open = Number.isFinite(mouthOpen) ? unit(mouthOpen) : 0;
	return Math.max(open, tongueScratch.set(tongue).mouthOpenFloor);
}
// src/engine/arkitMouthCheek.ts
const WEBCAM_PROFILE = {
	swappedSides: false,
	jawCalWeight: .5,
	mouthCloseWeight: .45,
	jawDeadzone: .04,
	jawGain: 1.85,
	puckerGain: 1.45,
	funnelGain: 1.55,
	mouthLateralGain: 1.5,
	jawLateralDeadzone: .04,
	jawLateralGain: .65,
	mouthFormBias: 0,
	mouthFormSmileGain: 1.4,
	mouthFormFrownGain: 1.15,
	mouthFormPuckerPenalty: .55,
	stretchDeadzone: .06,
	stretchGain: .32,
	dimpleDeadzone: .12,
	dimpleGain: .16,
	cheekPuffGain: 1.5,
	cheekSmileGain: .72,
	cheekPuffBlushGain: .35,
	cheekSquintBlushGain: .28,
	cheekMax: 1,
	eyeSmileMouthGain: .72,
	eyeSmileEyeSquintGain: .65,
	eyeSmileCheekSquintGain: .18,
	eyeSmileScale: 1,
	eyeSmileMax: 1
};
const IPHONE_PROFILE = {
	swappedSides: true,
	jawCalWeight: .6,
	mouthCloseWeight: .45,
	jawDeadzone: .055,
	jawGain: 1.65,
	puckerGain: 1.35,
	funnelGain: 1.4,
	mouthLateralGain: 1.1,
	jawLateralDeadzone: .02,
	jawLateralGain: .55,
	mouthFormBias: .12,
	mouthFormSmileGain: 1.25,
	mouthFormFrownGain: 1.05,
	mouthFormPuckerPenalty: .5,
	stretchDeadzone: .03,
	stretchGain: .38,
	dimpleDeadzone: .04,
	dimpleGain: .24,
	cheekPuffGain: 1.4,
	cheekSmileGain: .45,
	cheekPuffBlushGain: .35,
	cheekSquintBlushGain: .28,
	cheekMax: .85,
	eyeSmileMouthGain: .45,
	eyeSmileEyeSquintGain: .4,
	eyeSmileCheekSquintGain: .22,
	eyeSmileScale: .85,
	eyeSmileMax: .65
};
function clamp$1(v, lo, hi) {
	return Math.max(lo, Math.min(hi, v));
}
function readShape(bs, key) {
	const v = bs[key];
	return typeof v === "number" && Number.isFinite(v) ? clamp$1(v, 0, 1) : 0;
}
function applyDeadzone$1(value, floor) {
	if (value <= floor) return 0;
	return clamp$1((value - floor) / (1 - floor), 0, 1);
}
function normalizeZero(v) {
	return v === 0 ? 0 : v;
}
/**
* Shared ARKit mouth, jaw, cheek, and eye-smile blendshape mapper for both
* MediaPipe (`webcam`) and VTube Studio iOS (`iphone`) face trackers.
*
* Aligns `mouthClose` closed-smile suppression and bilateral `cheekSquintLeft`/`cheekSquintRight`
* across both sources while wiring `jawLeft`/`jawRight`, `mouthStretchLeft`/`mouthStretchRight`,
* and `mouthDimpleLeft`/`mouthDimpleRight` into existing Live2D mouth/cheek parameters.
*/
function computeArkitMouthCheekParams(input) {
	const cfg = input.profile === "iphone" ? IPHONE_PROFILE : WEBCAM_PROFILE;
	const bs = input.blendShapes;
	const mouthSens = Number.isFinite(input.mouthSensitivity) ? Math.max(0, input.mouthSensitivity) : 1;
	const calJaw = Number.isFinite(input.calibratedJawOpen) ? clamp$1(input.calibratedJawOpen, 0, 1) : 0;
	const screenRightSign = input.mirror ? 1 : -1;
	const rawJaw = readShape(bs, "jawOpen");
	const mouthClose = readShape(bs, "mouthClose");
	const effectiveJaw = Math.max(0, rawJaw - calJaw * cfg.jawCalWeight - mouthClose * cfg.mouthCloseWeight);
	const mouthOpenY = effectiveJaw <= cfg.jawDeadzone ? 0 : clamp$1((effectiveJaw - cfg.jawDeadzone) * cfg.jawGain * mouthSens, 0, 1);
	const smileL = readShape(bs, "mouthSmileLeft");
	const smileR = readShape(bs, "mouthSmileRight");
	const smileAvg = (smileL + smileR) * .5;
	const frownAvg = (readShape(bs, "mouthFrownLeft") + readShape(bs, "mouthFrownRight")) * .5;
	const pucker = clamp$1(readShape(bs, "mouthPucker") * cfg.puckerGain * mouthSens, 0, 1);
	const funnel = clamp$1(readShape(bs, "mouthFunnel") * cfg.funnelGain * mouthSens, 0, 1);
	const stretchAvg = (applyDeadzone$1(readShape(bs, "mouthStretchLeft"), cfg.stretchDeadzone) + applyDeadzone$1(readShape(bs, "mouthStretchRight"), cfg.stretchDeadzone)) * .5;
	const dimpleAvg = (applyDeadzone$1(readShape(bs, "mouthDimpleLeft"), cfg.dimpleDeadzone) + applyDeadzone$1(readShape(bs, "mouthDimpleRight"), cfg.dimpleDeadzone)) * .5;
	const formPositiveGate = 1 - clamp$1(frownAvg * 1.4 + pucker * .6, 0, 1);
	const mouthForm = normalizeZero(clamp$1(cfg.mouthFormBias + smileAvg * cfg.mouthFormSmileGain + (stretchAvg * cfg.stretchGain + dimpleAvg * cfg.dimpleGain) * formPositiveGate - frownAvg * cfg.mouthFormFrownGain - pucker * cfg.mouthFormPuckerPenalty, -1, 1));
	const mouthL = readShape(bs, "mouthLeft");
	const mouthR = readShape(bs, "mouthRight");
	const jawL = applyDeadzone$1(readShape(bs, "jawLeft"), cfg.jawLateralDeadzone);
	const jawR = applyDeadzone$1(readShape(bs, "jawRight"), cfg.jawLateralDeadzone);
	const mouthDelta = cfg.swappedSides ? mouthL - mouthR : mouthR - mouthL;
	const jawDelta = cfg.swappedSides ? jawL - jawR : jawR - jawL;
	const mouthX = normalizeZero(clamp$1((mouthDelta * cfg.mouthLateralGain + jawDelta * cfg.jawLateralGain) * screenRightSign, -1, 1));
	const cheekSquintL = readShape(bs, "cheekSquintLeft");
	const cheekSquintR = readShape(bs, "cheekSquintRight");
	const cheekSquintAvg = (cheekSquintL + cheekSquintR) * .5;
	const cheekPuff = clamp$1(readShape(bs, "cheekPuff") * cfg.cheekPuffGain, 0, 1);
	const cheek = clamp$1(.2 + smileAvg * cfg.cheekSmileGain + cheekPuff * cfg.cheekPuffBlushGain + cheekSquintAvg * cfg.cheekSquintBlushGain, 0, cfg.cheekMax);
	const eyeSquintL = readShape(bs, "eyeSquintLeft");
	const eyeSquintR = readShape(bs, "eyeSquintRight");
	const smileScoreL = clamp$1((smileL * cfg.eyeSmileMouthGain + eyeSquintL * cfg.eyeSmileEyeSquintGain + cheekSquintL * cfg.eyeSmileCheekSquintGain) * cfg.eyeSmileScale, 0, cfg.eyeSmileMax);
	const smileScoreR = clamp$1((smileR * cfg.eyeSmileMouthGain + eyeSquintR * cfg.eyeSmileEyeSquintGain + cheekSquintR * cfg.eyeSmileCheekSquintGain) * cfg.eyeSmileScale, 0, cfg.eyeSmileMax);
	const mapLToEyeL = cfg.swappedSides ? input.mirror : !input.mirror;
	return {
		mouthOpenY,
		mouthForm,
		mouthFunnel: funnel,
		mouthPucker: pucker,
		mouthX,
		cheekPuff,
		cheek,
		eyeLSmile: mapLToEyeL ? smileScoreL : smileScoreR,
		eyeRSmile: mapLToEyeL ? smileScoreR : smileScoreL
	};
}
// src/engine/faceTracker.ts
const WASM_LOCAL = "./mediapipe/wasm";
const MODEL_LOCAL = "./mediapipe/face_landmarker.task";
const DEFAULT_MEDIAPIPE_WASM_PATH = WASM_LOCAL;
const DEFAULT_MEDIAPIPE_MODEL_PATH = MODEL_LOCAL;
const DEFAULT_WEBCAM_DEPTH_Z = -40;
function clamp(v, lo, hi) {
	if (!Number.isFinite(v)) return lo <= 0 && hi >= 0 ? 0 : lo;
	const clamped = Math.max(lo, Math.min(hi, v));
	return clamped === 0 ? 0 : clamped;
}
function createIdleTelemetry(active, fps) {
	return {
		active,
		fps,
		faceDetected: false,
		confidence: 0,
		headYaw: 0,
		headPitch: 0,
		headRoll: 0,
		jawOpen: 0,
		eyeBlinkL: 0,
		eyeBlinkR: 0
	};
}
/**
* Checks whether an HTMLVideoElement has decoded a non-empty frame that can be
* safely passed to MediaPipe `detectForVideo()`.
*/
function isVideoFrameReady(video) {
	if (!video || video.readyState < 2) return false;
	return Number.isFinite(video.videoWidth) && Number.isFinite(video.videoHeight) && video.videoWidth > 0 && video.videoHeight > 0;
}
/**
* Computes a strictly increasing non-negative integer millisecond timestamp for
* MediaPipe VIDEO-mode `detectForVideo()`, protecting against coarse clocks
* (Firefox/Safari 1-2ms quantization) and reused landmarker instances across restarts.
*/
function computeMonotonicVideoTimestampMs(nowMs, lastTimestampMs) {
	const raw = Number.isFinite(nowMs) ? Math.floor(nowMs) : 0;
	if (!Number.isFinite(lastTimestampMs) || lastTimestampMs < 0) return Math.max(0, raw);
	return Math.max(raw, Math.floor(lastTimestampMs) + 1);
}
function applyDeadzone(delta, dz) {
	if (!Number.isFinite(delta)) return 0;
	const abs = Math.abs(delta);
	if (abs <= dz) return 0;
	return Math.sign(delta) * (abs - dz);
}
/**
* Extracts column-4 camera-space translation (cm, OpenGL +X image-right, +Y image-up, +Z toward camera)
* from MediaPipe's 4x4 column-major facial transformation matrix.
*/
function matrixToTranslation(m) {
	const valid = m.length >= 16;
	return {
		x: valid && Number.isFinite(m[12]) ? m[12] : 0,
		y: valid && Number.isFinite(m[13]) ? m[13] : 0,
		z: valid && Number.isFinite(m[14]) && m[14] !== 0 ? m[14] : DEFAULT_WEBCAM_DEPTH_Z
	};
}
/**
* Extract ZYX Euler angles (in degrees) from MediaPipe's 4x4 column-major
* facial transformation matrix (+X image-right, +Y image-up, +Z toward camera).
*/
function matrixToEulerDeg(m) {
	const r00 = m[0];
	const r10 = m[1];
	const r20 = m[2];
	const r11 = m[5];
	const r21 = m[6];
	const r12 = m[9];
	const r22 = m[10];
	const sy = Math.sqrt(r00 * r00 + r10 * r10);
	const singular = sy < 1e-6;
	let pitch;
	let yaw;
	let roll;
	if (!singular) {
		pitch = Math.atan2(r21, r22);
		yaw = Math.atan2(-r20, sy);
		roll = Math.atan2(r10, r00);
	} else {
		pitch = Math.atan2(-r12, r11);
		yaw = Math.atan2(-r20, sy);
		roll = 0;
	}
	const rad2deg = 180 / Math.PI;
	return {
		yaw: yaw * rad2deg,
		pitch: pitch * rad2deg,
		roll: roll * rad2deg
	};
}
/**
* Maps calibrated MediaPipe Euler angles (deg, unflipped webcam frame, OpenGL +X right / +Y up / +Z out)
* to Live2D head parameters (+X screen-right, +Y up, +Z clockwise/screen-right tilt).
*/
function mapWebcamHeadAngles(raw, calibration, headSensitivity, mirror) {
	const mirrorSign = mirror ? -1 : 1;
	const screenRightSign = mirror ? 1 : -1;
	return {
		yawDeg: clamp((raw.yaw - calibration.yaw) * 1.18 * headSensitivity * mirrorSign, -30, 30),
		pitchDeg: clamp(-(raw.pitch - calibration.pitch) * 1.28 * headSensitivity, -30, 30),
		rollDeg: clamp((raw.roll - calibration.roll) * 1.08 * headSensitivity * screenRightSign, -30, 30)
	};
}
/**
* Maps calibrated MediaPipe 3D camera-space translation (unflipped webcam frame, OpenGL +X right,
* +Y up, +Z toward camera with faces at z < 0) into normalized 6DoF body parameters
* (`ParamBodyPosX`: +1 screen-right, `ParamBodyPosY`: +1 up, `ParamBodyPosZ`: +1 lean forward).
*
* Uses perspective-normalized X/Y deltas and symmetric log-distance depth so sensitivity stays
* consistent regardless of initial seating distance, with yaw damping to suppress PnP Z drift.
*/
function mapWebcamBodyPosition(raw, calibration, headSensitivity, mirror, headYawDeg = 0) {
	const calX = Number.isFinite(calibration.posX) ? calibration.posX : 0;
	const calY = Number.isFinite(calibration.posY) ? calibration.posY : 0;
	const calZRaw = Number.isFinite(calibration.posZ) && calibration.posZ !== 0 ? calibration.posZ : DEFAULT_WEBCAM_DEPTH_Z;
	const calDist = Math.max(15, Math.abs(calZRaw));
	const rx = Number.isFinite(raw.x) ? raw.x : calX;
	const ry = Number.isFinite(raw.y) ? raw.y : calY;
	const curDist = Number.isFinite(raw.z) && raw.z !== 0 ? Math.max(10, Math.abs(raw.z)) : calDist;
	const mirrorSign = mirror ? -1 : 1;
	const sensGain = .55 + .45 * (Number.isFinite(headSensitivity) ? clamp(headSensitivity, .25, 2.5) : 1);
	const relX = (rx - calX) / calDist * mirrorSign;
	const relY = (ry - calY) / calDist;
	const relZ = Math.log(calDist / curDist);
	const yawDamp = 1 - Math.min(.45, Math.max(0, ((Number.isFinite(headYawDeg) ? Math.abs(headYawDeg) : 0) - 12) / 18) * .45);
	const dx = applyDeadzone(relX, .025);
	const dy = applyDeadzone(relY, .025);
	const dz = applyDeadzone(relZ, .035);
	return {
		posX: clamp(Math.tanh(dx / .24 * sensGain), -1, 1),
		posY: clamp(Math.tanh(dy / .2 * sensGain), -1, 1),
		posZ: clamp(Math.tanh(dz / .3 * sensGain * yawDamp), -1, 1)
	};
}
/**
* Commercial VBridger-style ARKit 52 Blendshape Tracker powered by MediaPipe + One-Euro Filters.
*/
var WebcamFaceTracker = class {
	wasmPath;
	modelAssetPath;
	landmarker = null;
	video = null;
	stream = null;
	running = false;
	sessionSeq = 0;
	lastVideoTime = -1;
	videoFrameSeq = 0;
	lastVideoFrameSeq = -1;
	videoFrameVideo = null;
	videoFrameCallbackId = null;
	lastDetectTimestampMs = -1;
	lastStepMs = performance.now();
	frameCounter = 0;
	fpsTimestamp = performance.now();
	currentFps = 0;
	lastTelemetry = null;
	calibration = {
		yaw: 0,
		pitch: 0,
		roll: 0,
		mouthOpen: 0
	};
	lastRawPose = {
		yaw: 0,
		pitch: 0,
		roll: 0,
		mouthOpen: 0,
		posX: 0,
		posY: 0,
		posZ: void 0,
		gazeX: 0,
		gazeY: 0,
		blinkL: 0,
		blinkR: 0
	};
	filters = /* @__PURE__ */ new Map();
	smoothed = {};
	latestLandmarks = [];
	hasPoseSample = false;
	posZAutoSeeded = false;
	constructor(options) {
		this.wasmPath = options?.wasmPath || WASM_LOCAL;
		this.modelAssetPath = options?.modelAssetPath || MODEL_LOCAL;
	}
	async start(videoEl, unsupportedMessage = "Camera access is unavailable.", onEnded) {
		this.stop();
		const session = this.sessionSeq;
		this.video = videoEl;
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error(unsupportedMessage);
			const stream = await navigator.mediaDevices.getUserMedia({
				video: {
					width: { ideal: 640 },
					height: { ideal: 480 },
					facingMode: "user",
					frameRate: { ideal: 30 }
				},
				audio: false
			});
			if (session !== this.sessionSeq) {
				stream.getTracks().forEach((track) => track.stop());
				return;
			}
			this.stream = stream;
			for (const track of stream.getVideoTracks()) track.addEventListener("ended", () => {
				if (this.sessionSeq !== session) return;
				this.stop();
				onEnded?.();
			}, { once: true });
			await this.attachVideo(this.video);
			if (session !== this.sessionSeq) return;
			if (!this.landmarker) {
				const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
				if (session !== this.sessionSeq) return;
				const fileset = await FilesetResolver.forVisionTasks(this.wasmPath);
				if (session !== this.sessionSeq) return;
				const createLandmarker = (delegate) => FaceLandmarker.createFromOptions(fileset, {
					baseOptions: {
						modelAssetPath: this.modelAssetPath,
						delegate
					},
					outputFaceBlendshapes: true,
					outputFacialTransformationMatrixes: true,
					runningMode: "VIDEO",
					numFaces: 1
				});
				let landmarker;
				try {
					landmarker = await createLandmarker("GPU");
				} catch {
					if (session !== this.sessionSeq) return;
					landmarker = await createLandmarker("CPU");
				}
				if (session !== this.sessionSeq) {
					landmarker.close();
					return;
				}
				this.landmarker = landmarker;
			}
			this.running = true;
			this.lastStepMs = performance.now();
			this.fpsTimestamp = this.lastStepMs;
			this.frameCounter = 0;
			this.currentFps = 0;
		} catch (err) {
			if (session !== this.sessionSeq) return;
			this.stop();
			throw err;
		}
	}
	async attachVideo(videoEl) {
		if (this.video !== videoEl) {
			if (this.video) {
				this.clearVideoFrameWatcher();
				this.video.srcObject = null;
			}
			this.video = videoEl;
			this.resetVideoFrameDedupe();
		}
		const stream = this.stream;
		if (!stream || videoEl.srcObject === stream) {
			if (stream && videoEl.srcObject === stream && this.videoFrameVideo !== videoEl) this.startVideoFrameWatcher(videoEl);
			return;
		}
		this.clearVideoFrameWatcher();
		this.resetVideoFrameDedupe();
		videoEl.srcObject = stream;
		try {
			await videoEl.play();
		} catch (err) {
			if (this.video === videoEl && this.stream === stream) throw err;
		}
		if (this.video === videoEl && this.stream === stream) this.startVideoFrameWatcher(videoEl);
	}
	stop() {
		this.sessionSeq++;
		this.running = false;
		this.clearVideoFrameWatcher();
		this.resetVideoFrameDedupe();
		this.latestLandmarks = [];
		this.lastTelemetry = null;
		this.filters.clear();
		this.smoothed = {};
		this.hasPoseSample = false;
		this.lastRawPose.posZ = void 0;
		if (this.posZAutoSeeded) {
			this.calibration.posZ = void 0;
			this.posZAutoSeeded = false;
		}
		if (this.stream) {
			this.stream.getTracks().forEach((t) => t.stop());
			this.stream = null;
		}
		if (this.video) {
			this.video.srcObject = null;
			this.video = null;
		}
	}
	clearVideoFrameWatcher() {
		const video = this.videoFrameVideo;
		if (video && this.videoFrameCallbackId !== null && typeof video.cancelVideoFrameCallback === "function") try {
			video.cancelVideoFrameCallback(this.videoFrameCallbackId);
		} catch {}
		this.videoFrameVideo = null;
		this.videoFrameCallbackId = null;
	}
	resetVideoFrameDedupe() {
		this.lastVideoTime = -1;
		this.videoFrameSeq = 0;
		this.lastVideoFrameSeq = -1;
	}
	startVideoFrameWatcher(video) {
		this.clearVideoFrameWatcher();
		if (typeof video.requestVideoFrameCallback !== "function") return;
		const onFrame = () => {
			if (this.videoFrameVideo !== video) return;
			this.videoFrameSeq += 1;
			try {
				this.videoFrameCallbackId = video.requestVideoFrameCallback(onFrame);
			} catch {
				this.videoFrameVideo = null;
				this.videoFrameCallbackId = null;
			}
		};
		this.videoFrameVideo = video;
		try {
			this.videoFrameCallbackId = video.requestVideoFrameCallback(onFrame);
		} catch {
			this.videoFrameVideo = null;
			this.videoFrameCallbackId = null;
		}
	}
	calibrateNeutral() {
		if (!this.hasPoseSample) return;
		this.calibration = { ...this.lastRawPose };
		if (this.lastRawPose.posZ !== void 0) this.posZAutoSeeded = false;
	}
	getLandmarks() {
		return this.latestLandmarks;
	}
	isRunning() {
		return this.running;
	}
	step(config, options) {
		if (!this.running || !this.video || !this.landmarker || !isVideoFrameReady(this.video)) {
			this.lastVideoTime = -1;
			this.lastVideoFrameSeq = -1;
			this.latestLandmarks = [];
			this.lastTelemetry = null;
			this.smoothed = {};
			return {
				params: null,
				telemetry: createIdleTelemetry(this.running, this.running ? this.currentFps : 0)
			};
		}
		const now = performance.now();
		if (!(this.videoFrameVideo === this.video ? this.videoFrameSeq !== this.lastVideoFrameSeq : this.video.currentTime !== this.lastVideoTime)) {
			if (this.latestLandmarks.length === 0 || !this.lastTelemetry) return {
				params: null,
				telemetry: createIdleTelemetry(true, this.currentFps)
			};
			return {
				params: Object.keys(this.smoothed).length ? this.smoothed : null,
				telemetry: {
					...this.lastTelemetry,
					fps: this.currentFps
				}
			};
		}
		const dt = Math.min(Math.max((now - this.lastStepMs) / 1e3, .004), .1);
		this.lastStepMs = now;
		this.lastVideoTime = this.video.currentTime;
		this.lastVideoFrameSeq = this.videoFrameSeq;
		const detectTimestampMs = computeMonotonicVideoTimestampMs(now, this.lastDetectTimestampMs);
		this.lastDetectTimestampMs = detectTimestampMs;
		let result;
		try {
			result = this.landmarker.detectForVideo(this.video, detectTimestampMs);
		} catch {
			this.latestLandmarks = [];
			this.lastTelemetry = null;
			this.smoothed = {};
			return {
				params: null,
				telemetry: createIdleTelemetry(true, this.currentFps)
			};
		}
		this.frameCounter++;
		if (now - this.fpsTimestamp >= 1e3) {
			this.currentFps = Math.round(this.frameCounter * 1e3 / (now - this.fpsTimestamp));
			this.frameCounter = 0;
			this.fpsTimestamp = now;
		}
		if (!Boolean(Array.isArray(result?.faceLandmarks?.[0]) && result.faceLandmarks[0].length > 0)) {
			this.latestLandmarks = [];
			this.lastTelemetry = null;
			this.smoothed = {};
			return {
				params: null,
				telemetry: createIdleTelemetry(true, this.currentFps)
			};
		}
		this.latestLandmarks = result.faceLandmarks[0];
		const bs = {};
		if (result.faceBlendshapes && result.faceBlendshapes[0]) for (const cat of result.faceBlendshapes[0].categories) bs[cat.categoryName] = cat.score;
		let rawYaw = 0;
		let rawPitch = 0;
		let rawRoll = 0;
		let rawPosX = this.calibration.posX ?? 0;
		let rawPosY = this.calibration.posY ?? 0;
		let rawPosZ = this.calibration.posZ;
		if (result.facialTransformationMatrixes && result.facialTransformationMatrixes[0]) {
			const mat = result.facialTransformationMatrixes[0].data;
			if (mat && mat.length >= 16) {
				const euler = matrixToEulerDeg(mat);
				if (Number.isFinite(euler.yaw)) rawYaw = euler.yaw;
				if (Number.isFinite(euler.pitch)) rawPitch = euler.pitch;
				if (Number.isFinite(euler.roll)) rawRoll = euler.roll;
				const trans = matrixToTranslation(mat);
				if (Number.isFinite(mat[12])) rawPosX = trans.x;
				if (Number.isFinite(mat[13])) rawPosY = trans.y;
				if (Number.isFinite(mat[14]) && mat[14] !== 0) {
					rawPosZ = trans.z;
					if (this.calibration.posZ === void 0) {
						this.calibration.posZ = rawPosZ;
						this.posZAutoSeeded = true;
					}
				}
			}
		}
		const rawJaw = bs.jawOpen ?? 0;
		const headSens = config.headSensitivity;
		const eyeSens = config.eyeSensitivity;
		const mouthSens = config.mouthSensitivity;
		const { yawDeg, pitchDeg, rollDeg } = mapWebcamHeadAngles({
			yaw: rawYaw,
			pitch: rawPitch,
			roll: rawRoll
		}, this.calibration, headSens, config.mirror);
		const { posX: bodyPosX, posY: bodyPosY, posZ: bodyPosZ } = mapWebcamBodyPosition({
			x: rawPosX,
			y: rawPosY,
			z: rawPosZ ?? DEFAULT_WEBCAM_DEPTH_Z
		}, this.calibration, headSens, config.mirror, yawDeg);
		const blinkL = bs.eyeBlinkLeft ?? 0;
		const blinkR = bs.eyeBlinkRight ?? 0;
		const wideL = bs.eyeWideLeft ?? 0;
		const wideR = bs.eyeWideRight ?? 0;
		const lookOutL = bs.eyeLookOutLeft ?? 0;
		const lookInL = bs.eyeLookInLeft ?? 0;
		const lookOutR = bs.eyeLookOutRight ?? 0;
		const lookInR = bs.eyeLookInRight ?? 0;
		const lookUp = ((bs.eyeLookUpLeft ?? 0) + (bs.eyeLookUpRight ?? 0)) * .5;
		const lookDownL = bs.eyeLookDownLeft ?? 0;
		const lookDownR = bs.eyeLookDownRight ?? 0;
		const eyeGaze = computeEyeAndGazeParams({
			blinkL,
			blinkR,
			wideL,
			wideR,
			lookOutL,
			lookInL,
			lookOutR,
			lookInR,
			lookUp,
			lookDown: (lookDownL + lookDownR) * .5,
			lookDownL,
			lookDownR,
			eyeSensitivity: eyeSens,
			mirror: config.mirror,
			petMode: Boolean(options?.petEyeCompensation),
			calibrationGazeX: this.calibration.gazeX,
			calibrationGazeY: this.calibration.gazeY,
			calibrationBlinkL: this.calibration.blinkL,
			calibrationBlinkR: this.calibration.blinkR
		});
		this.lastRawPose = {
			yaw: rawYaw,
			pitch: rawPitch,
			roll: rawRoll,
			mouthOpen: rawJaw,
			posX: rawPosX,
			posY: rawPosY,
			posZ: rawPosZ,
			gazeX: eyeGaze.rawGazeX,
			gazeY: eyeGaze.rawGazeY,
			blinkL,
			blinkR
		};
		this.hasPoseSample = true;
		const mappedEyeLOpen = eyeGaze.eyeLOpen;
		const mappedEyeROpen = eyeGaze.eyeROpen;
		const gazeX = eyeGaze.gazeX;
		const gazeY = eyeGaze.gazeY;
		const browUpInner = bs.browInnerUp ?? 0;
		const browUpL = bs.browOuterUpLeft ?? 0;
		const browUpR = bs.browOuterUpRight ?? 0;
		const browDownL = bs.browDownLeft ?? 0;
		const browDownR = bs.browDownRight ?? 0;
		const rawBrowLY = clamp((browUpL * .72 + browUpInner * .52 - browDownL * 1.15) * 1.28, -1, 1);
		const rawBrowRY = clamp((browUpR * .72 + browUpInner * .52 - browDownR * 1.15) * 1.28, -1, 1);
		const rawBrowLAngle = clamp((browUpInner - browDownL) * .95, -1, 1);
		const rawBrowRAngle = clamp((browUpInner - browDownR) * .95, -1, 1);
		const rawBrowLForm = clamp((browUpL + browUpInner * .5 - browDownL) * .85, -1, 1);
		const rawBrowRForm = clamp((browUpR + browUpInner * .5 - browDownR) * .85, -1, 1);
		const mouthCheek = computeArkitMouthCheekParams({
			profile: "webcam",
			blendShapes: bs,
			calibratedJawOpen: this.calibration.mouthOpen,
			mouthSensitivity: mouthSens,
			mirror: config.mirror
		});
		const mouthOpenY = mouthCheek.mouthOpenY;
		const fineMouth = fineMouthFromTracking(bs, "webcam", mouthSens, config.mirror ? 1 : -1);
		const target = {
			ParamAngleX: yawDeg,
			ParamAngleY: pitchDeg,
			ParamAngleZ: rollDeg,
			ParamBodyAngleX: clamp(yawDeg * .36, -15, 15),
			ParamBodyAngleY: clamp(pitchDeg * .22, -10, 10),
			ParamBodyAngleZ: clamp(rollDeg * .4, -12, 12),
			ParamBodyPosX: bodyPosX,
			ParamBodyPosY: bodyPosY,
			ParamBodyPosZ: bodyPosZ,
			ParamEyeLOpen: mappedEyeLOpen,
			ParamEyeROpen: mappedEyeROpen,
			ParamEyeLSmile: mouthCheek.eyeLSmile,
			ParamEyeRSmile: mouthCheek.eyeRSmile,
			ParamEyeBallX: gazeX,
			ParamEyeBallY: gazeY,
			ParamBrowLY: config.mirror ? rawBrowRY : rawBrowLY,
			ParamBrowRY: config.mirror ? rawBrowLY : rawBrowRY,
			ParamBrowLAngle: config.mirror ? rawBrowRAngle : rawBrowLAngle,
			ParamBrowRAngle: config.mirror ? rawBrowLAngle : rawBrowRAngle,
			ParamBrowLForm: config.mirror ? rawBrowRForm : rawBrowLForm,
			ParamBrowRForm: config.mirror ? rawBrowLForm : rawBrowRForm,
			ParamMouthOpenY: mouthCheek.mouthOpenY,
			ParamMouthForm: mouthCheek.mouthForm,
			ParamMouthFunnel: mouthCheek.mouthFunnel,
			ParamMouthPucker: mouthCheek.mouthPucker,
			ParamMouthX: clamp(mouthCheek.mouthX + fineMouth.mouthSkewX, -1, 1),
			ParamCheekPuff: mouthCheek.cheekPuff,
			ParamCheek: mouthCheek.cheek,
			ParamMouthPress: fineMouth.mouthPress,
			ParamMouthShrug: fineMouth.mouthShrug,
			ParamMouthUpperUp: fineMouth.mouthUpperUp,
			ParamMouthLowerDown: fineMouth.mouthLowerDown,
			ParamNoseSneer: fineMouth.noseSneer
		};
		const baseMinCutoff = .65 + (1 - config.smoothing) * 3.8;
		const baseBeta = .02 + (1 - config.smoothing) * .14;
		for (const key of Object.keys(target)) {
			const val = target[key];
			let f = this.filters.get(key);
			const isPos = key.startsWith("ParamBodyPos");
			const isHeavySmooth = key === "ParamMouthPress" || key === "ParamMouthShrug";
			const isModerateMouth = key === "ParamMouthUpperUp" || key === "ParamMouthLowerDown";
			const isSnappy = !isHeavySmooth && !isModerateMouth && (key.includes("Eye") || key.includes("Mouth"));
			const minC = isHeavySmooth ? baseMinCutoff * .78 : isModerateMouth ? baseMinCutoff * 1.35 : isSnappy ? baseMinCutoff * 1.65 : isPos ? baseMinCutoff * .65 : baseMinCutoff;
			const beta = isHeavySmooth ? baseBeta * .72 : isModerateMouth ? baseBeta * 1.4 : isSnappy ? baseBeta * 1.8 : isPos ? baseBeta * .6 : baseBeta;
			if (!f) {
				f = new OneEuroFilter(minC, beta);
				this.filters.set(key, f);
			} else f.setParams(minC, beta);
			this.smoothed[key] = f.filter(val, dt);
		}
		const telemetry = {
			active: true,
			fps: this.currentFps,
			faceDetected: true,
			confidence: .97,
			headYaw: yawDeg,
			headPitch: pitchDeg,
			headRoll: rollDeg,
			jawOpen: mouthOpenY,
			eyeBlinkL: clamp(blinkL, 0, 1),
			eyeBlinkR: clamp(blinkR, 0, 1)
		};
		this.lastTelemetry = telemetry;
		return {
			params: this.smoothed,
			telemetry
		};
	}
};
// src/engine/webcamFramePacing.ts
const WEBCAM_FPS_LIMIT_OPTIONS = [
	0,
	30,
	60
];
function normalizeWebcamFpsLimit(value) {
	return value === 30 || value === 60 ? value : 0;
}
function createWebcamFramePacer() {
	return {
		limitFps: 0,
		creditMs: 0,
		lastAtMs: -1
	};
}
/**
* Decides whether the current animation tick should run while a local webcam
* FPS cap is active. Uses a credit accumulator so high-refresh displays
* (120/144Hz) average to the selected cap while a 60Hz display keeps every
* frame instead of losing half of them to timestamp rounding.
*/
function shouldPaceWebcamFrame(pacer, nowMs, rawLimit) {
	const limit = normalizeWebcamFpsLimit(rawLimit);
	if (limit === 0) {
		pacer.limitFps = 0;
		pacer.creditMs = 0;
		pacer.lastAtMs = -1;
		return true;
	}
	const intervalMs = 1e3 / limit;
	if (pacer.limitFps !== limit || pacer.lastAtMs < 0 || nowMs < pacer.lastAtMs) {
		pacer.limitFps = limit;
		pacer.creditMs = 0;
		pacer.lastAtMs = nowMs;
		return true;
	}
	const elapsedMs = Math.min(Math.max(nowMs - pacer.lastAtMs, 0), intervalMs);
	pacer.lastAtMs = nowMs;
	pacer.creditMs += elapsedMs;
	if (pacer.creditMs + .5 < intervalMs) return false;
	pacer.creditMs = Math.min(pacer.creditMs - intervalMs, intervalMs);
	return true;
}
export { tongueFromTracking as _, DEFAULT_MEDIAPIPE_MODEL_PATH as a, computeMonotonicVideoTimestampMs as c, mapWebcamHeadAngles as d, matrixToEulerDeg as f, mouthOpenWithTongue as g, fineMouthFromTracking as h, shouldPaceWebcamFrame as i, isVideoFrameReady as l, computeArkitMouthCheekParams as m, createWebcamFramePacer as n, DEFAULT_MEDIAPIPE_WASM_PATH as o, matrixToTranslation as p, normalizeWebcamFpsLimit as r, WebcamFaceTracker as s, WEBCAM_FPS_LIMIT_OPTIONS as t, mapWebcamBodyPosition as u, computeEyeAndGazeParams as v };

//# sourceMappingURL=webcamFramePacing-DkdBByej.js.map