import { l as mergeTrackingConfig, s as createDefaultTrackingConfig, t as DEFAULT_FACE_TRACKING_CONFIG } from "./live2d-BoVQ_ph1.js";
import { u as OneEuroFilter } from "./tongue-C2pQI_N3.js";
import { _ as tongueFromTracking, a as DEFAULT_MEDIAPIPE_MODEL_PATH, c as computeMonotonicVideoTimestampMs, d as mapWebcamHeadAngles, f as matrixToEulerDeg, g as mouthOpenWithTongue, h as fineMouthFromTracking, i as shouldPaceWebcamFrame, l as isVideoFrameReady, m as computeArkitMouthCheekParams, n as createWebcamFramePacer, o as DEFAULT_MEDIAPIPE_WASM_PATH, p as matrixToTranslation, r as normalizeWebcamFpsLimit, s as WebcamFaceTracker, t as WEBCAM_FPS_LIMIT_OPTIONS, u as mapWebcamBodyPosition, v as computeEyeAndGazeParams } from "./webcamFramePacing-DkdBByej.js";
// src/engine/gyroTracker.ts
function clamp$1(v, lo, hi) {
	return v < lo ? lo : v > hi ? hi : v;
}
function softNormalize(value, scale) {
	if (!Number.isFinite(value) || scale <= 0 || value === 0) return 0;
	return Math.tanh(value / scale);
}
/**
* Wraps an angular difference (in degrees) into [-180, 180] so crossing +/-180 deg
* never introduces discontinuous 360-degree jumps.
*/
function wrapAngleDelta(deg) {
	if (!Number.isFinite(deg)) return 0;
	return ((deg + 180) % 360 + 360) % 360 - 180;
}
/**
* Rotates raw device beta (front-back pitch) and gamma (left-right roll) into
* the current screen orientation so tilting left/right always matches screen X/Y.
*/
function projectTiltToScreen(rawPitchDeg, rawRollDeg, screenAngleDeg) {
	const rad = (Number.isFinite(screenAngleDeg) ? screenAngleDeg : 0) * Math.PI / 180;
	const cosA = Math.cos(rad);
	const sinA = Math.sin(rad);
	return {
		pitchDeg: rawPitchDeg * cosA - rawRollDeg * sinA,
		rollDeg: rawRollDeg * cosA + rawPitchDeg * sinA
	};
}
/**
* Computes stable pitch/roll tilt angles (in degrees) from DeviceMotionEvent
* `accelerationIncludingGravity` as a fallback when DeviceOrientationEvent is unavailable.
*/
function computeGravityTiltFromAccel(ax, ay, az) {
	if (typeof ax !== "number" || typeof ay !== "number" || typeof az !== "number" || !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) return null;
	if (Math.hypot(ax, ay, az) < 1) return null;
	return {
		pitchDeg: Math.atan2(-ay, Math.hypot(ax, az)) * 180 / Math.PI,
		rollDeg: Math.atan2(ax, -az) * 180 / Math.PI
	};
}
/**
* Projects linear acceleration (m/s^2) into screen-space (+X right, +Y down).
*/
function projectAccelToScreen(ax, ay, screenAngleDeg) {
	const rad = screenAngleDeg * Math.PI / 180;
	const cosA = Math.cos(rad);
	const sinA = Math.sin(rad);
	return {
		x: ax * cosA - ay * sinA,
		y: -(ay * cosA + ax * sinA)
	};
}
/**
* Maps calibrated screen-space gyroscope/gravity tilt and linear acceleration
* into natural head/body/eye parameters plus clamped physics gravity/shake forces.
*/
function mapGyroTiltToLive2DParams(input) {
	const sens = clamp$1(Number.isFinite(input.sensitivity) ? input.sensitivity : 1, .35, 2.2);
	const deadzone = (deg) => {
		if (!Number.isFinite(deg)) return 0;
		const abs = Math.abs(deg);
		if (abs <= .8) return 0;
		return Math.sign(deg) * (abs - .8);
	};
	const roll = deadzone(input.rollDeg);
	const pitch = deadzone(input.pitchDeg);
	const nx = clamp$1(softNormalize(roll * sens, 30), -1, 1);
	const ny = clamp$1(softNormalize(-pitch * sens, 26), -1, 1);
	const ax = Number.isFinite(input.accelX) ? input.accelX : 0;
	const ay = Number.isFinite(input.accelY) ? input.accelY : 0;
	const impulseX = clamp$1(softNormalize(ax * sens, 7.5), -1.2, 1.2);
	const impulseY = clamp$1(softNormalize(ay * sens, 7.5), -1.2, 1.2);
	return {
		params: {
			ParamAngleX: nx * 24,
			ParamAngleY: ny * 18,
			ParamAngleZ: nx * -10.5,
			ParamBodyAngleX: nx * 9.5,
			ParamBodyAngleY: ny * 4.5,
			ParamBodyAngleZ: nx * -6.5,
			ParamEyeBallX: clamp$1(nx * .85, -1, 1),
			ParamEyeBallY: clamp$1(ny * .72, -1, 1),
			ParamArmL: clamp$1(-nx * .16 + ny * .08, -.35, .35),
			ParamArmR: clamp$1(nx * .16 + ny * .08, -.35, .35)
		},
		externalForce: {
			gravityX: clamp$1(nx, -1, 1),
			gravityY: clamp$1(-ny * .5, -.6, .6),
			impulseX,
			impulseY
		}
	};
}
function getScreenOrientationAngle() {
	if (typeof window === "undefined") return 0;
	const so = window.screen?.orientation;
	if (so && typeof so.angle === "number" && Number.isFinite(so.angle)) return so.angle;
	const legacy = window.orientation;
	return typeof legacy === "number" && Number.isFinite(legacy) ? legacy : 0;
}
/**
* Browser DeviceOrientation + DeviceMotion tracker with:
* - iOS 13+ synchronous-in-gesture permission request
* - Automatic gravity-vector fallback when DeviceOrientation is absent
* - Screen orientation compensation (portrait / landscape)
* - Automatic neutral posture calibration + on-demand recenter
* - Exponential smoothing + linear shake impulse decay
* - Desktop / sensorless watchdog timeout
*/
var DeviceGyroTracker = class {
	running = false;
	sessionSeq = 0;
	orientationSeen = false;
	hasReading = false;
	originPitch = null;
	originRoll = null;
	latestRawPitch = 0;
	latestRawRoll = 0;
	targetPitch = 0;
	targetRoll = 0;
	smoothPitch = 0;
	smoothRoll = 0;
	impulseX = 0;
	impulseY = 0;
	prevGravX = null;
	prevGravY = null;
	watchdogTimer = null;
	onUnavailableCb = null;
	onFirstReadingCb = null;
	isRunning() {
		return this.running;
	}
	hasSensorReading() {
		return this.hasReading;
	}
	/**
	* Must be invoked directly inside a user click/tap handler so iOS Safari
	* permits `requestPermission()` without throwing a gesture error.
	*/
	async start(callbacks) {
		if (typeof window === "undefined") return {
			ok: false,
			reason: "unsupported"
		};
		if (window.isSecureContext === false) return {
			ok: false,
			reason: "insecure_context"
		};
		const OrientationCtor = window.DeviceOrientationEvent;
		const MotionCtor = window.DeviceMotionEvent;
		if (!OrientationCtor && !MotionCtor) return {
			ok: false,
			reason: "unsupported"
		};
		this.detachAndReset();
		const session = ++this.sessionSeq;
		const permissionChecks = [];
		if (typeof OrientationCtor?.requestPermission === "function") try {
			permissionChecks.push(OrientationCtor.requestPermission());
		} catch (err) {
			permissionChecks.push(Promise.reject(err));
		}
		if (typeof MotionCtor?.requestPermission === "function") try {
			permissionChecks.push(MotionCtor.requestPermission());
		} catch (err) {
			permissionChecks.push(Promise.reject(err));
		}
		if (permissionChecks.length > 0) {
			const results = await Promise.allSettled(permissionChecks);
			if (session !== this.sessionSeq) return {
				ok: false,
				reason: "cancelled"
			};
			if (!results.some((r) => r.status === "fulfilled" && r.value === "granted")) return {
				ok: false,
				reason: "denied"
			};
		}
		this.running = true;
		this.onUnavailableCb = callbacks?.onUnavailable ?? null;
		this.onFirstReadingCb = callbacks?.onFirstReading ?? null;
		window.addEventListener("deviceorientation", this.handleOrientation);
		window.addEventListener("devicemotion", this.handleMotion);
		window.addEventListener("orientationchange", this.handleScreenOrientationChange);
		window.screen?.orientation?.addEventListener?.("change", this.handleScreenOrientationChange);
		const timeoutMs = callbacks?.timeoutMs ?? 1800;
		this.watchdogTimer = window.setTimeout(() => {
			if (this.running && !this.hasReading && this.sessionSeq === session) {
				const cb = this.onUnavailableCb;
				this.stop();
				cb?.();
			}
		}, timeoutMs);
		return { ok: true };
	}
	stop() {
		this.sessionSeq += 1;
		this.detachAndReset();
	}
	detachAndReset() {
		if (this.watchdogTimer !== null && typeof window !== "undefined") {
			window.clearTimeout?.(this.watchdogTimer);
			this.watchdogTimer = null;
		}
		if (typeof window !== "undefined") {
			window.removeEventListener?.("deviceorientation", this.handleOrientation);
			window.removeEventListener?.("devicemotion", this.handleMotion);
			window.removeEventListener?.("orientationchange", this.handleScreenOrientationChange);
			window.screen?.orientation?.removeEventListener?.("change", this.handleScreenOrientationChange);
		}
		this.running = false;
		this.orientationSeen = false;
		this.hasReading = false;
		this.originPitch = null;
		this.originRoll = null;
		this.targetPitch = 0;
		this.targetRoll = 0;
		this.smoothPitch = 0;
		this.smoothRoll = 0;
		this.impulseX = 0;
		this.impulseY = 0;
		this.prevGravX = null;
		this.prevGravY = null;
		this.onUnavailableCb = null;
		this.onFirstReadingCb = null;
	}
	calibrateNeutral() {
		if (this.hasReading) {
			this.originPitch = this.latestRawPitch;
			this.originRoll = this.latestRawRoll;
			this.targetPitch = 0;
			this.targetRoll = 0;
		} else {
			this.originPitch = null;
			this.originRoll = null;
		}
	}
	step(dtRaw, sensitivity = 1) {
		const dt = clamp$1(dtRaw, .001, .05);
		const alpha = 1 - Math.exp(-10.5 * dt);
		this.smoothPitch += (this.targetPitch - this.smoothPitch) * alpha;
		this.smoothRoll += (this.targetRoll - this.smoothRoll) * alpha;
		const impulseDecay = Math.exp(-8 * dt);
		this.impulseX *= impulseDecay;
		this.impulseY *= impulseDecay;
		return mapGyroTiltToLive2DParams({
			rollDeg: this.smoothRoll,
			pitchDeg: this.smoothPitch,
			accelX: this.impulseX,
			accelY: this.impulseY,
			sensitivity
		});
	}
	applyRawOrientation(pitchDeg, rollDeg) {
		this.latestRawPitch = pitchDeg;
		this.latestRawRoll = rollDeg;
		if (!this.hasReading) {
			this.hasReading = true;
			if (this.watchdogTimer !== null && typeof window !== "undefined") {
				window.clearTimeout(this.watchdogTimer);
				this.watchdogTimer = null;
			}
			this.onFirstReadingCb?.();
		}
		if (this.originPitch === null || this.originRoll === null) {
			this.originPitch = pitchDeg;
			this.originRoll = rollDeg;
		}
		const screenTilt = projectTiltToScreen(wrapAngleDelta(pitchDeg - this.originPitch), wrapAngleDelta(rollDeg - this.originRoll), getScreenOrientationAngle());
		this.targetPitch = clamp$1(screenTilt.pitchDeg, -65, 65);
		this.targetRoll = clamp$1(screenTilt.rollDeg, -65, 65);
	}
	handleOrientation = (e) => {
		if (!this.running || document.hidden) return;
		if (typeof e.beta !== "number" || typeof e.gamma !== "number" || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
		this.orientationSeen = true;
		this.applyRawOrientation(e.beta, e.gamma);
	};
	handleMotion = (e) => {
		if (!this.running || document.hidden) return;
		const lin = e.acceleration;
		const screenAngle = getScreenOrientationAngle();
		if (lin && typeof lin.x === "number" && typeof lin.y === "number" && Number.isFinite(lin.x) && Number.isFinite(lin.y)) {
			const proj = projectAccelToScreen(lin.x, lin.y, screenAngle);
			this.impulseX = clamp$1(this.impulseX + proj.x * .45, -14, 14);
			this.impulseY = clamp$1(this.impulseY + proj.y * .45, -14, 14);
		} else if (e.accelerationIncludingGravity && typeof e.accelerationIncludingGravity.x === "number" && typeof e.accelerationIncludingGravity.y === "number" && Number.isFinite(e.accelerationIncludingGravity.x) && Number.isFinite(e.accelerationIncludingGravity.y)) {
			const gx = e.accelerationIncludingGravity.x;
			const gy = e.accelerationIncludingGravity.y;
			if (this.prevGravX !== null && this.prevGravY !== null) {
				const proj = projectAccelToScreen(gx - this.prevGravX, gy - this.prevGravY, screenAngle);
				this.impulseX = clamp$1(this.impulseX + proj.x * .4, -14, 14);
				this.impulseY = clamp$1(this.impulseY + proj.y * .4, -14, 14);
			}
			this.prevGravX = gx;
			this.prevGravY = gy;
		}
		if (!this.orientationSeen && e.accelerationIncludingGravity) {
			const g = e.accelerationIncludingGravity;
			const tilt = computeGravityTiltFromAccel(g.x, g.y, g.z);
			if (tilt) this.applyRawOrientation(tilt.pitchDeg, tilt.rollDeg);
		}
	};
	handleScreenOrientationChange = () => {
		if (!this.running) return;
		this.originPitch = null;
		this.originRoll = null;
		this.prevGravX = null;
		this.prevGravY = null;
	};
};
// src/engine/iphoneTracker.ts
const ZERO_CALIBRATION = {
	yaw: 0,
	pitch: 0,
	roll: 0,
	posX: 0,
	posY: 0,
	posZ: 0,
	jawOpen: 0,
	eyeLeftPitch: 0,
	eyeLeftYaw: 0,
	eyeRightPitch: 0,
	eyeRightYaw: 0,
	bsGazeLX: 0,
	bsGazeLY: 0,
	bsGazeRX: 0,
	bsGazeRY: 0
};
/** VTS iOS eyeball Euler angle (deg) corresponding to full horizontal gaze (+/-1) at eyeSensitivity = 1. */
const IPHONE_EYE_YAW_FULL_DEG = 22;
/** VTS iOS eyeball Euler angle (deg) corresponding to full vertical gaze (+/-1) at eyeSensitivity = 1. */
const IPHONE_EYE_PITCH_FULL_DEG = 18;
/** Linear blink-freeze ramp thresholds (VTS eyeBlink* [0..1]) preventing eyelid-occlusion gaze dips. */
const BLINK_FREEZE_START = .3;
const MAX_EYE_DIVERGENCE_X = .2;
const MAX_EYE_DIFF_Y = .25;
function clamp(v, lo, hi) {
	if (!Number.isFinite(v)) return lo <= 0 && hi >= 0 ? 0 : lo;
	const clamped = Math.max(lo, Math.min(hi, v));
	return clamped === 0 ? 0 : clamped;
}
function lerp(a, b, t) {
	return a + (b - a) * t;
}
function finiteOrZero(v) {
	return typeof v === "number" && Number.isFinite(v) ? v : 0;
}
function computeBlendshapeEyeGaze(bs) {
	return {
		lx: (finiteOrZero(bs.eyeLookOutLeft) - finiteOrZero(bs.eyeLookInLeft)) * 1.8,
		ly: (finiteOrZero(bs.eyeLookUpLeft) - finiteOrZero(bs.eyeLookDownLeft)) * 1.25,
		rx: (finiteOrZero(bs.eyeLookInRight) - finiteOrZero(bs.eyeLookOutRight)) * 1.8,
		ry: (finiteOrZero(bs.eyeLookUpRight) - finiteOrZero(bs.eyeLookDownRight)) * 1.25
	};
}
/**
* Detects whether a VTS iOS 3D eyeball rotation vector carries a live non-zero pitch/yaw signal
* (distinguishing real TrueDepth `EyeLeft`/`EyeRight` payloads from zero-filled or roll-only packets).
*/
function hasNonZeroEyeVector(eye) {
	if (!eye) return false;
	return Math.abs(finiteOrZero(eye.x)) > 1e-4 || Math.abs(finiteOrZero(eye.y)) > 1e-4;
}
function applyDeadzone(delta, dz) {
	if (!Number.isFinite(delta)) return 0;
	const abs = Math.abs(delta);
	if (abs <= dz) return 0;
	return Math.sign(delta) * (abs - dz);
}
/**
* Maps calibrated VTube Studio iOS UDP 3D head position to normalized 6DoF body parameters
* (`ParamBodyPosX`: +1 screen-right, `ParamBodyPosY`: +1 up, `ParamBodyPosZ`: +1 lean forward).
*
* Official VTS iOS UDP convention (DenchiSoft VTubeStudioReceiveDataExample.cs:
* `new Vector3(-Position.x, Position.y, Position.z)` in Unity +Z-away camera space):
* - Shifting toward screen-right -> Position.x < 0
* - Moving up                    -> Position.y > 0
* - Leaning closer / forward     -> Position.z < 0
*/
function mapIphoneBodyPosition(raw, calibration, headSensitivity, mirror) {
	const cx = Number.isFinite(calibration.posX) ? calibration.posX : 0;
	const cy = Number.isFinite(calibration.posY) ? calibration.posY : 0;
	const cz = Number.isFinite(calibration.posZ) ? calibration.posZ : 0;
	const rx = Number.isFinite(raw.x) ? raw.x : cx;
	const ry = Number.isFinite(raw.y) ? raw.y : cy;
	const rz = Number.isFinite(raw.z) ? raw.z : cz;
	const mirrorSign = mirror ? -1 : 1;
	const sensGain = .55 + .45 * (Number.isFinite(headSensitivity) ? clamp(headSensitivity, .25, 2.5) : 1);
	const dx = applyDeadzone((rx - cx) * mirrorSign, .25);
	const dy = applyDeadzone(ry - cy, .25);
	const dz = applyDeadzone(-(rz - cz), .25);
	return {
		posX: clamp(Math.tanh(dx / 6 * sensGain), -1, 1),
		posY: clamp(Math.tanh(dy / 5 * sensGain), -1, 1),
		posZ: clamp(Math.tanh(dz / 5 * sensGain), -1, 1)
	};
}
/**
* Wraps an angular difference (in degrees) into [-180, 180) so crossing 0/360 deg
* or +/-180 deg never introduces discontinuous jumps.
*/
function wrapAngleDeltaDeg(deg) {
	if (!Number.isFinite(deg)) return 0;
	const wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
	return wrapped === 0 ? 0 : wrapped;
}
/**
* Maps calibrated VTube Studio iOS UDP Euler angles (deg) to Live2D head parameters
* (+X screen-right, +Y up, +Z clockwise/screen-right tilt).
*
* Official VTS iOS UDP convention (DenchiSoft VTubeStudioReceiveDataExample.cs:
* `Quaternion.Euler(-Rotation.y, -Rotation.x, Rotation.z)`):
* - Turning head toward screen-right -> Rotation.x > 0
* - Looking up                       -> Rotation.y < 0
* - Tilting toward right shoulder    -> Rotation.z < 0
*/
function mapIphoneHeadAngles(raw, calibration, headSensitivity, mirror) {
	const mirrorSign = mirror ? -1 : 1;
	const screenRightSign = mirror ? 1 : -1;
	return {
		yawDeg: clamp(wrapAngleDeltaDeg(raw.yaw - calibration.yaw) * 1.05 * headSensitivity * screenRightSign, -30, 30),
		pitchDeg: clamp(-wrapAngleDeltaDeg(raw.pitch - calibration.pitch) * 1.05 * headSensitivity, -30, 30),
		rollDeg: clamp(wrapAngleDeltaDeg(raw.roll - calibration.roll) * 1 * headSensitivity * mirrorSign, -30, 30)
	};
}
/**
* Maps VTube Studio iOS per-eye 3D rotations (`EyeLeft`/`EyeRight`, degrees) — with automatic
* fallback to per-eye `eyeLook*` ARKit blendshapes — into backward-compatible binocular base
* gaze (`gazeX`, `gazeY`) plus per-eye differentials (`diffX`, `diffY`).
*
* Official VTS iOS UDP eyeball convention (verified from raw iPhone captures):
* - `EyeLeft` pairs with `*Left` blendshapes (screen-right eye in front-camera mirror view);
*   `EyeRight` pairs with `*Right` blendshapes (screen-left eye).
* - `.y` is horizontal yaw in degrees (`> 0` glancing screen-right; inward convergence drives
*   `EyeLeft.y < 0` and `EyeRight.y > 0`).
* - `.x` is vertical pitch in degrees (`< 0` looking up, `> 0` looking down).
*
* Blink-gated freeze:
* - Bilateral blink (`freezeL > 0 && freezeR > 0`): each eye holds its last open gaze so
*   eyelid closure spikes never dip the pupils.
* - Unilateral wink (one eye closing, the other open): the closing eye smoothly follows the
*   open eye's live gaze so single-eye winks keep full tracking range without artificial divergence.
*/
function mapIphoneEyeGaze(input) {
	const { eyeLeft, eyeRight, use3DEye, blendShapes: bs, calibration, eyeSensitivity, mirror, lastOpenVtsL, lastOpenVtsR } = input;
	const safeEyeSens = Number.isFinite(eyeSensitivity) ? Math.max(0, eyeSensitivity) : 1;
	let rawLX;
	let rawLY;
	let rawRX;
	let rawRY;
	if (use3DEye) {
		rawLX = wrapAngleDeltaDeg(finiteOrZero(eyeLeft?.y) - finiteOrZero(calibration.eyeLeftYaw)) / IPHONE_EYE_YAW_FULL_DEG * safeEyeSens;
		rawLY = -wrapAngleDeltaDeg(finiteOrZero(eyeLeft?.x) - finiteOrZero(calibration.eyeLeftPitch)) / IPHONE_EYE_PITCH_FULL_DEG * safeEyeSens;
		rawRX = wrapAngleDeltaDeg(finiteOrZero(eyeRight?.y) - finiteOrZero(calibration.eyeRightYaw)) / IPHONE_EYE_YAW_FULL_DEG * safeEyeSens;
		rawRY = -wrapAngleDeltaDeg(finiteOrZero(eyeRight?.x) - finiteOrZero(calibration.eyeRightPitch)) / IPHONE_EYE_PITCH_FULL_DEG * safeEyeSens;
	} else {
		const bsGaze = computeBlendshapeEyeGaze(bs);
		rawLX = (bsGaze.lx - finiteOrZero(calibration.bsGazeLX)) * safeEyeSens;
		rawLY = (bsGaze.ly - finiteOrZero(calibration.bsGazeLY)) * safeEyeSens;
		rawRX = (bsGaze.rx - finiteOrZero(calibration.bsGazeRX)) * safeEyeSens;
		rawRY = (bsGaze.ry - finiteOrZero(calibration.bsGazeRY)) * safeEyeSens;
	}
	const vtsLiveL = {
		x: clamp(rawLX, -1, 1),
		y: clamp(rawLY, -1, 1)
	};
	const vtsLiveR = {
		x: clamp(rawRX, -1, 1),
		y: clamp(rawRY, -1, 1)
	};
	const vtsBlinkL = finiteOrZero(bs.eyeBlinkLeft);
	const vtsBlinkR = finiteOrZero(bs.eyeBlinkRight);
	const freezeL = clamp((vtsBlinkL - BLINK_FREEZE_START) / .25000000000000006, 0, 1);
	const freezeR = clamp((vtsBlinkR - BLINK_FREEZE_START) / .25000000000000006, 0, 1);
	let gatedLX = vtsLiveL.x;
	let gatedLY = vtsLiveL.y;
	let gatedRX = vtsLiveR.x;
	let gatedRY = vtsLiveR.y;
	if (freezeL > 0 && freezeR > 0) {
		const holdLX = lastOpenVtsL ? clamp(lastOpenVtsL.x, -1, 1) : vtsLiveL.x;
		const holdLY = lastOpenVtsL ? clamp(lastOpenVtsL.y, -1, 1) : vtsLiveL.y;
		const holdRX = lastOpenVtsR ? clamp(lastOpenVtsR.x, -1, 1) : vtsLiveR.x;
		const holdRY = lastOpenVtsR ? clamp(lastOpenVtsR.y, -1, 1) : vtsLiveR.y;
		gatedLX = lerp(vtsLiveL.x, holdLX, freezeL);
		gatedLY = lerp(vtsLiveL.y, holdLY, freezeL);
		gatedRX = lerp(vtsLiveR.x, holdRX, freezeR);
		gatedRY = lerp(vtsLiveR.y, holdRY, freezeR);
	} else if (freezeL > 0) {
		gatedLX = lerp(vtsLiveL.x, vtsLiveR.x, freezeL);
		gatedLY = lerp(vtsLiveL.y, vtsLiveR.y, freezeL);
	} else if (freezeR > 0) {
		gatedRX = lerp(vtsLiveR.x, vtsLiveL.x, freezeR);
		gatedRY = lerp(vtsLiveR.y, vtsLiveL.y, freezeR);
	}
	const screenRightSign = mirror ? 1 : -1;
	const avatarLX = (mirror ? gatedLX : gatedRX) * screenRightSign;
	const avatarLY = mirror ? gatedLY : gatedRY;
	const avatarRX = (mirror ? gatedRX : gatedLX) * screenRightSign;
	const avatarRY = mirror ? gatedRY : gatedLY;
	return {
		gazeX: clamp((avatarLX + avatarRX) * .5, -1, 1),
		gazeY: clamp((avatarLY + avatarRY) * .5, -1, 1),
		diffX: clamp((avatarLX - avatarRX) * .5, -.5, MAX_EYE_DIVERGENCE_X),
		diffY: clamp((avatarLY - avatarRY) * .5, -.25, MAX_EYE_DIFF_Y),
		vtsLiveL,
		vtsLiveR,
		freezeL,
		freezeR
	};
}
/**
* Direct Apple ARKit 52 face tracker consuming 60-FPS UDP packets from the
* VTube Studio iOS app via the local Vite UDP-to-SSE bridge.
*/
var IPhoneVtsTracker = class {
	es = null;
	streamCallbacks = null;
	latestPacket = null;
	lastPacketMs = 0;
	lastStepMs = performance.now();
	lastHotkey = -1;
	lastHotkeyMs = 0;
	bridgeAvailable = false;
	requestSeq = 0;
	pendingDisconnects = 0;
	latestDisconnectSeq = 0;
	calibration = { ...ZERO_CALIBRATION };
	lastRawPose = { ...ZERO_CALIBRATION };
	has3DEyeSignal = false;
	lastOpenVtsL = null;
	lastOpenVtsR = null;
	filters = /* @__PURE__ */ new Map();
	smoothed = {};
	hasPoseSample = false;
	status = {
		connected: false,
		receiving: false,
		iphoneIp: "",
		iphonePort: 21412,
		listenPort: 11125,
		pps: 0,
		pcIps: [],
		lastError: null
	};
	resetEyeTrackingState() {
		this.has3DEyeSignal = false;
		this.lastOpenVtsL = null;
		this.lastOpenVtsR = null;
		this.lastRawPose = { ...ZERO_CALIBRATION };
	}
	/**
	* Probes whether the local Vite UDP bridge middleware is active.
	* Returns null silently on static-only hosts (e.g. Cloudflare Workers).
	*/
	async probeBridge() {
		if (typeof window === "undefined" || typeof fetch === "undefined") return null;
		const seq = this.requestSeq;
		try {
			const res = await fetch("/api/iphone/status", { cache: "no-store" });
			const contentType = res.headers.get("content-type") || "";
			if (!res.ok || !contentType.includes("application/json")) {
				if (seq === this.requestSeq) this.bridgeAvailable = false;
				return null;
			}
			const data = await res.json();
			if (typeof data.connected !== "boolean") {
				if (seq === this.requestSeq) this.bridgeAvailable = false;
				return null;
			}
			if (seq !== this.requestSeq) return this.status;
			this.bridgeAvailable = true;
			this.status = data;
			return data;
		} catch {
			if (seq === this.requestSeq) this.bridgeAvailable = false;
			return null;
		}
	}
	isBridgeAvailable() {
		return this.bridgeAvailable;
	}
	subscribe(callbacks) {
		this.unsubscribe();
		this.streamCallbacks = callbacks;
		if (typeof window === "undefined" || typeof EventSource === "undefined") return;
		const es = new EventSource("/api/iphone/stream");
		this.es = es;
		es.addEventListener("status", (ev) => {
			if (this.es !== es) return;
			try {
				const parsed = JSON.parse(ev.data);
				this.bridgeAvailable = true;
				if (this.pendingDisconnects > 0 && this.latestDisconnectSeq === this.requestSeq && parsed.connected) return;
				this.status = parsed;
				if (!parsed.connected) this.resetLiveState();
				callbacks.onStatus?.(parsed);
			} catch {}
		});
		es.addEventListener("control", (ev) => {
			if (this.es !== es) return;
			try {
				const parsed = JSON.parse(ev.data);
				callbacks.onControl?.(parsed);
			} catch {}
		});
		es.addEventListener("tracking", (ev) => {
			if (this.es !== es || !this.status.connected) return;
			try {
				const pkt = JSON.parse(ev.data);
				this.latestPacket = pkt;
				this.lastPacketMs = performance.now();
				if (!this.status.receiving) this.status = {
					...this.status,
					receiving: true
				};
				if (pkt.hotkey >= 1 && pkt.hotkey <= 8) {
					const now = performance.now();
					if (pkt.hotkey !== this.lastHotkey || now - this.lastHotkeyMs > 450) {
						this.lastHotkey = pkt.hotkey;
						this.lastHotkeyMs = now;
						callbacks.onHotkey?.(pkt.hotkey);
					}
				} else if (pkt.hotkey === -1) this.lastHotkey = -1;
			} catch {}
		});
		es.addEventListener("error", () => {
			if (this.es !== es) return;
			const wasActive = this.status.connected || this.status.receiving || this.status.pps !== 0 || this.status.lastError !== null || this.latestPacket !== null;
			this.resetLiveState();
			if (es.readyState === 2) this.bridgeAvailable = false;
			if (wasActive) {
				this.status = {
					...this.status,
					connected: false,
					receiving: false,
					pps: 0,
					lastError: null
				};
				callbacks.onStatus?.(this.status);
			}
		});
	}
	resetLiveState() {
		this.resetEyeTrackingState();
		this.latestPacket = null;
		this.lastPacketMs = 0;
		this.lastHotkey = -1;
		this.filters.clear();
		this.smoothed = {};
		this.hasPoseSample = false;
		this.lastRawPose = { ...this.calibration };
	}
	unsubscribe() {
		this.streamCallbacks = null;
		if (this.es) {
			this.es.close();
			this.es = null;
		}
		this.resetLiveState();
	}
	async connectPhone(ip, port = 21412) {
		const seq = ++this.requestSeq;
		const res = await fetch("/api/iphone/connect", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				ip: ip.trim(),
				port
			})
		});
		if (!(res.headers.get("content-type") || "").includes("application/json")) throw new Error("BRIDGE_UNAVAILABLE");
		const data = await res.json();
		if (!res.ok || !data.ok || !data.status) throw new Error(data.error || "CONNECT_FAILED");
		if (seq !== this.requestSeq) return this.status;
		this.resetLiveState();
		this.bridgeAvailable = true;
		this.status = data.status;
		if (this.streamCallbacks && (!this.es || this.es.readyState === 2)) this.subscribe(this.streamCallbacks);
		return data.status;
	}
	async disconnectPhone() {
		const seq = ++this.requestSeq;
		const disconnectedStatus = {
			...this.status,
			connected: false,
			receiving: false,
			pps: 0,
			lastError: null
		};
		this.latestDisconnectSeq = seq;
		this.pendingDisconnects++;
		this.resetLiveState();
		this.status = disconnectedStatus;
		try {
			const res = await fetch("/api/iphone/disconnect", { method: "POST" });
			const contentType = res.headers.get("content-type") || "";
			if (res.ok && contentType.includes("application/json")) {
				const data = await res.json();
				if (seq === this.requestSeq && data.ok && data.status) this.status = {
					...data.status,
					connected: false,
					receiving: false,
					pps: 0
				};
			}
		} catch {
			if (seq === this.requestSeq) this.bridgeAvailable = false;
		} finally {
			this.pendingDisconnects--;
		}
		return this.status;
	}
	async pushControl(patch) {
		if (!this.bridgeAvailable) return;
		try {
			await fetch("/api/iphone/control", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(patch)
			});
		} catch {}
	}
	calibrateNeutral() {
		if (!this.hasPoseSample) return;
		this.calibration = { ...this.lastRawPose };
		this.lastOpenVtsL = {
			x: 0,
			y: 0
		};
		this.lastOpenVtsR = {
			x: 0,
			y: 0
		};
	}
	isReceiving() {
		return this.status.connected && this.latestPacket !== null && performance.now() - this.lastPacketMs < 1500;
	}
	getStatus() {
		return this.status;
	}
	step(config) {
		const now = performance.now();
		const fresh = this.status.connected && this.latestPacket !== null && now - this.lastPacketMs < 1500;
		const active = this.status.connected;
		if (!fresh || !this.latestPacket || !this.latestPacket.faceFound) return {
			params: null,
			telemetry: {
				active,
				fps: fresh ? this.status.pps || this.latestPacket?.pps || 60 : 0,
				faceDetected: false,
				confidence: 0,
				headYaw: 0,
				headPitch: 0,
				headRoll: 0,
				jawOpen: 0,
				eyeBlinkL: 0,
				eyeBlinkR: 0,
				error: this.status.lastError ?? void 0
			}
		};
		const dt = Math.min(Math.max((now - this.lastStepMs) / 1e3, .004), .1);
		this.lastStepMs = now;
		const pkt = this.latestPacket;
		const bs = pkt.blendShapes;
		const rawYaw = Number.isFinite(pkt.rotation?.x) ? pkt.rotation.x : this.lastRawPose.yaw;
		const rawPitch = Number.isFinite(pkt.rotation?.y) ? pkt.rotation.y : this.lastRawPose.pitch;
		const rawRoll = Number.isFinite(pkt.rotation?.z) ? pkt.rotation.z : this.lastRawPose.roll;
		const rawPosX = Number.isFinite(pkt.position?.x) ? pkt.position.x : this.lastRawPose.posX;
		const rawPosY = Number.isFinite(pkt.position?.y) ? pkt.position.y : this.lastRawPose.posY;
		const rawPosZ = Number.isFinite(pkt.position?.z) ? pkt.position.z : this.lastRawPose.posZ;
		const rawJaw = Number.isFinite(bs.jawOpen) ? bs.jawOpen : 0;
		if (hasNonZeroEyeVector(pkt.eyeLeft) || hasNonZeroEyeVector(pkt.eyeRight)) this.has3DEyeSignal = true;
		this.hasPoseSample = true;
		const mirrorSign = config.mirror ? -1 : 1;
		const screenRightSign = config.mirror ? 1 : -1;
		const headSens = config.headSensitivity;
		const eyeSens = config.eyeSensitivity;
		const mouthSens = config.mouthSensitivity;
		const eyeGaze = mapIphoneEyeGaze({
			eyeLeft: pkt.eyeLeft,
			eyeRight: pkt.eyeRight,
			use3DEye: this.has3DEyeSignal,
			blendShapes: bs,
			calibration: this.calibration,
			eyeSensitivity: eyeSens,
			mirror: config.mirror,
			lastOpenVtsL: this.lastOpenVtsL,
			lastOpenVtsR: this.lastOpenVtsR
		});
		if (eyeGaze.freezeL === 0) this.lastOpenVtsL = eyeGaze.vtsLiveL;
		else if (eyeGaze.freezeL >= 1 && eyeGaze.freezeR === 0) this.lastOpenVtsL = eyeGaze.vtsLiveR;
		if (eyeGaze.freezeR === 0) this.lastOpenVtsR = eyeGaze.vtsLiveR;
		else if (eyeGaze.freezeR >= 1 && eyeGaze.freezeL === 0) this.lastOpenVtsR = eyeGaze.vtsLiveL;
		const rawBsGaze = computeBlendshapeEyeGaze(bs);
		const prevPose = this.lastRawPose;
		this.lastRawPose = {
			yaw: rawYaw,
			pitch: rawPitch,
			roll: rawRoll,
			posX: rawPosX,
			posY: rawPosY,
			posZ: rawPosZ,
			jawOpen: rawJaw,
			eyeLeftPitch: eyeGaze.freezeL === 0 ? finiteOrZero(pkt.eyeLeft?.x) : prevPose.eyeLeftPitch,
			eyeLeftYaw: eyeGaze.freezeL === 0 ? finiteOrZero(pkt.eyeLeft?.y) : prevPose.eyeLeftYaw,
			eyeRightPitch: eyeGaze.freezeR === 0 ? finiteOrZero(pkt.eyeRight?.x) : prevPose.eyeRightPitch,
			eyeRightYaw: eyeGaze.freezeR === 0 ? finiteOrZero(pkt.eyeRight?.y) : prevPose.eyeRightYaw,
			bsGazeLX: eyeGaze.freezeL === 0 ? rawBsGaze.lx : prevPose.bsGazeLX,
			bsGazeLY: eyeGaze.freezeL === 0 ? rawBsGaze.ly : prevPose.bsGazeLY,
			bsGazeRX: eyeGaze.freezeR === 0 ? rawBsGaze.rx : prevPose.bsGazeRX,
			bsGazeRY: eyeGaze.freezeR === 0 ? rawBsGaze.ry : prevPose.bsGazeRY
		};
		const { yawDeg, pitchDeg, rollDeg } = mapIphoneHeadAngles({
			yaw: rawYaw,
			pitch: rawPitch,
			roll: rawRoll
		}, this.calibration, headSens, config.mirror);
		const { posX: bodyPosX, posY: bodyPosY, posZ: bodyPosZ } = mapIphoneBodyPosition({
			x: rawPosX,
			y: rawPosY,
			z: rawPosZ
		}, this.calibration, headSens, config.mirror);
		const posLeanX = clamp((rawPosX - this.calibration.posX) * .9 * mirrorSign, -8, 8);
		const vtsBlinkL = bs.eyeBlinkLeft ?? 0;
		const vtsBlinkR = bs.eyeBlinkRight ?? 0;
		const wideL = bs.eyeWideLeft ?? 0;
		const wideR = bs.eyeWideRight ?? 0;
		const rawEyeOpenL = clamp(1 - vtsBlinkL * 1.28 * eyeSens + wideL * .24, 0, 1.15);
		const rawEyeOpenR = clamp(1 - vtsBlinkR * 1.28 * eyeSens + wideR * .24, 0, 1.15);
		const mappedEyeLOpen = config.mirror ? rawEyeOpenL : rawEyeOpenR;
		const mappedEyeROpen = config.mirror ? rawEyeOpenR : rawEyeOpenL;
		const browUpInner = bs.browInnerUp ?? 0;
		const browUpL = bs.browOuterUpLeft ?? 0;
		const browUpR = bs.browOuterUpRight ?? 0;
		const browDownL = bs.browDownLeft ?? 0;
		const browDownR = bs.browDownRight ?? 0;
		const rawBrowLY = clamp((browUpL * .65 + browUpInner * .45 - browDownL * 1.05) * 1.15, -1, 1);
		const rawBrowRY = clamp((browUpR * .65 + browUpInner * .45 - browDownR * 1.05) * 1.15, -1, 1);
		const rawBrowLAngle = clamp((browUpInner - browDownL) * .8, -1, 1);
		const rawBrowRAngle = clamp((browUpInner - browDownR) * .8, -1, 1);
		const rawBrowLForm = clamp((browUpL + browUpInner * .45 - browDownL) * .75, -1, 1);
		const rawBrowRForm = clamp((browUpR + browUpInner * .45 - browDownR) * .75, -1, 1);
		const mouthCheek = computeArkitMouthCheekParams({
			profile: "iphone",
			blendShapes: bs,
			calibratedJawOpen: this.calibration.jawOpen,
			mouthSensitivity: mouthSens,
			mirror: config.mirror
		});
		const tongueOut = tongueFromTracking(bs.tongueOut ?? 0, mouthSens);
		const mouthOpenY = mouthOpenWithTongue(mouthCheek.mouthOpenY, tongueOut);
		const fineMouth = fineMouthFromTracking(bs, "iphone", mouthSens, screenRightSign);
		const target = {
			ParamAngleX: yawDeg,
			ParamAngleY: pitchDeg,
			ParamAngleZ: rollDeg,
			ParamBodyAngleX: clamp(yawDeg * .38 + posLeanX * .5, -15, 15),
			ParamBodyAngleY: clamp(pitchDeg * .24, -10, 10),
			ParamBodyAngleZ: clamp(rollDeg * .44 + posLeanX * .35, -12, 12),
			ParamBodyPosX: bodyPosX,
			ParamBodyPosY: bodyPosY,
			ParamBodyPosZ: bodyPosZ,
			ParamEyeLOpen: mappedEyeLOpen,
			ParamEyeROpen: mappedEyeROpen,
			ParamEyeLSmile: mouthCheek.eyeLSmile,
			ParamEyeRSmile: mouthCheek.eyeRSmile,
			ParamEyeBallX: eyeGaze.gazeX,
			ParamEyeBallY: eyeGaze.gazeY,
			ParamEyeBallDiffX: eyeGaze.diffX,
			ParamEyeBallDiffY: eyeGaze.diffY,
			ParamBrowLY: config.mirror ? rawBrowLY : rawBrowRY,
			ParamBrowRY: config.mirror ? rawBrowRY : rawBrowLY,
			ParamBrowLAngle: config.mirror ? rawBrowLAngle : rawBrowRAngle,
			ParamBrowRAngle: config.mirror ? rawBrowRAngle : rawBrowLAngle,
			ParamBrowLForm: config.mirror ? rawBrowLForm : rawBrowRForm,
			ParamBrowRForm: config.mirror ? rawBrowRForm : rawBrowLForm,
			ParamMouthOpenY: mouthOpenY,
			ParamMouthForm: mouthCheek.mouthForm,
			ParamMouthFunnel: mouthCheek.mouthFunnel,
			ParamMouthPucker: mouthCheek.mouthPucker,
			ParamMouthX: clamp(mouthCheek.mouthX + fineMouth.mouthSkewX, -1, 1),
			ParamCheekPuff: mouthCheek.cheekPuff,
			ParamCheek: mouthCheek.cheek,
			ParamMouthTongueOut: tongueOut,
			ParamMouthPress: fineMouth.mouthPress,
			ParamMouthShrug: fineMouth.mouthShrug,
			ParamMouthUpperUp: fineMouth.mouthUpperUp,
			ParamMouthLowerDown: fineMouth.mouthLowerDown,
			ParamNoseSneer: fineMouth.noseSneer
		};
		const baseMinCutoff = .85 + (1 - config.smoothing) * 4.2;
		const baseBeta = .03 + (1 - config.smoothing) * .16;
		for (const key of Object.keys(target)) {
			const val = target[key];
			let f = this.filters.get(key);
			const isSnappy = !(key === "ParamEyeBallDiffX" || key === "ParamEyeBallDiffY") && (key.includes("Eye") || key.includes("Mouth"));
			const isPos = key.startsWith("ParamBodyPos");
			const minC = isSnappy ? baseMinCutoff * 1.75 : isPos ? baseMinCutoff * .78 : baseMinCutoff;
			const beta = isSnappy ? baseBeta * 1.9 : isPos ? baseBeta * .72 : baseBeta;
			if (!f) {
				f = new OneEuroFilter(minC, beta);
				this.filters.set(key, f);
			} else f.setParams(minC, beta);
			this.smoothed[key] = f.filter(val, dt);
		}
		return {
			params: this.smoothed,
			telemetry: {
				active: true,
				fps: this.status.pps || pkt.pps || 60,
				faceDetected: true,
				confidence: .99,
				headYaw: yawDeg,
				headPitch: pitchDeg,
				headRoll: rollDeg,
				jawOpen: mouthOpenY,
				eyeBlinkL: vtsBlinkR,
				eyeBlinkR: vtsBlinkL
			}
		};
	}
};
// src/engine/trackingSourceState.ts
/**
* Resolves which tracking source should actually drive the Studio UI and render loop.
* Mobile chrome (< 1024px) only exposes local front-camera controls, so non-OBS mobile
* sessions always fall back to `'webcam'` even if `'iphone'` was saved from desktop or URL.
* OBS Browser Sources (`?obs=1`) preserve their configured source regardless of viewport width.
*/
function resolveEffectiveTrackingSource(input) {
	if (input.isObsMode) return input.trackingSource;
	if (input.isMobile) return "webcam";
	return input.trackingSource;
}
function resolveInitialTrackingSource(input) {
	if (input.querySource) return resolveEffectiveTrackingSource({
		trackingSource: input.querySource,
		isMobile: input.isMobile,
		isObsMode: input.obsMode
	});
	if (input.obsMode) return "iphone";
	if (input.isMobile) return "webcam";
	if (input.savedSource === "webcam" || input.savedSource === "iphone") return input.savedSource;
	return "webcam";
}
/**
* Determines cleanup actions when switching between `'webcam'` and `'iphone'` sources
* so stale telemetry from the previous source never freezes the newly selected tab.
*/
function planTrackingSourceSwitch(input) {
	if (input.nextSource === "iphone") return {
		stopWebcam: input.webcamRunning || input.webcamStarting,
		resetTelemetry: !input.petOpen && !input.iphoneConnected
	};
	return {
		stopWebcam: false,
		resetTelemetry: !input.petOpen && !input.webcamRunning
	};
}
/**
* Leaving `'webcam'` mode while non-webcam tracking (e.g. iPhone VTS) was active
* must clear stale telemetry instead of leaving badges/readouts stuck in Cursor/Demo/Manual/Gyro.
*/
function shouldResetTelemetryOnModeChange(input) {
	if (input.petOpen || input.nextMode === "webcam") return false;
	return input.webcamRunning || input.webcamStarting || input.telemetryActive;
}
/**
* Authoritative active state for Webcam Start/Stop controls and local camera preview.
* Decoupled from iPhone VTS `telemetry.active` so an active iPhone connection can never
* render the Webcam button as "Stop Tracking".
*/
function resolveWebcamUiActive(input) {
	if (input.petOpen) return input.petWebcamActive;
	return input.webcamRunning || input.mockTrackingActive;
}
/**
* Evaluates whether an incoming iPhone bridge status update should auto-switch
* Studio into `'webcam'` mode. Tracks the rising edge scoped to when `'iphone'`
* is the active effective source so switching from Webcam to an already-streaming
* iPhone tab activates once, while explicit mode changes away from `'webcam'` on
* iPhone are never overridden by subsequent status heartbeats.
*/
function evaluateIphoneStatusAutoMode(input) {
	const nextIphoneReceiving = input.effectiveSource === "iphone" && input.receiving;
	return {
		nextIphoneReceiving,
		shouldEnterWebcamMode: !input.isObsMode && !input.petOpen && !input.wasIphoneReceiving && nextIphoneReceiving && input.trackingMode !== "webcam"
	};
}
/**
* Determines whether the currently selected desktop TrackingDock source tab
* owns live telemetry, preventing cross-source badge/readout leaks (e.g. iPhone
* telemetry on Webcam tab, or Desktop Pet webcam telemetry on a disconnected iPhone tab).
*/
function isDockSourceTelemetryActive(input) {
	if (input.trackingSource === "webcam") return input.cameraActive;
	return input.telemetryActive && (input.iphoneConnected || input.iphoneReceiving);
}
const PRIVACY_OFF_WARN_DISMISSED_KEY = "live2d-studio-privacy-off-warn-dismissed";
function resolveDefaultStorage() {
	try {
		return typeof window !== "undefined" ? window.localStorage : null;
	} catch {
		return null;
	}
}
function readPrivacyWarnDismissed(storage) {
	try {
		return (storage === void 0 ? resolveDefaultStorage() : storage)?.getItem(PRIVACY_OFF_WARN_DISMISSED_KEY) === "1";
	} catch {
		return false;
	}
}
function writePrivacyWarnDismissed(storage) {
	try {
		(storage === void 0 ? resolveDefaultStorage() : storage)?.setItem(PRIVACY_OFF_WARN_DISMISSED_KEY, "1");
	} catch {}
}
/**
* Determines whether disabling Privacy Mode should show a confirmation prompt
* warning that raw camera video will be displayed directly.
*/
function shouldPromptBeforeDisablingPrivacy(input) {
	return input.currentPrivacyMode && input.requestedPrivacyMode === false && !input.warnDismissed;
}
/**
* Restores `privacyMode` to `true` when face tracking stops or transitions away,
* returning the same object reference if already in privacy mode.
*/
function restorePrivacyModeConfig(current) {
	if (current.privacyMode) return current;
	return {
		...current,
		privacyMode: true
	};
}
/**
* Switching into any non-webcam tracking mode (`cursor` / `demo` / `manual` / `gyro`)
* should restore `privacyMode: true` even if the camera was not yet started,
* while entering `'webcam'` preserves an explicit pre-start toggle.
*/
function shouldRestorePrivacyOnModeChange(nextMode) {
	return nextMode !== "webcam";
}
export { DEFAULT_FACE_TRACKING_CONFIG, DEFAULT_MEDIAPIPE_MODEL_PATH, DEFAULT_MEDIAPIPE_WASM_PATH, DeviceGyroTracker, IPhoneVtsTracker, PRIVACY_OFF_WARN_DISMISSED_KEY, WEBCAM_FPS_LIMIT_OPTIONS, WebcamFaceTracker, computeArkitMouthCheekParams, computeEyeAndGazeParams, computeGravityTiltFromAccel, computeMonotonicVideoTimestampMs, createDefaultTrackingConfig, createWebcamFramePacer, evaluateIphoneStatusAutoMode, fineMouthFromTracking, hasNonZeroEyeVector, isDockSourceTelemetryActive, isVideoFrameReady, mapGyroTiltToLive2DParams, mapIphoneBodyPosition, mapIphoneEyeGaze, mapIphoneHeadAngles, mapWebcamBodyPosition, mapWebcamHeadAngles, matrixToEulerDeg, matrixToTranslation, mergeTrackingConfig, mouthOpenWithTongue, normalizeWebcamFpsLimit, planTrackingSourceSwitch, projectAccelToScreen, projectTiltToScreen, readPrivacyWarnDismissed, resolveEffectiveTrackingSource, resolveInitialTrackingSource, resolveWebcamUiActive, restorePrivacyModeConfig, shouldPaceWebcamFrame, shouldPromptBeforeDisablingPrivacy, shouldResetTelemetryOnModeChange, shouldRestorePrivacyOnModeChange, tongueFromTracking, wrapAngleDelta, wrapAngleDeltaDeg, writePrivacyWarnDismissed };

//# sourceMappingURL=tracking.js.map