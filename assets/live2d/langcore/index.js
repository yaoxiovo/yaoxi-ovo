import { a as VOWEL_PRESETS, c as haveParamsChanged, i as PART_GROUPS, n as EXPRESSION_PRESETS, o as createDefaultParams, r as PARAM_DEFINITIONS } from "./live2d-BoVQ_ph1.js";
import { a as FringeFrame, c as isDrawn, d as evalBezierPath1D, f as evalCubicWarpDeltaInto, i as mouthCavityDrawn, l as MultiPendulumChain, n as TONGUE_STARTS, o as drivesFringeEffects, r as TongueFrame, s as fringeShadowAlpha, t as TONGUE_OPENS_MOUTH } from "./tongue-C2pQI_N3.js";
// src/engine/partMesh.ts
/** FNV-1a over the vertex and triangle numbers (as written, 0.1 px precision). */
function meshHash(vertices, triangles) {
	let h = 2166136261;
	const feed = (s) => {
		for (let i = 0; i < s.length; i++) {
			h ^= s.charCodeAt(i);
			h = Math.imul(h, 16777619) >>> 0;
		}
	};
	feed(vertices.map((v) => v.toFixed(1)).join(","));
	feed("|");
	feed(triangles.join(","));
	return h.toString(16).padStart(8, "0");
}
/**
* Parts whose effects need the engine's dense rectangular grid keep it even when a mesh is set:
* the turning face (rows reshaped for the jaw), a constant-width mouth line (a vertex per px),
* the soft chest band, the neck rows under a collar, and gripped parts. Returns the reason, or
* null when a custom mesh can be used.
*/
function gridOnlyReason(opts) {
	if (opts.faceTurnFace) return "the turning face reshapes its grid rows for the jaw";
	if (opts.mouthLine) return "the constant-width mouth line needs a vertex every pixel";
	if (opts.softBust) return "the soft chest band densifies its grid";
	if (opts.collarNeck) return "the neck bends on grid rows every 3 px under the collar";
	if (opts.grip) return "grips sample the rectangular grid";
	if (opts.partGrid) return "its head9Axis.parts grid has one offset per grid vertex";
	return null;
}
// src/engine/armFrame.ts
/** A fitted sleeve is painted at the bottom of the breath. Keep its resting
* pose at time zero and avoid adding an inward bias to the hand or its cuff.
* Different frequencies, rather than a time offset, separate the two folds. */
function sleeveFlutter(time, phase) {
	return Math.sin(time * (1.32 + .18 * phase)) * .056 + Math.sin(time * (.83 - .09 * phase)) * .037;
}
function sleeveBreath(breath) {
	return .021 * breath;
}
const DEFAULT_ARM_SWING = {
	in: .25,
	out: .25,
	keepInFrame: false
};
/**
* Largest outward rotation (radians, up to maxAngle) around the shoulder that keeps every art
* point inside the canvas. side 'L' swings outward toward +x (the canvas' right edge), 'R' toward
* x = 0. Points: [x0, y0, x1, y1, ...] in canvas px at rest.
*/
function outwardSwingLimit(points, pivot, side, canvasWidth, maxAngle) {
	if (points.length < 2) return maxAngle;
	const sign = side === "L" ? 1 : -1;
	const reach = (a) => {
		const c = Math.cos(a), s = Math.sin(a);
		let m = -Infinity;
		for (let i = 0; i < points.length; i += 2) {
			const dx = points[i] - pivot[0], dy = points[i + 1] - pivot[1];
			const x = pivot[0] + dx * c + sign * dy * s;
			m = Math.max(m, sign * x);
		}
		return m;
	};
	const bound = Math.max(sign * (side === "L" ? canvasWidth : 0), reach(0));
	if (reach(maxAngle) <= bound) return maxAngle;
	let lo = 0, hi = maxAngle;
	for (let k = 0; k < 40; k++) {
		const mid = (lo + hi) / 2;
		if (reach(mid) <= bound) lo = mid;
		else hi = mid;
	}
	return lo;
}
/** Outward angle a (>= 0) eased so it approaches limit and never passes it. */
function easeOutward(a, limit) {
	if (!(a > 0) || limit === Infinity) return a;
	if (!(limit > 1e-6)) return 0;
	return limit * Math.tanh(a / limit);
}
/** A part's drape weight at (u, v) in its box, bilinear over the drape grid; 0 outside. */
function sampleDrape(d, u, v) {
	if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0;
	const gx = u * d.cols, gy = v * d.rows;
	const c0 = Math.min(d.cols - 1, Math.floor(gx)), r0 = Math.min(d.rows - 1, Math.floor(gy));
	const fx = gx - c0, fy = gy - r0, stride = d.cols + 1, w = d.weights;
	const top = w[r0 * stride + c0] * (1 - fx) + w[r0 * stride + c0 + 1] * fx;
	const bot = w[(r0 + 1) * stride + c0] * (1 - fx) + w[(r0 + 1) * stride + c0 + 1] * fx;
	return top * (1 - fy) + bot * fy;
}
/** Preserve the measured small swings. When several springs push in the same
* direction, decelerate before the loose edge can fold into the planted arm. */
function drapeDrive(input) {
	const d = Math.abs(input) - .42;
	return d <= 0 ? input : Math.sign(input) * (.42 + d / (1 + 1.35 * d));
}
/** Sample a painted drape with a non-negative cubic B-spline. Cache the result at
* rest: the weights belong to the cloth and do not slide across it as it bends. */
function bindDrape(d, uvs) {
	const out = new Float32Array(uvs.length / 2);
	const stride = d.cols + 1;
	let weights = d.weights;
	for (const step of [
		1,
		stride,
		1,
		stride
	]) {
		const prev = weights;
		weights = prev.map((v, i) => {
			const k = step === 1 ? i % stride : Math.floor(i / stride);
			const n = step === 1 ? d.cols : d.rows;
			return .5 * v + .25 * ((k === 0 ? v : prev[i - step]) + (k === n ? v : prev[i + step]));
		});
	}
	const basis = (t) => {
		const a = 1 - t;
		return [
			a * a * a / 6,
			(4 - 6 * t * t + 3 * t * t * t) / 6,
			(4 - 6 * a * a + 3 * a * a * a) / 6,
			t * t * t / 6
		];
	};
	for (let i = 0; i < out.length; i++) {
		const x = uvs[2 * i] * d.cols, y = uvs[2 * i + 1] * d.rows;
		if (x < 0 || y < 0 || x > d.cols || y > d.rows) continue;
		const c = Math.floor(x), r = Math.floor(y);
		const fx = basis(x - c), fy = basis(y - r);
		let f = 0;
		for (let b = 0; b < 4; b++) {
			const row = Math.max(0, Math.min(d.rows, r + b - 1)) * stride;
			for (let a = 0; a < 4; a++) {
				const col = Math.max(0, Math.min(d.cols, c + a - 1));
				f += weights[row + col] * fx[a] * fy[b];
			}
		}
		out[i] = Math.min(1, Math.max(0, f));
	}
	return out;
}
// src/engine/rigRoles.ts
const info = (family, carrier) => ({
	family,
	carrier
});
const ROLE_INFO = {
	face_base: info("face", "head"),
	face_extra: info("face", "head"),
	blush: info("face", "head"),
	nose: info("face", "head"),
	ear: info("face", "head"),
	brow: info("face", "head"),
	eye_sclera: info("eye", "head"),
	eye_iris: info("eye", "head"),
	eye_pupil: info("eye", "head"),
	eye_highlight_main: info("eye", "head"),
	eye_highlight_sub: info("eye", "head"),
	eye_starry: info("eye", "head"),
	eye_lashes_upper: info("eye", "head"),
	eye_lashes_lower: info("eye", "head"),
	eye_crease: info("eye", "head"),
	eye_closed: info("eye", "head"),
	eye_generic: info("eye", "head"),
	mouth_closed: info("mouth", "head"),
	mouth_pout: info("mouth", "head"),
	mouth_cavity: info("mouth", "head"),
	mouth_teeth: info("mouth", "head"),
	mouth_tongue: info("mouth", "head"),
	mouth_tongue_out: info("mouth", "head"),
	mouth_generic: info("mouth", "head"),
	hair_bangs: info("hair", "head"),
	hair_side: info("hair", "head"),
	hair_back_strand: info("hair", "head"),
	back_hair_warp: info("hair", "head"),
	twintail: info("hair", "head"),
	ahoge: info("hair", "head"),
	cat_ear: info("headwear", "head"),
	head_fin: info("headwear", "head"),
	maid_headdress: info("headwear", "head"),
	butterfly: info("headwear", "head"),
	glasses: info("headwear", "head"),
	body_inner: info("torso", "body"),
	body_generic: info("torso", "body"),
	jacket_torso: info("torso", "body"),
	chest_accessory: info("torso", "body"),
	neck_shadow: info("torso", "jawShadow"),
	arm_limb: info("limb", "body"),
	lower_body: info("limb", "body"),
	whale_tail: info("limb", "body"),
	skirt_pleated: info("cloth", "body"),
	cloth_sway: info("cloth", "body"),
	strap: info("cloth", "body"),
	hip_pouch: info("cloth", "body"),
	waist_ribbon: info("cloth", "body"),
	ribbon: info("cloth", "body"),
	prop_head: info("prop", "head"),
	prop_hand: info("prop", "body"),
	prop_float: info("prop", "body"),
	fallback_head: info("prop", "head"),
	fallback_body: info("prop", "body")
};
const ROLE_NAMES = Object.keys(ROLE_INFO);
/** The role names as constants: `Role.EYE_PUPIL === 'eye_pupil'`. */
const Role = Object.fromEntries(ROLE_NAMES.map((name) => [name.toUpperCase(), name]));
function isRigRole(value) {
	return typeof value === "string" && Object.hasOwn(ROLE_INFO, value);
}
/** The part turns and tilts with the head. */
function movesWithHead(role) {
	return ROLE_INFO[role].carrier === "head";
}
/**
* A head deformer may carry the part: everything that moves with the head, and the jaw's
* shadow on the neck. Collar, chest, torso and arm parts follow the body.
*/
function headDeformerMayCarry(role) {
	return ROLE_INFO[role].carrier !== "body";
}
/** +1 for the character's own left, -1 for her right, 0 for the centre or no side. */
function sideSign(side) {
	return side === "L" ? 1 : side === "R" ? -1 : 0;
}
/** Layers of one eye, by what follows "eye_L_" / "eye_R_". */
const EYE_LAYER_NAMES = [
	["closed", "eye_closed"],
	["sclera", "eye_sclera"],
	[
		"pupil",
		"eye_pupil",
		true
	],
	[
		"iris_pupil",
		"eye_pupil",
		true
	],
	["iris", "eye_iris"],
	["highlight_main", "eye_highlight_main"],
	["highlight_sub", "eye_highlight_sub"],
	["starry", "eye_starry"],
	["lashes_upper", "eye_lashes_upper"],
	["lashes_lower", "eye_lashes_lower"],
	["crease", "eye_crease"]
];
const MOUTH_LAYER_NAMES = [
	["closed", "mouth_closed"],
	["corner_shadow", "mouth_closed"],
	["pout", "mouth_pout"],
	["cavity", "mouth_cavity"],
	["lip_open", "mouth_cavity"],
	["teeth", "mouth_teeth"],
	["tongue_out", "mouth_tongue_out"],
	["tongue", "mouth_tongue"]
];
const NAME_RULES = [
	[
		"brow",
		1,
		"brow_L"
	],
	[
		"brow",
		-1,
		"brow_R"
	],
	[
		"nose",
		0,
		"nose"
	],
	[
		"ear",
		1,
		"ear_L"
	],
	[
		"ear",
		-1,
		"ear_R"
	],
	[
		"face_base",
		0,
		"=face_base"
	],
	[
		"face_extra",
		"token",
		"face_"
	],
	[
		"blush",
		"token",
		"blush"
	],
	[
		"cat_ear",
		1,
		"cat_ear_L"
	],
	[
		"cat_ear",
		-1,
		"cat_ear_R"
	],
	[
		"head_fin",
		"token",
		"head_fin_L",
		"head_fin_R",
		"fin_L",
		"fin_R"
	],
	[
		"glasses",
		0,
		"=glasses",
		"glasses_"
	],
	[
		"maid_headdress",
		"token",
		"maid_headdress",
		"headdress_",
		"bow_head_"
	],
	[
		"butterfly",
		1,
		"butterfly_L"
	],
	[
		"butterfly",
		-1,
		"butterfly_R"
	],
	[
		"back_hair_warp",
		0,
		"=back_hair"
	],
	[
		"hair_back_strand",
		"token",
		"hair_back_",
		"back_hair_"
	],
	[
		"twintail",
		1,
		"twintail_L"
	],
	[
		"twintail",
		-1,
		"twintail_R"
	],
	[
		"hair_side",
		1,
		"hair_side_L"
	],
	[
		"hair_side",
		-1,
		"hair_side_R"
	],
	[
		"hair_bangs",
		"token",
		"hair_bangs"
	],
	[
		"ahoge",
		"token",
		"ahoge"
	],
	[
		"whale_tail",
		"token",
		"whale_tail"
	],
	[
		"body_inner",
		0,
		"=body_inner"
	],
	[
		"neck_shadow",
		0,
		"neck_shadow"
	],
	[
		"body_generic",
		"token",
		"body_"
	],
	[
		"jacket_torso",
		"token",
		"jacket_torso"
	],
	[
		"skirt_pleated",
		0,
		"=skirt_pleated"
	],
	[
		"cloth_sway",
		"token",
		"skirt_",
		"apron_",
		"lace_"
	],
	[
		"strap",
		"token",
		"strap_"
	],
	[
		"hip_pouch",
		"token",
		"hip_pouch_"
	],
	[
		"waist_ribbon",
		"token",
		"waist_ribbon",
		"bow_waist_"
	],
	[
		"ribbon",
		"token",
		"ribbon_"
	],
	[
		"arm_limb",
		"token",
		"arm_L",
		"arm_R",
		"sleeve_",
		"hand_"
	],
	[
		"lower_body",
		"token",
		"leg_",
		"shoe_"
	],
	[
		"chest_accessory",
		"token",
		"bodice_",
		"collar_",
		"brooch",
		"badge_",
		"shoulder_lace_"
	]
];
/** The side an id names with a separate L or R token: "arm_L", "ribbon_R2", "L_cuff". */
function sideToken(id) {
	for (const [letter, sign] of [["L", 1], ["R", -1]]) {
		let at = id.indexOf(letter);
		while (at >= 0) {
			const before = at === 0 || id[at - 1] === "_";
			const next = id[at + 1];
			if (before && (next === void 0 || next === "_" || next >= "0" && next <= "9")) return sign;
			at = id.indexOf(letter, at + 1);
		}
	}
	return 0;
}
function named(id, names) {
	for (const name of names) if (name[0] === "=" ? id === name.slice(1) : id.startsWith(name)) return true;
	return false;
}
/**
* What a part's id says it is, by the naming convention above. `group` (the rig's own grouping:
* head, face, hair, body ...) decides only where an unrecognised part goes: with the head, or
* with the body.
*/
function roleFromName(id, group) {
	const token = sideToken(id);
	if (id.startsWith("prop_")) {
		if (/(?:^|[_-])(hat|helmet)(?:$|[_-])/.test(id)) return {
			role: "prop_head",
			side: 0
		};
		return {
			role: id.includes("rice") || id.includes("basin") || id.includes("hand") ? "prop_hand" : "prop_float",
			side: token
		};
	}
	if (id.startsWith("eye_L_") || id.startsWith("eye_R_")) {
		const side = id[4] === "L" ? 1 : -1;
		const layer = id.slice(6);
		for (const [stem, role, wholeWord] of EYE_LAYER_NAMES) if (wholeWord ? layer === stem || layer.startsWith(`${stem}_`) : layer.startsWith(stem)) return {
			role,
			side
		};
		return {
			role: "eye_generic",
			side
		};
	}
	if (id.startsWith("mouth_")) {
		const layer = id.slice(6);
		for (const [stem, role] of MOUTH_LAYER_NAMES) if (layer.startsWith(stem)) return {
			role,
			side: 0
		};
		return {
			role: "mouth_generic",
			side: 0
		};
	}
	for (const [role, side, ...names] of NAME_RULES) {
		if (!named(id, names)) continue;
		if (side !== "token") return {
			role,
			side
		};
		if (role === "head_fin") return {
			role,
			side: id.includes("_L") ? 1 : -1
		};
		if (role === "strap" && token === 0) return {
			role,
			side: id.includes("_L") ? 1 : -1
		};
		if (role === "arm_limb" && token === 0) return {
			role,
			side: id.includes("right") && !id.includes("left") ? -1 : 1
		};
		return {
			role,
			side: token
		};
	}
	return {
		role: group === "head" || group === "face" || group === "hair" ? "fallback_head" : "fallback_body",
		side: token
	};
}
/** A tongue drawn as part of the mouth cavity ("mouth_cavity_tongue"), in a rig that declares no roles. */
function isCavityTongueName(id) {
	return id.startsWith("mouth_cavity_tongue");
}
/**
* A part's role and side: what it declares (`roleAs`, then `role` and `side`), and failing that
* what its id says. `named` is false when the declaration settled the role.
*/
function resolveRole(part) {
	if (part.roleAs !== void 0 && isRigRole(part.roleAs)) return {
		role: part.roleAs,
		side: 0,
		borrowed: true,
		named: false
	};
	const byName = roleFromName(part.id, part.group);
	const side = part.side !== void 0 ? sideSign(part.side) : byName.side;
	if (isRigRole(part.role)) return {
		role: part.role,
		side,
		borrowed: false,
		named: false
	};
	return {
		role: byName.role,
		side,
		borrowed: false,
		named: true
	};
}
const MOUTH_ROLES = new Set(ROLE_NAMES.filter((r) => ROLE_INFO[r].family === "mouth"));
const EYE_ROLES = new Set(ROLE_NAMES.filter((r) => ROLE_INFO[r].family === "eye"));
/** The layers that slide with the gaze: iris, pupil, both highlights and the star overlay. */
const GAZE_ROLES = /* @__PURE__ */ new Set([
	"eye_iris",
	"eye_pupil",
	"eye_highlight_main",
	"eye_highlight_sub",
	"eye_starry"
]);
const isMouthRole = (role) => MOUTH_ROLES.has(role);
const isEyeRole = (role) => EYE_ROLES.has(role);
const followsGaze = (role) => GAZE_ROLES.has(role);
/**
* Layers a parameter shows and hides (the closed eye, the star overlay, the tongue-out layer)
* are often authored at opacity 0 so that a plain image viewer shows the face at rest. Read as
* written they would never appear, so an opacity of 0 on one of them means "fully shown when
* its parameter says so". Anything else is the opacity as written, 0 to 1 (1 when missing).
*/
function authoredOpacity(role, raw) {
	const opacity = typeof raw === "number" && Number.isFinite(raw) ? raw <= 0 ? 0 : raw >= 1 ? 1 : raw : 1;
	return (role === "eye_closed" || role === "eye_starry" || role === "mouth_tongue_out") && opacity <= .001 ? 1 : opacity;
}
// src/engine/angleFade.ts
const unit$2 = (v) => v > 0 ? v < 1 ? v : 1 : 0;
/** 0 up to `from`, 1 from `to` on, eased in between. */
function easedStep(from, to, angle) {
	const t = unit$2((angle - from) / (to - from));
	return t * t * (3 - 2 * t);
}
function alongAxis(axis, angle) {
	let shown = 1;
	if (axis.fadeInStart !== void 0 && axis.fadeInEnd !== void 0) shown *= easedStep(axis.fadeInStart, axis.fadeInEnd, angle);
	if (axis.fadeOutStart !== void 0 && axis.fadeOutEnd !== void 0) shown *= 1 - easedStep(axis.fadeOutStart, axis.fadeOutEnd, angle);
	return unit$2(axis.minOpacity + (axis.maxOpacity - axis.minOpacity) * shown);
}
/**
* What to multiply the part's opacity by at these head angles (degrees), 0 to 1. An angle that
* is not a number counts as 0, the head facing forward.
*/
function angleFade(fade, angleX, angleY) {
	let alpha = 1;
	if (fade.x) alpha *= alongAxis(fade.x, Number.isFinite(angleX) ? angleX : 0);
	if (fade.y) alpha *= alongAxis(fade.y, Number.isFinite(angleY) ? angleY : 0);
	return unit$2(alpha);
}
const AXIS_FIELDS = [
	"minOpacity",
	"maxOpacity",
	"fadeInStart",
	"fadeInEnd",
	"fadeOutStart",
	"fadeOutEnd"
];
function readAxis(raw, where) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where}: expected an object such as { "maxOpacity": 1, "fadeInStart": 10, "fadeInEnd": 25 }`);
	const given = raw;
	const read = {};
	for (const [name, value] of Object.entries(given)) {
		if (!AXIS_FIELDS.includes(name)) throw new Error(`${where}.${name}: not a field of an angle fade (the fields are ${AXIS_FIELDS.join(", ")})`);
		if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${where}.${name}: expected a number, got ${JSON.stringify(value)}`);
		read[name] = value;
	}
	const min = read.minOpacity ?? 0;
	const max = read.maxOpacity ?? 1;
	if (min < 0 || max > 1 || min > max) throw new Error(`${where}: minOpacity (${min}) and maxOpacity (${max}) must lie in 0..1 with minOpacity no larger`);
	for (const [start, end] of [["fadeInStart", "fadeInEnd"], ["fadeOutStart", "fadeOutEnd"]]) {
		const from = read[start];
		const to = read[end];
		if (from === void 0 !== (to === void 0)) throw new Error(`${where}: ${start} and ${end} come as a pair; only ${from === void 0 ? end : start} is given`);
		if (from !== void 0 && to !== void 0 && from >= to) throw new Error(`${where}: ${start} (${from}) must be smaller than ${end} (${to})`);
	}
	if (read.fadeInStart === void 0 && read.fadeOutStart === void 0) throw new Error(`${where}: give a fade-in (fadeInStart, fadeInEnd), a fade-out (fadeOutStart, fadeOutEnd) or both`);
	if (read.fadeInEnd !== void 0 && read.fadeOutStart !== void 0 && read.fadeInEnd > read.fadeOutStart) throw new Error(`${where}: the fade-in ends at ${read.fadeInEnd}, after the fade-out starts at ${read.fadeOutStart}`);
	return {
		...read,
		minOpacity: min,
		maxOpacity: max
	};
}
/** Reads a part's `angleOpacity` from rig.json, or throws saying which field is wrong and why. */
function readAngleFade(raw, where) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where}: expected an object with "x", "y" or both`);
	const given = raw;
	for (const name of Object.keys(given)) if (name !== "x" && name !== "y") throw new Error(`${where}.${name}: an angle fade has only "x" (the turn) and "y" (the nod)`);
	if (given.x === void 0 && given.y === void 0) throw new Error(`${where}: give "x" (the turn), "y" (the nod) or both`);
	return {
		...given.x !== void 0 ? { x: readAxis(given.x, `${where}.x`) } : {},
		...given.y !== void 0 ? { y: readAxis(given.y, `${where}.y`) } : {}
	};
}
// src/engine/strandBend.ts
/** Pieces the path is cut into; the bend is constant over one. */
const STEPS = 40;
/** Share of the tip's bend reached at s (0 root, 1 tip) by the first and second pendulum. */
function strandBendAt(s, b1, b2) {
	const t = s < 0 ? 0 : s > 1 ? 1 : s;
	return .5 * b1 * t * t * (3 - 2 * t) + .5 * b2 * t * t;
}
function resample(path) {
	const fine = [];
	const at = (i) => path[Math.max(0, Math.min(path.length - 1, i))];
	for (let i = 0; i < path.length - 1; i++) {
		const [a, b, c, d] = [
			at(i - 1),
			at(i),
			at(i + 1),
			at(i + 2)
		];
		for (let k = 0; k < 12; k++) {
			const t = k / 12, t2 = t * t, t3 = t2 * t;
			for (const j of [0, 1]) fine.push(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3));
		}
	}
	const last = path[path.length - 1];
	fine.push(last[0], last[1]);
	const n = fine.length / 2, len = new Float64Array(n);
	for (let i = 1; i < n; i++) len[i] = len[i - 1] + Math.hypot(fine[2 * i] - fine[2 * i - 2], fine[2 * i + 1] - fine[2 * i - 1]);
	const out = /* @__PURE__ */ new Float64Array(82);
	for (let i = 0, k = 0; i <= STEPS; i++) {
		const want = len[n - 1] * i / STEPS;
		while (k < n - 2 && len[k + 1] < want) k++;
		const f = (want - len[k]) / Math.max(1e-9, len[k + 1] - len[k]);
		out[2 * i] = fine[2 * k] + (fine[2 * k + 2] - fine[2 * k]) * f;
		out[2 * i + 1] = fine[2 * k + 1] + (fine[2 * k + 3] - fine[2 * k + 1]) * f;
	}
	return out;
}
var Strand = class {
	rest;
	live;
	angle = /* @__PURE__ */ new Float64Array(41);
	correction = /* @__PURE__ */ new Float64Array(82);
	joint = null;
	/** Where along the parent the root sits, in steps. */
	seat;
	spec;
	parent;
	constructor(spec, parent) {
		this.spec = spec;
		this.parent = parent;
		this.rest = resample(spec.path);
		this.live = Float64Array.from(this.rest);
		this.seat = parent ? parent.locate(this.rest[0], this.rest[1]) : 0;
	}
	/** The nearest place on the path to a rest point, in steps from the root (fractional). */
	locate(x, y) {
		const r = this.rest;
		let best = Infinity, at = 0;
		for (let i = 0; i < STEPS; i++) {
			const ax = r[2 * i], ay = r[2 * i + 1], dx = r[2 * i + 2] - ax, dy = r[2 * i + 3] - ay;
			const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
			const d = (ax + dx * f - x) ** 2 + (ay + dy * f - y) ** 2;
			if (d < best) {
				best = d;
				at = i + f;
			}
		}
		return at;
	}
	/**
	* Bends the strand. inner / outer: the two pendulum pairs [whole strand, last stretch].
	* rootDx: how far whatever carries the root has swung (strands without a parent).
	*/
	update(inner, outer, rootDx, out) {
		const { outer: o, amp } = this.spec, r = this.rest, l = this.live;
		const b1 = inner[0] + (outer[0] - inner[0]) * o, b2 = inner[1] + (outer[1] - inner[1]) * o;
		let carried = 0;
		if (this.parent) {
			carried = this.parent.map(r[0], r[1], this.seat, out);
			l[0] = out[0];
			l[1] = out[1];
		} else {
			l[0] = r[0] + rootDx;
			l[1] = r[1];
		}
		this.angle[0] = carried;
		for (let i = 1; i <= STEPS; i++) {
			const a = carried - amp * strandBendAt((i - .5) / STEPS, b1, b2);
			const c = Math.cos(a), s = Math.sin(a), dx = r[2 * i] - r[2 * i - 2], dy = r[2 * i + 1] - r[2 * i - 1];
			l[2 * i] = l[2 * i - 2] + dx * c - dy * s;
			l[2 * i + 1] = l[2 * i - 1] + dx * s + dy * c;
			this.angle[i] = carried - amp * strandBendAt(i / STEPS, b1, b2);
		}
	}
	/** Transport the overlapping part of a fork with the parent's bend. */
	mapBound(x, y, at, index, out) {
		this.map(x, y, at, out);
		const joint = this.joint;
		if (!joint || !joint[index] || !this.parent) return;
		const a = out[0], b = out[1], w = joint[index];
		this.parent.map(x, y, joint[index + 1], out);
		out[0] = a + (out[0] - a) * w;
		out[1] = b + (out[1] - b) * w;
	}
	/** Soften the path coordinate across a curl, where the nearest point
	* can switch abruptly between the two sides of a lock. Precompute the
	* overlap with its parent once, in the same undeformed space. */
	bindGrid(verts, at, cols, rows, span) {
		const w = cols + 1;
		if (w * (rows + 1) === at.length) {
			const b = new Float32Array(at.length);
			for (let step = 0; step < 8; step++) {
				for (let i = 0; i < at.length; i++) {
					const j = i % w;
					const l = at[j === 0 ? i : i - 1], r = at[j === cols ? i : i + 1];
					const u = at[i < w ? i : i - w], d = at[i >= w * rows ? i : i + w];
					b[i] = .25 * at[i] + .1875 * (l + r + u + d);
				}
				at.set(b);
			}
		}
		if (!this.parent) return;
		const joint = this.joint = new Float32Array(verts.length);
		for (let k = 0; k < verts.length; k += 2) {
			const x = verts[k], y = verts[k + 1];
			const dist = Math.hypot(x - this.rest[0], y - this.rest[1]);
			const t = Math.min(1, Math.max(0, (dist / span - .53) / .84));
			if (t >= 1) continue;
			joint[k] = 1 - t * t * (3 - 2 * t);
			joint[k + 1] = this.parent.locate(x, y);
		}
	}
	/** The head and the shoulders turn differently. The transition can stretch
	* a lock that falls across both. Take up part of that strain along its
	* projected tangent, keeping the root glued to the parent. */
	constrain(project, span, out) {
		const a = this.rest, b = this.live, c = this.correction;
		if (this.parent) this.parent.takeUp(this.seat, out);
		else out[0] = out[1] = 0;
		c[0] = out[0];
		c[1] = out[1];
		let dx = 0, dy = 0, dist = 0;
		project(b[0], b[1], a[0], a[1], out);
		let x = out[0], y = out[1];
		for (let i = 2; i < c.length; i += 2) {
			project(b[i], b[i + 1], a[i], a[i + 1], out);
			const u = out[0] - x, v = out[1] - y;
			const len = Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]);
			const t = Math.min(1, (dist + len * .5) / (.43 * span));
			const pull = t * t * (3 - 2 * t) * .85 * (len / Math.max(1e-6, Math.hypot(u, v)) - 1);
			dist += len;
			dx += u * pull;
			dy += v * pull;
			const w = 1 / Math.sqrt(1 + (dx * dx + dy * dy) / (.5 * span * span));
			c[i] = c[0] + dx * w * (1 - .42 * this.spec.outer);
			c[i + 1] = c[1] + dy * w;
			x = out[0];
			y = out[1];
		}
	}
	takeUp(at, out, index = -1) {
		const j = Math.min(39, Math.floor(at)), k = 2 * j;
		const c = this.correction, f = at - j;
		out[0] = c[k] + f * (c[k + 2] - c[k]);
		out[1] = c[k + 1] + f * (c[k + 3] - c[k + 1]);
		const joint = this.joint;
		if (index < 0 || !joint || !joint[index] || !this.parent) return;
		const a = out[0], b = out[1], w = joint[index];
		this.parent.takeUp(joint[index + 1], out);
		out[0] = a + (out[0] - a) * w;
		out[1] = b + (out[1] - b) * w;
	}
	/** Carries a rest point lying beside the path at `at` steps; returns the bend there. */
	map(x, y, at, out) {
		const i = Math.min(39, Math.floor(at)), f = at - i, r = this.rest, l = this.live;
		const a = this.angle[i] + (this.angle[i + 1] - this.angle[i]) * f;
		const dx = x - (r[2 * i] + (r[2 * i + 2] - r[2 * i]) * f), dy = y - (r[2 * i + 1] + (r[2 * i + 3] - r[2 * i + 1]) * f);
		const c = Math.cos(a), s = Math.sin(a);
		out[0] = l[2 * i] + (l[2 * i + 2] - l[2 * i]) * f + dx * c - dy * s;
		out[1] = l[2 * i + 1] + (l[2 * i + 3] - l[2 * i + 1]) * f + dx * s + dy * c;
		return a;
	}
};
/** Builds every strand, parents first. Throws on an unknown parent or a loop. */
function buildStrands(specs) {
	const done = /* @__PURE__ */ new Map();
	const open = /* @__PURE__ */ new Set();
	const make = (id) => {
		const had = done.get(id);
		if (had) return had;
		const spec = specs.get(id);
		if (!spec) throw new Error(`strand parent "${id}" is not a strand`);
		if (open.has(id)) throw new Error(`strand "${id}" grows out of itself`);
		open.add(id);
		const strand = new Strand(spec, spec.parent ? make(spec.parent) : null);
		done.set(id, strand);
		return strand;
	};
	for (const id of specs.keys()) make(id);
	return done;
}
const HEAD_9_AXIS_POSE_KEYS = Object.keys({
	center: [0, 0],
	left: [-1, 0],
	right: [1, 0],
	up: [0, 1],
	down: [0, -1],
	upLeft: [-1, 1],
	upRight: [1, 1],
	downLeft: [-1, -1],
	downRight: [1, -1]
});
/** Number of keyform points a deformer stores per pose. */
function head9AxisDeformerPointCount(def) {
	if (def.type === "rotation") return 1;
	return def.lattice ? (def.lattice[0] + 1) * (def.lattice[1] + 1) : 16;
}
function createHead9AxisDeformerState(def, parent) {
	const rotation = def.type === "rotation";
	const cols = rotation ? 1 : def.lattice ? def.lattice[0] : 3;
	const rows = rotation ? 1 : def.lattice ? def.lattice[1] : 3;
	const n = rotation ? 0 : (cols + 1) * (rows + 1);
	const o = def.origin ?? [def.bounds.x + def.bounds.w / 2, def.bounds.y + def.bounds.h / 2];
	return {
		rotation,
		parent,
		cols,
		rows,
		bx: def.bounds.x,
		by: def.bounds.y,
		bw: Math.max(1e-6, def.bounds.w),
		bh: Math.max(1e-6, def.bounds.h),
		finalX: new Float32Array(n),
		finalY: new Float32Array(n),
		ox0: o[0],
		oy0: o[1],
		ox: o[0],
		oy: o[1],
		m00: 1,
		m01: 0,
		m10: 0,
		m11: 1
	};
}
/**
* Recomputes one deformer's final shape from its live keyform values and its (already updated)
* parent. Warp: live dx/dy per grid point. Rotation: live dx[0]/dy[0] origin offset, angle in
* degrees, scale. Lattice-less (4x4 Bezier) warps are not nested; they keep their rest grid.
*/
function updateHead9AxisDeformerState(states, index, liveDx, liveDy, angleDeg = 0, scale = 1, out = /* @__PURE__ */ new Float32Array(2)) {
	const st = states[index];
	const parent = st.parent;
	if (st.rotation) {
		let ox = st.ox0 + (liveDx[0] ?? 0);
		let oy = st.oy0 + (liveDy[0] ?? 0);
		let parentAngle = 0;
		if (parent >= 0) {
			mapHead9AxisPointInto(states, parent, ox, oy, out);
			const px = out[0];
			const py = out[1];
			mapHead9AxisPointInto(states, parent, ox + 10, oy, out);
			parentAngle = Math.atan2(out[1] - py, out[0] - px);
			ox = px;
			oy = py;
		}
		const a = angleDeg * Math.PI / 180 + parentAngle;
		const c = Math.cos(a) * scale;
		const s = Math.sin(a) * scale;
		st.ox = ox;
		st.oy = oy;
		st.m00 = c;
		st.m01 = -s;
		st.m10 = s;
		st.m11 = c;
		return;
	}
	const cols = st.cols;
	const rows = st.rows;
	for (let j = 0, k = 0; j <= rows; j++) for (let i = 0; i <= cols; i++, k++) {
		let x = st.bx + st.bw * i / cols + (liveDx[k] ?? 0);
		let y = st.by + st.bh * j / rows + (liveDy[k] ?? 0);
		if (parent >= 0) {
			mapHead9AxisPointInto(states, parent, x, y, out);
			x = out[0];
			y = out[1];
		}
		st.finalX[k] = x;
		st.finalY[k] = y;
	}
}
/**
* Final position of rest-space point (x, y) placed by deformer `index` (writes out[0], out[1]).
* Warp: bilinear in the final grid, extrapolated linearly outside the box.
* Rotation: rigid transform about the origin.
*/
function mapHead9AxisPointInto(states, index, x, y, out) {
	const st = states[index];
	if (st.rotation) {
		const dx = x - st.ox0;
		const dy = y - st.oy0;
		out[0] = st.ox + st.m00 * dx + st.m01 * dy;
		out[1] = st.oy + st.m10 * dx + st.m11 * dy;
		return;
	}
	const cols = st.cols;
	const rows = st.rows;
	const fu = (x - st.bx) / st.bw * cols;
	const fv = (y - st.by) / st.bh * rows;
	let i = Math.floor(fu);
	let j = Math.floor(fv);
	if (i > cols - 1) i = cols - 1;
	if (i < 0) i = 0;
	if (j > rows - 1) j = rows - 1;
	if (j < 0) j = 0;
	const tu = fu - i;
	const tv = fv - j;
	const stride = cols + 1;
	const k00 = j * stride + i;
	const k10 = k00 + 1;
	const k01 = k00 + stride;
	const k11 = k01 + 1;
	const w00 = (1 - tu) * (1 - tv);
	const w10 = tu * (1 - tv);
	const w01 = (1 - tu) * tv;
	const w11 = tu * tv;
	const fx = st.finalX;
	const fy = st.finalY;
	out[0] = fx[k00] * w00 + fx[k10] * w10 + fx[k01] * w01 + fx[k11] * w11;
	out[1] = fy[k00] * w00 + fy[k10] * w10 + fy[k01] * w01 + fy[k11] * w11;
}
/**
* Whether the head deformers run: the rig has to have some, and the viewer's switch (on unless
* turned off) has to allow it.
*/
function headTurnOn(switchedOn, rig) {
	return switchedOn !== false && rig?.head9Axis === true;
}
// src/engine/keyforms.ts
const LEGACY_X_KEYS = [
	[
		"downLeft",
		"down",
		"downRight"
	],
	[
		"left",
		"center",
		"right"
	],
	[
		"upLeft",
		"up",
		"upRight"
	]
];
/** Converts legacy 3x3 head poses to a ParamAngleX x ParamAngleY keyform grid. */
function legacyPosesToKeyforms(gridSet) {
	const forms = [];
	for (let iy = 0; iy < 3; iy++) for (let ix = 0; ix < 3; ix++) {
		const pose = gridSet[LEGACY_X_KEYS[iy][ix]];
		forms.push(pose ?? null);
	}
	return {
		axes: ["ParamAngleX", "ParamAngleY"],
		keys: [[
			-30,
			0,
			30
		], [
			-30,
			0,
			30
		]],
		defaults: [0, 0],
		forms
	};
}
/** Form index of a key combination (first axis fastest). */
function keyformIndex(sizes, idx) {
	let index = 0;
	for (let a = sizes.length - 1; a >= 0; a--) index = index * sizes[a] + idx[a];
	return index;
}
/** Number of key combinations (= forms length). */
function keyformCount(keys) {
	let n = 1;
	for (const k of keys) n *= k.length;
	return n;
}
/** Default key index per axis, or -1 when the default is not one of the keys. */
function keyformDefaultIndices(kf) {
	return kf.keys.map((k, a) => k.indexOf(kf.defaults[a]));
}
/** Per-axis key indices of a form index (inverse of keyformIndex). */
function decodeIndex(sizes, index, out) {
	let r = index;
	for (let a = 0; a < sizes.length; a++) {
		out[a] = r % sizes[a];
		r = Math.floor(r / sizes[a]);
	}
}
/** Precomputes synthesized forms. Throws on a form that cannot be synthesized. */
function compileKeyforms(kf, pointCount) {
	const m = kf.axes.length;
	const sizes = kf.keys.map((k) => k.length);
	const total = keyformCount(kf.keys);
	const defIdx = keyformDefaultIndices(kf);
	const zeros = new Array(pointCount).fill(0);
	const dx = new Array(total);
	const dy = new Array(total);
	const angle = new Float64Array(total);
	const scaleM1 = new Float64Array(total);
	const synth = new Uint8Array(total);
	const idx = new Array(m).fill(0);
	const lineIdx = new Array(m).fill(0);
	for (let f = 0; f < total; f++) {
		const form = kf.forms[f];
		if (form) {
			dx[f] = form.dx;
			dy[f] = form.dy;
			angle[f] = form.angle ?? 0;
			scaleM1[f] = (form.scale ?? 1) - 1;
			continue;
		}
		decodeIndex(sizes, f, idx);
		let off = 0;
		for (let a = 0; a < m; a++) if (idx[a] !== defIdx[a]) off++;
		if (off <= 1) {
			dx[f] = zeros;
			dy[f] = zeros;
		} else synth[f] = 1;
	}
	for (let f = 0; f < total; f++) {
		if (!synth[f]) continue;
		decodeIndex(sizes, f, idx);
		for (let a = 0; a < m; a++) if (defIdx[a] < 0) throw new Error(`keyform ${f} is omitted but axis "${kf.axes[a]}" has no key at its default ${kf.defaults[a]}; write the form or add the default key`);
		const lines = [];
		for (let a = 0; a < m; a++) {
			if (idx[a] === defIdx[a]) continue;
			for (let b = 0; b < m; b++) lineIdx[b] = b === a ? idx[a] : defIdx[b];
			lines.push(keyformIndex(sizes, lineIdx));
		}
		const base = keyformIndex(sizes, defIdx);
		const k = lines.length - 1;
		const sx = new Array(pointCount);
		const sy = new Array(pointCount);
		for (let i = 0; i < pointCount; i++) {
			let vx = dx[lines[0]][i];
			let vy = dy[lines[0]][i];
			for (let l = 1; l < lines.length; l++) {
				vx += dx[lines[l]][i];
				vy += dy[lines[l]][i];
			}
			sx[i] = k === 1 ? vx - dx[base][i] : vx - k * dx[base][i];
			sy[i] = k === 1 ? vy - dy[base][i] : vy - k * dy[base][i];
		}
		dx[f] = sx;
		dy[f] = sy;
		let va = angle[lines[0]];
		let vs = scaleM1[lines[0]];
		for (let l = 1; l < lines.length; l++) {
			va += angle[lines[l]];
			vs += scaleM1[lines[l]];
		}
		angle[f] = k === 1 ? va - angle[base] : va - k * angle[base];
		scaleM1[f] = k === 1 ? vs - scaleM1[base] : vs - k * scaleM1[base];
	}
	return {
		axes: kf.axes,
		keys: kf.keys,
		defIdx,
		sizes,
		n: pointCount,
		dx,
		dy,
		angle,
		scaleM1,
		synth,
		near: new Int32Array(m),
		far: new Int32Array(m),
		tFar: new Float64Array(m),
		idx,
		extended: kf.interpolation === "extended",
		extLo: new Int32Array(m),
		extCnt: new Int32Array(m),
		extW: sizes.map(() => /* @__PURE__ */ new Float64Array(4))
	};
}
/** Lagrange weights of keys k[i0], k[i0+1], k[i0+2] at v, added (times s) into w[0..2]. */
function addParabola(k, i0, v, s, w, off) {
	const a = k[i0], b = k[i0 + 1], c = k[i0 + 2];
	w[off] += s * ((v - b) * (v - c)) / ((a - b) * (a - c));
	w[off + 1] += s * ((v - a) * (v - c)) / ((b - a) * (b - c));
	w[off + 2] += s * ((v - a) * (v - b)) / ((c - a) * (c - b));
}
/**
* Extended interpolation weights per axis: lo/cnt name the keys involved and extW their weights.
* Two keys: linear. Three: the parabola through all three. More: on segment s, the parabolas
* through keys s-1..s+1 and s..s+2 cross-faded by the segment fraction (one at the ends).
*/
function locateExtended(c, params) {
	for (let a = 0; a < c.axes.length; a++) {
		const k = c.keys[a];
		const nk = k.length;
		const w = c.extW[a];
		w.fill(0);
		if (nk === 1) {
			c.extLo[a] = 0;
			c.extCnt[a] = 1;
			w[0] = 1;
			continue;
		}
		const d = c.defIdx[a];
		let v = params[c.axes[a]];
		if (!Number.isFinite(v)) v = d >= 0 ? k[d] : k[0];
		if (v < k[0]) v = k[0];
		else if (v > k[nk - 1]) v = k[nk - 1];
		let s = 0;
		while (s < nk - 2 && k[s + 1] <= v) s++;
		const t = (v - k[s]) / (k[s + 1] - k[s]);
		if (nk === 2) {
			c.extLo[a] = 0;
			c.extCnt[a] = 2;
			w[0] = 1 - t;
			w[1] = t;
			continue;
		}
		const hasLeft = s >= 1;
		const hasRight = s + 2 <= nk - 1;
		const lo = hasLeft ? s - 1 : s;
		c.extLo[a] = lo;
		c.extCnt[a] = hasLeft && hasRight ? 4 : 3;
		if (hasLeft && hasRight) {
			addParabola(k, s - 1, v, 1 - t, w, 0);
			addParabola(k, s, v, t, w, 1);
		} else addParabola(k, lo, v, 1, w, 0);
	}
}
/** Extended-interpolation deltas: the weighted sum of forms over the per-axis weighted keys. */
function evalExtendedInto(c, params, outDx, outDy) {
	locateExtended(c, params);
	const m = c.axes.length;
	const n = c.n;
	const idx = c.idx;
	outDx.fill(0);
	outDy.fill(0);
	let combos = 1;
	for (let a = 0; a < m; a++) combos *= c.extCnt[a];
	for (let q = 0; q < combos; q++) {
		let r = q;
		let w = 1;
		for (let a = 0; a < m; a++) {
			const j = r % c.extCnt[a];
			r = (r - j) / c.extCnt[a];
			idx[a] = c.extLo[a] + j;
			w *= c.extW[a][j];
		}
		if (w === 0) continue;
		const f = keyformIndex(c.sizes, idx);
		const fx = c.dx[f];
		const fy = c.dy[f];
		for (let i = 0; i < n; i++) {
			outDx[i] += w * fx[i];
			outDy[i] += w * fy[i];
		}
	}
	for (let i = 0; i < n; i++) if (Math.abs(outDx[i]) > 1e-5 || Math.abs(outDy[i]) > 1e-5) return true;
	return false;
}
function evalExtendedRotationInto(c, params, out) {
	locateExtended(c, params);
	const m = c.axes.length;
	const idx = c.idx;
	let combos = 1;
	for (let a = 0; a < m; a++) combos *= c.extCnt[a];
	let va = 0;
	let vs = 0;
	for (let q = 0; q < combos; q++) {
		let r = q;
		let w = 1;
		for (let a = 0; a < m; a++) {
			const j = r % c.extCnt[a];
			r = (r - j) / c.extCnt[a];
			idx[a] = c.extLo[a] + j;
			w *= c.extW[a][j];
		}
		if (w === 0) continue;
		const f = keyformIndex(c.sizes, idx);
		va += w * c.angle[f];
		vs += w * c.scaleM1[f];
	}
	out[0] = va;
	out[1] = 1 + vs;
}
/**
* Locates each axis value: the segment around it, its end nearer the default key ("near") and
* the weight of the far end. Values are clamped to the key range; NaN reads as the default.
*/
function locate$1(c, params) {
	for (let a = 0; a < c.axes.length; a++) {
		const k = c.keys[a];
		const nk = k.length;
		if (nk === 1) {
			c.near[a] = 0;
			c.far[a] = 0;
			c.tFar[a] = 0;
			continue;
		}
		const d = c.defIdx[a];
		let v = params[c.axes[a]];
		if (!Number.isFinite(v)) v = d >= 0 ? k[d] : k[0];
		if (v < k[0]) v = k[0];
		else if (v > k[nk - 1]) v = k[nk - 1];
		let s = 0;
		while (s < nk - 2 && k[s + 1] <= v) s++;
		if (d >= 0 && s + 1 <= d) {
			c.near[a] = s + 1;
			c.far[a] = s;
			c.tFar[a] = (k[s + 1] - v) / (k[s + 1] - k[s]);
		} else {
			c.near[a] = s;
			c.far[a] = s + 1;
			c.tFar[a] = (v - k[s]) / (k[s + 1] - k[s]);
		}
	}
}
/**
* Evaluates control-point deltas into outDx/outDy (length c.n). Returns true if any output is
* non-zero (> 1e-5 px), like the legacy 9-axis interpolation.
*/
function evalKeyformsInto(c, params, outDx, outDy) {
	if (c.extended) return evalExtendedInto(c, params, outDx, outDy);
	locate$1(c, params);
	const m = c.axes.length;
	const n = c.n;
	const idx = c.idx;
	let nonZero = false;
	if (m === 2 && c.near[0] === c.defIdx[0] && c.near[1] === c.defIdx[1]) {
		idx[0] = c.far[0];
		idx[1] = c.far[1];
		const corner = keyformIndex(c.sizes, idx);
		if (c.synth[corner]) {
			const tx = c.tFar[0];
			const ty = c.tFar[1];
			idx[0] = c.near[0];
			idx[1] = c.near[1];
			const g0 = keyformIndex(c.sizes, idx);
			idx[0] = c.far[0];
			const gx = keyformIndex(c.sizes, idx);
			idx[0] = c.near[0];
			idx[1] = c.far[1];
			const gy = keyformIndex(c.sizes, idx);
			const g0x = c.dx[g0], g0y = c.dy[g0], gxx = c.dx[gx], gxy = c.dy[gx], gyx = c.dx[gy], gyy = c.dy[gy];
			const w0 = 1 - tx - ty;
			for (let i = 0; i < n; i++) {
				const dx = g0x[i] * w0 + gxx[i] * tx + gyx[i] * ty;
				const dy = g0y[i] * w0 + gxy[i] * tx + gyy[i] * ty;
				outDx[i] = dx;
				outDy[i] = dy;
				if (!nonZero && (Math.abs(dx) > 1e-5 || Math.abs(dy) > 1e-5)) nonZero = true;
			}
			return nonZero;
		}
	}
	const corners = 1 << m;
	for (let i = 0; i < n; i++) {
		let sx = 0;
		let sy = 0;
		for (let mask = 0; mask < corners; mask++) {
			let w = 1;
			for (let a = 0; a < m; a++) {
				const far = mask >> a & 1;
				idx[a] = far ? c.far[a] : c.near[a];
				w = a === 0 ? far ? c.tFar[0] : 1 - c.tFar[0] : w * (far ? c.tFar[a] : 1 - c.tFar[a]);
			}
			const f = keyformIndex(c.sizes, idx);
			if (mask === 0) {
				sx = c.dx[f][i] * w;
				sy = c.dy[f][i] * w;
			} else {
				sx += c.dx[f][i] * w;
				sy += c.dy[f][i] * w;
			}
		}
		outDx[i] = sx;
		outDy[i] = sy;
		if (!nonZero && (Math.abs(sx) > 1e-5 || Math.abs(sy) > 1e-5)) nonZero = true;
	}
	return nonZero;
}
/** Evaluates a rotation deformer's angle (deg) into out[0] and scale into out[1]. */
function evalKeyformsRotationInto(c, params, out) {
	if (c.extended) {
		evalExtendedRotationInto(c, params, out);
		return;
	}
	locate$1(c, params);
	const m = c.axes.length;
	const idx = c.idx;
	const corners = 1 << m;
	for (let s = 0; s < 2; s++) {
		const vals = s === 1 ? c.scaleM1 : c.angle;
		let v = 0;
		for (let mask = 0; mask < corners; mask++) {
			let term = 0;
			for (let a = 0; a < m; a++) {
				const far = mask >> a & 1;
				idx[a] = far ? c.far[a] : c.near[a];
			}
			term = vals[keyformIndex(c.sizes, idx)];
			for (let a = 0; a < m; a++) {
				const far = mask >> a & 1;
				term = term * (far ? c.tFar[a] : 1 - c.tFar[a]);
			}
			v = mask === 0 ? term : v + term;
		}
		out[s] = s === 1 ? 1 + v : v;
	}
}
// src/characters/lipSeam.ts
function parseLipSeam(value, path) {
	if (value === void 0) return;
	if (!value || typeof value !== "object") throw new Error(`Invalid ${path}`);
	const m = value;
	const pair = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
	const ids = [
		m.line,
		m.cavity,
		m.lip
	];
	if (!ids.every((v) => typeof v === "string" && v.trim().length > 0) || new Set(ids).size !== 3 || !pair(m.at) || !pair(m.radii) || !m.radii.every((n) => n > 0) || !Number.isFinite(m.slope) || Math.abs(m.slope) > 1 || !Number.isFinite(m.form) || Math.abs(m.form) > 1 || !Number.isFinite(m.lineRadius) || m.lineRadius <= 0 || ![
		m.shade,
		m.edge,
		m.tongue,
		m.tooth
	].every((p) => pair(p) && p.every((t) => t >= 0 && t <= 1))) throw new Error(`Invalid ${path}: expected three layers, a seam, positive radii and pigment UVs`);
	return m;
}
// src/characters/backHair.ts
function record(v) {
	return !!v && typeof v === "object" && !Array.isArray(v);
}
function vector(v, field, count) {
	if (!Array.isArray(v) || v.length !== count || !v.every(Number.isFinite)) throw new Error(`Invalid ${field}: expected ${count} finite numbers`);
	return v;
}
function interval(v, field) {
	const [a, b] = vector(v, field, 2);
	if (Math.abs(a - b) < .01) throw new Error(`Invalid ${field}: empty interval`);
	return [a, b];
}
function parseBackHairGlobe(raw, field) {
	if (!record(raw) || typeof raw.rim !== "number" || !(raw.rim > 0 && raw.rim <= 300)) throw new Error(`Invalid ${field}.rim: expected 0..300 px`);
	const globe = { rim: raw.rim };
	if (raw.drapeDepth !== void 0) {
		if (typeof raw.drapeDepth !== "number" || !(raw.drapeDepth > 0 && raw.drapeDepth <= 300)) throw new Error(`Invalid ${field}.drapeDepth`);
		globe.drapeDepth = raw.drapeDepth;
	}
	if (raw.cover !== void 0) {
		if (typeof raw.cover !== "boolean") throw new Error(`Invalid ${field}.cover: expected boolean`);
		globe.cover = raw.cover;
	}
	if (raw.nape !== void 0) {
		const rgba = vector(raw.nape, field + ".nape", 4);
		if (rgba.some((n) => n < 0 || n > 1)) throw new Error(`Invalid ${field}.nape: expected RGBA in [0,1]`);
		globe.nape = [
			rgba[0],
			rgba[1],
			rgba[2],
			rgba[3]
		];
	}
	if (raw.finish !== void 0) {
		if (!record(raw.finish)) throw new Error(`Invalid ${field}.finish`);
		const finish = Object.create(null);
		for (const [id, f] of Object.entries(raw.finish)) {
			const at = `${field}.finish.${id}`;
			if (!record(f) || !id.trim()) throw new Error(`Invalid ${at}`);
			const item = {};
			if (f.fadeX !== void 0) item.fadeX = interval(f.fadeX, at + ".fadeX");
			if (f.fadeY !== void 0) item.fadeY = interval(f.fadeY, at + ".fadeY");
			if (f.ink !== void 0) {
				const [from, to, width] = vector(f.ink, at + ".ink", 3);
				if (to - from < .01 || width === 0 || Math.abs(width) > 8) throw new Error(`Invalid ${at}.ink: expected [top, bottom, signed width up to 8 px]`);
				item.ink = [
					from,
					to,
					width
				];
			}
			if (!item.fadeX && !item.fadeY && !item.ink) throw new Error(`Invalid ${at}: expected fadeX, fadeY or ink`);
			finish[id] = item;
		}
		globe.finish = finish;
	}
	return globe;
}
// src/characters/headwear.ts
function point$1(v) {
	return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
}
/** Validate the optional projection before its geometry is used to build a mesh. */
function validateHeadwear(w, field) {
	if (w === void 0) return;
	const fail = (key) => {
		throw new Error(`Invalid ${field}.${key}`);
	};
	if (!w || !Number.isFinite(w.depth)) fail("depth");
	const join = w.join;
	if (join !== void 0 && (!join || typeof join.part !== "string" || !join.part.trim() || !point$1(join.at) || !Number.isFinite(join.reach) || join.reach <= 0)) fail("join");
	const h = w.shape;
	if (h === void 0) return;
	if (!join || !h || !h.band || !h.ribbon) return fail("shape");
	if (!h.buckle || !point$1(h.buckle.at) || !Number.isFinite(h.buckle.radius) || h.buckle.radius <= 0) fail("shape.buckle");
	const s = h.contact;
	if (s !== void 0 && (!s || ![
		s.alpha,
		s.depth,
		s.soft
	].every(Number.isFinite) || s.alpha < 0 || s.alpha > 1 || s.depth < 0 || s.depth > h.radius || s.soft <= 0 || s.soft > 40)) fail("shape.contact");
	if (s?.ramp !== void 0 && (!point$1(s.ramp) || s.ramp[0] < 0 || s.ramp[1] > 1 || s.ramp[0] >= s.ramp[1])) fail("shape.contact.ramp");
	const ids = [
		join.part,
		h.part,
		h.band.part,
		h.ribbon.part
	];
	if (h.ribbon.returnPart !== void 0) ids.push(h.ribbon.returnPart);
	if (!ids.every((id) => typeof id === "string" && id.trim()) || new Set(ids).size !== ids.length) fail("shape.part");
	if (!Number.isFinite(h.radius) || h.radius <= 0 || !Number.isFinite(h.opening) || h.opening <= 0 || h.opening >= 1) fail("shape.ellipse");
	const ends = h.ribbon.ends;
	if (!Array.isArray(ends) || ends.length !== 2 || ![
		h.top,
		h.brim,
		h.pin,
		h.pendant,
		h.band.seat,
		h.band.end,
		h.ribbon.tie,
		...ends
	].every(point$1)) fail("shape.points");
	if (h.brim[1] <= h.top[1] || h.band.end[1] <= h.band.seat[1] || h.pendant[1] <= h.pin[1] || h.pin[1] <= join.at[1] || ends[0][0] >= ends[1][0] || ends.some((p) => p[1] <= h.ribbon.tie[1])) fail("shape.anchors");
}
// src/characters/garments.ts
function finiteTuple(value, n) {
	return Array.isArray(value) && value.length === n && value.every(Number.isFinite);
}
function point(value) {
	return finiteTuple(value, 2);
}
function distinct(...parts) {
	return parts.every((id) => typeof id === "string" && id.trim()) && new Set(parts).size === parts.length;
}
/** These optional fittings use rest-space distances as divisors. Check ordering
* here and keep the legacy body / skirt paths for packs without these fields. */
function parseGarments(render, path) {
	const { bodice, skirtDrape, cordBridge } = render;
	const result = {};
	if (bodice !== void 0) {
		const b = bodice;
		if (!b || !b.plush || ![
			b.neck,
			b.choker,
			b.buckle,
			b.plush.at,
			b.wrist
		].every(point) || !(b.neck[1] < b.choker[1] && b.choker[1] < b.buckle[1]) || !distinct(b.lapel, b.plush.part)) throw new Error(`Invalid ${path}.bodice`);
		result.bodice = b;
	}
	if (skirtDrape !== void 0) {
		const s = skirtDrape;
		if (!s || !point(s.waist) || ![
			s.hem,
			s.feet,
			s.halfWidth
		].every(Number.isFinite) || !(s.hem > s.waist[1] && s.feet > s.hem && s.halfWidth > 0) || !Array.isArray(s.panels) || s.panels.length !== 2 || !s.panels.every((p) => p && point(p.at)) || !distinct(s.cord, s.panels[0].part, s.panels[1].part)) throw new Error(`Invalid ${path}.skirtDrape`);
		result.skirtDrape = s;
	}
	if (cordBridge !== void 0) {
		const c = cordBridge;
		if (!c || !distinct(c.part) || ![c.from, c.to].every((p) => finiteTuple(p, 4) && p[3] > 0) || !finiteTuple(c.ink, 3) || !c.ink.every((x) => x >= 0 && x <= 1) || c.lift !== void 0 && (!Number.isFinite(c.lift) || c.lift < 0 || c.lift > 1) || !(c.to[0] > c.from[0])) throw new Error(`Invalid ${path}.cordBridge`);
		result.cordBridge = c;
	}
	return result;
}
// src/characters/labels.ts
const labels = {
	"zh-CN": {
		ParamHeadRibbon1: "头饰飘带中段",
		ParamHeadRibbon2: "头饰飘带末端",
		ParamHeadPendant: "头饰垂坠"
	},
	"zh-TW": {
		ParamHeadRibbon1: "頭飾飄帶中段",
		ParamHeadRibbon2: "頭飾飄帶末端",
		ParamHeadPendant: "頭飾吊墜"
	},
	en: {
		ParamHeadRibbon1: "Head Ribbon Bend",
		ParamHeadRibbon2: "Head Ribbon Ends",
		ParamHeadPendant: "Head Pendant"
	},
	ja: {
		ParamHeadRibbon1: "髪飾りのリボン中央",
		ParamHeadRibbon2: "髪飾りのリボン先端",
		ParamHeadPendant: "髪飾りのチャーム"
	},
	ko: {
		ParamHeadRibbon1: "머리 리본 중간",
		ParamHeadRibbon2: "머리 리본 끝",
		ParamHeadPendant: "머리 장식 펜던트"
	}
};
function extraLabels(locale) {
	return labels[locale];
}
// src/characters/options.ts
function isRecord$1(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function shadowColor(input, field) {
	if (input === void 0) return {};
	if (!Array.isArray(input) || input.length !== 3 || !input.every((c) => typeof c === "number" && c >= 0 && c <= 1)) throw new Error(`Expected three color channels in [0, 1] at ${field}`);
	return { color: [
		input[0],
		input[1],
		input[2]
	] };
}
function asNumber$1(v, field) {
	if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`Invalid character pack numeric field "${field}"`);
	return v;
}
/** render.headSolid; throws on a number that is missing or out of range. */
function parseHeadSolid(raw, field) {
	if (raw === void 0) return void 0;
	const h = raw;
	const nums = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
	validateHeadwear(isRecord$1(raw) ? h.headwear : void 0, field + ".headwear");
	if (!(isRecord$1(raw) && nums(h.at, 2) && nums(h.radii, 3) && h.radii.every((r) => r > 0) && nums(h.neck, 3) && [
		h.turn,
		h.up,
		h.down
	].every((a) => Number.isFinite(a) && a >= 0 && a <= 60) && (h.back === void 0 || Number.isFinite(h.back) && h.back >= 0) && (h.hairRoundness === void 0 || Number.isFinite(h.hairRoundness) && h.hairRoundness >= 0 && h.hairRoundness <= 1) && (h.faceDepth === void 0 || Number.isFinite(h.faceDepth) && h.faceDepth > 0 && h.faceDepth <= h.radii[2]) && (h.backKeys === void 0 || isRecord$1(h.backKeys) && nums(h.backKeys.left, 6) && nums(h.backKeys.right, 6)))) throw new Error(`${field} must give at, radii, turn, up, down and neck as numbers`);
	return h;
}
/** Extend the validated settings without changing the pack registry or input data. */
function refineRender(base, render, sourcePath) {
	if (!isRecord$1(render.bangsShadow)) throw new Error("Invalid bangsShadow in " + sourcePath);
	let sideHairThrough;
	if (render.sideHairThrough !== void 0) {
		sideHairThrough = asNumber$1(render.sideHairThrough, `${sourcePath}.render.sideHairThrough`);
		if (sideHairThrough < 0 || sideHairThrough > 1) throw new Error(`Invalid sideHairThrough in ${sourcePath}`);
	}
	let cheekCurve;
	if (render.cheekCurve !== void 0) {
		cheekCurve = asNumber$1(render.cheekCurve, `${sourcePath}.render.cheekCurve`);
		if (cheekCurve < .5 || cheekCurve > 4) throw new Error(`Expected cheekCurve between 0.5 and 4 in ${sourcePath}`);
	}
	const fringeSoft = render.bangsShadow.soft === void 0 ? void 0 : asNumber$1(render.bangsShadow.soft, `${sourcePath}.render.bangsShadow.soft`);
	if (fringeSoft !== void 0 && (fringeSoft < 0 || fringeSoft > 8)) throw new Error(`Invalid bangsShadow.soft in ${sourcePath}`);
	const inset = render.bangsShadow.inset;
	let lockOffsets;
	if (inset !== void 0) {
		const at = sourcePath + ".render.bangsShadow.inset";
		if (!isRecord$1(inset)) throw new Error("Invalid " + at);
		lockOffsets = Object.create(null);
		for (const [id, v] of Object.entries(inset)) {
			const dx = asNumber$1(v, at + "." + id);
			if (!id.trim() || Math.abs(dx) > 40) throw new Error("Invalid lock offset in " + at);
			lockOffsets[id] = dx;
		}
	}
	const bangsShadow = {
		...lockOffsets ? { inset: lockOffsets } : {},
		...shadowColor(render.bangsShadow.color, `${sourcePath}.render.bangsShadow.color`),
		...fringeSoft !== void 0 ? { soft: fringeSoft } : {},
		...render.bangsShadow.singleLayer === true ? { singleLayer: true } : {},
		...base.bangsShadow
	};
	let light = base.light;
	if (light && isRecord$1(render.light)) {
		const l = render.light;
		const at = sourcePath + ".render.light";
		if (l.softCast !== void 0 && typeof l.softCast !== "boolean") throw new Error(`Invalid ${at}.softCast`);
		const reach = l.maxReach === void 0 ? void 0 : asNumber$1(l.maxReach, `${at}.maxReach`);
		if (reach !== void 0 && !(reach > 1 && reach <= 5)) throw new Error(`Expected ${at}.maxReach in (1,5]`);
		light = {
			...light,
			...l.softCast === true ? { softCast: true } : {},
			...reach !== void 0 ? { maxReach: reach } : {}
		};
	}
	let hairRootPin = base.hairRootPin;
	if (hairRootPin && isRecord$1(render.hairRootPin)) {
		const h = render.hairRootPin;
		const at = sourcePath + ".render.hairRootPin";
		const arc = h.arc === void 0 ? 0 : asNumber$1(h.arc, `${at}.arc`);
		if (!(arc >= 0 && arc <= 2)) throw new Error(`Invalid ${at}.arc: expected 0..2`);
		let edge;
		if (h.edge !== void 0) {
			if (!Array.isArray(h.edge) || h.edge.length < 2) throw new Error(`Invalid ${at}.edge: expected two or more [x, y] points`);
			edge = h.edge.map((q, i) => {
				if (!Array.isArray(q) || q.length !== 2) throw new Error(`Invalid ${at}.edge[${i}]: expected [x, y]`);
				return [asNumber$1(q[0], `${at}.edge[${i}][0]`), asNumber$1(q[1], `${at}.edge[${i}][1]`)];
			});
			if (edge.some((q, i) => i > 0 && q[0] <= edge[i - 1][0])) throw new Error(`Invalid ${at}.edge: x must increase`);
		}
		hairRootPin = {
			...hairRootPin,
			...arc ? { arc } : {},
			...edge ? { edge } : {}
		};
	}
	const neckShadow = base.neckShadow && isRecord$1(render.neckShadow) ? {
		...base.neckShadow,
		...shadowColor(render.neckShadow.color, sourcePath + ".render.neckShadow.color")
	} : void 0;
	const backHairShadow = base.backHairShadow && isRecord$1(render.backHairShadow) ? {
		...base.backHairShadow,
		...shadowColor(render.backHairShadow.color, sourcePath + ".render.backHairShadow.color")
	} : void 0;
	let sampling;
	if (render.sampling !== void 0) {
		const q = render.sampling;
		const path = `${sourcePath}.render.sampling`;
		if (!isRecord$1(q)) throw new Error(`Invalid ${path}`);
		const anisotropy = asNumber$1(q.anisotropy, `${path}.anisotropy`);
		const mipBias = asNumber$1(q.mipBias, `${path}.mipBias`);
		if (!(anisotropy >= 1 && anisotropy <= 16 && Math.abs(mipBias) <= 1)) throw new Error(`Invalid ${path}: expected 1..16 taps and a mip bias within one level`);
		sampling = {
			anisotropy,
			mipBias
		};
		if (q.filterGroups !== void 0) {
			if (!Array.isArray(q.filterGroups)) throw new Error(`Expected ${path}.filterGroups array`);
			sampling.filterGroups = q.filterGroups.map((value) => {
				const group = PART_GROUPS.find((g) => g === value);
				if (!group) throw new Error(`Invalid group in ${path}.filterGroups`);
				return group;
			});
		}
	}
	const garments = parseGarments(render, `${sourcePath}.render`);
	let backHairGlobe;
	if (render.backHairGlobe !== void 0) backHairGlobe = parseBackHairGlobe(render.backHairGlobe, `${sourcePath}.render.backHairGlobe`);
	const lipSeam = parseLipSeam(render.lipSeam, `${sourcePath}.render.lipSeam`);
	const headSolid = parseHeadSolid(render.headSolid, `${sourcePath}.render.headSolid`);
	return {
		...base,
		bangsShadow,
		...base.lashBend && render.smileBend === true ? { smileBend: true } : {},
		...lipSeam ? { lipSeam } : {},
		...backHairShadow ? { backHairShadow } : {},
		...light ? { light } : {},
		...hairRootPin ? { hairRootPin } : {},
		...headSolid ? { headSolid } : {},
		...backHairGlobe ? { backHairGlobe } : {},
		...neckShadow ? { neckShadow } : {},
		...garments,
		...sampling ? { sampling } : {},
		...cheekCurve !== void 0 ? { cheekCurve } : {},
		...sideHairThrough !== void 0 ? { sideHairThrough } : {}
	};
}
const extraMirrorChannels = [
	"ParamHeadRibbon1",
	"ParamHeadRibbon2",
	"ParamHeadPendant"
];
// src/engine/keyformMirror.ts
/**
* Left/right mirroring of deformer keyforms: write one side, get the other.
*
* Under a mirror (flip across a vertical line):
* - some parameters change sign: head turn X, head tilt Z, body turn/tilt, gaze X, sideways
*   sways (MIRROR_NEGATE);
* - left/right pairs swap: ParamEyeLOpen <-> ParamEyeROpen, brows, arms (mirrorParam);
* - everything else (nod, mouth open, ...) stays.
* A keyform mirrors by flipping its lattice columns and negating the x deltas (rotation
* deformers: negate the angle and the origin's x offset).
*
* Two uses:
* - mirrorKeyforms: a deformer built from another one (eye_L from eye_R);
* - fillSelfMirror: one symmetric deformer where only one side was written (turn right ->
*   turn left). Forms written on both sides are kept (per-form override).
*/
/** Parameters whose value changes sign under a left/right mirror. */
const MIRROR_NEGATE = /* @__PURE__ */ new Set([
	"ParamAngleX",
	"ParamAngleZ",
	"ParamBodyAngleX",
	"ParamBodyAngleZ",
	"ParamBodyPosX",
	"ParamEyeBallX",
	"ParamMouthX",
	"ParamHairFront",
	"ParamHairSide1",
	"ParamHairSide2",
	"ParamHairBack1",
	"ParamHairBack2",
	"ParamHairBackOut1",
	"ParamHairBackOut2",
	"ParamAhoge",
	"ParamSkirtSway",
	"ParamRibbonSway",
	...extraMirrorChannels,
	"ParamTailSway",
	"ParamBustX",
	"ParamEyeJellyX"
]);
const SIDE_PAIR = /^Param(Eye|Brow|Arm)([LR])(.*)$/;
/** The parameter a mirror maps `id` to (L <-> R pairs), or `id` itself. */
function mirrorParam(id) {
	const m = SIDE_PAIR.exec(id);
	if (!m) return id;
	return `Param${m[1]}${m[2] === "L" ? "R" : "L"}${m[3]}`;
}
/** Mirrors one keyform on a (cols x rows) lattice: columns flip, x deltas negate. */
function mirrorPose(pose, cols, rows, rotation, detailLattice) {
	if (rotation) return {
		dx: [(pose.dx[0] ?? 0) === 0 ? 0 : -pose.dx[0]],
		dy: [pose.dy[0] ?? 0],
		...pose.angle !== void 0 ? { angle: pose.angle === 0 ? 0 : -pose.angle } : {},
		...pose.scale !== void 0 ? { scale: pose.scale } : {}
	};
	const dx = new Array(pose.dx.length);
	const dy = new Array(pose.dy.length);
	for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
		const src = r * (cols + 1) + (cols - c);
		const dst = r * (cols + 1) + c;
		dx[dst] = pose.dx[src] === 0 ? 0 : -pose.dx[src];
		dy[dst] = pose.dy[src];
	}
	if (pose.detail && detailLattice) {
		const lc = detailLattice[0];
		return {
			dx,
			dy,
			detail: {
				idx: pose.detail.idx.map((p) => {
					const r = Math.floor(p / (lc + 1));
					return r * (lc + 1) + (lc - (p - r * (lc + 1)));
				}),
				dx: pose.detail.dx.map((v) => v === 0 ? 0 : -v),
				dy: [...pose.detail.dy]
			}
		};
	}
	return {
		dx,
		dy
	};
}
function decode(sizes, index) {
	const out = [];
	let r = index;
	for (const n of sizes) {
		out.push(r % n);
		r = Math.floor(r / n);
	}
	return out;
}
/**
* The keyform grid of the mirror image of a deformer: axes map to their mirror parameters,
* sign-flipping axes get negated (and re-sorted) keys, and every form is mirrored.
*/
function mirrorKeyforms(kf, cols, rows, rotation, defaultOf, detailLattice) {
	const axes = kf.axes.map(mirrorParam);
	const negate = kf.axes.map((a) => MIRROR_NEGATE.has(a));
	const keys = kf.keys.map((k, a) => negate[a] ? k.map((v) => v === 0 ? 0 : -v).sort((p, q) => p - q) : [...k]);
	const sizes = keys.map((k) => k.length);
	const forms = new Array(keyformCount(keys)).fill(null);
	const srcSizes = kf.keys.map((k) => k.length);
	for (let i = 0; i < forms.length; i++) {
		const srcIdx = decode(sizes, i).map((j, a) => negate[a] ? srcSizes[a] - 1 - j : j);
		const src = kf.forms[keyformIndex(srcSizes, srcIdx)];
		forms[i] = src ? mirrorPose(src, cols, rows, rotation, detailLattice) : null;
	}
	return {
		axes,
		keys,
		defaults: axes.map(defaultOf),
		forms,
		...kf.interpolation ? { interpolation: kf.interpolation } : {}
	};
}
/**
* Fills omitted forms of a symmetric deformer from their mirror counterparts (turn left from
* turn right). Every axis must map to itself (no L/R pair axes), and keys on sign-flipping axes
* must be symmetric around 0. Written forms are never replaced.
* Returns the filled grid, or an error message.
*/
function fillSelfMirror(kf, cols, rows, rotation, detailLattice) {
	for (let a = 0; a < kf.axes.length; a++) {
		if (mirrorParam(kf.axes[a]) !== kf.axes[a]) return { error: `axis "${kf.axes[a]}" mirrors to "${mirrorParam(kf.axes[a])}", so this deformer cannot mirror itself; use mirrorOf on its other-side twin` };
		if (MIRROR_NEGATE.has(kf.axes[a])) {
			const k = kf.keys[a];
			for (const v of k) if (!k.includes(v === 0 ? 0 : -v)) return { error: `keys of "${kf.axes[a]}" must be symmetric around 0 to mirror (missing ${-v} for ${v})` };
		}
	}
	const sizes = kf.keys.map((k) => k.length);
	const forms = [...kf.forms];
	let filled = 0;
	for (let i = 0; i < forms.length; i++) {
		if (forms[i]) continue;
		const m = decode(sizes, i).map((j, a) => MIRROR_NEGATE.has(kf.axes[a]) ? kf.keys[a].indexOf(kf.keys[a][j] === 0 ? 0 : -kf.keys[a][j]) : j);
		const src = kf.forms[keyformIndex(sizes, m)];
		if (src && keyformIndex(sizes, m) !== i) {
			forms[i] = mirrorPose(src, cols, rows, rotation, detailLattice);
			filled++;
		}
	}
	return {
		keyforms: {
			...kf,
			forms
		},
		filled
	};
}
// src/engine/controlGrid.ts
function binomial(n, k) {
	let r = 1;
	for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
	return r;
}
function bernstein(n, i, t) {
	return binomial(n, i) * t ** i * (1 - t) ** (n - i);
}
/**
* Row-major matrix (lattice points x control points): lattice delta = M * control delta.
* Lattice point (c, r) is at (c/cols, r/rows); control point (i, j) has weight B_i^cu(u) B_j^cv(v).
*/
function controlMatrix(cols, rows, cu, cv) {
	const n = (cols + 1) * (rows + 1);
	const k = (cu + 1) * (cv + 1);
	const m = new Float64Array(n * k);
	for (let r = 0; r <= rows; r++) {
		const bv = Array.from({ length: cv + 1 }, (_, j) => bernstein(cv, j, r / rows));
		for (let c = 0; c <= cols; c++) {
			const bu = Array.from({ length: cu + 1 }, (_, i) => bernstein(cu, i, c / cols));
			const row = (r * (cols + 1) + c) * k;
			for (let j = 0; j <= cv; j++) for (let i = 0; i <= cu; i++) m[row + j * (cu + 1) + i] = bu[i] * bv[j];
		}
	}
	return m;
}
/** Lattice deltas of one control-point keyform. */
function expandPose(pose, m, latticePoints) {
	const k = pose.dx.length;
	const dx = new Array(latticePoints).fill(0);
	const dy = new Array(latticePoints).fill(0);
	for (let p = 0; p < latticePoints; p++) {
		let sx = 0;
		let sy = 0;
		for (let q = 0; q < k; q++) {
			const w = m[p * k + q];
			if (w === 0) continue;
			sx += w * pose.dx[q];
			sy += w * pose.dy[q];
		}
		dx[p] = sx;
		dy[p] = sy;
	}
	if (pose.detail) pose.detail.idx.forEach((p, i) => {
		dx[p] += pose.detail.dx[i];
		dy[p] += pose.detail.dy[i];
	});
	return {
		dx,
		dy
	};
}
/** The keyform grid with every control-point form sampled onto the evaluation lattice. */
function expandKeyforms(kf, cols, rows, cu, cv) {
	const m = controlMatrix(cols, rows, cu, cv);
	const n = (cols + 1) * (rows + 1);
	return {
		...kf,
		forms: kf.forms.map((f) => f ? expandPose(f, m, n) : null)
	};
}
// src/engine/blends.ts
/** Weight of a brush at distance (dx, dy) from its centre: (1 - q)^2 with q = (dx/rx)^2 + (dy/ry)^2. */
function brushWeight(dx, dy, rx, ry) {
	const q = (dx / rx) ** 2 + (dy / ry) ** 2;
	return q >= 1 ? 0 : (1 - q) * (1 - q);
}
/** Dense per-vertex offsets of one shape on rest positions [x0, y0, ...]; adds into out (length 2n). */
function addVertexShapeInto(shape, rest, out) {
	for (const b of shape.brushes) for (let i = 0; i < rest.length; i += 2) {
		const w = brushWeight(rest[i] - b.at[0], rest[i + 1] - b.at[1], b.r[0], b.r[1]);
		if (w > 0) {
			out[i] += w * b.move[0];
			out[i + 1] += w * b.move[1];
		}
	}
	const o = shape.offsets;
	if (o) for (let k = 0; k < o.idx.length; k++) {
		out[2 * o.idx[k]] += o.dx[k];
		out[2 * o.idx[k] + 1] += o.dy[k];
	}
}
/** Brushes mirrored across the vertical line x = axisX. */
function mirrorBrushes(brushes, axisX) {
	return brushes.map((b) => ({
		at: [2 * axisX - b.at[0], b.at[1]],
		r: [b.r[0], b.r[1]],
		move: [-b.move[0], b.move[1]]
	}));
}
/** Piecewise-linear weights of keys at v (held past the ends): [lower key, upper key, t]. */
function blendSegment(keys, v) {
	const n = keys.length;
	if (!(v > keys[0])) return [
		0,
		0,
		0
	];
	if (v >= keys[n - 1]) return [
		n - 1,
		n - 1,
		0
	];
	let k = 0;
	while (k < n - 2 && v > keys[k + 1]) k++;
	return [
		k,
		k + 1,
		(v - keys[k]) / (keys[k + 1] - keys[k])
	];
}
/** Piecewise-linear value over ascending keys, held past the ends; NaN reads as the base. */
function evalBlendScalar(keys, values, v) {
	const n = keys.length;
	if (!Number.isFinite(v) || v <= keys[0]) return values[0];
	if (v >= keys[n - 1]) return values[n - 1];
	let s = 0;
	while (s < n - 2 && keys[s + 1] <= v) s++;
	const t = (v - keys[s]) / (keys[s + 1] - keys[s]);
	return values[s] + (values[s + 1] - values[s]) * t;
}
// src/engine/physicsChains.ts
/**
* Pendulum chains as data (rig.json `physics.chains`).
*
* Each chain is a few coupled pendulum segments (`nodes`, root first) driven by two kinds of
* input, like the two input types of a rigging course:
* - `angle`: a static pull (gravity, tilt). The chain settles leaning that way and stays.
* - `move`: how fast a parameter changes. The chain swings and comes back to centre.
* Weights are per one full parameter range: an `angle` term adds (value - center) / range *
* weight; a `move` term adds (change per second) / range * weight. `outputs` say which
* physics parameter each segment drives.
*
* DEFAULT_PHYSICS_CHAINS reproduce the engine's built-in hair/cloth/eye chains and are used when
* a rig has no `physics` section.
*/
/** Built-in signals a chain may read besides parameters. */
const PHYSICS_SIGNALS = [
	"breeze1",
	"breeze2",
	"aquatic",
	"gravityX",
	"gravityY",
	"shakeX",
	"shakeY"
];
const RANGE = new Map(PARAM_DEFINITIONS.map((d) => [d.id, Math.max(Math.abs(d.min), Math.abs(d.max)) || 1]));
const DEFAULT_VALUE = new Map(PARAM_DEFINITIONS.map((d) => [d.id, d.defaultValue]));
/** Full range used to normalize a parameter (max |min|, |max|). */
function physicsParamRange(param) {
	return RANGE.get(param) ?? 1;
}
function physicsParamCenter(param) {
	return DEFAULT_VALUE.get(param) ?? 0;
}
const a = (param, perUnit, center) => ({
	param,
	weight: perUnit * physicsParamRange(param),
	...center !== void 0 ? { center } : {}
});
const m = (param, perUnitPerSec, opts = {}) => ({
	param,
	weight: perUnitPerSec * physicsParamRange(param),
	...opts
});
const s = (signal, weight) => ({
	signal,
	weight
});
const node = (length, reaction, damping, stiffness, scale) => ({
	length,
	reaction,
	damping,
	stiffness,
	scale
});
/** Head gravity tilt: AngleZ, BodyAngleZ and device gravity, times k. */
const headTilt = (k) => [
	a("ParamAngleZ", .72 / 30 * k),
	a("ParamBodyAngleZ", .35 / 15 * k),
	s("gravityX", .72 * k)
];
/** Hair impulse from head/body motion and shake, times k. */
const hairMove = (k) => [
	m("ParamAngleX", -.272 * k),
	m("ParamAngleZ", -.4 * k),
	m("ParamBodyAngleZ", -.512 * k),
	m("ParamBodyPosX", -7.5 * k, { clamp: 8 }),
	s("shakeX", -14 * k)
];
/** Body gravity tilt for cloth, times k. */
const bodyTilt = (k) => [
	a("ParamBodyAngleZ", .52 / 12 * k),
	a("ParamBodyAngleX", -.25 / 15 * k),
	s("gravityX", .68 * k)
];
/** Cloth impulse, times k. */
const clothMove = (k) => [
	m("ParamBodyAngleX", -.756 * k),
	m("ParamBodyAngleZ", -.99 * k),
	m("ParamAngleX", -.008 * 18 * k),
	m("ParamBodyPosX", -9.5 * k, { clamp: 8 }),
	s("shakeX", -16 * k)
];
const DEFAULT_PHYSICS_CHAINS = [
	{
		id: "hair_front",
		nodes: [node(.8, .95, 6.4, 52, 1)],
		angle: [...headTilt(.68), s("breeze1", .75)],
		move: hairMove(.85),
		springs: "user",
		stiffness: 1,
		damping: 1,
		intensity: "none",
		tuning: "hair",
		outputs: [{
			param: "ParamHairFront",
			node: 0
		}]
	},
	{
		id: "hair_side",
		nodes: [node(.95, 1, 5.5, 46, .85), node(1.25, 1.15, 4.4, 36, 1.15)],
		angle: [...headTilt(1), s("breeze1", 1)],
		move: hairMove(1.15),
		springs: "user",
		stiffness: 1,
		damping: 1,
		intensity: "none",
		tuning: "hair",
		outputs: [{
			param: "ParamHairSide1",
			node: 0
		}, {
			param: "ParamHairSide2",
			node: 1
		}]
	},
	{
		id: "hair_back",
		nodes: [node(1.15, .92, 5, 38, .85), node(1.45, 1.1, 4, 30, 1.15)],
		angle: [
			...headTilt(.92),
			a("ParamAngleX", -.25 / 30),
			s("breeze2", 1)
		],
		move: hairMove(.95),
		springs: "user",
		stiffness: 1,
		damping: 1,
		intensity: "none",
		tuning: "hair",
		outputs: [{
			param: "ParamHairBack1",
			node: 0
		}, {
			param: "ParamHairBack2",
			node: 1
		}]
	},
	{
		id: "ahoge",
		nodes: [node(.65, 1.45, 3.6, 68, 1.15)],
		angle: [
			...headTilt(.85),
			s("breeze1", 1.6),
			a("ParamEyeLSmile", .1),
			a("ParamEyeRSmile", .1),
			a("ParamEyeStarry", .28)
		],
		move: [
			m("ParamAngleX", -.432),
			m("ParamAngleZ", -.038 * 18),
			m("ParamAngleY", .022 * 18),
			m("ParamBodyPosX", -9, { clamp: 8 }),
			m("ParamBodyPosY", 6.5, { clamp: 8 }),
			m("ParamBodyPosZ", 3.2, { clamp: 8 }),
			s("shakeX", -16),
			s("shakeY", 14)
		],
		springs: "user",
		stiffness: 1,
		damping: 1,
		intensity: "none",
		tuning: "hair",
		outputs: [{
			param: "ParamAhoge",
			node: 0
		}]
	},
	{
		id: "cat_ear",
		nodes: [node(.6, 1.25, 5.4, 88, 1)],
		angle: [a("ParamBreath", .14), s("gravityY", .16)],
		move: [
			m("ParamAngleY", -.72),
			m("ParamAngleZ", .28, { abs: true }),
			m("ParamBodyPosY", 7.5, { clamp: 8 }),
			m("ParamBodyPosZ", 3.8, { clamp: 8 }),
			s("shakeY", 14)
		],
		springs: "user",
		stiffness: 1,
		damping: 1,
		intensity: "ear",
		outputs: [{
			param: "ParamCatEarBounce",
			node: 0
		}]
	},
	{
		id: "eye_jelly_x",
		nodes: [node(.55, 1.35, 4.2, 95, 1)],
		angle: [],
		move: [
			m("ParamEyeBallX", -.95 * 18),
			m("ParamAngleX", -.016 * 18),
			m("ParamAngleZ", -.018 * 18),
			m("ParamBodyPosX", -5, { clamp: 8 }),
			s("shakeX", -12)
		],
		springs: "fixed",
		stiffness: 1,
		damping: .85,
		intensity: "jelly",
		outputs: [{
			param: "ParamEyeJellyX",
			node: 0
		}]
	},
	{
		id: "eye_jelly_y",
		nodes: [node(.55, 1.45, 4, 98, 1)],
		angle: [],
		move: [
			m("ParamEyeBallY", -.95 * 18),
			m("ParamAngleY", .018 * 18),
			m("ParamEyeLOpen", 9.9 / 2),
			m("ParamEyeROpen", 9.9 / 2),
			m("ParamBodyPosY", 4.5, { clamp: 8 }),
			m("ParamBodyPosZ", 2.2, { clamp: 8 }),
			s("shakeY", 12)
		],
		springs: "fixed",
		stiffness: 1,
		damping: .85,
		intensity: "jelly",
		outputs: [{
			param: "ParamEyeJellyY",
			node: 0
		}]
	},
	{
		id: "lash_wiggle",
		nodes: [node(.45, 1.5, 5.8, 120, 1)],
		angle: [],
		move: [
			m("ParamEyeLOpen", 11.52 / 2),
			m("ParamEyeROpen", 11.52 / 2),
			m("ParamAngleZ", -.288)
		],
		springs: "fixed",
		stiffness: 1,
		damping: 1,
		intensity: "jelly",
		outputs: [{
			param: "ParamLashWiggle",
			node: 0
		}]
	},
	{
		id: "skirt",
		nodes: [node(1.45, .95, 4.3, 32, 1.05)],
		angle: [...bodyTilt(1), s("breeze2", .65)],
		move: clothMove(1),
		springs: "user",
		stiffness: .9,
		damping: 1,
		intensity: "cloth",
		outputs: [{
			param: "ParamSkirtSway",
			node: 0
		}]
	},
	{
		id: "ribbon",
		nodes: [node(1.1, 1.15, 3.8, 34, .85), node(1.4, 1.35, 3.1, 26, 1.2)],
		angle: [...bodyTilt(1.15), s("breeze1", 1.25)],
		move: clothMove(1.32),
		springs: "user",
		stiffness: .85,
		damping: .92,
		intensity: "cloth",
		outputs: [{
			param: "ParamRibbonSway",
			node: 1
		}]
	},
	{
		id: "tail",
		nodes: [
			node(1.05, .9, 3.4, 28, .85),
			node(1.35, 1.15, 2.8, 22, 1.05),
			node(1.65, 1.35, 2.3, 17, 1.2)
		],
		angle: [
			a("ParamBodyAngleZ", .48 / 12),
			a("ParamBodyAngleX", -.25 / 15),
			s("gravityX", .65),
			s("aquatic", 1)
		],
		move: [
			m("ParamBodyAngleX", -.768),
			m("ParamBodyAngleZ", -.832),
			m("ParamBodyPosX", -8.5, { clamp: 8 }),
			s("shakeX", -14)
		],
		springs: "user",
		stiffness: .78,
		damping: .82,
		intensity: "cloth",
		outputs: [{
			param: "ParamTailSway",
			node: 2,
			clamp: 1.2
		}]
	}
];
// src/characters/parseRig.ts
/**
* Thrown when a rig section has problems. Lists every problem found in that section at once
* (each with its field path), so an author can fix them all in one pass.
*/
var RigValidationError = class extends Error {
	issues;
	constructor(issues) {
		super(`rig.json has ${issues.length} problem${issues.length === 1 ? "" : "s"}:\n` + issues.map((i) => `- ${i.path}: ${i.message}`).join("\n"));
		this.name = "RigValidationError";
		this.issues = issues;
	}
};
/** Runs fn; on failure records its issue(s) under path instead of stopping. */
function collect(issues, path, fn) {
	try {
		fn();
		return true;
	} catch (e) {
		if (e instanceof RigValidationError) issues.push(...e.issues);
		else issues.push({
			path,
			message: e.message
		});
		return false;
	}
}
function isRecord(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function asNumber(v, field) {
	if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`Invalid numeric field "${field}" in rig.json`);
	return v;
}
function asString(v, field) {
	if (typeof v !== "string" || v.length === 0) throw new Error(`Invalid string field "${field}" in rig.json`);
	return v;
}
function asPair(v, field) {
	if (!Array.isArray(v) || v.length < 2) throw new Error(`Invalid coordinate pair "${field}" in rig.json`);
	return [asNumber(v[0], `${field}[0]`), asNumber(v[1], `${field}[1]`)];
}
function toCanvasPixels(pair, width, height) {
	if (pair[0] <= 1.5 && pair[1] <= 1.5) return [pair[0] * width, pair[1] * height];
	return [pair[0], pair[1]];
}
/** parts[].mesh: { vertices: [x, y, ...] canvas px inside the part box, triangles, hash }. */
function parsePartMesh(raw, label, bounds) {
	if (!isRecord(raw)) throw new Error(`Invalid "${label}": expected { vertices, triangles, hash }`);
	const { vertices, triangles, hash } = raw;
	if (!Array.isArray(vertices) || vertices.length < 6 || vertices.length % 2 || !vertices.every((v) => typeof v === "number" && Number.isFinite(v))) throw new Error(`Invalid "${label}.vertices": expected x, y pairs of numbers (at least 3 points)`);
	const n = vertices.length / 2;
	if (n > 65535) throw new Error(`Invalid "${label}.vertices": ${n} points, at most 65535`);
	for (let i = 0; i < n; i++) {
		const x = vertices[2 * i], y = vertices[2 * i + 1];
		if (x < bounds.x - .5 || x > bounds.x + bounds.w + .5 || y < bounds.y - .5 || y > bounds.y + bounds.h + .5) throw new Error(`Invalid "${label}.vertices": point ${i} (${x}, ${y}) is outside the part box ${bounds.x},${bounds.y} ${bounds.w}x${bounds.h}`);
	}
	if (!Array.isArray(triangles) || !triangles.length || triangles.length % 3 || !triangles.every((t) => Number.isInteger(t) && t >= 0 && t < n)) throw new Error(`Invalid "${label}.triangles": expected index triples, each below ${n}`);
	const want = meshHash(vertices, triangles);
	if (hash !== want) throw new Error(`"${label}.hash" is ${JSON.stringify(hash)} but the vertices and triangles hash to "${want}": regenerate the mesh in the tool that made the rig (data written against the old mesh no longer fits)`);
	return {
		vertices,
		triangles,
		hash: want
	};
}
const VALID_GROUPS = new Set(PART_GROUPS);
function fnv1aHash(str) {
	let h = 2166136261;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(16).padStart(8, "0");
}
/** Torso layers that can host a chest region (the parts the bust field deforms). */
const FACE_TURN_SHAPE_LIMITS = {
	farEye: [0, .6],
	tiltLevel: [-.3, .3],
	tiltUp: [0, 2],
	tiltDown: [0, 2],
	foreheadUp: [0, .6],
	lowerDown: [0, .6],
	bow: [0, 3],
	mouthBow: [0, .15],
	neckUp: [0, .5],
	jawShadowUp: [0, 2],
	sideHairNear: [0, .5],
	pitchExtra: [0, .6],
	pitchExtraDown: [0, .6],
	mouthDown: [0, .3],
	neckFlareUp: [0, 2],
	neckHang: [0, 1],
	eyeInside: [0, 1],
	eyeArch: [0, .2],
	eyeLidDown: [0, .4]
};
/** Reads faceTurn.shape, keeping only known numeric fields inside their limits. */
function parseFaceTurnShape(raw) {
	if (!isRecord(raw)) return void 0;
	const out = {};
	for (const [key, [lo, hi]] of Object.entries(FACE_TURN_SHAPE_LIMITS)) {
		const v = raw[key];
		if (typeof v === "number" && Number.isFinite(v)) out[key] = Math.max(lo, Math.min(hi, v));
	}
	return Object.keys(out).length ? out : void 0;
}
/** Reads faceTurn.place: known features only, each list complete and within 40 px. */
function parseFaceTurnPlace(raw) {
	if (!isRecord(raw)) return void 0;
	const list = (v, n) => Array.isArray(v) && v.length === n && v.every((k) => Number.isFinite(k)) ? v.map((k) => Math.max(-40, Math.min(40, k))) : void 0;
	const out = {};
	for (const key of [
		"eyes",
		"nose",
		"mouth"
	]) {
		const f = raw[key];
		if (!isRecord(f)) continue;
		const turn = list(f.turn, 3), drop = list(f.drop, 2), far = key === "eyes" ? list(f.far, 3) : void 0;
		const at = key === "nose" && Array.isArray(f.skin) ? f.skin : [];
		const skin = at.length === 3 && at.every((k) => Number.isFinite(k)) && at[2] > 0 ? at : void 0;
		const lineAbove = key === "nose" && typeof f.lineAbove === "number" && Number.isFinite(f.lineAbove) ? f.lineAbove : void 0;
		const turnEnd = typeof f.turnEnd === "number" && Number.isFinite(f.turnEnd) ? Math.max(0, Math.min(1.5, f.turnEnd)) : void 0;
		if (turn || drop || far) out[key] = {
			...turn && { turn },
			...turnEnd !== void 0 && { turnEnd },
			...drop && { drop },
			...far && { far },
			...skin && { skin },
			...lineAbove !== void 0 && { lineAbove }
		};
	}
	const j = raw.jaw;
	if (isRecord(j)) {
		const turn = list(j.turn, 3), above = list(j.above, 3);
		const { corner, below, across, lift } = j;
		if (turn && above?.every((k) => k > 0) && typeof corner === "number" && typeof below === "number" && typeof across === "number" && typeof lift === "number" && [
			corner,
			below,
			across,
			lift
		].every(Number.isFinite) && below > 0 && across > 0) {
			const reach = isRecord(j.hair) ? list(j.hair.out, 3) : void 0;
			const low = isRecord(j.hair) ? j.hair.below : void 0;
			const hair = reach?.every((k) => k > 0) && typeof low === "number" && low > 0 ? {
				out: reach,
				below: low
			} : void 0;
			out.jaw = {
				turn,
				above,
				corner,
				below,
				across,
				lift,
				...hair && { hair }
			};
		}
	}
	return Object.keys(out).length ? out : void 0;
}
function isBustTorsoPartId(id) {
	return id === "body_inner" || id.startsWith("body_") || id.startsWith("jacket_torso") || id.startsWith("bodice_");
}
/**
* Resolves the chest region for the local bust mesh-deformation field.
*
* Explicit `bust` blocks in rig.json win. They follow the same unit convention as the pivots:
* schema 2 = canvas pixels; schema 1 = normalized (points by W/H, radius by W/H).
* Without one, the region is estimated from the face landmarks (one "eye-to-neck" unit below
* the neck, slightly wider than the eyes) at a conservative amount, so community rigs still
* work. Rigs without any torso layer get null and the feature stays off.
* `"bust": false` or `null` turns it off explicitly; any other non-object value throws.
*/
function resolveRigBust(raw, schema, canvasWidth, canvasHeight, neckPivot, eyeLCenter, eyeRCenter, parts) {
	if (raw === false || raw === null) return null;
	if (raw !== void 0 && !isRecord(raw)) throw new Error("Invalid \"bust\" in rig.json: expected an object, false, or null");
	if (!parts.some((p) => isBustTorsoPartId(p.id))) return null;
	if (isRecord(raw)) {
		const left = asPair(raw.left, "bust.left");
		const right = asPair(raw.right, "bust.right");
		const radius = asPair(raw.radius, "bust.radius");
		const normalized = schema === 1 && left[0] <= 1.5 && left[1] <= 1.5 && right[0] <= 1.5 && right[1] <= 1.5;
		const sx = normalized ? canvasWidth : 1;
		const sy = normalized ? canvasHeight : 1;
		const rNorm = normalized && radius[0] <= 1.5 && radius[1] <= 1.5;
		const amountRaw = raw.amount === void 0 ? 1 : asNumber(raw.amount, "bust.amount");
		return {
			left: [left[0] * sx, left[1] * sy],
			right: [right[0] * sx, right[1] * sy],
			radius: [Math.max(4, radius[0] * (rNorm ? canvasWidth : 1)), Math.max(4, radius[1] * (rNorm ? canvasHeight : 1))],
			amount: Math.max(0, Math.min(2, amountRaw)),
			explicit: true
		};
	}
	const eyeY = (eyeLCenter[1] + eyeRCenter[1]) * .5;
	const headUnit = Math.max(24, neckPivot[1] - eyeY);
	const eyeHalf = Math.max(12, Math.abs(eyeLCenter[0] - eyeRCenter[0]) * .5);
	const leftSign = eyeLCenter[0] >= eyeRCenter[0] ? 1 : -1;
	const halfSep = eyeHalf * 1.2;
	const cy = neckPivot[1] + headUnit * 1.05;
	const rx = halfSep * .95;
	return {
		left: [neckPivot[0] + leftSign * halfSep, cy],
		right: [neckPivot[0] - leftSign * halfSep, cy],
		radius: [rx, rx * .92],
		amount: .6,
		explicit: false
	};
}
const isPoseKey = (key) => HEAD_9_AXIS_POSE_KEYS.includes(key);
/** A list of exactly `len` offsets in canvas pixels, none of them further than `maxAbsDelta` either way. */
function parseGrid16(raw, field, maxAbsDelta, len = 16) {
	if (!Array.isArray(raw) || raw.length !== len) throw new Error(`Invalid "${field}" in rig.json: expected a ${len}-number grid, got ${Array.isArray(raw) ? `${raw.length} numbers` : JSON.stringify(raw)?.slice(0, 40)}`);
	return raw.map((entry, i) => {
		const offset = asNumber(entry, `${field}[${i}]`);
		if (offset > maxAbsDelta || offset < -maxAbsDelta) throw new Error(`"${field}[${i}]": delta ${offset}px exceeds the ${maxAbsDelta}px a point may move`);
		return offset;
	});
}
/**
* One pose (keyform) of a deformer: `dx` and `dy` with one offset per point. A rotation deformer
* may add `angle` and `scale`; a control-net form may add `detail`, extra offsets for some of the
* `detailPoints` points of the lattice it is evaluated on.
*/
function readPose(raw, field, maxAbsDelta, len = 16, rotation = false, detailPoints = 0) {
	if (!isRecord(raw)) throw new Error(`"${field}" in rig.json must be an object holding dx and dy`);
	const known = [
		"dx",
		"dy",
		...rotation ? ["angle", "scale"] : [],
		...detailPoints > 0 ? ["detail"] : []
	];
	const stray = Object.keys(raw).find((key) => !known.includes(key));
	if (stray !== void 0) throw new Error(`Unknown key "${stray}" in "${field}"`);
	let angle;
	let scale;
	if (rotation && raw.angle !== void 0) {
		angle = asNumber(raw.angle, `${field}.angle`);
		if (Math.abs(angle) > 180) throw new Error(`Invalid "${field}.angle": expected -180..180 degrees`);
	}
	if (rotation && raw.scale !== void 0) {
		scale = asNumber(raw.scale, `${field}.scale`);
		if (scale < .1 || scale > 10) throw new Error(`Invalid "${field}.scale": expected 0.1..10`);
	}
	let detail;
	if (raw.detail !== void 0) {
		const d = raw.detail;
		const f = `${field}.detail`;
		if (!isRecord(d) || !Array.isArray(d.idx) || !Array.isArray(d.dx) || !Array.isArray(d.dy)) throw new Error(`Invalid "${f}": expected { idx, dx, dy } arrays`);
		if (d.dx.length !== d.idx.length || d.dy.length !== d.idx.length) throw new Error(`Invalid "${f}": idx, dx and dy must have the same length (${d.idx.length}, ${d.dx.length}, ${d.dy.length})`);
		const seen = /* @__PURE__ */ new Set();
		const idx = d.idx.map((v, i) => {
			if (!Number.isInteger(v) || v < 0 || v >= detailPoints) throw new Error(`Invalid "${f}.idx[${i}]": expected a lattice point index 0..${detailPoints - 1}, got ${JSON.stringify(v)}`);
			if (seen.has(v)) throw new Error(`Invalid "${f}.idx[${i}]": point ${v} is listed twice`);
			seen.add(v);
			return v;
		});
		detail = {
			idx,
			dx: parseGrid16(d.dx, `${f}.dx`, maxAbsDelta, idx.length),
			dy: parseGrid16(d.dy, `${f}.dy`, maxAbsDelta, idx.length)
		};
	}
	const dx = parseGrid16(raw.dx, `${field}.dx`, maxAbsDelta, len);
	const dy = parseGrid16(raw.dy, `${field}.dy`, maxAbsDelta, len);
	return Object.assign({
		dx,
		dy
	}, angle === void 0 ? null : { angle }, scale === void 0 ? null : { scale }, detail ? { detail } : null);
}
/**
* The poses an old rig writes straight into a deformer, under the nine head-pose names. Every key
* of `raw` that is not in `skip` has to be one of those names.
*/
function readOldPoses(raw, field, maxAbsDelta, skip, len, rotation) {
	const poses = {};
	for (const key of Object.keys(raw)) {
		if (skip.has(key) || raw[key] === void 0) continue;
		if (!isPoseKey(key)) throw new Error(`"${field}" has "${key}", which is not a head pose (${HEAD_9_AXIS_POSE_KEYS.join(", ")})`);
		poses[key] = readPose(raw[key], `${field}.${key}`, maxAbsDelta, len, rotation);
	}
	return poses;
}
const PARAM_DEFINITION_BY_ID = new Map(PARAM_DEFINITIONS.map((d) => [d.id, d]));
const KEYFORMS_KEYS = /* @__PURE__ */ new Set([
	"axes",
	"keys",
	"forms",
	"mirror",
	"interpolation"
]);
const MIRROR_DEFORMER_KEYS = /* @__PURE__ */ new Set([
	"id",
	"name",
	"parent",
	"parts",
	"mirrorOf",
	"bounds",
	"origin",
	"overrides"
]);
/**
* Parses a deformer's parameter-driven keyform grid. Axes must be registered parameters; keys
* ascend; forms hold one entry per key combination (first axis fastest), null = omitted.
*/
function parseKeyforms(raw, field, pointCount, rotation, maxAbsDelta, cols, rows, detailLattice) {
	if (!isRecord(raw)) throw new Error(`Invalid "${field}": expected an object with axes, keys and forms`);
	for (const key of Object.keys(raw)) if (!KEYFORMS_KEYS.has(key)) throw new Error(`Unknown key "${key}" in "${field}"`);
	const rawAxes = raw.axes;
	if (!Array.isArray(rawAxes) || rawAxes.length < 1 || rawAxes.length > 3) throw new Error(`Invalid "${field}.axes": expected 1..3 parameter ids`);
	const axes = [];
	const defaults = [];
	rawAxes.forEach((id, i) => {
		const def = typeof id === "string" ? PARAM_DEFINITION_BY_ID.get(id) : void 0;
		if (!def) throw new Error(`Unknown parameter ${JSON.stringify(id)} in "${field}.axes[${i}]"`);
		if (axes.includes(def.id)) throw new Error(`Duplicate parameter "${def.id}" in "${field}.axes"`);
		axes.push(def.id);
		defaults.push(def.defaultValue);
	});
	const rawKeys = raw.keys;
	if (!Array.isArray(rawKeys) || rawKeys.length !== axes.length) throw new Error(`Invalid "${field}.keys": expected one key list per axis (${axes.length})`);
	const keys = rawKeys.map((list, a) => {
		const f = `${field}.keys[${a}]`;
		if (!Array.isArray(list) || list.length < 1) throw new Error(`Invalid "${f}": expected a non-empty array`);
		const out = list.map((v, i) => asNumber(v, `${f}[${i}]`));
		for (let i = 1; i < out.length; i++) if (!(out[i] > out[i - 1])) throw new Error(`Invalid "${f}": keys must ascend (${out[i - 1]} then ${out[i]})`);
		return out;
	});
	const total = keyformCount(keys);
	const rawForms = raw.forms;
	if (!Array.isArray(rawForms) || rawForms.length !== total) throw new Error(`Invalid "${field}.forms": expected ${total} entries (${keys.map((k) => k.length).join(" x ")} keys), got ${Array.isArray(rawForms) ? rawForms.length : typeof rawForms}`);
	const formIssues = [];
	const forms = rawForms.map((form, i) => {
		if (form === null) return null;
		let pose = null;
		collect(formIssues, `${field}.forms[${i}]`, () => {
			pose = readPose(form, `${field}.forms[${i}]`, maxAbsDelta, pointCount, rotation, detailLattice ? (detailLattice[0] + 1) * (detailLattice[1] + 1) : 0);
		});
		return pose;
	});
	if (formIssues.length > 0) throw new RigValidationError(formIssues);
	if (raw.interpolation !== void 0 && raw.interpolation !== "linear" && raw.interpolation !== "extended") throw new Error(`Invalid "${field}.interpolation": expected "linear" or "extended"`);
	let kf = {
		axes,
		keys,
		defaults,
		forms,
		...raw.interpolation === "extended" ? { interpolation: "extended" } : {}
	};
	if (raw.mirror !== void 0) {
		if (typeof raw.mirror !== "boolean") throw new Error(`Invalid "${field}.mirror": expected true or false`);
		if (raw.mirror) {
			const res = fillSelfMirror(kf, cols, rows, rotation, detailLattice);
			if ("error" in res) throw new Error(`Invalid "${field}.mirror": ${res.error}`);
			kf = res.keyforms;
		}
	}
	try {
		compileKeyforms(kf, pointCount);
	} catch (e) {
		throw new Error(`Invalid "${field}": ${e.message}`);
	}
	return kf;
}
/**
* Parses a deformer list. 'legacy': head9Axis.deformers with 3x3 pose keys (converted to a
* keyform grid). 'keyforms': top-level deformers, each with a `keyforms` grid.
*/
function parseDeformerList(list, listField, partById, maxAbsDelta, mode, mirrorAxisX = 0, legacyInterpolation) {
	if (!Array.isArray(list)) throw new Error(`Invalid "${listField}" in rig.json: expected an array`);
	const deformers = [];
	const seenIds = /* @__PURE__ */ new Set();
	const boundPartIds = /* @__PURE__ */ new Set();
	const issues = [];
	list.forEach((rawDef, index) => {
		const rawId = isRecord(rawDef) && typeof rawDef.id === "string" ? rawDef.id : "";
		const at = `${listField}[${index}]`;
		const label = rawId ? `${at} (${rawId})` : at;
		const before = issues.length;
		collect(issues, label, () => parseOneDeformer(rawDef, index));
		for (let i = before; i < issues.length; i++) {
			const issue = issues[i];
			if (rawId && issue.path.startsWith(at) && !issue.path.startsWith(label)) issues[i] = {
				path: label + issue.path.slice(at.length),
				message: issue.message
			};
		}
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return deformers;
	function parseOneDeformer(rawDef, index) {
		const field = `${listField}[${index}]`;
		if (!isRecord(rawDef)) throw new Error(`Invalid "${field}": expected an object`);
		const id = rawDef.id;
		if (typeof id !== "string" || id.length === 0) throw new Error(`Invalid "${field}.id"`);
		if (seenIds.has(id)) throw new Error(`Duplicate deformer id "${id}" in "${listField}"`);
		seenIds.add(id);
		const parent = rawDef.parent;
		if (parent !== void 0 && (typeof parent !== "string" || !seenIds.has(parent) || parent === id)) throw new Error(`Invalid "${field}.parent": must name a deformer listed before it`);
		const name = rawDef.name;
		if (name !== void 0 && typeof name !== "string") throw new Error(`Invalid "${field}.name"`);
		if (!Array.isArray(rawDef.parts) || rawDef.parts.some((p) => typeof p !== "string")) throw new Error(`Invalid "${field}.parts": expected an array of part IDs`);
		for (const partId of rawDef.parts) {
			const part = partById.get(partId);
			if (!part) throw new Error(`Unknown part "${partId}" in "${field}.parts"`);
			const { role } = resolveRole(part);
			if (!headDeformerMayCarry(role) && !part.rideHead) throw new Error(`Part "${partId}" has role "${role}", which follows the body; deformer "${id}" moves with the head and cannot carry it (a neck that should stretch with the head: set "rideHead": true on the part)`);
			if (boundPartIds.has(partId)) throw new Error(`Part "${partId}" is bound to more than one deformer`);
			boundPartIds.add(partId);
		}
		if (mode === "keyforms" && rawDef.mirrorOf !== void 0) {
			parseMirroredDeformer(rawDef, field, id, name, parent);
			return;
		}
		if (!isRecord(rawDef.bounds)) throw new Error(`Invalid "${field}.bounds": expected an object`);
		const b = rawDef.bounds;
		const bounds = {
			x: asNumber(b.x, `${field}.bounds.x`),
			y: asNumber(b.y, `${field}.bounds.y`),
			w: asNumber(b.w, `${field}.bounds.w`),
			h: asNumber(b.h, `${field}.bounds.h`)
		};
		if (bounds.w <= 0 || bounds.h <= 0) throw new Error(`Invalid "${field}.bounds": w and h must be positive`);
		let lattice;
		if (rawDef.lattice !== void 0) {
			const l = rawDef.lattice;
			if (!Array.isArray(l) || l.length !== 2 || l.some((n) => !Number.isInteger(n) || n < 1 || n > 16)) throw new Error(`Invalid "${field}.lattice": expected [columns, rows] integers in 1..16`);
			lattice = [l[0], l[1]];
		}
		const type = rawDef.type;
		if (type !== void 0 && type !== "warp" && type !== "rotation") throw new Error(`Invalid "${field}.type": expected "warp" or "rotation"`);
		const rotation = type === "rotation";
		let origin;
		if (rotation) {
			if (lattice) throw new Error(`Invalid "${field}": a rotation deformer has no lattice`);
			const o = rawDef.origin;
			if (!Array.isArray(o) || o.length !== 2) throw new Error(`Invalid "${field}.origin": expected [x, y]`);
			origin = [asNumber(o[0], `${field}.origin[0]`), asNumber(o[1], `${field}.origin[1]`)];
		} else if (rawDef.origin !== void 0) throw new Error(`Invalid "${field}.origin": only rotation deformers have an origin`);
		const len = rotation ? 1 : lattice ? (lattice[0] + 1) * (lattice[1] + 1) : 16;
		let gridSet = {};
		let keyforms;
		let control;
		let controlKeyforms;
		if (mode === "legacy") {
			gridSet = readOldPoses(rawDef, field, maxAbsDelta, DEFORMER_META_KEYS, len, rotation);
			keyforms = legacyPosesToKeyforms(gridSet);
			if (legacyInterpolation) keyforms = {
				...keyforms,
				interpolation: legacyInterpolation
			};
		} else {
			for (const key of Object.keys(rawDef)) if (!DEFORMER_META_KEYS.has(key) && key !== "keyforms" && key !== "control") throw new Error(`Unknown key "${key}" in "${field}"`);
			if (rawDef.control !== void 0) {
				const c = rawDef.control;
				if (rotation) throw new Error(`Invalid "${field}.control": a rotation deformer has no control grid`);
				if (!lattice) throw new Error(`Invalid "${field}.control": needs a "lattice" (the evaluation grid it is sampled onto)`);
				if (!Array.isArray(c) || c.length !== 2 || c.some((n) => !Number.isInteger(n) || n < 1 || n > 6)) throw new Error(`Invalid "${field}.control": expected [u, v] degrees in 1..6, got ${JSON.stringify(c)}`);
				if (c[0] > lattice[0] || c[1] > lattice[1]) throw new Error(`Invalid "${field}.control": [${c.join(", ")}] is finer than the lattice [${lattice.join(", ")}]`);
				control = [c[0], c[1]];
				controlKeyforms = parseKeyforms(rawDef.keyforms, `${field}.keyforms`, (control[0] + 1) * (control[1] + 1), false, maxAbsDelta, control[0], control[1], lattice);
				keyforms = expandKeyforms(controlKeyforms, lattice[0], lattice[1], control[0], control[1]);
			} else keyforms = parseKeyforms(rawDef.keyforms, `${field}.keyforms`, len, rotation, maxAbsDelta, rotation ? 1 : lattice ? lattice[0] : 3, rotation ? 1 : lattice ? lattice[1] : 3);
		}
		deformers.push({
			...gridSet,
			...lattice ? { lattice } : {},
			...rotation ? {
				type: "rotation",
				origin
			} : {},
			id,
			...name !== void 0 ? { name } : {},
			...parent !== void 0 ? { parent } : {},
			parts: [...rawDef.parts],
			bounds,
			keyforms,
			...control ? {
				control,
				controlKeyforms
			} : {}
		});
	}
	/**
	* A deformer that is the mirror image of an earlier one (eye_L from eye_R): same lattice and
	* type, keyforms mirrored (axes mapped, x deltas flipped), box and origin mirrored across the
	* rig's mirror line unless given. `overrides` replaces single forms of the mirrored grid.
	*/
	function parseMirroredDeformer(rawDef, field, id, name, parent) {
		const extra = Object.keys(rawDef).filter((key) => !MIRROR_DEFORMER_KEYS.has(key));
		if (extra.length > 0) throw new Error(`Unknown key${extra.length > 1 ? "s" : ""} ${extra.map((k) => `"${k}"`).join(", ")} in "${field}": a mirrored deformer takes ${[...MIRROR_DEFORMER_KEYS].join(", ")}; its shape comes from mirrorOf, so change single forms with overrides`);
		const srcId = rawDef.mirrorOf;
		const src = typeof srcId === "string" ? deformers.find((d) => d.id === srcId) : void 0;
		if (!src || !src.keyforms) throw new Error(`Invalid "${field}.mirrorOf": must name a deformer listed before it, got ${JSON.stringify(srcId)}`);
		if (src.mirrorOf) throw new Error(`Invalid "${field}.mirrorOf": "${src.id}" is itself a mirror; mirror its source "${src.mirrorOf}"`);
		const rotation = src.type === "rotation";
		const cols = rotation ? 1 : src.lattice ? src.lattice[0] : 3;
		const rows = rotation ? 1 : src.lattice ? src.lattice[1] : 3;
		const len = rotation ? 1 : (cols + 1) * (rows + 1);
		let bounds;
		if (rawDef.bounds !== void 0) {
			if (!isRecord(rawDef.bounds)) throw new Error(`Invalid "${field}.bounds": expected an object`);
			const b = rawDef.bounds;
			bounds = {
				x: asNumber(b.x, `${field}.bounds.x`),
				y: asNumber(b.y, `${field}.bounds.y`),
				w: asNumber(b.w, `${field}.bounds.w`),
				h: asNumber(b.h, `${field}.bounds.h`)
			};
			if (bounds.w <= 0 || bounds.h <= 0) throw new Error(`Invalid "${field}.bounds": w and h must be positive`);
		} else bounds = {
			x: 2 * mirrorAxisX - src.bounds.x - src.bounds.w,
			y: src.bounds.y,
			w: src.bounds.w,
			h: src.bounds.h
		};
		let origin;
		if (rotation) origin = rawDef.origin !== void 0 ? asPair(rawDef.origin, `${field}.origin`) : [2 * mirrorAxisX - src.origin[0], src.origin[1]];
		else if (rawDef.origin !== void 0) throw new Error(`Invalid "${field}.origin": only rotation deformers have an origin`);
		const ctrl = src.control;
		const authorLen = ctrl ? (ctrl[0] + 1) * (ctrl[1] + 1) : len;
		const mirrored = ctrl ? mirrorKeyforms(src.controlKeyforms, ctrl[0], ctrl[1], false, (p) => PARAM_DEFINITION_BY_ID.get(p)?.defaultValue ?? 0, src.lattice) : mirrorKeyforms(src.keyforms, cols, rows, rotation, (p) => PARAM_DEFINITION_BY_ID.get(p)?.defaultValue ?? 0);
		const forms = [...mirrored.forms];
		if (rawDef.overrides !== void 0) {
			if (!isRecord(rawDef.overrides)) throw new Error(`Invalid "${field}.overrides": expected { "<form index>": form }`);
			const issues = [];
			for (const [k, v] of Object.entries(rawDef.overrides)) {
				const i = Number(k);
				const at = `${field}.overrides.${k}`;
				if (!Number.isInteger(i) || i < 0 || i >= forms.length) {
					issues.push({
						path: at,
						message: `form index must be 0..${forms.length - 1} (${mirrored.keys.map((x) => x.length).join(" x ")} keys)`
					});
					continue;
				}
				collect(issues, at, () => {
					forms[i] = v === null ? null : readPose(v, at, maxAbsDelta, authorLen, rotation, ctrl ? len : 0);
				});
			}
			if (issues.length > 0) throw new RigValidationError(issues);
		}
		const authored = {
			...mirrored,
			forms
		};
		const keyforms = ctrl ? expandKeyforms(authored, cols, rows, ctrl[0], ctrl[1]) : authored;
		try {
			compileKeyforms(authored, authorLen);
		} catch (e) {
			throw new Error(`Invalid "${field}": ${e.message}`);
		}
		deformers.push({
			...src.lattice ? { lattice: src.lattice } : {},
			...rotation ? {
				type: "rotation",
				origin
			} : {},
			id,
			...name !== void 0 ? { name } : {},
			...parent !== void 0 ? { parent } : {},
			parts: [...rawDef.parts],
			bounds,
			keyforms,
			...ctrl ? {
				control: ctrl,
				controlKeyforms: authored
			} : {},
			mirrorOf: src.id
		});
	}
}
const PHYSICS_ROOT_KEYS = /* @__PURE__ */ new Set(["chains", "fps"]);
const PHYSICS_CHAIN_KEYS = /* @__PURE__ */ new Set([
	"id",
	"nodes",
	"angle",
	"move",
	"springs",
	"stiffness",
	"damping",
	"intensity",
	"tuning",
	"outputs",
	"limit",
	"mix"
]);
const PHYSICS_NODE_KEYS = [
	"length",
	"reaction",
	"damping",
	"stiffness",
	"scale"
];
const PHYSICS_SIGNAL_SET = new Set(PHYSICS_SIGNALS);
const PHYSICS_INTENSITIES = /* @__PURE__ */ new Set([
	"none",
	"cloth",
	"jelly",
	"ear"
]);
/** More segments than this swing the last one too hard; split into chains instead. */
const PHYSICS_MAX_NODES = 4;
function parsePhysicsTerm(raw, field, kind) {
	if (!isRecord(raw)) throw new Error(`Invalid "${field}": expected an object with param or signal, and weight`);
	const allowed = kind === "angle" ? [
		"param",
		"signal",
		"weight",
		"center"
	] : [
		"param",
		"signal",
		"weight",
		"clamp",
		"abs"
	];
	for (const key of Object.keys(raw)) if (!allowed.includes(key)) throw new Error(`Unknown key "${key}" in "${field}" (${kind} terms take ${allowed.join(", ")})`);
	if (raw.param === void 0 === (raw.signal === void 0)) throw new Error(`Invalid "${field}": give exactly one of "param" or "signal"`);
	if (raw.param !== void 0 && (typeof raw.param !== "string" || !PARAM_DEFINITION_BY_ID.has(raw.param))) throw new Error(`Unknown parameter ${JSON.stringify(raw.param)} in "${field}.param"`);
	if (raw.signal !== void 0 && (typeof raw.signal !== "string" || !PHYSICS_SIGNAL_SET.has(raw.signal))) throw new Error(`Unknown signal ${JSON.stringify(raw.signal)} in "${field}.signal"; expected one of ${PHYSICS_SIGNALS.join(", ")}`);
	const weight = asNumber(raw.weight, `${field}.weight`);
	const term = raw.param !== void 0 ? {
		param: raw.param,
		weight
	} : {
		signal: raw.signal,
		weight
	};
	if (raw.center !== void 0) term.center = asNumber(raw.center, `${field}.center`);
	if (raw.clamp !== void 0) {
		const clamp = asNumber(raw.clamp, `${field}.clamp`);
		if (!(clamp > 0)) throw new Error(`Invalid "${field}.clamp": expected a positive number, got ${clamp}`);
		term.clamp = clamp;
	}
	if (raw.abs !== void 0) {
		if (typeof raw.abs !== "boolean") throw new Error(`Invalid "${field}.abs": expected true or false`);
		term.abs = raw.abs;
	}
	return term;
}
/**
* Parses rig.json `physics` ({ chains: [...] }). Every problem is reported at once. A chain that
* reads another chain's output must be listed after it.
*/
function parsePhysics(raw) {
	if (raw === void 0 || raw === null) return null;
	if (!isRecord(raw)) throw new Error("Invalid \"physics\" in rig.json: expected an object with \"chains\"");
	for (const key of Object.keys(raw)) if (!PHYSICS_ROOT_KEYS.has(key)) throw new Error(`Unknown key "${key}" in "physics"`);
	if (!Array.isArray(raw.chains)) throw new Error("Invalid \"physics.chains\": expected an array");
	const issues = [];
	if (raw.fps !== void 0 && !(typeof raw.fps === "number" && raw.fps >= 30 && raw.fps <= 120)) issues.push({
		path: "physics.fps",
		message: `"physics.fps": expected 30..120 steps per second, got ${JSON.stringify(raw.fps)}`
	});
	const chains = [];
	const ids = /* @__PURE__ */ new Set();
	const writtenBy = /* @__PURE__ */ new Map();
	raw.chains.forEach((rawChain, ci) => {
		const rawId = isRecord(rawChain) && typeof rawChain.id === "string" ? rawChain.id : "";
		const field = `physics.chains[${ci}]`;
		const label = rawId ? `${field} (${rawId})` : field;
		collect(issues, label, () => {
			if (!isRecord(rawChain)) throw new Error(`Invalid "${field}": expected an object`);
			for (const key of Object.keys(rawChain)) if (!PHYSICS_CHAIN_KEYS.has(key)) throw new Error(`Unknown key "${key}" in "${field}"`);
			if (!rawId) throw new Error(`Invalid "${field}.id": expected a non-empty string`);
			if (ids.has(rawId)) throw new Error(`Duplicate physics chain id "${rawId}"`);
			ids.add(rawId);
			const chainIssues = [];
			if (!Array.isArray(rawChain.nodes) || rawChain.nodes.length < 1 || rawChain.nodes.length > PHYSICS_MAX_NODES) throw new Error(`Invalid "${field}.nodes": expected 1..${PHYSICS_MAX_NODES} segments, got ${Array.isArray(rawChain.nodes) ? rawChain.nodes.length : typeof rawChain.nodes}`);
			const nodes = [];
			rawChain.nodes.forEach((rawNode, ni) => {
				const nf = `${field}.nodes[${ni}]`;
				collect(chainIssues, `${label}.nodes[${ni}]`, () => {
					if (!isRecord(rawNode)) throw new Error(`Invalid "${nf}": expected an object`);
					for (const key of Object.keys(rawNode)) if (!PHYSICS_NODE_KEYS.includes(key)) throw new Error(`Unknown key "${key}" in "${nf}" (segments take ${PHYSICS_NODE_KEYS.join(", ")})`);
					const n = Object.fromEntries(PHYSICS_NODE_KEYS.map((k) => [k, asNumber(rawNode[k], `${nf}.${k}`)]));
					if (!(n.length > 0)) throw new Error(`Invalid "${nf}.length": expected > 0, got ${n.length}`);
					if (!(n.stiffness > 0)) throw new Error(`Invalid "${nf}.stiffness": expected > 0, got ${n.stiffness}`);
					if (n.damping < 0) throw new Error(`Invalid "${nf}.damping": expected >= 0, got ${n.damping}`);
					if (n.reaction < 0) throw new Error(`Invalid "${nf}.reaction": expected >= 0, got ${n.reaction}`);
					nodes.push(n);
				});
			});
			const terms = (kind) => {
				const list = rawChain[kind];
				if (list === void 0) return [];
				if (!Array.isArray(list)) {
					chainIssues.push({
						path: `${label}.${kind}`,
						message: "expected an array of terms"
					});
					return [];
				}
				const out = [];
				list.forEach((t, ti) => collect(chainIssues, `${label}.${kind}[${ti}]`, () => out.push(parsePhysicsTerm(t, `${field}.${kind}[${ti}]`, kind))));
				return out;
			};
			const angle = terms("angle");
			const move = terms("move");
			const springs = rawChain.springs ?? "user";
			if (springs !== "user" && springs !== "fixed") chainIssues.push({
				path: `${label}.springs`,
				message: `expected "user" or "fixed", got ${JSON.stringify(springs)}`
			});
			const mult = (key) => {
				if (rawChain[key] === void 0) return 1;
				const v = typeof rawChain[key] === "number" ? rawChain[key] : NaN;
				if (!(v > 0)) chainIssues.push({
					path: `${label}.${key}`,
					message: `expected a positive multiplier, got ${JSON.stringify(rawChain[key])}`
				});
				return v;
			};
			const stiffness = mult("stiffness");
			const damping = mult("damping");
			const intensity = rawChain.intensity ?? "none";
			if (typeof intensity !== "string" || !PHYSICS_INTENSITIES.has(intensity)) chainIssues.push({
				path: `${label}.intensity`,
				message: `expected one of ${[...PHYSICS_INTENSITIES].join(", ")}, got ${JSON.stringify(intensity)}`
			});
			if (rawChain.limit !== void 0 && !(typeof rawChain.limit === "number" && rawChain.limit > 0)) chainIssues.push({
				path: `${label}.limit`,
				message: `expected a positive number, got ${JSON.stringify(rawChain.limit)}`
			});
			if (rawChain.mix !== void 0 && !(typeof rawChain.mix === "number" && rawChain.mix >= 0 && rawChain.mix <= 1)) chainIssues.push({
				path: `${label}.mix`,
				message: `expected 0..1, got ${JSON.stringify(rawChain.mix)}`
			});
			if (rawChain.tuning !== void 0 && rawChain.tuning !== "hair") chainIssues.push({
				path: `${label}.tuning`,
				message: `expected "hair" or nothing, got ${JSON.stringify(rawChain.tuning)}`
			});
			const outputs = [];
			if (!Array.isArray(rawChain.outputs) || rawChain.outputs.length === 0) chainIssues.push({
				path: `${label}.outputs`,
				message: "expected at least one output"
			});
			else rawChain.outputs.forEach((o, oi) => {
				collect(chainIssues, `${label}.outputs[${oi}]`, () => {
					const of = `${field}.outputs[${oi}]`;
					if (!isRecord(o)) throw new Error(`Invalid "${of}": expected { param, node }`);
					for (const key of Object.keys(o)) if (key !== "param" && key !== "node" && key !== "clamp") throw new Error(`Unknown key "${key}" in "${of}"`);
					const def = typeof o.param === "string" ? PARAM_DEFINITION_BY_ID.get(o.param) : void 0;
					if (!def) throw new Error(`Unknown parameter ${JSON.stringify(o.param)} in "${of}.param"`);
					if (!def.readOnlyPhysics) throw new Error(`"${of}.param": ${def.id} is not a physics output parameter (physics only writes sway parameters)`);
					const nodeIndex = o.node;
					const segments = rawChain.nodes.length;
					if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= segments) throw new Error(`Invalid "${of}.node": expected a segment index 0..${segments - 1}, got ${JSON.stringify(nodeIndex)}`);
					const other = writtenBy.get(def.id);
					if (other) throw new Error(`"${of}.param": ${def.id} is already written by chain "${other}"`);
					writtenBy.set(def.id, rawId);
					const out = {
						param: def.id,
						node: nodeIndex
					};
					if (o.clamp !== void 0) out.clamp = asNumber(o.clamp, `${of}.clamp`);
					outputs.push(out);
				});
			});
			for (const t of [...angle, ...move]) {
				if (t.param && writtenBy.has(t.param) && writtenBy.get(t.param) !== rawId) continue;
				if (t.param && PARAM_DEFINITION_BY_ID.get(t.param)?.readOnlyPhysics && !writtenBy.has(t.param)) {
					const later = raw.chains.slice(ci + 1).find((c) => isRecord(c) && Array.isArray(c.outputs) && c.outputs.some((o) => isRecord(o) && o.param === t.param));
					if (later) chainIssues.push({
						path: label,
						message: `reads ${t.param}, which chain "${String(later.id)}" writes; list "${String(later.id)}" before "${rawId}"`
					});
				}
			}
			if (chainIssues.length > 0) throw new RigValidationError(chainIssues);
			chains.push({
				id: rawId,
				nodes,
				angle,
				move,
				springs,
				stiffness,
				damping,
				intensity,
				...rawChain.tuning === "hair" ? { tuning: "hair" } : {},
				...typeof rawChain.limit === "number" ? { limit: rawChain.limit } : {},
				...typeof rawChain.mix === "number" ? { mix: rawChain.mix } : {},
				outputs
			});
		});
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return chains;
}
const EXPRESSION_KEYS = /* @__PURE__ */ new Set([
	"id",
	"name",
	"nameZh",
	"accent",
	"description",
	"params"
]);
const VISEME_IDS = [
	"REST",
	"A",
	"I",
	"U",
	"E",
	"O"
];
const VISEME_KEYS = /* @__PURE__ */ new Set([
	"id",
	"label",
	"kana",
	"params"
]);
/** Parameter values of an expression or mouth shape: registered, settable, finite. */
function parsePoseParams(raw, field, issues, label) {
	const out = {};
	if (!isRecord(raw) || Object.keys(raw).length === 0) {
		issues.push({
			path: `${label}.params`,
			message: "expected an object of parameter values"
		});
		return out;
	}
	for (const [id, value] of Object.entries(raw)) {
		const def = PARAM_DEFINITION_BY_ID.get(id);
		if (!def) {
			issues.push({
				path: `${label}.params.${id}`,
				message: `unknown parameter "${id}"`
			});
			continue;
		}
		if (def.readOnlyPhysics) {
			issues.push({
				path: `${label}.params.${id}`,
				message: `${id} is written by physics; an expression cannot set it`
			});
			continue;
		}
		if (typeof value !== "number" || !Number.isFinite(value)) {
			issues.push({
				path: `${label}.params.${id}`,
				message: `expected a number, got ${JSON.stringify(value)}`
			});
			continue;
		}
		out[id] = value;
	}
	return out;
}
/** rig.json `expressions`: the character's own expression list (order = hotkeys 1..9). */
function parseExpressions(raw) {
	if (raw === void 0 || raw === null) return null;
	if (!Array.isArray(raw) || raw.length === 0) throw new Error("Invalid \"expressions\": expected a non-empty array");
	const issues = [];
	const out = [];
	const ids = /* @__PURE__ */ new Set();
	raw.forEach((e, i) => {
		const rawId = isRecord(e) && typeof e.id === "string" ? e.id : "";
		const label = rawId ? `expressions[${i}] (${rawId})` : `expressions[${i}]`;
		if (!isRecord(e)) {
			issues.push({
				path: label,
				message: "expected an object"
			});
			return;
		}
		for (const key of Object.keys(e)) if (!EXPRESSION_KEYS.has(key)) issues.push({
			path: label,
			message: `unknown key "${key}" (expressions take ${[...EXPRESSION_KEYS].join(", ")})`
		});
		if (!rawId) issues.push({
			path: label,
			message: "expected a non-empty \"id\""
		});
		else if (ids.has(rawId)) issues.push({
			path: label,
			message: `duplicate expression id "${rawId}"`
		});
		ids.add(rawId);
		for (const key of ["name", "nameZh"]) if (typeof e[key] !== "string" || e[key].length === 0) issues.push({
			path: `${label}.${key}`,
			message: "expected a non-empty string"
		});
		if (e.accent !== void 0 && (typeof e.accent !== "string" || !/^#[0-9a-fA-F]{6}$/.test(e.accent))) issues.push({
			path: `${label}.accent`,
			message: `expected a colour like "#3BA0F2", got ${JSON.stringify(e.accent)}`
		});
		const params = parsePoseParams(e.params, `${label}.params`, issues, label);
		out.push({
			id: rawId,
			name: String(e.name ?? ""),
			nameZh: String(e.nameZh ?? ""),
			accent: typeof e.accent === "string" ? e.accent : "#2E66E5",
			description: typeof e.description === "string" ? e.description : "",
			params
		});
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return out;
}
/** rig.json `visemes`: exactly the mouth shapes REST, A, I, U, E, O (buttons and lip sync use them). */
function parseVisemes(raw) {
	if (raw === void 0 || raw === null) return null;
	if (!Array.isArray(raw)) throw new Error("Invalid \"visemes\": expected an array of REST, A, I, U, E, O");
	const issues = [];
	const byId = /* @__PURE__ */ new Map();
	raw.forEach((v, i) => {
		const rawId = isRecord(v) && typeof v.id === "string" ? v.id : "";
		const label = rawId ? `visemes[${i}] (${rawId})` : `visemes[${i}]`;
		if (!isRecord(v)) {
			issues.push({
				path: label,
				message: "expected an object"
			});
			return;
		}
		for (const key of Object.keys(v)) if (!VISEME_KEYS.has(key)) issues.push({
			path: label,
			message: `unknown key "${key}" (visemes take ${[...VISEME_KEYS].join(", ")})`
		});
		if (!VISEME_IDS.includes(rawId)) issues.push({
			path: label,
			message: `id must be one of ${VISEME_IDS.join(", ")}, got ${JSON.stringify(v.id)}`
		});
		else if (byId.has(rawId)) issues.push({
			path: label,
			message: `duplicate viseme "${rawId}"`
		});
		const params = parsePoseParams(v.params, `${label}.params`, issues, label);
		byId.set(rawId, {
			id: rawId,
			label: typeof v.label === "string" ? v.label : rawId,
			kana: typeof v.kana === "string" ? v.kana : "",
			params
		});
	});
	const missing = VISEME_IDS.filter((id) => !byId.has(id));
	if (missing.length > 0) issues.push({
		path: "visemes",
		message: `missing ${missing.join(", ")}; all of ${VISEME_IDS.join(", ")} are needed`
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return VISEME_IDS.map((id) => byId.get(id));
}
const BLEND_KEYS = /* @__PURE__ */ new Set([
	"id",
	"param",
	"keys",
	"deformers",
	"parts",
	"mirrorOf"
]);
/** The other-side twin of an id (eye_L <-> eye_R), or the id itself when there is none. */
function sideTwin(id, exists) {
	const twin = id.replace(/_L(?=_|$)/, "\0").replace(/_R(?=_|$)/, "_L").replace("\0", "_R");
	return twin !== id && exists(twin) ? twin : id;
}
/**
* rig.json `blends`: weighted differences on top of the main keyforms (see engine/blends.ts).
* Forms are written like the target deformer's own keyforms (control points when it has a
* control net, else lattice points; rotation deformers: one point plus angle/scale), keyed by
* key index ("1", "2", ...); key 0 is the base and holds nothing. `mirrorOf` builds a blend as
* the mirror image of an earlier one (parameter, deformers and parts map to their L/R twins).
*/
/** "armSwing": { in?, out?, keepInFrame? } (radians at ParamArm -1 / +1). */
function parseArmSwing(raw) {
	if (raw === void 0 || raw === null) return null;
	if (!isRecord(raw)) throw new Error("expected { \"in\"?: radians, \"out\"?: radians, \"keepInFrame\"?: true }");
	const extra = Object.keys(raw).filter((k) => ![
		"in",
		"out",
		"keepInFrame"
	].includes(k));
	if (extra.length) throw new Error(`unknown key ${extra.map((k) => `"${k}"`).join(", ")} (armSwing takes in, out, keepInFrame)`);
	const rad = (k) => {
		if (raw[k] === void 0) return DEFAULT_ARM_SWING[k];
		const v = asNumber(raw[k], `armSwing.${k}`);
		if (v < 0 || v > 1.2) throw new Error(`"${k}": expected 0..1.2 radians (about 0..70 degrees), got ${v}`);
		return v;
	};
	if (raw.keepInFrame !== void 0 && typeof raw.keepInFrame !== "boolean") throw new Error("\"keepInFrame\": expected true or false");
	return {
		in: rad("in"),
		out: rad("out"),
		keepInFrame: raw.keepInFrame === true
	};
}
const GLUE_KEYS = /* @__PURE__ */ new Set([
	"id",
	"a",
	"b",
	"near",
	"within",
	"weight",
	"strength",
	"mirrorOf"
]);
/** "glue": [{ id, a, b, near, within?, weight?, strength? } | { id, mirrorOf }]. */
function parseGlue(raw, partList, mirrorAxisX) {
	if (raw === void 0 || raw === null) return [];
	if (!Array.isArray(raw)) throw new Error("Invalid \"glue\": expected an array");
	const partIds = new Set(partList.map((p) => p.id));
	const issues = [];
	const out = [];
	raw.forEach((g, gi) => {
		const rawId = isRecord(g) && typeof g.id === "string" ? g.id : "";
		const label = rawId ? `glue[${gi}] (${rawId})` : `glue[${gi}]`;
		collect(issues, label, () => {
			if (!isRecord(g)) throw new Error("expected an object");
			const extra = Object.keys(g).filter((k) => !GLUE_KEYS.has(k));
			if (extra.length) throw new Error(`unknown key ${extra.map((k) => `"${k}"`).join(", ")} (glue takes ${[...GLUE_KEYS].join(", ")})`);
			if (!rawId) throw new Error("expected a non-empty \"id\"");
			if (out.some((o) => o.id === rawId)) throw new Error(`duplicate glue id "${rawId}"`);
			if (g.mirrorOf !== void 0) {
				const others = Object.keys(g).filter((k) => k !== "id" && k !== "mirrorOf");
				if (others.length) throw new Error(`a mirrored glue takes only id and mirrorOf; remove ${others.join(", ")}`);
				const src = out.find((o) => o.id === g.mirrorOf);
				if (!src) throw new Error(`"mirrorOf" must name a glue listed before it (without errors), got ${JSON.stringify(g.mirrorOf)}`);
				const has = (id) => partIds.has(id);
				let strength = src.strength;
				if (typeof strength !== "number") {
					if (MIRROR_NEGATE.has(strength.param)) {
						const keys = strength.keys.map((k) => k === 0 ? 0 : -k).reverse();
						strength = {
							param: strength.param,
							keys,
							values: [...strength.values].reverse()
						};
					} else strength = {
						...strength,
						param: mirrorParam(strength.param)
					};
				}
				const w = src.within;
				out.push({
					id: rawId,
					a: sideTwin(src.a, has),
					b: sideTwin(src.b, has),
					near: src.near,
					weight: src.weight,
					strength,
					mirrorOf: src.id,
					...w ? { within: {
						x: 2 * mirrorAxisX - w.x - w.w,
						y: w.y,
						w: w.w,
						h: w.h
					} } : {}
				});
				return;
			}
			const a = typeof g.a === "string" ? g.a : "", b = typeof g.b === "string" ? g.b : "";
			if (!partIds.has(a)) throw new Error(`"a": no part ${JSON.stringify(g.a)}`);
			if (!partIds.has(b)) throw new Error(`"b": no part ${JSON.stringify(g.b)}`);
			if (a === b) throw new Error("\"a\" and \"b\" must be two different parts");
			const near = asNumber(g.near, `${label}.near`);
			if (!(near > 0 && near <= 50)) throw new Error(`"near": expected a pairing distance in 0..50 px, got ${near}`);
			let within;
			if (g.within !== void 0) {
				if (!Array.isArray(g.within) || g.within.length !== 4) throw new Error("\"within\": expected [x, y, w, h] in canvas px");
				const [x, y, w, h] = g.within.map((v, i) => asNumber(v, `${label}.within[${i}]`));
				if (!(w > 0 && h > 0)) throw new Error("\"within\": width and height must be positive");
				within = {
					x,
					y,
					w,
					h
				};
			}
			const weight = g.weight === void 0 ? .5 : asNumber(g.weight, `${label}.weight`);
			if (weight < 0 || weight > 1) throw new Error(`"weight": expected 0..1 (share of "a"), got ${weight}`);
			let strength = 1;
			if (typeof g.strength === "number") {
				strength = g.strength;
				if (strength < 0 || strength > 1) throw new Error(`"strength": expected 0..1, got ${strength}`);
			} else if (g.strength !== void 0) {
				const st = g.strength;
				if (!isRecord(st)) throw new Error("\"strength\": expected a number or { param, keys, values }");
				const def = typeof st.param === "string" ? PARAM_DEFINITION_BY_ID.get(st.param) : void 0;
				if (!def) throw new Error(`"strength.param": unknown parameter ${JSON.stringify(st.param)}`);
				if (!Array.isArray(st.keys) || !Array.isArray(st.values) || st.keys.length < 2 || st.keys.length !== st.values.length) throw new Error("\"strength\": \"keys\" and \"values\" must be lists of the same length (at least 2)");
				const keys = st.keys.map((v, i) => asNumber(v, `${label}.strength.keys[${i}]`));
				for (let i = 1; i < keys.length; i++) if (!(keys[i] > keys[i - 1])) throw new Error(`"strength.keys" must ascend (${keys[i - 1]} then ${keys[i]})`);
				const values = st.values.map((v, i) => {
					const n = asNumber(v, `${label}.strength.values[${i}]`);
					if (n < 0 || n > 1) throw new Error(`"strength.values[${i}]": expected 0..1, got ${n}`);
					return n;
				});
				strength = {
					param: def.id,
					keys,
					values
				};
			}
			out.push({
				id: rawId,
				a,
				b,
				near,
				weight,
				strength,
				...within ? { within } : {}
			});
		});
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return out;
}
const BRUSH_KEYS = /* @__PURE__ */ new Set([
	"at",
	"r",
	"move"
]);
/** One soft move brush: { at: [x, y], r: radius | [rx, ry], move: [dx, dy] } in canvas px. */
function parseBrush(raw, at, box, maxAbsDelta) {
	if (!isRecord(raw)) throw new Error(`${at}: expected { "at": [x, y], "r": radius, "move": [dx, dy] }`);
	const extra = Object.keys(raw).filter((k) => !BRUSH_KEYS.has(k));
	if (extra.length) throw new Error(`${at}: unknown key ${extra.map((k) => `"${k}"`).join(", ")} (a brush takes at, r, move)`);
	const c = asPair(raw.at, `${at}.at`);
	const r = typeof raw.r === "number" ? [raw.r, raw.r] : asPair(raw.r, `${at}.r`);
	if (!(r[0] > 0 && r[1] > 0 && r[0] <= 1e3 && r[1] <= 1e3)) throw new Error(`${at}.r: expected a radius in 0..1000 px, got ${JSON.stringify(raw.r)}`);
	const move = asPair(raw.move, `${at}.move`);
	if (Math.abs(move[0]) > maxAbsDelta || Math.abs(move[1]) > maxAbsDelta) throw new Error(`${at}.move: ${move.join(", ")} is beyond ${maxAbsDelta} px`);
	const nx = Math.max(box.x, Math.min(box.x + box.w, c[0])), ny = Math.max(box.y, Math.min(box.y + box.h, c[1]));
	if (((nx - c[0]) / r[0]) ** 2 + ((ny - c[1]) / r[1]) ** 2 >= 1) throw new Error(`${at}: the brush at (${c.join(", ")}) r ${r.join("x")} does not reach the part (box ${box.x},${box.y} ${box.w}x${box.h})`);
	return {
		at: c,
		r,
		move
	};
}
function parseBlends(raw, deformers, partList, maxAbsDelta, mirrorAxisX) {
	const partById = new Map(partList.map((p) => [p.id, p]));
	const partIds = new Set(partById.keys());
	if (raw === void 0 || raw === null) return [];
	if (!Array.isArray(raw)) throw new Error("Invalid \"blends\": expected an array");
	const issues = [];
	const out = [];
	const defIndex = new Map(deformers.map((d, i) => [d.id, i]));
	const dims = (d) => {
		const rotation = d.type === "rotation";
		const lattice = rotation ? [1, 1] : d.lattice ? [d.lattice[0], d.lattice[1]] : [3, 3];
		const ctrl = d.control;
		const len = rotation ? 1 : (lattice[0] + 1) * (lattice[1] + 1);
		return {
			rotation,
			lattice,
			ctrl,
			len,
			authorLen: ctrl ? (ctrl[0] + 1) * (ctrl[1] + 1) : len
		};
	};
	const seen = /* @__PURE__ */ new Set();
	raw.forEach((b, bi) => {
		const rawId = isRecord(b) && typeof b.id === "string" ? b.id : "";
		const label = rawId ? `blends[${bi}] (${rawId})` : `blends[${bi}]`;
		const ok = collect(issues, label, () => {
			if (!isRecord(b)) throw new Error("expected an object");
			const extra = Object.keys(b).filter((k) => !BLEND_KEYS.has(k));
			if (extra.length) throw new Error(`unknown key${extra.length > 1 ? "s" : ""} ${extra.map((k) => `"${k}"`).join(", ")} (blends take ${[...BLEND_KEYS].join(", ")})`);
			if (!rawId) throw new Error("expected a non-empty \"id\"");
			if (out.some((o) => o.id === rawId)) throw new Error(`duplicate blend id "${rawId}"`);
			if (b.mirrorOf !== void 0) {
				const others = Object.keys(b).filter((k) => k !== "id" && k !== "mirrorOf");
				if (others.length) throw new Error(`a mirrored blend takes only id and mirrorOf; remove ${others.join(", ")}`);
				const src = out.find((o) => o.id === b.mirrorOf);
				if (!src && seen.has(b.mirrorOf)) throw new Error(`mirrors "${b.mirrorOf}", which has errors of its own (above)`);
				if (!src) throw new Error(`"mirrorOf" must name a blend listed before it, got ${JSON.stringify(b.mirrorOf)}`);
				if (MIRROR_NEGATE.has(src.param)) throw new Error(`${src.param} changes sign under a mirror; write this blend out instead`);
				const targets = src.deformers.map((t) => {
					const sd = deformers[t.deformer];
					const twinId = sideTwin(sd.id, (id) => defIndex.has(id));
					const td = deformers[defIndex.get(twinId)];
					const a = dims(sd), c = dims(td);
					if (a.rotation !== c.rotation || a.lattice[0] !== c.lattice[0] || a.lattice[1] !== c.lattice[1]) throw new Error(`cannot mirror onto "${td.id}": its grid differs from "${sd.id}"`);
					return {
						deformer: defIndex.get(twinId),
						keyforms: {
							...t.keyforms,
							axes: [mirrorParam(src.param)],
							forms: t.keyforms.forms.map((f) => f ? mirrorPose(f, a.lattice[0], a.lattice[1], a.rotation) : null)
						}
					};
				});
				const parts = src.parts.map((t) => {
					const part = sideTwin(t.part, (id) => partIds.has(id));
					if (t.shapes?.some((sh) => sh.offsets)) throw new Error(`"${t.part}" has raw vertex offsets, which belong to its own mesh; write brushes to mirror it`);
					return t.shapes ? {
						part,
						opacity: [...t.opacity],
						shapes: t.shapes.map((sh) => ({ brushes: mirrorBrushes(sh.brushes, mirrorAxisX) }))
					} : {
						part,
						opacity: [...t.opacity]
					};
				});
				out.push({
					id: rawId,
					param: mirrorParam(src.param),
					keys: [...src.keys],
					deformers: targets,
					parts,
					mirrorOf: src.id
				});
				return;
			}
			const def = typeof b.param === "string" ? PARAM_DEFINITION_BY_ID.get(b.param) : void 0;
			if (!def) throw new Error(`unknown parameter ${JSON.stringify(b.param)} in "param"`);
			if (!Array.isArray(b.keys) || b.keys.length < 2) throw new Error("\"keys\" needs at least two values: the base and one more");
			const keys = b.keys.map((v, i) => asNumber(v, `${label}.keys[${i}]`));
			for (let i = 1; i < keys.length; i++) if (!(keys[i] > keys[i - 1])) throw new Error(`"keys" must ascend (${keys[i - 1]} then ${keys[i]})`);
			const keyIndex = (k, at) => {
				const i = Number(k);
				if (!Number.isInteger(i) || i < 0 || i >= keys.length) throw new Error(`${at}: key index must be 1..${keys.length - 1}, got "${k}"`);
				if (i === 0) throw new Error(`${at}: key 0 (${keys[0]}) is the base and holds no difference`);
				return i;
			};
			const local = [];
			const targets = [];
			if (b.deformers !== void 0) {
				if (!isRecord(b.deformers)) throw new Error("\"deformers\" must be { \"<deformer id>\": { \"<key index>\": form } }");
				for (const [did, byKey] of Object.entries(b.deformers)) {
					const at = `${label}.deformers.${did}`;
					collect(local, at, () => {
						const di = defIndex.get(did);
						if (di === void 0) throw new Error(`no deformer "${did}"`);
						const d = deformers[di];
						const { rotation, lattice, ctrl, len, authorLen } = dims(d);
						if (!isRecord(byKey)) throw new Error("expected { \"<key index>\": form }");
						const forms = keys.map(() => null);
						forms[0] = rotation ? {
							dx: [0],
							dy: [0]
						} : {
							dx: new Array(len).fill(0),
							dy: new Array(len).fill(0)
						};
						for (const [k, f] of Object.entries(byKey)) {
							const i = keyIndex(k, `${at}.${k}`);
							const pose = readPose(f, `${at}.${k}`, maxAbsDelta, authorLen, rotation, ctrl ? len : 0);
							forms[i] = ctrl ? expandKeyforms({
								axes: [def.id],
								keys: [[0]],
								defaults: [0],
								forms: [pose]
							}, lattice[0], lattice[1], ctrl[0], ctrl[1]).forms[0] : pose;
						}
						targets.push({
							deformer: di,
							keyforms: {
								axes: [def.id],
								keys: [keys],
								defaults: [keys[0]],
								forms
							}
						});
					});
				}
			}
			const parts = [];
			if (b.parts !== void 0) {
				if (!isRecord(b.parts)) throw new Error("\"parts\" must be { \"<part id>\": { \"<key index>\": { \"opacity\"?, \"brushes\"? } } }");
				for (const [pid, byKey] of Object.entries(b.parts)) {
					const at = `${label}.parts.${pid}`;
					collect(local, at, () => {
						const pm = partById.get(pid);
						if (!pm) throw new Error(`no part "${pid}"`);
						if (!isRecord(byKey)) throw new Error("expected { \"<key index>\": { \"opacity\"?, \"brushes\"?, \"idx\"/\"dx\"/\"dy\"? }, \"mesh\"?: hash }");
						const opacity = keys.map(() => 0);
						const shapes = keys.map(() => ({ brushes: [] }));
						let hasShape = false, hasOffsets = false;
						const meshHash = byKey.mesh;
						for (const [k, v] of Object.entries(byKey)) {
							if (k === "mesh") continue;
							const i = keyIndex(k, `${at}.${k}`);
							const fields = [
								"opacity",
								"brushes",
								"idx",
								"dx",
								"dy"
							];
							if (!isRecord(v) || Object.keys(v).some((x) => !fields.includes(x)) || !Object.keys(v).length) throw new Error(`${at}.${k}: expected { "opacity"?: difference, "brushes"?: [...], "idx"/"dx"/"dy"?: raw offsets }`);
							if (v.opacity !== void 0) {
								const o = asNumber(v.opacity, `${at}.${k}.opacity`);
								if (o < -1 || o > 1) throw new Error(`${at}.${k}.opacity: expected a difference in -1..1, got ${o}`);
								opacity[i] = o;
							}
							let brushes = [];
							if (v.brushes !== void 0) {
								if (!Array.isArray(v.brushes) || !v.brushes.length) throw new Error(`${at}.${k}.brushes: expected a non-empty list`);
								brushes = v.brushes.map((br, bi2) => parseBrush(br, `${at}.${k}.brushes[${bi2}]`, pm.bounds, maxAbsDelta));
								hasShape = true;
							}
							let offsets;
							if (v.idx !== void 0 || v.dx !== void 0 || v.dy !== void 0) {
								if (!pm.mesh) throw new Error(`${at}.${k}: raw offsets need a custom mesh on "${pid}"; use brushes on a grid part`);
								if (meshHash !== pm.mesh.hash) throw new Error(`${at}: raw offsets were written against mesh ${JSON.stringify(meshHash)}, but "${pid}" has mesh "${pm.mesh.hash}"; set "mesh" to it after checking the offsets still fit`);
								const n = pm.mesh.vertices.length / 2;
								const idx = v.idx, dx = v.dx, dy = v.dy;
								if (!Array.isArray(idx) || !Array.isArray(dx) || !Array.isArray(dy) || idx.length !== dx.length || idx.length !== dy.length || !idx.length) throw new Error(`${at}.${k}: "idx", "dx" and "dy" must be lists of the same length`);
								if (!idx.every((x) => Number.isInteger(x) && x >= 0 && x < n) || new Set(idx).size !== idx.length) throw new Error(`${at}.${k}.idx: expected distinct vertex indices below ${n}`);
								const nums = (a, f) => a.map((x, q) => {
									const val = asNumber(x, `${at}.${k}.${f}[${q}]`);
									if (Math.abs(val) > maxAbsDelta) throw new Error(`${at}.${k}.${f}[${q}]: ${val} is beyond ${maxAbsDelta} px`);
									return val;
								});
								offsets = {
									idx,
									dx: nums(dx, "dx"),
									dy: nums(dy, "dy")
								};
								hasShape = hasOffsets = true;
							}
							shapes[i] = offsets ? {
								brushes,
								offsets
							} : { brushes };
						}
						if (meshHash !== void 0 && !hasOffsets) throw new Error(`${at}: "mesh" is only for raw offsets (idx/dx/dy)`);
						parts.push(hasShape ? {
							part: pid,
							opacity,
							shapes,
							...hasOffsets ? { meshHash } : {}
						} : {
							part: pid,
							opacity
						});
					});
				}
			}
			if (local.length) throw new RigValidationError(local);
			if (!targets.length && !parts.length) throw new Error("changes nothing: add \"deformers\" or \"parts\"");
			out.push({
				id: rawId,
				param: def.id,
				keys,
				deformers: targets,
				parts
			});
		});
		if (rawId && !ok) seen.add(rawId);
	});
	if (issues.length > 0) throw new RigValidationError(issues);
	return out;
}
/** What a rig may write in its `head9Axis` block. */
const HEAD_TURN_KEYS = [
	"version",
	"parallaxScale",
	"interpolation",
	"deformers"
];
/**
* Earlier engines also read per-group and per-part pose grids from that block. This one turns a
* head by its deformer tree, or failing that by the built-in parallax, and passes over those two.
*/
const HEAD_TURN_KEYS_PASSED_OVER = ["groups", "parts"];
const DEFORMER_META_KEYS = /* @__PURE__ */ new Set([
	"id",
	"name",
	"parent",
	"parts",
	"bounds",
	"lattice",
	"type",
	"origin"
]);
/**
* The rig's `head9Axis` block: how much built-in parallax to keep (`parallaxScale`) and, in rigs
* written before deformers moved to the top level, the deformer tree. With top-level deformers
* and no block, the rig still gets a config, so the deformers run.
*/
function readHeadTurn(raw, parts, canvasWidth, canvasHeight, topDeformers) {
	if (raw === void 0 || raw === null || raw === false) return topDeformers ? {
		version: 1,
		parallaxScale: 1,
		deformers: topDeformers
	} : null;
	if (!isRecord(raw)) throw new Error("\"head9Axis\" in rig.json must be an object, or false / null for none");
	const stray = Object.keys(raw).find((key) => !HEAD_TURN_KEYS.includes(key) && !HEAD_TURN_KEYS_PASSED_OVER.includes(key));
	if (stray !== void 0) throw new Error(`"head9Axis" has a key this engine does not read: "${stray}"`);
	if (!(raw.version === void 0 || raw.version === 1)) throw new Error(`"head9Axis.version" is ${JSON.stringify(raw.version)}; this engine reads version 1`);
	let parallaxScale = 1;
	if (raw.parallaxScale !== void 0) {
		parallaxScale = asNumber(raw.parallaxScale, "head9Axis.parallaxScale");
		if (!(parallaxScale >= 0 && parallaxScale <= 1)) throw new Error("\"head9Axis.parallaxScale\" must be from 0 to 1");
	}
	if (raw.interpolation !== void 0 && raw.interpolation !== "linear" && raw.interpolation !== "extended") throw new Error("Invalid \"head9Axis.interpolation\": expected \"linear\" or \"extended\"");
	if (raw.interpolation === "extended" && topDeformers) throw new Error("Invalid \"head9Axis.interpolation\": it applies to head9Axis.deformers only; with top-level deformers write \"interpolation\" in each deformer's keyforms");
	const legacyInterpolation = raw.interpolation === "extended" ? "extended" : void 0;
	const maxAbsDelta = 2 * Math.max(canvasWidth, canvasHeight);
	const partById = /* @__PURE__ */ new Map();
	for (const part of parts) partById.set(part.id, part);
	if (raw.deformers !== void 0 && topDeformers) throw new Error("Invalid rig.json: write deformers either at the top level (\"deformers\") or in \"head9Axis.deformers\", not both");
	const deformers = topDeformers ?? (raw.deformers !== void 0 ? parseDeformerList(raw.deformers, "head9Axis.deformers", partById, maxAbsDelta, "legacy", 0, legacyInterpolation) : []);
	if (deformers.length === 0) return null;
	return {
		version: 1,
		parallaxScale,
		deformers
	};
}
/** Everything about the head's deformers that changes what is drawn, as one string for the rig's hash. */
function headTurnFingerprint(cfg) {
	if (!cfg) return "no-head-turn";
	return JSON.stringify([cfg.parallaxScale, (cfg.deformers ?? []).map((d) => [
		d.id,
		d.parent ?? null,
		d.parts,
		d.bounds,
		d.type ?? "warp",
		d.lattice ?? null,
		d.origin ?? null,
		d.control ?? null,
		d.keyforms ?? null,
		d.controlKeyforms ?? null
	])]);
}
/** One part's share of the rig's hash: whatever about it changes what is drawn. */
function partFingerprint(p) {
	return `${p.id}:${p.group}:${p.zIndex}:${p.bounds.x},${p.bounds.y},${p.bounds.w},${p.bounds.h}:${p.pivot[0].toFixed(1)},${p.pivot[1].toFixed(1)}:${p.meshCols}x${p.meshRows}:${p.src}:${p.clipBy ?? ""}${p.clipInvert ? ":inv" : ""}${p.maskOnly ? ":maskonly" : ""}${p.ledGlow === void 0 ? "" : ":led(" + Number(p.ledGlow) + ")"}${p.blend ? `:${p.blend}` : ""}${p.roleAs ? `:as(${p.roleAs})` : ""}${p.grip ? `:${p.grip.part}@${p.grip.at.join(",")}` : ""}${p.angleOpacity ? `:ao(${JSON.stringify(p.angleOpacity)})` : ""}${p.role ? `:r(${p.role})` : ""}${p.side ? `:s(${p.side})` : ""}${p.mesh ? `:m(${p.mesh.hash})` : ""}${p.drape ? `:d(${p.drape.cols}x${p.drape.rows}:${p.drape.amp ?? ""}:${p.drape.weights.reduce((h, w, k) => (h * 31 + Math.round(w * 255) + k) % 1000000007, 7)})` : ""}${p.followBody ? `:fb(${p.followBody})` : ""}${p.headAnchor ? `:ha(${p.headAnchor.kind}@${p.headAnchor.at.join(",")})` : ""}${p.strandGroup !== void 0 ? `:sg(${p.strandGroup})` : ""}${p.globeLayer ? `:gl(${p.globeLayer})` : ""}${p.strand ? `:st(${JSON.stringify(p.strand)})` : ""}`;
}
/** What the loaded rig offers, for the viewer to show the matching switches: read from its part names and sections. */
function deriveRigCapabilities(parts, bust = null, headTurn = null, expressions = null) {
	const ears = parts.filter((part) => resolveRole(part).role === "cat_ear");
	const glowPreset = expressions?.some((expr) => Number.isFinite(expr.params.ParamCatEarGlow));
	return {
		ledGlow: parts.some((part) => part.ledGlow === true) || Boolean(glowPreset) && ears.some((part) => part.ledGlow !== false),
		whaleTail: parts.some((part) => resolveRole(part).role === "whale_tail"),
		headFins: parts.some((part) => resolveRole(part).role === "head_fin"),
		catEars: ears.length > 0,
		starryEyes: parts.some((part) => part.id.endsWith("_starry")),
		bust: bust !== null && bust.amount > 0,
		head9Axis: headTurn !== null || parts.some((part) => part.angleOpacity !== void 0)
	};
}
const REMOTE_SAFE_PART_PATH_RE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.(?:png|webp)$/i;
const withoutTrailingSlashes = (text) => text.replace(/\/+$/, "");
function urlOrNull(text) {
	try {
		return new URL(text);
	} catch {
		return null;
	}
}
/** The two places a remote rig's images may be served from: GitHub's raw file host, and jsDelivr's mirror of GitHub. */
function githubFileHost(url) {
	if (url.protocol !== "https:") return null;
	if (url.hostname === "raw.githubusercontent.com") return "raw";
	if (url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/gh/")) return "jsdelivr";
	return null;
}
/**
* A part URL that names this package's own repository at its moving ref, pointed instead at the
* commit that was fetched. Null for any other URL. Owner and repository are compared without
* regard to case, the ref exactly.
*/
function pinToFetchedCommit(url, pin) {
	const root = withoutTrailingSlashes(pin.targetRepoBaseUrl);
	const rootUrl = urlOrNull(root);
	if (!pin.floatingRef || !rootUrl || !githubFileHost(rootUrl)) return null;
	const repo = `${pin.owner.toLowerCase()}/${pin.repo.toLowerCase()}`;
	let lead;
	let refForms;
	if (url.hostname === "raw.githubusercontent.com") {
		lead = `/${repo}/`;
		refForms = [
			"",
			"refs/heads/",
			"refs/tags/"
		];
	} else if (url.hostname === "cdn.jsdelivr.net") {
		lead = `/gh/${repo}@`;
		refForms = [""];
	} else return null;
	if (url.pathname.slice(0, lead.length).toLowerCase() !== lead) return null;
	const afterRepo = url.pathname.slice(lead.length);
	for (const form of refForms) {
		const refPart = `${form}${pin.floatingRef}/`;
		if (!afterRepo.startsWith(refPart)) continue;
		const file = afterRepo.slice(refPart.length);
		return file && !file.startsWith("/") && !file.includes("//") ? `${root}/${file}` : null;
	}
	return null;
}
/**
* Where a remote rig's part image is fetched from. A remote rig is not trusted, so a part's `src`
* may only be a relative path to a PNG or WebP inside the package, or an https URL on one of the
* two GitHub file hosts.
*/
function remotePartUrl(rawSrc, assetBaseUrl, rebind) {
	const trimmed = rawSrc.trim();
	if (trimmed.includes("..") || trimmed.includes("\\")) throw new Error(`Unsafe remote part path: "${rawSrc}"`);
	if (/^https?:\/\//i.test(trimmed)) {
		const url = urlOrNull(trimmed);
		if (!url) throw new Error(`Invalid remote part URL: "${rawSrc}"`);
		if (!githubFileHost(url) || !/\.(?:png|webp)$/i.test(url.pathname)) throw new Error(`Disallowed remote part URL: "${rawSrc}"`);
		return rebind && pinToFetchedCommit(url, rebind) || trimmed;
	}
	let rel = trimmed.replace(/^\.\//, "");
	if (rel.startsWith("/")) throw new Error(`Absolute path not allowed in remote rig: "${rawSrc}"`);
	const partsIdx = rel.indexOf("parts/");
	if (partsIdx > 0 && !rel.startsWith("parts/")) rel = rel.slice(partsIdx);
	if (!REMOTE_SAFE_PART_PATH_RE.test(rel)) throw new Error(`Invalid remote part asset path: "${rawSrc}"`);
	return `${withoutTrailingSlashes(assetBaseUrl)}/${rel}`;
}
/**
* Adds "?v=<hash>" to the part images the rig's own package serves, so that a browser never pairs
* a new rig.json with images it cached for an older one on the same branch. Images hosted
* elsewhere, and URLs that already carry a query or a fragment, are left as they are.
*/
function tagOwnPartUrls(parts, hash, ownRoots) {
	const prefixes = [];
	for (const root of ownRoots) if (root) prefixes.push(`${withoutTrailingSlashes(root)}/`);
	for (const part of parts) {
		if (/[?#]/.test(part.src)) continue;
		if (prefixes.some((prefix) => part.src.startsWith(prefix))) part.src = `${part.src}?v=${hash}`;
	}
}
/**
* Boundary parser for external rig.json payloads.
* Accepts schema:2 (explicit pixel coordinates) and transparently normalizes legacy schema:1 rigs
* so internal engine code never guesses pixel vs normalized units.
*/
/** Current rig.json data format (see parseRigManifest). */
const RIG_FORMAT = 4;
function parseRigManifest(raw, packId, options) {
	if (!isRecord(raw)) throw new Error("rig.json root must be an object");
	if (raw.format !== void 0 && raw.format !== RIG_FORMAT) throw new Error(`rig.json "format" is ${JSON.stringify(raw.format)}; this player reads format ${RIG_FORMAT} (or rigs without "format")`);
	const schema = raw.schema === 2 ? 2 : 1;
	const modelName = asString(raw.modelName, "modelName");
	const version = typeof raw.version === "string" && raw.version.length > 0 ? raw.version : "1.0.0";
	const canvasWidth = asNumber(raw.canvasWidth, "canvasWidth");
	const canvasHeight = asNumber(raw.canvasHeight, "canvasHeight");
	if (canvasWidth <= 0 || canvasHeight <= 0) throw new Error("rig.json canvas dimensions must be positive");
	if (options?.maxCanvasDim && (canvasWidth > options.maxCanvasDim || canvasHeight > options.maxCanvasDim)) throw new Error(`rig.json canvas dimensions exceed limit (${options.maxCanvasDim}px)`);
	const faceTurn = isRecord(raw.faceTurn) && typeof raw.faceTurn.chinHeight === "number" && raw.faceTurn.chinHeight >= .5 && raw.faceTurn.chinHeight <= 1.5 ? {
		chinHeight: raw.faceTurn.chinHeight,
		neckJoin: raw.faceTurn.neckJoin === void 0 ? void 0 : asPair(raw.faceTurn.neckJoin, "faceTurn.neckJoin"),
		shape: parseFaceTurnShape(raw.faceTurn.shape),
		place: parseFaceTurnPlace(raw.faceTurn.place),
		...typeof raw.faceTurn.fairOutline === "number" && raw.faceTurn.fairOutline > 0 && { fairOutline: Math.min(1, raw.faceTurn.fairOutline) }
	} : void 0;
	const rawHead = asPair(raw.headPivot, "headPivot");
	const headPivot = schema === 2 ? rawHead : toCanvasPixels(rawHead, canvasWidth, canvasHeight);
	const rawNeck = raw.neckPivot ? asPair(raw.neckPivot, "neckPivot") : null;
	const neckPivot = rawNeck ? schema === 2 ? rawNeck : toCanvasPixels(rawNeck, canvasWidth, canvasHeight) : [canvasWidth * .5, canvasHeight * .358];
	const rawEyeL = asPair(raw.eyeLCenter, "eyeLCenter");
	const rawEyeR = asPair(raw.eyeRCenter, "eyeRCenter");
	const rawMouth = asPair(raw.mouthCenter, "mouthCenter");
	const eyeLCenter = schema === 2 ? rawEyeL : toCanvasPixels(rawEyeL, canvasWidth, canvasHeight);
	const eyeRCenter = schema === 2 ? rawEyeR : toCanvasPixels(rawEyeR, canvasWidth, canvasHeight);
	const mouthCenter = schema === 2 ? rawMouth : toCanvasPixels(rawMouth, canvasWidth, canvasHeight);
	if (!Array.isArray(raw.parts) || raw.parts.length === 0) throw new Error("rig.json must include a non-empty parts array");
	if (options?.maxParts && raw.parts.length > options.maxParts) throw new Error(`rig.json parts count (${raw.parts.length}) exceeds limit (${options.maxParts})`);
	const legacyLocalPivots = schema === 1 && (rawHead[0] > 1.5 || rawHead[1] > 1.5);
	const parts = raw.parts.map((entry, idx) => {
		if (!isRecord(entry)) throw new Error(`Invalid part entry at index ${idx}`);
		const id = asString(entry.id, `parts[${idx}].id`);
		const name = typeof entry.name === "string" && entry.name ? entry.name : id;
		const nameZh = typeof entry.nameZh === "string" && entry.nameZh ? entry.nameZh : name;
		const groupRaw = asString(entry.group, `parts[${idx}].group`);
		if (!VALID_GROUPS.has(groupRaw)) throw new Error(`Invalid part group "${groupRaw}" on "${id}"`);
		const zIndex = asNumber(entry.zIndex, `parts[${idx}].zIndex`);
		const rawPivot = asPair(entry.pivot, `parts[${idx}].pivot`);
		const meshCols = Math.max(1, Math.round(asNumber(entry.meshCols, `parts[${idx}].meshCols`)));
		const meshRows = Math.max(1, Math.round(asNumber(entry.meshRows, `parts[${idx}].meshRows`)));
		const rawPartSrc = asString(entry.src, `parts[${idx}].src`);
		let src = rawPartSrc;
		if (options?.assetBaseUrl) src = remotePartUrl(rawPartSrc, options.assetBaseUrl, options.rebindSameRepoFloatingUrls);
		if (!isRecord(entry.bounds)) throw new Error(`Invalid bounds on part "${id}"`);
		const bounds = {
			x: asNumber(entry.bounds.x, `parts[${idx}].bounds.x`),
			y: asNumber(entry.bounds.y, `parts[${idx}].bounds.y`),
			w: Math.max(1, asNumber(entry.bounds.w, `parts[${idx}].bounds.w`)),
			h: Math.max(1, asNumber(entry.bounds.h, `parts[${idx}].bounds.h`))
		};
		let pivotPx;
		if (schema === 2 || rawPivot[0] > 1.5 || rawPivot[1] > 1.5) pivotPx = [rawPivot[0], rawPivot[1]];
		else if (legacyLocalPivots) pivotPx = [bounds.x + rawPivot[0] * bounds.w, bounds.y + rawPivot[1] * bounds.h];
		else pivotPx = [rawPivot[0] * canvasWidth, rawPivot[1] * canvasHeight];
		const meta = {
			id,
			name,
			nameZh,
			group: groupRaw,
			zIndex,
			pivot: pivotPx,
			meshCols,
			meshRows,
			src,
			bounds,
			visible: entry.visible !== false,
			opacity: authoredOpacity(roleFromName(id, groupRaw).role, entry.opacity)
		};
		if (typeof entry.clipBy === "string" && entry.clipBy.length > 0) meta.clipBy = entry.clipBy;
		for (const key of [
			"clipInvert",
			"maskOnly",
			"ledGlow"
		]) {
			const value = entry[key];
			if (value === void 0) continue;
			if (typeof value !== "boolean") throw new Error("Invalid " + key + " on part \"" + id + "\": expected true or false");
			if (key === "clipInvert" && value && !meta.clipBy) throw new Error("Invalid clipInvert on part \"" + id + "\": it needs clipBy (the part that masks it)");
			if (value || key === "ledGlow") meta[key] = value;
		}
		if (entry.blend !== void 0) {
			if (entry.blend !== "multiply") throw new Error(`Invalid blend on part "${id}": expected "multiply"`);
			meta.blend = "multiply";
		}
		if (entry.rideHead !== void 0) {
			if (typeof entry.rideHead !== "boolean") throw new Error(`Invalid rideHead on part "${id}": expected true or false`);
			if (entry.rideHead) meta.rideHead = true;
		}
		if (entry.roleAs !== void 0) {
			if (entry.roleAs !== "face_base") throw new Error(`Invalid roleAs on part "${id}": expected "face_base"`);
			meta.roleAs = "face_base";
		}
		if (entry.grip !== void 0) {
			const grip = entry.grip;
			if (!isRecord(grip) || !Array.isArray(grip.at) || grip.at.length !== 2) throw new Error(`Invalid grip on part "${id}"`);
			const part = asString(grip.part, `parts[${idx}].grip.part`);
			const at = asPair(grip.at, `parts[${idx}].grip.at`);
			if (part === id || Math.hypot(at[0] - pivotPx[0], at[1] - pivotPx[1]) < .001) throw new Error(`Invalid grip on part "${id}": target and anchor must be distinct from the part and pivot`);
			meta.grip = {
				part,
				at
			};
		}
		if (entry.angleOpacity !== void 0) meta.angleOpacity = readAngleFade(entry.angleOpacity, `parts[${idx}].angleOpacity`);
		if (entry.role !== void 0) {
			if (!isRigRole(entry.role)) throw new Error(`Invalid "parts[${idx}].role" (${id}): unknown role ${JSON.stringify(entry.role)}; expected one of ${ROLE_NAMES.join(", ")}`);
			meta.role = entry.role;
		}
		if (entry.side !== void 0) {
			if (entry.side !== "L" && entry.side !== "R" && entry.side !== "C") throw new Error(`Invalid "parts[${idx}].side" (${id}): expected "L", "R" or "C", got ${JSON.stringify(entry.side)}`);
			meta.side = entry.side;
		}
		if (entry.mesh !== void 0) meta.mesh = parsePartMesh(entry.mesh, `parts[${idx}].mesh (${id})`, bounds);
		if (entry.drape !== void 0) {
			const d = entry.drape;
			const where = `parts[${idx}].drape (${id})`;
			if (!isRecord(d) || !Array.isArray(d.weights)) throw new Error(`Invalid ${where}: expected { cols, rows, weights }`);
			const cols = Math.round(asNumber(d.cols, `${where}.cols`));
			const rows = Math.round(asNumber(d.rows, `${where}.rows`));
			if (!(cols >= 1 && rows >= 1) || d.weights.length !== (cols + 1) * (rows + 1)) throw new Error(`Invalid ${where}: expected ${(cols + 1) * (rows + 1)} weights for a ${cols}x${rows} grid`);
			meta.drape = {
				cols,
				rows,
				weights: d.weights.map((w, k) => {
					const n = asNumber(w, `${where}.weights[${k}]`);
					if (!(n >= 0 && n <= 1)) throw new Error(`Invalid ${where}.weights[${k}]: must be from 0 to 1`);
					return n;
				})
			};
			if (d.amp !== void 0) meta.drape.amp = asNumber(d.amp, `${where}.amp`);
		}
		if (entry.followBody !== void 0) {
			const f = asNumber(entry.followBody, `parts[${idx}].followBody (${id})`);
			if (!(f >= 0 && f <= 1)) throw new Error(`Invalid "parts[${idx}].followBody" (${id}): expected 0..1, got ${f}`);
			if (f > 0) meta.followBody = f;
		}
		if (entry.strandGroup !== void 0) {
			const group = entry.strandGroup;
			if (typeof group !== "boolean" && !(typeof group === "number" && Number.isFinite(group))) throw new Error(`Invalid "parts[${idx}].strandGroup" (${id}): expected true, false or a canvas x`);
			if (group !== false) meta.strandGroup = group;
		}
		if (entry.strand !== void 0) {
			const st = entry.strand;
			const where = `parts[${idx}].strand (${id})`;
			if (!isRecord(st) || !Array.isArray(st.path) || st.path.length < 2) throw new Error(`Invalid "${where}": expected { path: [[x, y], ...], outer, amp, parent? }`);
			const path = st.path.map((q, k) => asPair(q, `${where}.path[${k}]`));
			const outer = asNumber(st.outer, `${where}.outer`), amp = asNumber(st.amp, `${where}.amp`);
			if (!(outer >= 0 && outer <= 1) || !(amp >= 0 && amp <= 1)) throw new Error(`Invalid "${where}": outer and amp must be from 0 to 1`);
			if (st.parent !== void 0 && typeof st.parent !== "string") throw new Error(`Invalid "${where}.parent": expected a part id`);
			meta.strand = {
				path,
				outer,
				amp,
				...st.parent ? { parent: st.parent } : {}
			};
		}
		if (entry.globeLayer !== void 0) {
			const g = entry.globeLayer;
			if (g !== "base" && g !== "fill" && g !== "line" && g !== "behind") throw new Error(`Invalid "parts[${idx}].globeLayer" (${id}): expected base, fill, line or behind`);
			meta.globeLayer = g;
		}
		if (entry.headAnchor !== void 0) {
			const a = entry.headAnchor;
			const where = `parts[${idx}].headAnchor (${id})`;
			if (!isRecord(a)) throw new Error(`Invalid "${where}": expected { at: [x, y], kind }`);
			const at = asPair(a.at, `${where}.at`);
			const kind = a.kind === void 0 ? "headwear" : a.kind;
			if (kind !== "bangs" && kind !== "side" && kind !== "back" && kind !== "headwear") throw new Error(`Invalid "${where}.kind": expected bangs, side, back or headwear`);
			meta.headAnchor = {
				at,
				kind
			};
		}
		return meta;
	});
	for (const source of parts) {
		const { grip } = source;
		if (!grip) continue;
		const targets = parts.filter((p) => p.id === grip.part);
		if (targets.length !== 1 || targets[0].grip) throw new Error(`Invalid grip on "${source.id}": expected one unbound target "${grip.part}"`);
		const [gx, gy] = grip.at;
		if (gx < 0 || gy < 0 || gx > canvasWidth || gy > canvasHeight) throw new Error(`Invalid grip on "${source.id}": point outside canvas`);
		for (const part of [source, targets[0]]) {
			const { x, y, w, h } = part.bounds;
			if (gx < x || gy < y || gx > x + w || gy > y + h) throw new Error(`Invalid grip on "${source.id}": point outside "${part.id}" bounds`);
		}
	}
	buildStrands(new Map(parts.flatMap((q) => q.strand ? [[q.id, q.strand]] : [])));
	parts.sort((a, b) => a.zIndex - b.zIndex);
	const bust = resolveRigBust(raw.bust, schema, canvasWidth, canvasHeight, neckPivot, eyeLCenter, eyeRCenter, parts);
	const topDeformers = raw.deformers === void 0 ? null : parseDeformerList(raw.deformers, "deformers", new Map(parts.map((p) => [p.id, p])), Math.max(canvasWidth, canvasHeight) * 2, "keyforms", raw.mirrorAxisX === void 0 ? canvasWidth / 2 : asNumber(raw.mirrorAxisX, "mirrorAxisX"));
	const headTurn = readHeadTurn(raw.head9Axis, parts, canvasWidth, canvasHeight, topDeformers);
	const sectionIssues = [];
	let physics = null;
	const physicsFps = isRecord(raw.physics) && typeof raw.physics.fps === "number" && raw.physics.fps >= 30 && raw.physics.fps <= 120 ? raw.physics.fps : null;
	let expressions = null;
	let visemes = null;
	collect(sectionIssues, "physics", () => physics = parsePhysics(raw.physics));
	collect(sectionIssues, "expressions", () => expressions = parseExpressions(raw.expressions));
	collect(sectionIssues, "visemes", () => visemes = parseVisemes(raw.visemes));
	let blends = [];
	collect(sectionIssues, "blends", () => {
		blends = parseBlends(raw.blends, headTurn?.deformers ?? [], parts, Math.max(canvasWidth, canvasHeight) * 2, raw.mirrorAxisX === void 0 ? canvasWidth / 2 : Number(raw.mirrorAxisX));
	});
	let glue = [];
	collect(sectionIssues, "glue", () => {
		glue = parseGlue(raw.glue, parts, raw.mirrorAxisX === void 0 ? canvasWidth / 2 : Number(raw.mirrorAxisX));
	});
	let armSwing = null;
	collect(sectionIssues, "armSwing", () => armSwing = parseArmSwing(raw.armSwing));
	if (sectionIssues.length > 0) throw new RigValidationError(sectionIssues);
	const rigHash = fnv1aHash([
		packId,
		modelName,
		version,
		`${canvasWidth}x${canvasHeight}`,
		headPivot.join(","),
		...faceTurn ? [JSON.stringify(faceTurn)] : [],
		neckPivot.join(","),
		bust ? `${bust.left.join(",")}|${bust.right.join(",")}|${bust.radius.join(",")}|${bust.amount}` : "nobust",
		headTurnFingerprint(headTurn),
		...physics ? [JSON.stringify(physics)] : [],
		...physicsFps ? [`fps${physicsFps}`] : [],
		...blends.length ? [JSON.stringify(blends)] : [],
		...glue.length ? [`glue:${JSON.stringify(glue)}`] : [],
		...armSwing ? [`armSwing:${JSON.stringify(armSwing)}`] : [],
		...expressions ? [JSON.stringify(expressions)] : [],
		...visemes ? [JSON.stringify(visemes)] : [],
		parts.map(partFingerprint).join("|")
	].join("#"));
	tagOwnPartUrls(parts, rigHash, options?.assetBaseUrl && options.cacheTagByRigHash ? [options.assetBaseUrl, options.rebindSameRepoFloatingUrls?.targetRepoBaseUrl] : []);
	return {
		schema: 2,
		packId,
		contentHash: rigHash,
		modelName,
		version,
		canvasWidth,
		canvasHeight,
		headPivot,
		faceTurn,
		neckPivot,
		eyeLCenter,
		eyeRCenter,
		mouthCenter,
		parts,
		bust,
		head9Axis: headTurn,
		physics,
		physicsFps,
		expressions,
		visemes,
		blends,
		glue,
		armSwing,
		capabilities: deriveRigCapabilities(parts, bust, headTurn, expressions)
	};
}
// src/sdk/loader.ts
const ABSOLUTE_URL_RE = /^(?:https?:|data:|blob:)/i;
/**
* Resolves a part's `src` path against the `rigUrl` that declared it.
* Handles both rig-directory-relative paths (`./parts/face.png`) and site-root-style
* paths that already include the rig folder prefix (`./model/parts/face.png` with
* `./model/rig.json`) without duplicating the folder segment.
*/
function resolveRigAssetUrl(src, rigUrl) {
	if (!src || ABSOLUTE_URL_RE.test(src)) return src;
	if (src.startsWith("/")) {
		if (/^https?:/i.test(rigUrl)) return new URL(src, rigUrl).href;
		return src;
	}
	const cleanSrc = src.replace(/^\.\//, "");
	const firstSeg = cleanSrc.split("/")[0] ?? "";
	if (/^https?:/i.test(rigUrl)) {
		const base = new URL("./", rigUrl);
		const dirSegments = base.pathname.split("/").filter(Boolean);
		const lastDirSeg = dirSegments[dirSegments.length - 1] ?? "";
		if (firstSeg && lastDirSeg === firstSeg) {
			const parent = new URL("../", base);
			return new URL(cleanSrc, parent).href;
		}
		return new URL(cleanSrc, base).href;
	}
	const lastSlash = rigUrl.lastIndexOf("/");
	const dir = lastSlash >= 0 ? rigUrl.slice(0, lastSlash + 1) : "./";
	const normalizedDir = dir.replace(/^\.\//, "");
	const dirSegments = normalizedDir.split("/").filter(Boolean);
	const lastDirSeg = dirSegments[dirSegments.length - 1] ?? "";
	if (firstSeg && (normalizedDir === `${firstSeg}/` || lastDirSeg === firstSeg)) {
		if (normalizedDir === `${firstSeg}/`) return dir.startsWith("./") ? `./${cleanSrc}` : cleanSrc;
		return `${dir.slice(0, dir.length - lastDirSeg.length - 1)}${cleanSrc}`;
	}
	return `${dir}${cleanSrc}`;
}
/**
* Fetches, parses, and validates a `rig.json` manifest from a URL and resolves
* each part's `src` relative to `rigUrl` (or via a custom `resolveAssetUrl` hook).
*/
async function loadRigFromUrl(rigUrl, options) {
	const fetchImpl = options?.fetch ?? globalThis.fetch;
	if (typeof fetchImpl !== "function") throw new Error("fetch is not available; pass options.fetch in non-browser environments.");
	const response = await fetchImpl(rigUrl, { signal: options?.signal });
	if (!response.ok) throw new Error(`Failed to fetch rig manifest (${response.status}): ${rigUrl}`);
	const manifest = parseRigManifest(await response.json(), options?.characterId ?? rigUrl);
	const resolver = options?.resolveAssetUrl;
	const resolvedParts = manifest.parts.map((part) => ({
		...part,
		src: resolver ? resolver(part.src, rigUrl, part) : resolveRigAssetUrl(part.src, rigUrl)
	}));
	return {
		...manifest,
		parts: resolvedParts
	};
}
// src/engine/physics.ts
/**
* Secondary-Motion Physics Engine
*
* Our own coupled multi-stage pendulum chains:
* - 2-step Bangs chain
* - 3-step Side Hair chain (mid + trailing sky-cyan tips)
* - 3-step Back Hair chain (mid + trailing fluffy tips)
* - 2-step High-Bounce Ahoge chain
* - 2-step Cybernetic Cat-Ear metallic spring
* - 2D Liquid "Eye Jelly" X/Y wobble oscillator (for glossy iris highlights)
* - High-frequency Outer Eyelash Wing micro-wiggle
* - 2-step Heavy Pleated Skirt cloth pendulum
* - 3-step Light Dangling Ribbon & Hip Pouch pendulum
* - 3-step Aquatic Whale Tail coupled S-wave pendulum
* - Smooth Shoulder/Sleeve Arm follow-through
* - 2D under-damped Bust spring (drives the renderer's local chest mesh-deform field)
*/
/** A frame longer than this many physics steps drops the rest (no spiral after a stall). */
const MAX_STEPS_PER_FRAME = 8;
/** The fastest body shift the bust reacts to, in parameter units a second. */
const MAX_SHIFT_SPEED = 8;
const BODY_SHIFT_PARAMS = [
	"ParamBodyPosX",
	"ParamBodyPosY",
	"ParamBodyPosZ"
];
/** How far the body is shifted along one axis (0 x, 1 y, 2 z). A value that is not a number counts as none. */
function bodyShift(params, axis) {
	const shift = params[BODY_SHIFT_PARAMS[axis]];
	return Number.isFinite(shift) ? shift : 0;
}
/** Parameters the physics writes: every chain output plus the bust spring. */
function outputIdsOf(specs) {
	return [.../* @__PURE__ */ new Set([
		...specs.flatMap((c) => c.outputs.map((o) => o.param)),
		"ParamBustX",
		"ParamBustY"
	])];
}
var Live2DPhysicsEngine = class {
	chainSpecs = DEFAULT_PHYSICS_CHAINS;
	chains = DEFAULT_PHYSICS_CHAINS.map((c) => new MultiPendulumChain(c.nodes.map((n) => ({ ...n }))));
	/** Previous step's parameter values (for `move` inputs). */
	prevParams = {};
	/** Fixed physics step (s); 1/60 unless the rig sets physics.fps. */
	stepSec = 1 / 60;
	accumulator = 0;
	/** Simulation clock: advances by stepSec per step (breeze, water wave). */
	simTime = 0;
	stepInput = createDefaultParams();
	lastStepInput = null;
	/** Latest physics outputs, shown until the next step. */
	physicsOut = {};
	physicsPrevOut = {};
	outputIds = outputIdsOf(DEFAULT_PHYSICS_CHAINS);
	/** Diagnostics: largest move input (after weights, before limit) seen per chain since setChains. */
	impulsePeak = {};
	bustX = 0;
	bustVX = 0;
	bustY = 0;
	bustVY = 0;
	prevBodyY = 0;
	prevBreath = .5;
	prevAngleX = 0;
	prevAngleY = 0;
	prevBodyX = 0;
	prevBodyZ = 0;
	/** Where the body stood (ParamBodyPosX, Y, Z) at the last step, and how fast it was shifting then. */
	shiftWas = [
		0,
		0,
		0
	];
	shiftSpeed = [
		0,
		0,
		0
	];
	prevInitialized = false;
	elapsed = 0;
	hairDampingScale = 1;
	hairImpulseScale = 1;
	blinkTimer = 2.4;
	blinkPhase = -1;
	stageScratch = /* @__PURE__ */ new Float32Array(4);
	outParams = createDefaultParams();
	/**
	* Per-character hair tuning from the pack's `render.hairPhysics`, on top of the user's
	* PhysicsConfig. Pass undefined to go back to the shared defaults.
	*/
	setHairTuning(tuning) {
		const d = tuning && Number.isFinite(tuning.damping) ? tuning.damping : 1;
		const i = tuning && Number.isFinite(tuning.impulse) ? tuning.impulse : 1;
		this.hairDampingScale = Math.max(.05, Math.min(4, d));
		this.hairImpulseScale = Math.max(0, Math.min(2, i));
	}
	/**
	* Pendulum chains from the rig (`physics.chains`). Pass null/undefined for the built-in
	* defaults. Rebuilds the chains from rest.
	*/
	setChains(specs, fps) {
		this.chainSpecs = specs ?? DEFAULT_PHYSICS_CHAINS;
		this.chains = this.chainSpecs.map((c) => new MultiPendulumChain(c.nodes.map((n) => ({ ...n }))));
		this.outputIds = outputIdsOf(this.chainSpecs);
		for (const k of Object.keys(this.impulsePeak)) delete this.impulsePeak[k];
		this.stepSec = 1 / (fps && fps > 0 ? fps : 60);
		this.prevParams = {};
		this.clearSteps();
	}
	clearSteps() {
		this.accumulator = 0;
		this.lastStepInput = null;
		this.physicsOut = {};
		this.physicsPrevOut = {};
	}
	reset() {
		for (const chain of this.chains) chain.reset();
		this.bustX = 0;
		this.bustVX = 0;
		this.bustY = 0;
		this.bustVY = 0;
		this.prevInitialized = false;
		this.prevParams = {};
		this.clearSteps();
		this.blinkPhase = -1;
		this.blinkTimer = 2.2;
	}
	update(dtRaw, input, config, allowAutoBlink, externalForce) {
		const dt = Math.min(Math.max(dtRaw, .001), .05);
		this.elapsed += dt;
		const out = this.outParams;
		Object.assign(out, input);
		if (config.breathEnabled) {
			const wave = .5 + .5 * Math.sin(this.elapsed * 1.82 * config.breathSpeed);
			out.ParamBreath = Math.min(1, Math.max(0, wave * Math.min(1.4, config.breathAmp)));
		}
		if (config.ledPulse) {
			const pulse = .09 * Math.sin(this.elapsed * 2.55) + .03 * Math.sin(this.elapsed * 5.2);
			out.ParamCatEarGlow = Math.max(0, Math.min(1.5, out.ParamCatEarGlow + pulse));
		}
		if (config.autoBlink && allowAutoBlink) {
			if (this.blinkPhase < 0) {
				this.blinkTimer -= dt;
				if (this.blinkTimer <= 0) {
					this.blinkPhase = 0;
					const isDoubleBlink = Math.random() < .16;
					const jitter = .65 + Math.random() * .7;
					this.blinkTimer = isDoubleBlink ? .28 : Math.max(1.2, config.blinkInterval * jitter);
				}
			} else {
				const blinkDuration = .19;
				this.blinkPhase += dt / blinkDuration;
				if (this.blinkPhase >= 1) this.blinkPhase = -1;
				else {
					const p = this.blinkPhase;
					const closedAmount = p < .36 ? Math.sin(p / .36 * (Math.PI / 2)) : Math.cos((p - .36) / .64 * (Math.PI / 2));
					const mult = Math.max(0, 1 - closedAmount);
					out.ParamEyeLOpen *= mult;
					out.ParamEyeROpen *= mult;
				}
			}
		}
		if (config.enabled) {
			this.accumulator += dt;
			let steps = 0;
			while (this.accumulator >= this.stepSec - 1e-9 && steps < MAX_STEPS_PER_FRAME) {
				this.accumulator -= this.stepSec;
				steps++;
			}
			if (this.accumulator >= this.stepSec) this.accumulator = 0;
			const frame = out;
			if (steps > 0) {
				const from = this.lastStepInput;
				for (let s = 1; s <= steps; s++) {
					const a = Math.min(1, (dt - this.accumulator - (steps - s) * this.stepSec) / dt);
					const stepIn = this.stepInput;
					if (!from || a === 1) Object.assign(stepIn, frame);
					else for (const key in frame) {
						const v = frame[key];
						const f = from[key];
						stepIn[key] = typeof v === "number" && typeof f === "number" ? f + (v - f) * a : v;
					}
					this.simTime += this.stepSec;
					this.stepPhysics(this.stepSec, this.stepInput, config, externalForce);
					for (const id of this.outputIds) {
						this.physicsPrevOut[id] = this.physicsOut[id] ?? stepIn[id];
						this.physicsOut[id] = stepIn[id];
					}
				}
			}
			this.lastStepInput = { ...frame };
			const ahead = this.accumulator > 1e-9 ? this.accumulator / this.stepSec : 0;
			for (const id of this.outputIds) {
				const v = this.physicsOut[id];
				if (v === void 0) continue;
				const p = this.physicsPrevOut[id] ?? v;
				const lim = id === "ParamBustX" || id === "ParamBustY" ? 1 : 1.25;
				frame[id] = ahead ? Math.max(-lim, Math.min(lim, v + (v - p) * ahead)) : v;
			}
		} else {
			this.bustX = this.bustVX = this.bustY = this.bustVY = 0;
			out.ParamBustX = 0;
			out.ParamBustY = 0;
			this.accumulator = 0;
			this.clearSteps();
			this.prevInitialized = false;
			this.prevParams = {};
		}
		return out;
	}
	/**
	* One fixed physics step: chains and bust advance by dt with the parameters in `out`, and their
	* outputs are written back into `out`. Velocities are measured between consecutive steps.
	*/
	stepPhysics(dt, out, config, externalForce) {
		if (!this.prevInitialized) {
			this.prevAngleX = out.ParamAngleX;
			this.prevAngleY = out.ParamAngleY;
			this.prevBodyX = out.ParamBodyAngleX;
			this.prevBodyZ = out.ParamBodyAngleZ;
			this.prevBodyY = out.ParamBodyAngleY;
			this.rememberShift(out);
			this.prevBreath = out.ParamBreath;
			this.prevInitialized = true;
		}
		const vx = (out.ParamAngleX - this.prevAngleX) / dt;
		const vy = (out.ParamAngleY - this.prevAngleY) / dt;
		const vbx = (out.ParamBodyAngleX - this.prevBodyX) / dt;
		const vbz = (out.ParamBodyAngleZ - this.prevBodyZ) / dt;
		for (let axis = 0; axis < 3; axis++) {
			const speed = (bodyShift(out, axis) - this.shiftWas[axis]) / dt;
			this.shiftSpeed[axis] = Math.max(-8, Math.min(MAX_SHIFT_SPEED, speed));
		}
		const breeze1 = Math.sin(this.simTime * 1.45) * .042 + Math.sin(this.simTime * 2.7) * .014;
		const breeze2 = Math.sin(this.simTime * 1.2 + .8) * .05;
		const aquatic = Math.sin(this.simTime * 1.35) * .14 + Math.sin(this.simTime * .68 + 1.1) * .06 + (out.ParamBreath - .5) * .12;
		const extGravX = externalForce && Number.isFinite(externalForce.gravityX) ? Math.max(-1.2, Math.min(1.2, externalForce.gravityX)) : 0;
		const extGravY = externalForce && Number.isFinite(externalForce.gravityY) ? Math.max(-1.2, Math.min(1.2, externalForce.gravityY)) : 0;
		const extImpX = externalForce && Number.isFinite(externalForce.impulseX) ? Math.max(-1.5, Math.min(1.5, externalForce.impulseX)) : 0;
		const extImpY = externalForce && Number.isFinite(externalForce.impulseY) ? Math.max(-1.5, Math.min(1.5, externalForce.impulseY)) : 0;
		const signals = {
			breeze1,
			breeze2,
			aquatic,
			gravityX: extGravX,
			gravityY: extGravY,
			shakeX: extImpX,
			shakeY: extImpY
		};
		const params = out;
		const prev = this.prevParams;
		for (let ci = 0; ci < this.chainSpecs.length; ci++) {
			const spec = this.chainSpecs[ci];
			const gain = spec.intensity === "cloth" ? config.clothIntensity : spec.intensity === "jelly" ? config.eyeJellyIntensity : spec.intensity === "ear" ? config.earBounce : 1;
			let target = 0;
			for (const t of spec.angle) if (t.signal) target += signals[t.signal] * t.weight;
			else {
				const v = params[t.param];
				const c = t.center ?? physicsParamCenter(t.param);
				target += (Number.isFinite(v) ? v - c : 0) / physicsParamRange(t.param) * t.weight;
			}
			let impulse = 0;
			for (const t of spec.move) {
				if (t.signal) {
					impulse += signals[t.signal] * t.weight;
					continue;
				}
				const v = params[t.param];
				const cur = Number.isFinite(v) ? v : 0;
				let speed = (cur - (prev[t.param] ?? cur)) / dt / physicsParamRange(t.param);
				if (t.clamp !== void 0) speed = Math.max(-t.clamp, Math.min(t.clamp, speed));
				if (t.abs) speed = Math.abs(speed);
				impulse += speed * t.weight;
			}
			const peak = this.impulsePeak[spec.id] ?? 0;
			if (Math.abs(impulse) > peak) this.impulsePeak[spec.id] = Math.abs(impulse);
			if (spec.limit !== void 0) impulse = Math.max(-spec.limit, Math.min(spec.limit, impulse));
			const hairTuned = spec.tuning === "hair";
			const k = (spec.springs === "user" ? config.hairStiffness : 1) * spec.stiffness;
			const d = (spec.springs === "user" ? config.hairDamping : 1) * spec.damping * (hairTuned ? this.hairDampingScale : 1);
			this.chains[ci].stepInto(dt, target * gain, impulse * gain * (hairTuned ? this.hairImpulseScale : 1), k, d, this.stageScratch);
			const mix = spec.mix ?? 1;
			for (const o of spec.outputs) {
				const value = mix === 1 ? this.stageScratch[o.node] : this.stageScratch[o.node] * mix;
				out[o.param] = o.clamp !== void 0 ? Math.max(-o.clamp, Math.min(o.clamp, value)) : value;
			}
		}
		this.stepBust(dt, out, config, vx, vy, vbx, vbz, extGravX, extGravY, extImpX, extImpY);
		this.prevAngleX = out.ParamAngleX;
		this.prevAngleY = out.ParamAngleY;
		this.prevBodyX = out.ParamBodyAngleX;
		this.prevBodyZ = out.ParamBodyAngleZ;
		this.prevBodyY = out.ParamBodyAngleY;
		this.rememberShift(out);
		this.prevBreath = out.ParamBreath;
		for (const spec of this.chainSpecs) for (const t of spec.move) {
			if (!t.param) continue;
			const v = out[t.param];
			this.prevParams[t.param] = Number.isFinite(v) ? v : 0;
		}
	}
	/**
	* Bust physics: an under-damped 2D mass-spring hung from the rib cage.
	*
	* The chest is the moving support; the soft tissue lags behind it. Body/breath velocity is
	* fed in as a driving force (same convention as the hair chains), so steady motion yields a
	* lag offset and stopping releases a decaying ~2 Hz jiggle. Outputs are normalized offsets in
	* rest-pose canvas axes (+Y = down) consumed by the renderer's local mesh-deform field.
	*/
	rememberShift(out) {
		for (let axis = 0; axis < 3; axis++) this.shiftWas[axis] = bodyShift(out, axis);
	}
	stepBust(dt, out, config, vx, vy, vbx, vbz, extGravX = 0, extGravY = 0, extImpX = 0, extImpY = 0) {
		const intensity = Number.isFinite(config.bustIntensity) ? Math.max(0, config.bustIntensity) : 1;
		if (intensity <= 1e-4) {
			this.bustX = this.bustVX = this.bustY = this.bustVY = 0;
			out.ParamBustX = 0;
			out.ParamBustY = 0;
			return;
		}
		const soft = Number.isFinite(config.bustSoftness) ? Math.max(.4, Math.min(2, config.bustSoftness)) : 1;
		const vby = (out.ParamBodyAngleY - this.prevBodyY) / dt;
		const vBreath = (out.ParamBreath - this.prevBreath) / dt;
		const kY = 150 / (soft * soft);
		const kX = 118 / (soft * soft);
		const c = 5.2 / soft;
		const [shiftX, shiftY, shiftZ] = this.shiftSpeed;
		let fy = vby * 2.7 + vBreath * 13 + vy * .3 + shiftY * 18 + shiftZ * 11 + extImpY * 22;
		let fx = -vbx * 1.45 - vbz * 1.8 - vx * .25 - shiftX * 16 - extImpX * 18;
		const fyMax = kY * 1.4;
		const fxMax = kX * 1.4;
		fy = fy > fyMax ? fyMax : fy < -fyMax ? -fyMax : fy;
		fx = fx > fxMax ? fxMax : fx < -fxMax ? -fxMax : fx;
		const targetX = out.ParamBodyAngleZ / 12 * .22 + extGravX * .26;
		const targetY = extGravY * .16;
		const steps = dt > .025 ? 2 : 1;
		const h = dt / steps;
		const decay = Math.exp(-c * h);
		for (let i = 0; i < steps; i++) {
			this.bustVY += (fy + (targetY - this.bustY) * kY) * h;
			this.bustVY *= decay;
			this.bustY += this.bustVY * h;
			this.bustVX += (fx + (targetX - this.bustX) * kX) * h;
			this.bustVX *= decay;
			this.bustX += this.bustVX * h;
		}
		const lim = 1.6;
		if (this.bustY > lim) {
			this.bustY = lim;
			this.bustVY *= -.3;
		} else if (this.bustY < -1.6) {
			this.bustY = -1.6;
			this.bustVY *= -.3;
		}
		if (this.bustX > lim) {
			this.bustX = lim;
			this.bustVX *= -.3;
		} else if (this.bustX < -1.6) {
			this.bustX = -1.6;
			this.bustVX *= -.3;
		}
		const yArc = this.bustY - .12 * this.bustX * this.bustX;
		out.ParamBustX = Math.tanh(this.bustX * intensity);
		out.ParamBustY = Math.tanh(yArc * intensity);
	}
};
// src/engine/castLight.ts
/** Relative length of the shadow cast along a directional light.
* Keep the straight-on pose exact. The projected length on a curved
* cheek approaches a limit as the light grazes the silhouette.
*/
function lightReach(lz, incidence, limit) {
	const gain = lz / Math.max(.2, incidence);
	if (limit === void 0 || gain <= 1) return gain;
	const x = gain - 1;
	return 1 + x / Math.hypot(1, x / (limit - 1));
}
/** Use a drawing-space grid, independent of camera pan and rotation. Reserve a
* filter border around the viewport even when zoomed in or rendering a tile.
* The origin moves only in whole texels. The penumbra may change with pitch
* without resampling the entire mask on each frame. */
function castProjection(out, canvasW, canvasH, width, height, zoom, panX, panY, radius) {
	const s = Math.max(1e-6, zoom * Math.min(width / canvasW, height / canvasH));
	const pad = 2 * radius + 3;
	const k = Math.min(1, 2 / Math.max(radius, 1), Math.max(1, width - 4) / (width / s + 2 * pad), Math.max(1, height - 4) / (height / s + 2 * pad));
	const cx = canvasW * .5 - panX * width / (2 * s);
	const cy = canvasH * .5 + panY * height / (2 * s);
	out[0] = k / width;
	out[1] = k / height;
	out[2] = -Math.floor(cx * k - .5 * width) / width;
	out[3] = -Math.floor(cy * k - .5 * height) / height;
}
/** One filtered silhouette for all overlapping casters. u_cast.xy transforms
* drawing coordinates to clip texture UVs with translation zw.
* The same kernel can be used on a screen-space fringe mask.
*/
const CAST_FILTER = `
uniform vec4 u_cast;
uniform vec2 u_castStep;
float castTap(vec2 p) {
  return textureLod(u_clipMask,p,0.).a;
}
float castMask(vec2 p) {
  vec2 x=vec2(u_castStep.x,0.), y=vec2(0.,u_castStep.y);
  float center = castTap(p);
  float inner = castTap(p-x)+castTap(p+x)+castTap(p-y)+castTap(p+y);
  float outer = castTap(p-x-y)+castTap(p+x-y)+castTap(p-x+y)+castTap(p+x+y);
  return (4.*center+2.*inner+outer)*.0625;
}
`;
// src/engine/canvasCoords.ts
/**
* Convert CSS client coordinates into clamped WebGL framebuffer pixel coordinates
* with Y-axis flipped (origin at bottom-left). Returns null when outside the canvas.
*/
function resolveCanvasPixelCoords(clientX, clientY, rect, canvasWidth, canvasHeight) {
	if (rect.width <= 0 || rect.height <= 0 || canvasWidth <= 0 || canvasHeight <= 0) return null;
	const relX = clientX - rect.left;
	const relY = clientY - rect.top;
	if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
	const scaleX = canvasWidth / rect.width;
	const scaleY = canvasHeight / rect.height;
	const px = Math.min(canvasWidth - 1, Math.max(0, Math.floor(relX * scaleX)));
	const py = Math.min(canvasHeight - 1, Math.max(0, Math.floor(relY * scaleY)));
	return {
		glX: px,
		glY: canvasHeight - 1 - py
	};
}
// src/engine/fineMouth.ts
/**
* Small mouth and nose movements on top of open / wide / pucker: lips pressed together, a shrug
* of the chin, the upper lip lifting, the lower lip dropping, and a wrinkled nose.
*
* `MouthDetail.set` takes the frame's parameter values once; the renderer then asks it per layer
* and per vertex. With all five fine parameters at 0 every answer is exactly what the plain
* mouth gives, so characters that never use them draw as before.
*/
const unit$1 = (v) => Number.isFinite(v) ? v <= 0 ? 0 : v >= 1 ? 1 : v : 0;
/**
* Blend weight (0..1) for switching from the open mouth cavity to a dedicated `mouth_pout` layer
* on U/O vowels. Returns 0 when the rig has no visible `mouth_pout` layer so U/O vowels never
* fade the cavity out into nothing.
*/
function computePoutBlend(poutDriver, poutKeep, hasVisiblePout) {
	if (!hasVisiblePout) return 0;
	const x = Math.max(0, Math.min(1, (poutDriver - .36) / .14));
	return x * x * (3 - 2 * x) * unit$1(poutKeep);
}
/**
* Horizontal mouth scale for open mouth layers. When a rig lacks a visible `mouth_pout`
* layer, simultaneous funnel + pucker + negative mouthForm would otherwise pinch the single-
* topology mouth cavity down to a ~0.16 slit; enforce a round O/U floor (0.44) in that case,
* and a 0.25 non-inversion safety floor otherwise.
*/
function computeMouthScaleX(mouthForm, mouthFunnel, mouthPucker, fineDelta, hasVisiblePout) {
	const raw = .86 + mouthForm * .28 - mouthFunnel * .32 - mouthPucker * .38 + fineDelta;
	return Math.max(hasVisiblePout ? .25 : .44, Math.min(1.45, raw));
}
var MouthDetail = class {
	/** The four fine values this frame, each 0 to 1. */
	press = 0;
	shrug = 0;
	upperUp = 0;
	lowerDown = 0;
	/** Opacity multiplier for the cavity and tongue: dimmer behind pressed lips. */
	cavityAlpha = 1;
	/** Opacity multiplier for the teeth. */
	teethAlpha = 1;
	/** Vertical scale of the open mouth. Always positive, so the mesh never turns inside out. */
	heightScale = 1;
	/** Whether shrug or lip parting moves cavity vertices this frame. */
	shifts = false;
	set(mouthOpen, mouthFunnel, mouthPucker, mouthPress, mouthShrug, mouthUpperUp, mouthLowerDown) {
		const open = unit$1(mouthOpen);
		const funnel = unit$1(mouthFunnel);
		const pucker = unit$1(mouthPucker);
		const press = this.press = unit$1(mouthPress);
		const shrug = this.shrug = unit$1(mouthShrug);
		const upperUp = this.upperUp = unit$1(mouthUpperUp);
		const lowerDown = this.lowerDown = unit$1(mouthLowerDown);
		this.cavityAlpha = 1 - press * .35;
		const plainTeeth = Math.max(.18, 1 - pucker * .65 - funnel * .35);
		this.teethAlpha = press === 0 && upperUp === 0 ? plainTeeth : Math.max(.08, Math.min(1, plainTeeth + upperUp * .45) * (1 - press * .55));
		const plainHeight = .24 + open * .92 + funnel * .24 - pucker * .16;
		this.heightScale = press === 0 && upperUp === 0 && lowerDown === 0 ? plainHeight : (plainHeight + upperUp * .12 + lowerDown * .16) * (1 - press * .28);
		this.shifts = shrug !== 0 || upperUp !== 0 || lowerDown !== 0;
		return this;
	}
	/**
	* How far down (rig px) a cavity vertex moves, at (u, v) across and down the mouth box. The
	* upper lip lifts the top edge, the lower lip drops the bottom edge, both most at the centre;
	* a shrug lifts the whole mouth. Never decreases with v, so rows cannot cross.
	*/
	/**
	* The four values weighed into one number: how much they change some measure of the mouth
	* (a width, a height, a drop). Each weight is that measure's change at a value of 1.
	*/
	weigh(press, shrug, upperUp, lowerDown) {
		return this.press * press + this.shrug * shrug + this.upperUp * upperUp + this.lowerDown * lowerDown;
	}
	/** What pressed lips leave of a height or an alpha: 1 at rest, 1 - amount when fully pressed. */
	pressed(amount) {
		return 1 - this.press * amount;
	}
	/**
	* Vertical shift of a lip point at height v (0 top, 1 bottom), in pixels at a value of 1:
	* a shrug lifts the whole mouth, the upper lip lifts its top, the lower lip drops its bottom.
	*/
	lipShiftY(v, shrug, upperUp, lowerDown) {
		return -this.shrug * shrug - this.upperUp * upperUp * (1 - v) + this.lowerDown * lowerDown * v;
	}
	cavityShiftY(u, v) {
		if (!this.shifts || !Number.isFinite(u) || !Number.isFinite(v)) return 0;
		const centre = evalBezierPath1D(u, .15, 1, 1, .15);
		return -this.upperUp * 4.6 * centre * (1 - v) + this.lowerDown * 5 * centre * v - this.shrug * 3.2 * (.4 + .6 * centre);
	}
};
/** How far a full nose wrinkle lifts the nose, in rig px. */
const NOSE_WRINKLE_LIFT = 3.2;
/** Vertical move of the nose for ParamNoseSneer (negative is up), for layers that follow its tip. */
function noseWrinkleLiftY(noseSneer) {
	const s = unit$1(noseSneer);
	return s <= 0 ? 0 : -s * NOSE_WRINKLE_LIFT;
}
/** A nose vertex under ParamNoseSneer: wider, shorter and lifted about the centre of its box. */
function wrinkleNoseInto(x, y, boxCentreX, boxCentreY, noseSneer, out) {
	const s = unit$1(noseSneer);
	if (s <= 0) {
		out[0] = x;
		out[1] = y;
		return;
	}
	out[0] = boxCentreX + (x - boxCentreX) * (1 + s * .1);
	out[1] = boxCentreY + (y - boxCentreY) * (1 - s * .18) - s * NOSE_WRINKLE_LIFT;
}
// src/engine/rigAnchors.ts
/**
* Resolves the shared root anchor for multi-layer `HEAD_FIN` parts on one side.
* Preserves legacy `head_fin_L` / `head_fin_R` priority while falling back to the
* primary `HEAD_FIN` part on that side so custom-ID or multi-layer fins never separate.
*/
function resolveHeadFinAnchor(parts, partMap, side) {
	const exact = partMap.get(side === "L" ? "head_fin_L" : "head_fin_R");
	if (exact) return exact;
	const isLeft = side === "L";
	const candidates = parts.filter((p) => p.role === Role.HEAD_FIN && (isLeft ? p.sideSign >= 0 : p.sideSign < 0));
	if (candidates.length === 0) return void 0;
	return candidates.find((p) => /_(base|main)$/i.test(p.meta.id)) ?? candidates[0];
}
/**
* Resolves the shared shoulder anchor for multi-part `ARM_LIMB` layers on one side
* (e.g. `arm_L_upper`, `sleeve_L`, `hand_L`). Preserves exact `arm_L` / `arm_R` priority.
*/
function resolveArmAnchor(parts, partMap, side) {
	const exact = partMap.get(side === "L" ? "arm_L" : "arm_R");
	if (exact) return exact;
	const isLeft = side === "L";
	const candidates = parts.filter((p) => p.role === Role.ARM_LIMB && (isLeft ? p.sideSign >= 0 : p.sideSign < 0));
	if (candidates.length === 0) return void 0;
	return candidates.find((p) => /^arm_/i.test(p.meta.id) || /_(upper|base|main)$/i.test(p.meta.id)) ?? candidates[0];
}
/**
* Computes unified skirt bounds across `SKIRT_PLEATED` and `CLOTH_SWAY` parts:
* - Horizontal span covers all `SKIRT_PLEATED` and `CLOTH_SWAY` parts so wide dresses
*   and overskirts are never truncated at the edge of a narrow inner skirt box.
* - Vertical span comes from `SKIRT_PLEATED` (falling back to non-back `CLOTH_SWAY`
*   layers) so `isBackLayer` coat tails keep their lower-hem `extraV` extension.
*/
function computeUnifiedSkirtBounds(parts, _partMap) {
	const allPleated = parts.filter((p) => p.role === Role.SKIRT_PLEATED);
	const pleated = allPleated.some((p) => p.meta.visible) ? allPleated.filter((p) => p.meta.visible) : allPleated;
	const allCloth = parts.filter((p) => p.role === Role.CLOTH_SWAY);
	const cloth = allCloth.some((p) => p.meta.visible) ? allCloth.filter((p) => p.meta.visible) : allCloth;
	const horizSources = [...pleated, ...cloth];
	if (horizSources.length === 0) return {
		hasSkirtBounds: false,
		skirtX: 0,
		skirtY: 0,
		skirtW: 1,
		skirtH: 1
	};
	let vertSources;
	if (pleated.length > 0) vertSources = pleated;
	else {
		const frontCloth = cloth.filter((p) => !p.isBackLayer);
		vertSources = frontCloth.length > 0 ? frontCloth : cloth;
	}
	let minX = Infinity;
	let maxX = -Infinity;
	for (const p of horizSources) {
		const b = p.meta.bounds;
		if (b.x < minX) minX = b.x;
		if (b.x + b.w > maxX) maxX = b.x + b.w;
	}
	let minY = Infinity;
	let maxY = -Infinity;
	for (const p of vertSources) {
		const b = p.meta.bounds;
		if (b.y < minY) minY = b.y;
		if (b.y + b.h > maxY) maxY = b.y + b.h;
	}
	return {
		hasSkirtBounds: true,
		skirtX: minX,
		skirtY: minY,
		skirtW: Math.max(1, maxX - minX),
		skirtH: Math.max(1, maxY - minY)
	};
}
function buildTailSpine(groupParts, preferredIds, fallback) {
	if (groupParts.length === 0) return fallback;
	const active = groupParts.some((p) => p.meta.visible) ? groupParts.filter((p) => p.meta.visible) : groupParts;
	let rootPart;
	for (const id of preferredIds) {
		rootPart = active.find((p) => p.meta.id === id);
		if (rootPart) break;
	}
	if (!rootPart) rootPart = active.find((p) => /(^|_)(base|whale_tail|tail)$/i.test(p.meta.id)) ?? active[0];
	const rX = rootPart.rootX;
	const rY = rootPart.rootY;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const tp of active) {
		const b = tp.meta.bounds;
		if (b.x < minX) minX = b.x;
		if (b.y < minY) minY = b.y;
		if (b.x + b.w > maxX) maxX = b.x + b.w;
		if (b.y + b.h > maxY) maxY = b.y + b.h;
	}
	const spX = (minX + maxX) * .5 - rX;
	const spY = (minY + maxY) * .5 - rY;
	const spLen = Math.hypot(spX, spY);
	const dirX = spLen >= 4 ? spX / spLen : 0;
	const dirY = spLen >= 4 ? spY / spLen : 1;
	const perpX = dirY;
	const perpY = -dirX;
	let maxProj = 24;
	const cX0 = (minX - rX) * dirX + (minY - rY) * dirY;
	const cX1 = (maxX - rX) * dirX + (minY - rY) * dirY;
	const cX2 = (minX - rX) * dirX + (maxY - rY) * dirY;
	const cX3 = (maxX - rX) * dirX + (maxY - rY) * dirY;
	if (cX0 > maxProj) maxProj = cX0;
	if (cX1 > maxProj) maxProj = cX1;
	if (cX2 > maxProj) maxProj = cX2;
	if (cX3 > maxProj) maxProj = cX3;
	return {
		rootX: rX,
		rootY: rY,
		dirX,
		dirY,
		perpX,
		perpY,
		maxProj
	};
}
/**
* Computes tail spine metrics for `WHALE_TAIL` parts:
* - Single central tails (including rigs with `whale_tail_base` + `whale_tail_fin_L/R`)
*   share one continuous spine so fins remain 0.00px locked to the central tail.
* - Bilateral paired tails (no central/un-sided active tail part, with both L and R tail
*   parts) compute independent left and right spines.
* - Hidden alternate tails are ignored when visible tail parts exist so they cannot distort
*   the active tail's spine.
*/
function computeTailSpineSet(parts, _partMap, canvasW, canvasH) {
	const fallback = {
		rootX: canvasW * .5,
		rootY: canvasH * .7,
		dirX: 0,
		dirY: 1,
		perpX: 1,
		perpY: 0,
		maxProj: 1
	};
	const tailParts = parts.filter((p) => p.role === Role.WHALE_TAIL);
	if (tailParts.length === 0) return {
		shared: fallback,
		left: null,
		right: null
	};
	const activeTailParts = tailParts.some((p) => p.meta.visible) ? tailParts.filter((p) => p.meta.visible) : tailParts;
	const leftParts = tailParts.filter((p) => p.sideSign > 0);
	const rightParts = tailParts.filter((p) => p.sideSign < 0);
	if (leftParts.length > 0 && rightParts.length > 0 && activeTailParts.every((p) => p.sideSign !== 0)) {
		const left = buildTailSpine(leftParts, [
			"whale_tail_L",
			"tail_L",
			"whale_tail_base_L"
		], fallback);
		return {
			shared: left,
			left,
			right: buildTailSpine(rightParts, [
				"whale_tail_R",
				"tail_R",
				"whale_tail_base_R"
			], fallback)
		};
	}
	return {
		shared: buildTailSpine(tailParts, ["whale_tail", "whale_tail_base"], fallback),
		left: null,
		right: null
	};
}
function selectTailSpine(spines, sideSign) {
	if (spines.left && sideSign > 0) return spines.left;
	if (spines.right && sideSign < 0) return spines.right;
	return spines.shared;
}
// src/engine/rigLayout.ts
/**
* The layered SDK and earlier rigs share a format number. Use their authored
* part flags to distinguish the two conventions, including on cache restore.
* A visibility toggle must not switch the rig to another coordinate system.
*/
function rigLayout(parts, render) {
	const layered = parts.some(({ meta }) => meta.maskOnly || meta.clipInvert || meta.ledGlow !== void 0);
	const panels = parts.filter((p) => p.role === Role.SKIRT_PLEATED || p.role === Role.CLOTH_SWAY);
	return {
		projectLids: !layered || Boolean(render.headSolid || render.smileBend),
		cavityCutoff: layered && !render.lipSeam ? .12 : .32,
		authoredMouth: Boolean(render.lipSeam || render.headSolid || render.mouthLine),
		worldSkirt: layered || panels.length > 1
	};
}
// src/engine/outlineFair.ts
/** Length beside the chin tip, in spans, over which the two sides come together. */
const JOIN = .1;
/** Canvas px from the edge up to which points go with the line, and where that has eased out. */
const LINE_NEAR = 4;
const LINE_FAR = 50;
/** Height from which points beside the line go with it, and the numbers kept per point. */
const HOLD_FROM = .2;
const NEAR = 9;
const smooth$2 = (t) => {
	t = Math.max(0, Math.min(1, t));
	return t * t * (3 - 2 * t);
};
/** Reads the edges finer than a texel, so the fit does not answer to rounding. */
function traceFairRows(alphaAt, uMin, uMax, vFrom, vTo, step = .01) {
	const du = .004, L = [], R = [];
	const cross = (u, v, dir) => {
		const a = alphaAt(u - dir * du, v), b = alphaAt(u, v);
		return u - (b > a ? dir * du * (b - 128) / (b - a) : 0);
	};
	for (let v = vFrom; v <= vTo; v += step) {
		let l = uMin, r = uMax;
		while (l < uMax && alphaAt(l, v) < 128) l += du;
		if (l >= uMax) break;
		while (r > l && alphaAt(r, v) < 128) r -= du;
		L.push(cross(l, v, 1));
		R.push(cross(r, v, -1));
	}
	if (L.length < 10) return null;
	return {
		v0: vFrom,
		step,
		edges: [Float32Array.from(L), Float32Array.from(R)]
	};
}
/**
* Local quadratic fit along a line of points [x, y, x, y, ...], written to `out` as the shift of
* each point. `reach` is the half window, `at` takes the length along the line.
*/
function fairLine(p, reach, out, at) {
	const n = p.length / 2;
	at[0] = 0;
	for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
	let from = 0;
	for (let i = 0; i < n; i++) {
		let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, x0 = 0, x1 = 0, x2 = 0, y0 = 0, y1 = 0, y2 = 0, count = 0;
		while (at[i] - at[from] >= reach) from++;
		for (let k = from; k < n && at[k] - at[i] < reach; k++) {
			const t = (at[k] - at[i]) / reach, a = Math.abs(t);
			const len = (at[Math.min(n - 1, k + 1)] - at[Math.max(0, k - 1)]) / 2;
			const w = (1 - a * a * a) ** 3 * len, x = p[2 * k] - p[2 * i], y = p[2 * k + 1] - p[2 * i + 1];
			s0 += w;
			s1 += w * t;
			s2 += w * t * t;
			s3 += w * t * t * t;
			s4 += w * t * t * t * t;
			x0 += w * x;
			x1 += w * x * t;
			x2 += w * x * t * t;
			y0 += w * y;
			y1 += w * y * t;
			y2 += w * y * t * t;
			count++;
		}
		const a = s2 * s4 - s3 * s3, b = s2 * s3 - s1 * s4, c = s1 * s3 - s2 * s2, det = s0 * a + s1 * b + s2 * c;
		const k = count > 4 && det > 1e-9 * s0 * s0 * s0 ? 1 / det : 0;
		out[2 * i] = (a * x0 + b * x1 + c * x2) * k;
		out[2 * i + 1] = (a * y0 + b * y1 + c * y2) * k;
	}
}
/** The shift of the face for one pose, read back by rest height and distance from the edges. */
var OutlineFair = class {
	active = false;
	rows = null;
	line = /* @__PURE__ */ new Float32Array(0);
	/** Whole shift of each edge point from rest, canvas px; the painted line takes it as it is. */
	travel = [/* @__PURE__ */ new Float32Array(0), /* @__PURE__ */ new Float32Array(0)];
	along = [/* @__PURE__ */ new Float32Array(0), /* @__PURE__ */ new Float32Array(0)];
	amount = 0;
	span = 1;
	shift = [/* @__PURE__ */ new Float32Array(0), /* @__PURE__ */ new Float32Array(0)];
	/**
	* `place` gives the live canvas point of a rest point; `amount` (0..1) and the top of the rows
	* ease the shift in. `span` is the length of one unit in canvas px, `reach` in units.
	*/
	prepare(rows, amount, reach, span, place) {
		this.active = !!rows && amount > 0;
		if (!rows || !this.active) return;
		const n = rows.edges[0].length;
		if (this.line.length !== 2 * n) {
			this.line = new Float32Array(2 * n);
			this.shift = [new Float32Array(2 * n), new Float32Array(2 * n)];
			this.travel = [new Float32Array(2 * n), new Float32Array(2 * n)];
			this.along = [new Float32Array(n), new Float32Array(n)];
		}
		if (this.rows !== rows || this.span !== span) this.near.length = 0;
		this.cursor = 0;
		this.rows = rows;
		this.amount = amount;
		this.span = span;
		for (const side of [0, 1]) {
			const out = this.shift[side];
			const go = this.travel[side], at = this.point;
			for (let i = 0; i < n; i++) {
				place(rows.edges[side][i], rows.v0 + i * rows.step, at);
				this.line[2 * i] = at[0];
				this.line[2 * i + 1] = at[1];
				go[2 * i] = at[0] - at[2];
				go[2 * i + 1] = at[1] - at[3];
			}
			fairLine(this.line, reach * span, out, this.along[side]);
		}
		const [a, b] = this.shift, end = 2 * n - 2;
		const ex = (a[end] + b[end]) / 2, ey = (a[end + 1] + b[end + 1]) / 2;
		for (const side of [0, 1]) {
			const out = this.shift[side], go = this.travel[side], at = this.along[side];
			const dx = ex - out[end], dy = ey - out[end + 1];
			for (let i = 0; i < n; i++) {
				const k = amount * smooth$2(i * rows.step / .3);
				const j = 1 - smooth$2((at[n - 1] - at[i]) / (JOIN * span));
				out[2 * i] = (out[2 * i] + dx * j) * k;
				out[2 * i + 1] = (out[2 * i + 1] + dy * j) * k;
				go[2 * i] += out[2 * i];
				go[2 * i + 1] += out[2 * i + 1];
			}
		}
	}
	point = /* @__PURE__ */ new Float32Array(4);
	/**
	* Beside the edge a point goes with the nearest point of the line instead of its own row: rows
	* sliding past each other would smear the painted line where the chin swings. From the mouth
	* down only; the cheek beside the far eye is drawn together too closely for it. `du`, `dv` is the
	* plain turn's canvas shift of the point; `out` holds the correction so far.
	*/
	hold(u, v, du, dv, out) {
		if (v <= HOLD_FROM) return;
		const c = this.near, o = NEAR * this.cursor++;
		if (c[o] !== u || c[o + 1] !== v) this.findNear(u, v, o);
		const w = this.amount * c[o + 2];
		if (!w) return;
		let x = 0, y = 0;
		for (const side of [0, 1]) {
			const share = c[o + 3 + 3 * side];
			if (!share) continue;
			const go = this.travel[side], k = 2 * c[o + 4 + 3 * side], f = c[o + 5 + 3 * side];
			x += share * (go[k] + (go[k + 2] - go[k]) * f);
			y += share * (go[k + 1] + (go[k + 3] - go[k + 1]) * f);
		}
		out[0] += (x - du - out[0]) * w;
		out[1] += (y - dv - out[1]) * w;
	}
	/**
	* Nearest line points of the rest points, in the order they are read: u, v, weight, then share,
	* row and fraction per side. The same vertices come every frame, so each is looked up once.
	*/
	near = [];
	cursor = 0;
	findNear(u, v, o) {
		const c = this.near, r = this.rows, n = r.edges[0].length, far = LINE_FAR / this.span, near = LINE_NEAR / this.span;
		const first = Math.max(0, Math.floor((v - far - r.v0) / r.step)), last = Math.min(n - 2, Math.ceil((v + far - r.v0) / r.step));
		let sum = 0, least = far;
		for (const side of [0, 1]) {
			const e = r.edges[side];
			let best = far, k = -1, f = 0;
			for (let i = first; i <= last; i++) {
				const a = e[i + 1] - e[i], px = u - e[i], py = v - r.v0 - i * r.step;
				const t = Math.max(0, Math.min(1, (px * a + py * r.step) / (a * a + r.step * r.step)));
				const d = Math.hypot(px - t * a, py - t * r.step);
				if (d < best) [best, k, f] = [
					d,
					i,
					t
				];
			}
			const w = k < 0 ? 0 : (1 - best / far) ** 2 / (best * best + 1e-6);
			sum += w;
			least = Math.min(least, best);
			c[o + 3 + 3 * side] = w;
			c[o + 4 + 3 * side] = k;
			c[o + 5 + 3 * side] = f;
		}
		c[o] = u;
		c[o + 1] = v;
		c[o + 2] = sum ? smooth$2((v - HOLD_FROM) / .3) * (1 - smooth$2((least - near) / (far - near))) : 0;
		if (sum) {
			c[o + 3] /= sum;
			c[o + 6] /= sum;
		}
	}
	/** Canvas shift at rest u, v: all of it at an edge, easing out across the cheek. */
	read(u, v, du, dv, out) {
		out[0] = out[1] = 0;
		const r = this.rows;
		const n = r.edges[0].length, t = Math.min(n - 1, (v - r.v0) / r.step);
		if (t <= 0) return;
		const i = Math.min(n - 2, Math.floor(t)), f = t - i;
		for (const side of [0, 1]) {
			const e = r.edges[side], edge = e[i] + (e[i + 1] - e[i]) * f;
			const w = 1 - smooth$2((side ? edge - u : u - edge) / .4);
			if (w <= 0) continue;
			const o = r.edges[1 - side], other = o[i] + (o[i + 1] - o[i]) * f;
			const share = smooth$2(Math.abs(u - other) / Math.max(.001, Math.abs(edge - other)));
			const s = this.shift[side];
			for (const k of [0, 1]) out[k] += (s[2 * i + k] + (s[2 * i + 2 + k] - s[2 * i + k]) * f) * w * share;
		}
		this.hold(u, v, du, dv, out);
	}
};
// src/engine/faceProjection.ts
function smooth$1(x) {
	const t = Math.min(1, Math.max(0, x));
	return t * t * (3 - 2 * t);
}
var FaceProjection = class {
	yaw = 0;
	up = 0;
	down = 0;
	tilt = 0;
	sinTurn = 0;
	flatten = 0;
	nose = 0;
	carry = 0;
	du = 0;
	dv = 0;
	crown = 0;
	/** Pose constants shared by the face, face overlays and far-eye clearance. */
	prepare(s, yaw, pitch, tilt) {
		this.yaw = Math.max(-1, Math.min(1, yaw));
		this.up = Math.max(0, Math.min(1, pitch));
		this.down = Math.max(0, Math.min(1, -pitch));
		this.tilt = tilt;
		this.sinTurn = Math.sin(this.yaw * s.turn);
		this.flatten = 1 - Math.cos(this.yaw * s.turn);
		this.nose = s.faceDepth * this.sinTurn;
		this.carry = this.yaw * (s.neck + s.neckUp * this.up + s.neckDown * this.down);
	}
	offset(u, v) {
		const { yaw, up, down } = this;
		const jaw = smooth$1((v - .16) / .7);
		const cheek = smooth$1((v + .08) / .6);
		this.crown = smooth$1((-v - .28) / 1.35);
		const side = u * u / (1 + .8 * u * u);
		const depth = this.nose * (1 - 1.345 * side) - this.sinTurn * this.crown * .09;
		const squeeze = this.flatten * (.62 + .16 * this.crown);
		this.du = depth + this.carry - u * squeeze + u * (up * (.036 + .075 * cheek) - .035 * down * cheek) + yaw * (.053 * jaw + .013 * cheek * side - .022 * down);
		this.dv = u * this.tilt * (1 - jaw * .65) + down * (.225 - .155 * jaw - .08 * side) - up * (.205 - .196 * jaw + .045 * yaw * yaw * jaw - .09 * side - .062 * side * cheek) + yaw * yaw * (.052 * side * cheek - .025 * jaw);
		const near = u + .31 * Math.sign(yaw);
		const rounded = smooth$1((v - .196) / .41) / (1 + 13 * near * near);
		const weight = yaw * yaw * (1 + .58 * down * (1 - yaw * yaw));
		this.dv += weight * (.022 + .023 * down - .005 * up) * rounded * (1 - .47 * smooth$1((v - .68) / .145));
	}
};
// src/engine/rearHair.ts
function tangent(a, b) {
	return a * b > 0 ? 2 * a * b / (a + b) : 0;
}
/** Interpolate the travel of the hidden hemisphere, not the gain alone. Linear
* gain changes gave the rim a visible change of velocity at each five-degree key.
* Harmonic tangents preserve monotonic travel and the two sides meet at rest. */
function rearGain(keys, yaw) {
	if (!keys) return 1;
	const gains = yaw < 0 ? keys.left : keys.right;
	const x = Math.min(6, Math.abs(yaw) * 6);
	const m0 = tangent(keys.left[0], keys.right[0]);
	if (x < 1e-6) return m0;
	const i = Math.min(5, Math.floor(x)), f = x - i;
	const a = i === 0 ? 0 : gains[i - 1] * i;
	const b = gains[i] * (i + 1);
	const d = b - a;
	const before = i <= 1 ? a : a - gains[i - 2] * (i - 1);
	const after = i === 5 ? d : gains[i + 1] * (i + 2) - b;
	const m = i === 0 ? m0 : tangent(before, d);
	const n = tangent(d, after);
	return (a + f * (m + f * (3 * d - 2 * m - n + f * (m + n - 2 * d)))) / x;
}
/** Use the existing mesh budget on painted pixels, preserving the outer UVs.
* Some wide sheets contain only a small painted strip in the middle. */
function paintedGrid(alpha, cols, rows) {
	const { w, h, data } = alpha;
	let left = w, top = h, right = 0, bottom = 0;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * w + x] > 3) {
		left = Math.min(x, left);
		top = Math.min(y, top);
		right = Math.max(x + 1, right);
		bottom = Math.max(y + 1, bottom);
	}
	function axis(n, start, end, size) {
		if (n < 8 || end <= start || end - start > size * .75) return null;
		const pad = Math.max(4, (end - start) * 1.5 / n);
		const a = Math.max(0, start - pad) / size, b = Math.min(size, end + pad) / size;
		const first = a > 0 ? 1 : 0, last = b < 1 ? n - 1 : n;
		const points = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (i - first) / (last - first));
		points[0] = 0;
		points[n] = 1;
		return points;
	}
	return {
		u: axis(cols, left, right, w),
		v: axis(rows, top, bottom, h)
	};
}
/** The view of the hair hanging behind the neck, in interocular spans. */
var RearHair = class {
	active = false;
	dx = 0;
	dy = 0;
	squeeze = 0;
	tilt = 0;
	prepare(depth, yaw, pitch, turn) {
		this.active = depth > 0;
		if (!this.active) return;
		const angle = Math.max(-1, Math.min(1, yaw)) * turn;
		const nod = Math.max(-1, Math.min(1, pitch));
		this.dx = -depth * Math.sin(angle) * (.84 + .045 * nod);
		this.dy = depth * nod * (.185 + .045 * nod);
		this.squeeze = (Math.cos(angle) - 1) * .22;
		this.tilt = Math.sin(angle) * nod * .07;
	}
	offset(u, v, out) {
		const side = u / Math.sqrt(1 + .21 * u * u);
		const crown = Math.min(1, Math.max(0, (-v - .15) / 1.7));
		const h = crown * crown * (3 - 2 * crown);
		out.du = this.dx * (1 - .23 * h) + this.squeeze * side;
		out.dv = this.dy * (1 - .13 * h) + this.tilt * side;
	}
};
/** Smooth continuation of max(0,1-x²) at both temples and under the hat. */
function rimDepth(x, h) {
	const q = 1 - x * x, p = 1 - h * h * h * h;
	const w = .5 * (q + Math.sqrt(q * q + .0144));
	const r = .5 * (p + Math.sqrt(p * p + .0121));
	return w * Math.sqrt(r);
}
/** The long locks fan out over the shoulders. Distance along that fan releases
* the head tilt even on the locks that have curled upwards at their tips. */
function releaseTilt(x, y, span) {
	if (y <= 0) return 0;
	const h = Math.min(1, y / (1.86 * span));
	const t = h * h * (3 - 2 * h);
	const r2 = (x * x + y * y) / (span * span);
	if (r2 <= 2.25) return 0;
	if (r2 >= 32.49) return t;
	const u = Math.log(r2 / 2.25) / Math.log(32.49 / 2.25);
	return t * u * u * (3 - 2 * u);
}
// src/engine/frontHair.ts
/** A continuous front surface shared by the fringe and both halves of each side lock. */
function ease$4(a, b, x) {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
/** Depth in the frame of the tilted eye line. Bounded slope past the temples and under the hat. */
function frontDepth(x, h, curve) {
	const q = x * x;
	const u = h <= .82 ? h : 1 - .18 / (1 + (h - .82) / .18);
	const z = u * u * u * u;
	const top = Math.sqrt(1 - z / (1 + .18 * z));
	const lead = .056 * (1 - ease$4(.06, .75, u)) / (1 + 2 * q);
	return top * (1 - q) / (1 + curve * q) + lead;
}
var FrontHair = class {
	active = false;
	dx = 0;
	dy = 0;
	span = 1;
	front = 0;
	mid = 0;
	tip = 0;
	guard = [{
		x: 0,
		y: 0,
		dx: 0
	}, {
		x: 0,
		y: 0,
		dx: 0
	}];
	prepare(span, front, mid, tip) {
		this.span = span;
		this.front = front;
		this.mid = mid;
		this.tip = tip;
		this.guard[0].dx = this.guard[1].dx = 0;
	}
	/** Bend a rooted length. Below the end of the bangs only the two-link side swing remains. */
	swing(x, y, a) {
		const left = ease$4(-.55, .55, (x - a.bangsCx) / a.bangsHalfW);
		const height = a.sideHairRH + left * (a.sideHairLH - a.sideHairRH);
		const root = a.sideHairRTopY + left * (a.sideHairLTopY - a.sideHairRTopY);
		const t = Math.max(0, (y - root) / height);
		const f = Math.max(0, (y - a.bangsTopY) / a.bangsH);
		const across = Math.abs(x - a.bangsCx) / a.bangsHalfW;
		const side = 1 - (1 - ease$4(.15, 1.53, across)) * (1 - ease$4(.79, 1.45, f));
		const wide = 1 + .15 * ease$4(.8, 1.88, across);
		const lock = (this.mid * .08 * ease$4(.1, 1.05, t) + this.tip * .148 * t * t) * wide;
		const fringe = this.front * .074 * f * f * (1.87 - .87 * f);
		this.dx = this.span * (fringe + (lock - fringe) * side);
		const length = (a.bangsH + (height - a.bangsH) * side) * .7;
		this.dy = -.5 * this.dx * this.dx / length;
	}
	/** Measure clearance once per temple, then ease the whole lock over the eye. */
	setGuard(index, x, y, gap, turn) {
		const g = this.guard[index];
		g.x = x;
		g.y = y;
		const push = gap > 0 ? gap * gap / (gap + 1.4) : 0;
		const follow = gap < 0 ? .2 * turn * gap * gap / (gap - 2) : 0;
		g.dx = (index === 0 ? 1 : -1) * (push + follow);
	}
	clearance(x, y) {
		const mid = (this.guard[0].x + this.guard[1].x) * .5;
		const g = this.guard[x > mid ? 0 : 1];
		const u = Math.abs(x - mid) / this.span;
		const v = (y - g.y) / (1.08 * this.span);
		const w = ease$4(0, .79, u) * (1 - .37 * ease$4(.9, 1.76, u));
		return g.dx * w * (1 - ease$4(.1, 1.13, Math.abs(v)));
	}
};
// src/engine/hairKeyforms.ts
const U0 = -2.4;
const V0 = -2.4;
const STEP = .4;
const NU = 13;
const NV = 11;
const HALF = 7;
/** Bottom row of the measured head-turn grid (jaw/neck level, in eye spans). */
const HAIR_KEYFORM_MAX_V = 1.6;
function sample(f, cols, x, y) {
	const fx = Math.max(0, Math.min(cols - 1.0001, x));
	const fy = Math.max(0, Math.min(9.9999, y));
	const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
	const k = j * cols + i;
	return ((f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + cols] * (1 - a) + f[k + cols + 1] * a) * b) / 100;
}
function cubic(a, b, c, d, t) {
	return (a + 4 * b + c + t * (3 * (c - a) + t * (3 * (a - 2 * b + c) + t * (d - a + 3 * (b - c))))) / 6;
}
function row(f, cols, y, i, t) {
	const k = Math.max(0, Math.min(10, y)) * cols;
	return cubic(f[k + Math.max(0, i - 1)], f[k + Math.max(0, Math.min(cols - 1, i))], f[k + Math.min(cols - 1, i + 1)], f[k + Math.min(cols - 1, i + 2)], t);
}
function spline(f, cols, x, y) {
	const fx = Math.max(-1, Math.min(cols, x)), fy = Math.max(-1, Math.min(NV, y));
	const i = Math.floor(fx), j = Math.floor(fy), a = fx - i;
	return cubic(row(f, cols, j - 1, i, a), row(f, cols, j, i, a), row(f, cols, j + 1, i, a), row(f, cols, j + 2, i, a), fy - j) / 100;
}
const RIM_STEPS = 12;
const rimMaps = /* @__PURE__ */ new WeakMap();
function softSample(f, cols, x, y) {
	const w = (cols + 1) * RIM_STEPS, h = 144;
	let data = rimMaps.get(f);
	if (!data) {
		data = new Float32Array((w + 1) * 145);
		for (let i = 0; i <= h; i++) for (let j = 0; j <= w; j++) data[i * (w + 1) + j] = spline(f, cols, j / RIM_STEPS - 1, i / RIM_STEPS - 1);
		rimMaps.set(f, data);
	}
	const u = Math.max(0, Math.min(w, (x + 1) * RIM_STEPS));
	const v = Math.max(0, Math.min(h, (y + 1) * RIM_STEPS));
	const i = Math.min(w - 1, Math.floor(u)), j = Math.min(143, Math.floor(v));
	const a = u - i, b = v - j, k = j * (w + 1) + i;
	return (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) + (data[k + w + 1] * (1 - a) + data[k + w + 2] * a) * b;
}
/** du of a point at (u, v) for a full level turn toward +u. */
function domeTurn(d, u, v) {
	const e = Math.min(1, Math.max(0, (d.equator - v) / (d.equator - d.top)));
	const a = d.width * Math.sqrt(Math.max(.0025, 1 - e * e));
	const n = d.profile.length - 1;
	const f = (Math.max(-1, Math.min(1, u / a)) + 1) / 2 * n;
	const i = Math.min(n - 1, Math.floor(f));
	const x = d.profile[i] + (d.profile[i + 1] - d.profile[i]) * (f - i);
	const tip = Math.min(1, Math.max(0, (v - d.tipV) / (d.tipEnd - d.tipV)));
	return a * x * (1 - (1 - d.tipKeep) * tip);
}
/**
* du of front hair lying on the round of the skull at a full level turn toward +u, at u from -2.4
* to 2.4 in steps of 0.1. Fringe and side locks share this one smooth curve, so the near side
* opens and the far side gathers evenly, with no band between them that stretches on its own.
*/
const ROUND_TURN = [
	.264,
	.268,
	.273,
	.279,
	.287,
	.298,
	.311,
	.327,
	.346,
	.368,
	.394,
	.424,
	.456,
	.488,
	.521,
	.552,
	.583,
	.613,
	.641,
	.667,
	.688,
	.705,
	.716,
	.721,
	.718,
	.705,
	.682,
	.647,
	.599,
	.539,
	.471,
	.399,
	.326,
	.258,
	.198,
	.147,
	.106,
	.075,
	.052,
	.035,
	.024,
	.017,
	.012,
	.01,
	.008,
	.006,
	.004,
	.002,
	.001
];
/** ROUND_TURN at u; below the eyes it passes to what the hanging lock does there (`low`). */
function roundTurn(u, v, low) {
	const f = Math.max(0, Math.min(ROUND_TURN.length - 1.0001, (u + 2.4) * 10));
	const i = Math.floor(f);
	const r = ROUND_TURN[i] + (ROUND_TURN[i + 1] - ROUND_TURN[i]) * (f - i);
	const t = Math.max(0, Math.min(1, (v - .3) / .9));
	return r + (low - r) * t * t * (3 - 2 * t);
}
/**
* Offset of a hair point at (u, v) for a turn (yaw, -1..1, positive toward +u) and pitch
* (-1..1, positive looking up), in spans. The keyforms blend linearly between the level
* front, the full turn, the full pitch and both, like a warp deformer keyed on the two angles.
* onLimb turns the point with the edge of a dome on its side, as something standing on it.
* round turns front hair by ROUND_TURN instead of the kind's own level turn.
* upKeep > 0: looking up while turned, the head's hair keeps this share of its own level turn. The
* measured corner takes the crown back away from the turn, which under a hat reads as hair that
* stays behind while the face turns out from under it.
*/
function hairKeyformOffset(k, u, v, yaw, pitch, out, onLimb = false, round = false, upKeep = 0, smoothRim = false) {
	const read = smoothRim ? softSample : sample;
	const t = Math.min(1, Math.abs(yaw)), sg = yaw < 0 ? -1 : 1;
	const p = Math.min(1, Math.abs(pitch)), up = pitch >= 0;
	const belowJaw = v > 1.6 ? v - HAIR_KEYFORM_MAX_V : 0;
	const longFade = belowJaw > 0 ? 1 / (1 + belowJaw * .75) : 1;
	const uEff = u * longFade;
	const att = .35 + .65 * longFade;
	const x = (uEff * sg - U0) / STEP, y = (v - V0) / STEP, xs = Math.abs(uEff) / STEP;
	const measured = read(k.turn, NU, x, y);
	const own = k.dome ? domeTurn(k.dome, onLimb ? Math.sign(uEff * sg) * 1e3 : uEff * sg, v) : measured;
	const level = round ? roundTurn(uEff * sg, v, own) : own;
	const pitched = read(up ? k.up : k.down, HALF, xs, y);
	const corner = read(up ? k.turnUpU : k.turnDownU, NU, x, y);
	let bothU = corner - measured + level;
	if (up && upKeep > 0) {
		if (round) {
			const f = Math.max(0, Math.min(1, (uEff * sg - .2) / .9));
			const keep = upKeep * (1 - .4 * f * f * (3 - 2 * f));
			bothU = roundTurn(uEff * sg, v, corner / keep) * keep;
		} else {
			const h = Math.max(0, Math.min(1, (v + .6) / 1.4));
			bothU = upKeep * level + (bothU - upKeep * level) * h * h * (3 - 2 * h);
		}
	}
	const bothV = read(up ? k.turnUpV : k.turnDownV, NU, x, y);
	out.du = sg * t * ((1 - p) * level + p * bothU) * att;
	out.dv = ((1 - t) * p * pitched + t * p * bothV) * att;
}
const HAIR_KEYFORMS = {
	bangs: {
		turn: [
			2,
			2,
			2,
			2,
			2,
			4,
			5,
			2,
			0,
			0,
			0,
			0,
			0,
			7,
			7,
			7,
			7,
			7,
			13,
			14,
			7,
			-1,
			-1,
			-1,
			-1,
			-1,
			11,
			11,
			11,
			11,
			11,
			22,
			23,
			12,
			-2,
			-2,
			-2,
			-2,
			-2,
			18,
			18,
			18,
			18,
			37,
			56,
			64,
			44,
			17,
			-9,
			-9,
			-9,
			-9,
			33,
			33,
			33,
			33,
			59,
			76,
			82,
			61,
			29,
			-3,
			-3,
			-3,
			-3,
			41,
			41,
			41,
			41,
			67,
			82,
			83,
			62,
			29,
			-3,
			-3,
			-3,
			-3,
			46,
			46,
			46,
			46,
			64,
			76,
			75,
			56,
			26,
			-3,
			-3,
			-3,
			-3,
			49,
			49,
			49,
			49,
			59,
			66,
			62,
			46,
			23,
			-3,
			-3,
			-3,
			-3,
			55,
			55,
			55,
			55,
			55,
			55,
			55,
			36,
			18,
			18,
			18,
			18,
			18,
			55,
			55,
			55,
			55,
			55,
			55,
			55,
			36,
			18,
			18,
			18,
			18,
			18,
			55,
			55,
			55,
			55,
			55,
			55,
			55,
			36,
			18,
			18,
			18,
			18,
			18
		],
		up: [
			-1,
			0,
			1,
			1,
			1,
			1,
			1,
			-3,
			-1,
			4,
			4,
			4,
			4,
			4,
			-4,
			-1,
			6,
			6,
			6,
			6,
			6,
			-19,
			-13,
			-2,
			12,
			12,
			12,
			12,
			-30,
			-22,
			-7,
			11,
			11,
			11,
			11,
			-31,
			-24,
			-8,
			9,
			9,
			9,
			9,
			-29,
			-24,
			-10,
			4,
			4,
			4,
			4,
			-24,
			-21,
			-13,
			-2,
			-2,
			-2,
			-2,
			-18,
			-18,
			-13,
			-13,
			-13,
			-13,
			-13,
			-18,
			-18,
			-13,
			-13,
			-13,
			-13,
			-13,
			-18,
			-18,
			-13,
			-13,
			-13,
			-13,
			-13
		],
		down: [
			31,
			29,
			27,
			27,
			27,
			27,
			27,
			31,
			29,
			27,
			27,
			27,
			27,
			27,
			31,
			29,
			27,
			27,
			27,
			27,
			27,
			36,
			34,
			30,
			26,
			26,
			26,
			26,
			40,
			37,
			31,
			26,
			26,
			26,
			26,
			41,
			37,
			31,
			25,
			25,
			25,
			25,
			38,
			35,
			29,
			24,
			24,
			24,
			24,
			31,
			30,
			25,
			21,
			21,
			21,
			21,
			23,
			23,
			21,
			21,
			21,
			21,
			21,
			23,
			23,
			21,
			21,
			21,
			21,
			21,
			23,
			23,
			21,
			21,
			21,
			21,
			21
		],
		turnUpU: [
			-50,
			-50,
			-50,
			-50,
			-50,
			-43,
			-38,
			-35,
			-34,
			-34,
			-34,
			-34,
			-34,
			-46,
			-46,
			-46,
			-46,
			-46,
			-34,
			-28,
			-30,
			-35,
			-35,
			-35,
			-35,
			-35,
			-41,
			-41,
			-41,
			-41,
			-41,
			-25,
			-19,
			-25,
			-35,
			-35,
			-35,
			-35,
			-35,
			-30,
			-30,
			-30,
			-30,
			-8,
			17,
			27,
			9,
			-15,
			-38,
			-38,
			-38,
			-38,
			-5,
			-5,
			-5,
			-5,
			22,
			43,
			48,
			28,
			-2,
			-31,
			-31,
			-31,
			-31,
			16,
			16,
			16,
			16,
			39,
			53,
			54,
			34,
			2,
			-28,
			-28,
			-28,
			-28,
			30,
			30,
			30,
			30,
			46,
			55,
			53,
			34,
			5,
			-23,
			-23,
			-23,
			-23,
			43,
			43,
			43,
			43,
			49,
			53,
			48,
			32,
			9,
			-17,
			-17,
			-17,
			-17,
			54,
			54,
			54,
			54,
			54,
			51,
			51,
			29,
			11,
			11,
			11,
			11,
			11,
			54,
			54,
			54,
			54,
			54,
			51,
			51,
			29,
			11,
			11,
			11,
			11,
			11,
			54,
			54,
			54,
			54,
			54,
			51,
			51,
			29,
			11,
			11,
			11,
			11,
			11
		],
		turnUpV: [
			25,
			25,
			25,
			25,
			25,
			13,
			4,
			4,
			10,
			10,
			10,
			10,
			10,
			25,
			25,
			25,
			25,
			25,
			13,
			4,
			4,
			10,
			10,
			10,
			10,
			10,
			25,
			25,
			25,
			25,
			25,
			13,
			4,
			4,
			10,
			10,
			10,
			10,
			10,
			30,
			30,
			30,
			30,
			11,
			-6,
			-15,
			-9,
			1,
			12,
			12,
			12,
			12,
			23,
			23,
			23,
			23,
			-1,
			-20,
			-27,
			-18,
			-6,
			7,
			7,
			7,
			7,
			20,
			20,
			20,
			20,
			-5,
			-25,
			-30,
			-24,
			-13,
			-1,
			-1,
			-1,
			-1,
			15,
			15,
			15,
			15,
			-6,
			-24,
			-31,
			-28,
			-20,
			-10,
			-10,
			-10,
			-10,
			9,
			9,
			9,
			9,
			-7,
			-21,
			-28,
			-29,
			-25,
			-19,
			-19,
			-19,
			-19,
			-8,
			-8,
			-8,
			-8,
			-8,
			-18,
			-18,
			-28,
			-28,
			-28,
			-28,
			-28,
			-28,
			-8,
			-8,
			-8,
			-8,
			-8,
			-18,
			-18,
			-28,
			-28,
			-28,
			-28,
			-28,
			-28,
			-8,
			-8,
			-8,
			-8,
			-8,
			-18,
			-18,
			-28,
			-28,
			-28,
			-28,
			-28,
			-28
		],
		turnDownU: [
			8,
			8,
			8,
			8,
			8,
			12,
			13,
			11,
			8,
			8,
			8,
			8,
			8,
			12,
			12,
			12,
			12,
			12,
			20,
			23,
			16,
			7,
			7,
			7,
			7,
			7,
			17,
			17,
			17,
			17,
			17,
			29,
			32,
			21,
			7,
			7,
			7,
			7,
			7,
			20,
			20,
			20,
			20,
			41,
			64,
			72,
			51,
			23,
			-2,
			-2,
			-2,
			-2,
			35,
			35,
			35,
			35,
			63,
			84,
			88,
			67,
			34,
			2,
			2,
			2,
			2,
			44,
			44,
			44,
			44,
			71,
			88,
			89,
			68,
			35,
			3,
			3,
			3,
			3,
			49,
			49,
			49,
			49,
			69,
			81,
			80,
			62,
			32,
			2,
			2,
			2,
			2,
			52,
			52,
			52,
			52,
			63,
			69,
			66,
			51,
			27,
			2,
			2,
			2,
			2,
			57,
			57,
			57,
			57,
			57,
			57,
			57,
			39,
			21,
			21,
			21,
			21,
			21,
			57,
			57,
			57,
			57,
			57,
			57,
			57,
			39,
			21,
			21,
			21,
			21,
			21,
			57,
			57,
			57,
			57,
			57,
			57,
			57,
			39,
			21,
			21,
			21,
			21,
			21
		],
		turnDownV: [
			40,
			40,
			40,
			40,
			40,
			38,
			35,
			30,
			24,
			24,
			24,
			24,
			24,
			40,
			40,
			40,
			40,
			40,
			38,
			35,
			30,
			24,
			24,
			24,
			24,
			24,
			40,
			40,
			40,
			40,
			40,
			38,
			35,
			30,
			24,
			24,
			24,
			24,
			24,
			42,
			42,
			42,
			42,
			41,
			40,
			34,
			27,
			21,
			16,
			16,
			16,
			16,
			41,
			41,
			41,
			41,
			42,
			42,
			33,
			24,
			18,
			14,
			14,
			14,
			14,
			40,
			40,
			40,
			40,
			42,
			42,
			34,
			23,
			18,
			13,
			13,
			13,
			13,
			38,
			38,
			38,
			38,
			39,
			38,
			33,
			24,
			17,
			11,
			11,
			11,
			11,
			34,
			34,
			34,
			34,
			33,
			32,
			27,
			21,
			14,
			8,
			8,
			8,
			8,
			28,
			28,
			28,
			28,
			28,
			25,
			25,
			16,
			11,
			11,
			11,
			11,
			11,
			28,
			28,
			28,
			28,
			28,
			25,
			25,
			16,
			11,
			11,
			11,
			11,
			11,
			28,
			28,
			28,
			28,
			28,
			25,
			25,
			16,
			11,
			11,
			11,
			11,
			11
		],
		dome: {
			width: 1.42,
			top: -2.15,
			equator: -.47,
			tipV: -.4,
			tipEnd: .4,
			tipKeep: .76,
			profile: [
				.346,
				.376,
				.406,
				.436,
				.465,
				.492,
				.516,
				.536,
				.553,
				.567,
				.578,
				.587,
				.594,
				.6,
				.603,
				.605,
				.605,
				.603,
				.6,
				.596,
				.59,
				.583,
				.574,
				.563,
				.551,
				.538,
				.523,
				.506,
				.487,
				.467,
				.444,
				.419,
				.392,
				.362,
				.328,
				.292,
				.252,
				.21,
				.168,
				.125,
				.083
			]
		}
	},
	side: {
		turn: [
			15,
			15,
			15,
			15,
			15,
			15,
			10,
			5,
			0,
			0,
			0,
			0,
			0,
			15,
			15,
			15,
			15,
			15,
			15,
			10,
			5,
			0,
			0,
			0,
			0,
			0,
			22,
			22,
			22,
			22,
			30,
			34,
			26,
			18,
			9,
			0,
			0,
			0,
			0,
			32,
			32,
			32,
			32,
			47,
			47,
			36,
			26,
			19,
			5,
			5,
			5,
			5,
			22,
			22,
			22,
			39,
			56,
			51,
			51,
			29,
			23,
			9,
			-5,
			-5,
			-5,
			25,
			25,
			25,
			45,
			58,
			55,
			55,
			33,
			23,
			11,
			-4,
			-4,
			-4,
			27,
			27,
			27,
			46,
			62,
			59,
			59,
			36,
			26,
			10,
			-8,
			-8,
			-8,
			28,
			28,
			28,
			41,
			56,
			58,
			58,
			32,
			15,
			0,
			-14,
			-14,
			-14,
			41,
			41,
			41,
			41,
			50,
			54,
			54,
			23,
			4,
			-9,
			-9,
			-9,
			-9,
			44,
			44,
			44,
			44,
			50,
			50,
			50,
			18,
			1,
			-13,
			-13,
			-13,
			-13,
			47,
			47,
			47,
			47,
			49,
			46,
			46,
			16,
			1,
			-15,
			-15,
			-15,
			-15
		],
		up: [
			-5,
			-4,
			-1,
			-1,
			-1,
			-1,
			-1,
			-5,
			-4,
			-1,
			-1,
			-1,
			-1,
			-1,
			-5,
			-5,
			-2,
			3,
			3,
			3,
			3,
			0,
			-1,
			-5,
			2,
			2,
			2,
			2,
			1,
			1,
			-7,
			0,
			8,
			8,
			8,
			-4,
			-4,
			-8,
			-3,
			7,
			7,
			7,
			-10,
			-10,
			-13,
			-4,
			6,
			6,
			6,
			-11,
			-11,
			-7,
			0,
			6,
			6,
			6,
			-10,
			-10,
			-2,
			1,
			1,
			1,
			1,
			-11,
			-11,
			-7,
			-2,
			-2,
			-2,
			-2,
			-13,
			-13,
			-11,
			-7,
			-7,
			-7,
			-7
		],
		down: [
			36,
			35,
			34,
			34,
			34,
			34,
			34,
			36,
			35,
			34,
			34,
			34,
			34,
			34,
			33,
			34,
			33,
			30,
			30,
			30,
			30,
			24,
			27,
			33,
			27,
			27,
			27,
			27,
			17,
			17,
			29,
			24,
			17,
			17,
			17,
			15,
			15,
			22,
			21,
			12,
			12,
			12,
			18,
			18,
			24,
			16,
			4,
			4,
			4,
			15,
			15,
			10,
			1,
			-5,
			-5,
			-5,
			10,
			10,
			1,
			-6,
			-6,
			-6,
			-6,
			7,
			7,
			2,
			-8,
			-8,
			-8,
			-8,
			3,
			3,
			-2,
			-10,
			-10,
			-10,
			-10
		],
		turnUpU: [
			-37,
			-37,
			-37,
			-37,
			-37,
			-37,
			-39,
			-42,
			-45,
			-45,
			-45,
			-45,
			-45,
			-37,
			-37,
			-37,
			-37,
			-37,
			-37,
			-39,
			-42,
			-45,
			-45,
			-45,
			-45,
			-45,
			-20,
			-20,
			-20,
			-20,
			-16,
			-14,
			-19,
			-26,
			-31,
			-38,
			-38,
			-38,
			-38,
			-4,
			-4,
			-4,
			-4,
			7,
			4,
			-5,
			-13,
			-18,
			-29,
			-29,
			-29,
			-29,
			-3,
			-3,
			-3,
			10,
			23,
			16,
			16,
			-4,
			-10,
			-22,
			-34,
			-34,
			-34,
			7,
			7,
			7,
			23,
			33,
			28,
			28,
			6,
			-4,
			-16,
			-29,
			-29,
			-29,
			14,
			14,
			14,
			30,
			45,
			39,
			39,
			15,
			5,
			-10,
			-27,
			-27,
			-27,
			19,
			19,
			19,
			29,
			43,
			44,
			44,
			17,
			2,
			-13,
			-27,
			-27,
			-27,
			32,
			32,
			32,
			32,
			40,
			45,
			45,
			14,
			-4,
			-16,
			-16,
			-16,
			-16,
			41,
			41,
			41,
			41,
			46,
			46,
			46,
			13,
			-3,
			-16,
			-16,
			-16,
			-16,
			50,
			50,
			50,
			50,
			52,
			48,
			48,
			16,
			1,
			-14,
			-14,
			-14,
			-14
		],
		turnUpV: [
			26,
			26,
			26,
			26,
			26,
			14,
			8,
			3,
			0,
			0,
			0,
			0,
			0,
			26,
			26,
			26,
			26,
			26,
			14,
			8,
			3,
			0,
			0,
			0,
			0,
			0,
			35,
			35,
			35,
			35,
			18,
			6,
			4,
			2,
			-1,
			-5,
			-5,
			-5,
			-5,
			30,
			30,
			30,
			30,
			8,
			4,
			5,
			4,
			-4,
			-8,
			-8,
			-8,
			-8,
			48,
			48,
			48,
			23,
			0,
			2,
			2,
			4,
			-7,
			-13,
			-19,
			-19,
			-19,
			45,
			45,
			45,
			18,
			-5,
			-6,
			-6,
			-3,
			-10,
			-19,
			-23,
			-23,
			-23,
			41,
			41,
			41,
			15,
			-12,
			-14,
			-14,
			-12,
			-20,
			-21,
			-21,
			-21,
			-21,
			34,
			34,
			34,
			13,
			-7,
			-16,
			-16,
			-13,
			-10,
			-9,
			-13,
			-13,
			-13,
			10,
			10,
			10,
			10,
			-2,
			-13,
			-13,
			-10,
			0,
			-1,
			-1,
			-1,
			-1,
			5,
			5,
			5,
			5,
			-5,
			-12,
			-12,
			-10,
			-5,
			-2,
			-2,
			-2,
			-2,
			2,
			2,
			2,
			2,
			-4,
			-9,
			-9,
			-12,
			-10,
			-5,
			-5,
			-5,
			-5
		],
		turnDownU: [
			22,
			22,
			22,
			22,
			22,
			25,
			21,
			16,
			9,
			9,
			9,
			9,
			9,
			22,
			22,
			22,
			22,
			22,
			25,
			21,
			16,
			9,
			9,
			9,
			9,
			9,
			27,
			27,
			27,
			27,
			39,
			47,
			38,
			29,
			18,
			6,
			6,
			6,
			6,
			36,
			36,
			36,
			36,
			57,
			62,
			51,
			38,
			27,
			10,
			10,
			10,
			10,
			21,
			21,
			21,
			44,
			68,
			67,
			67,
			40,
			30,
			14,
			-2,
			-2,
			-2,
			25,
			25,
			25,
			49,
			70,
			69,
			69,
			42,
			29,
			16,
			-1,
			-1,
			-1,
			27,
			27,
			27,
			49,
			71,
			70,
			70,
			43,
			31,
			16,
			-3,
			-3,
			-3,
			30,
			30,
			30,
			45,
			63,
			66,
			66,
			38,
			20,
			6,
			-9,
			-9,
			-9,
			46,
			46,
			46,
			46,
			56,
			61,
			61,
			30,
			10,
			-3,
			-3,
			-3,
			-3,
			52,
			52,
			52,
			52,
			58,
			58,
			58,
			25,
			8,
			-6,
			-6,
			-6,
			-6,
			56,
			56,
			56,
			56,
			58,
			55,
			55,
			24,
			9,
			-7,
			-7,
			-7,
			-7
		],
		turnDownV: [
			38,
			38,
			38,
			38,
			38,
			40,
			39,
			37,
			35,
			35,
			35,
			35,
			35,
			38,
			38,
			38,
			38,
			38,
			40,
			39,
			37,
			35,
			35,
			35,
			35,
			35,
			34,
			34,
			34,
			34,
			40,
			42,
			38,
			32,
			28,
			26,
			26,
			26,
			26,
			32,
			32,
			32,
			32,
			42,
			37,
			30,
			24,
			24,
			19,
			19,
			19,
			19,
			20,
			20,
			20,
			31,
			41,
			30,
			30,
			14,
			16,
			13,
			8,
			8,
			8,
			16,
			16,
			16,
			30,
			36,
			27,
			27,
			11,
			9,
			5,
			-2,
			-2,
			-2,
			12,
			12,
			12,
			26,
			36,
			28,
			28,
			13,
			9,
			-4,
			-13,
			-13,
			-13,
			9,
			9,
			9,
			16,
			24,
			25,
			25,
			12,
			-1,
			-16,
			-24,
			-24,
			-24,
			12,
			12,
			12,
			12,
			17,
			20,
			20,
			9,
			-7,
			-21,
			-21,
			-21,
			-21,
			11,
			11,
			11,
			11,
			16,
			16,
			16,
			7,
			-5,
			-22,
			-22,
			-22,
			-22,
			9,
			9,
			9,
			9,
			10,
			10,
			10,
			2,
			-9,
			-24,
			-24,
			-24,
			-24
		]
	},
	back: {
		turn: [
			-24,
			-29,
			-40,
			-40,
			-40,
			-40,
			-39,
			-39,
			-39,
			-39,
			-39,
			-30,
			-25,
			-24,
			-24,
			-24,
			-24,
			-22,
			-22,
			-24,
			-29,
			-34,
			-36,
			-36,
			-29,
			-25,
			-21,
			-18,
			-12,
			-12,
			-2,
			-7,
			-18,
			-24,
			-31,
			-36,
			-36,
			-19,
			-11,
			-22,
			-16,
			-19,
			-6,
			8,
			-12,
			-33,
			-33,
			-34,
			-39,
			-45,
			-18,
			-8,
			-22,
			-17,
			-18,
			-5,
			3,
			-27,
			-50,
			-40,
			-37,
			-42,
			-50,
			-19,
			-7,
			-20,
			-15,
			-18,
			-7,
			-4,
			-32,
			-53,
			-42,
			-40,
			-47,
			-55,
			-19,
			-4,
			-26,
			-20,
			-18,
			-8,
			-7,
			-32,
			-54,
			-46,
			-45,
			-52,
			-61,
			-17,
			0,
			-28,
			-21,
			-17,
			-7,
			-10,
			-35,
			-58,
			-52,
			-50,
			-58,
			-66,
			-40,
			-32,
			-25,
			-19,
			-14,
			-5,
			-14,
			-41,
			-63,
			-59,
			-56,
			-62,
			-70,
			-53,
			-48,
			-16,
			-13,
			-11,
			-7,
			-23,
			-51,
			-69,
			-67,
			-63,
			-65,
			-71,
			-70,
			-73,
			-5,
			-9,
			-9,
			-16,
			-37,
			-65,
			-78,
			-75,
			-72,
			-70,
			-71,
			-67,
			-65
		],
		up: [
			27,
			28,
			30,
			30,
			30,
			30,
			30,
			24,
			24,
			26,
			27,
			27,
			27,
			27,
			26,
			23,
			21,
			23,
			23,
			23,
			23,
			36,
			30,
			17,
			20,
			24,
			24,
			24,
			45,
			37,
			19,
			19,
			23,
			23,
			23,
			46,
			39,
			21,
			20,
			24,
			24,
			24,
			46,
			40,
			25,
			23,
			26,
			26,
			26,
			47,
			42,
			31,
			29,
			30,
			30,
			30,
			49,
			45,
			38,
			34,
			34,
			34,
			34,
			52,
			49,
			42,
			38,
			36,
			35,
			35,
			56,
			54,
			46,
			40,
			37,
			35,
			34
		],
		down: [
			16,
			16,
			17,
			17,
			17,
			17,
			17,
			14,
			16,
			18,
			20,
			20,
			20,
			20,
			10,
			16,
			20,
			20,
			20,
			20,
			20,
			15,
			17,
			21,
			19,
			17,
			17,
			17,
			17,
			14,
			18,
			17,
			15,
			15,
			15,
			13,
			9,
			14,
			14,
			11,
			11,
			11,
			7,
			3,
			8,
			10,
			7,
			7,
			7,
			1,
			-2,
			1,
			3,
			1,
			1,
			1,
			-5,
			-7,
			-6,
			-4,
			-5,
			-5,
			-5,
			-13,
			-13,
			-11,
			-10,
			-10,
			-11,
			-11,
			-23,
			-21,
			-17,
			-15,
			-14,
			-16,
			-17
		],
		turnUpU: [
			16,
			-14,
			-74,
			-74,
			-74,
			-74,
			-73,
			-72,
			-70,
			-70,
			-70,
			-63,
			-59,
			16,
			-8,
			-57,
			-57,
			-55,
			-54,
			-55,
			-59,
			-63,
			-64,
			-64,
			-61,
			-59,
			16,
			-4,
			-42,
			-42,
			-33,
			-37,
			-47,
			-52,
			-57,
			-61,
			-61,
			-60,
			-59,
			-19,
			-24,
			-47,
			-34,
			-20,
			-39,
			-59,
			-59,
			-59,
			-62,
			-67,
			-49,
			-43,
			-35,
			-34,
			-43,
			-31,
			-23,
			-51,
			-73,
			-63,
			-59,
			-64,
			-70,
			-44,
			-35,
			-40,
			-37,
			-40,
			-30,
			-27,
			-53,
			-73,
			-63,
			-60,
			-66,
			-74,
			-37,
			-23,
			-42,
			-37,
			-37,
			-28,
			-27,
			-51,
			-72,
			-64,
			-62,
			-70,
			-77,
			-42,
			-28,
			-39,
			-34,
			-33,
			-24,
			-26,
			-51,
			-74,
			-68,
			-65,
			-73,
			-81,
			-55,
			-46,
			-34,
			-29,
			-28,
			-19,
			-28,
			-54,
			-76,
			-73,
			-69,
			-74,
			-82,
			-62,
			-56,
			-18,
			-18,
			-22,
			-18,
			-33,
			-62,
			-80,
			-78,
			-73,
			-75,
			-81,
			-84,
			-88,
			-1,
			-9,
			-17,
			-24,
			-44,
			-72,
			-85,
			-82,
			-79,
			-76,
			-77,
			-89,
			-96
		],
		turnUpV: [
			38,
			38,
			38,
			38,
			38,
			34,
			31,
			31,
			31,
			31,
			31,
			31,
			31,
			35,
			35,
			35,
			35,
			32,
			29,
			27,
			26,
			26,
			26,
			26,
			26,
			26,
			30,
			30,
			30,
			30,
			25,
			26,
			29,
			24,
			20,
			21,
			21,
			21,
			21,
			34,
			34,
			34,
			27,
			20,
			33,
			39,
			31,
			17,
			18,
			19,
			19,
			19,
			33,
			33,
			33,
			26,
			22,
			41,
			48,
			38,
			18,
			16,
			18,
			18,
			18,
			34,
			34,
			34,
			26,
			24,
			42,
			49,
			39,
			21,
			18,
			19,
			19,
			19,
			36,
			36,
			36,
			29,
			27,
			43,
			48,
			40,
			25,
			21,
			21,
			21,
			21,
			39,
			39,
			39,
			34,
			34,
			45,
			49,
			42,
			30,
			26,
			25,
			25,
			25,
			42,
			42,
			42,
			40,
			41,
			48,
			51,
			45,
			36,
			30,
			28,
			28,
			28,
			45,
			45,
			44,
			44,
			47,
			52,
			55,
			49,
			40,
			33,
			29,
			26,
			26,
			44,
			44,
			45,
			47,
			51,
			58,
			59,
			54,
			44,
			35,
			30,
			26,
			23
		],
		turnDownU: [
			1,
			-5,
			-17,
			-17,
			-17,
			-18,
			-16,
			-16,
			-16,
			-16,
			-16,
			-22,
			-25,
			1,
			0,
			-3,
			-3,
			-2,
			-4,
			-7,
			-10,
			-14,
			-15,
			-15,
			-22,
			-25,
			1,
			3,
			7,
			7,
			16,
			8,
			-6,
			-9,
			-13,
			-16,
			-16,
			-22,
			-25,
			-2,
			2,
			-2,
			11,
			26,
			5,
			-18,
			-17,
			-18,
			-21,
			-27,
			-19,
			-17,
			-3,
			1,
			-3,
			10,
			20,
			-10,
			-33,
			-23,
			-21,
			-27,
			-34,
			-13,
			-6,
			-6,
			-1,
			-4,
			8,
			12,
			-15,
			-37,
			-27,
			-26,
			-33,
			-42,
			-12,
			-1,
			-11,
			-6,
			-5,
			6,
			7,
			-17,
			-39,
			-32,
			-31,
			-40,
			-49,
			-10,
			5,
			-14,
			-7,
			-4,
			6,
			4,
			-21,
			-44,
			-39,
			-38,
			-47,
			-56,
			-30,
			-21,
			-13,
			-6,
			-2,
			7,
			-1,
			-28,
			-51,
			-48,
			-45,
			-52,
			-61,
			-46,
			-44,
			-6,
			-3,
			1,
			5,
			-11,
			-40,
			-58,
			-57,
			-54,
			-57,
			-64,
			-56,
			-56,
			1,
			-1,
			1,
			-7,
			-27,
			-55,
			-68,
			-67,
			-65,
			-64,
			-66,
			-52,
			-46
		],
		turnDownV: [
			18,
			18,
			18,
			18,
			18,
			17,
			17,
			16,
			16,
			16,
			16,
			16,
			16,
			21,
			21,
			21,
			21,
			20,
			19,
			17,
			17,
			17,
			16,
			16,
			16,
			16,
			21,
			21,
			21,
			21,
			23,
			20,
			14,
			16,
			18,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			19,
			23,
			20,
			18,
			17,
			19,
			15,
			13,
			13,
			13,
			15,
			15,
			15,
			18,
			22,
			18,
			19,
			14,
			16,
			14,
			11,
			11,
			11,
			15,
			15,
			15,
			19,
			20,
			14,
			16,
			10,
			12,
			11,
			8,
			8,
			8,
			14,
			14,
			14,
			17,
			16,
			10,
			11,
			5,
			7,
			7,
			4,
			4,
			4,
			11,
			11,
			11,
			13,
			10,
			5,
			6,
			1,
			1,
			1,
			-1,
			-1,
			-1,
			7,
			7,
			7,
			8,
			4,
			1,
			1,
			-3,
			-5,
			-4,
			-6,
			-6,
			-6,
			1,
			1,
			2,
			2,
			-1,
			-4,
			-6,
			-8,
			-9,
			-9,
			-11,
			-14,
			-14,
			-1,
			-2,
			-2,
			-3,
			-7,
			-13,
			-16,
			-16,
			-13,
			-13,
			-15,
			-18,
			-21
		]
	},
	headwear: {
		turn: [
			-11,
			-11,
			-11,
			-11,
			-11,
			-11,
			-15,
			-21,
			-21,
			-21,
			-21,
			-21,
			-21,
			-2,
			-2,
			-2,
			-2,
			-2,
			-5,
			-10,
			-19,
			-27,
			-37,
			-37,
			-37,
			-37,
			-2,
			-2,
			-2,
			2,
			4,
			5,
			-2,
			-12,
			-24,
			-38,
			-52,
			-52,
			-52,
			0,
			0,
			0,
			6,
			14,
			13,
			13,
			-6,
			-20,
			-39,
			-55,
			-55,
			-55,
			2,
			2,
			2,
			10,
			16,
			16,
			16,
			-21,
			-21,
			-40,
			-58,
			-58,
			-58,
			6,
			6,
			6,
			11,
			11,
			11,
			-24,
			-24,
			-24,
			-42,
			-60,
			-60,
			-60,
			12,
			12,
			12,
			12,
			12,
			12,
			12,
			-44,
			-44,
			-44,
			-44,
			-44,
			-44,
			12,
			12,
			12,
			12,
			12,
			12,
			12,
			-44,
			-44,
			-44,
			-44,
			-44,
			-44,
			12,
			12,
			12,
			12,
			12,
			12,
			12,
			-44,
			-44,
			-44,
			-44,
			-44,
			-44,
			12,
			12,
			12,
			12,
			12,
			12,
			12,
			-44,
			-44,
			-44,
			-44,
			-44,
			-44,
			12,
			12,
			12,
			12,
			12,
			12,
			12,
			-44,
			-44,
			-44,
			-44,
			-44,
			-44
		],
		up: [
			22,
			23,
			23,
			23,
			23,
			23,
			23,
			18,
			21,
			25,
			30,
			30,
			30,
			30,
			15,
			17,
			22,
			28,
			33,
			33,
			33,
			14,
			14,
			19,
			26,
			31,
			31,
			31,
			17,
			17,
			17,
			23,
			29,
			29,
			29,
			17,
			17,
			17,
			21,
			26,
			26,
			26,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			19
		],
		down: [
			7,
			7,
			7,
			7,
			7,
			7,
			7,
			12,
			12,
			10,
			7,
			7,
			7,
			7,
			19,
			18,
			12,
			6,
			0,
			0,
			0,
			21,
			21,
			16,
			6,
			-4,
			-4,
			-4,
			15,
			15,
			15,
			4,
			-9,
			-9,
			-9,
			9,
			9,
			9,
			-1,
			-13,
			-13,
			-13,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6,
			-6
		],
		turnUpU: [
			-78,
			-78,
			-78,
			-78,
			-78,
			-78,
			-83,
			-89,
			-89,
			-89,
			-89,
			-89,
			-89,
			-59,
			-59,
			-59,
			-59,
			-60,
			-63,
			-69,
			-77,
			-83,
			-91,
			-91,
			-91,
			-91,
			-50,
			-50,
			-50,
			-47,
			-44,
			-45,
			-52,
			-62,
			-72,
			-84,
			-97,
			-97,
			-97,
			-40,
			-40,
			-40,
			-34,
			-26,
			-28,
			-28,
			-47,
			-60,
			-77,
			-92,
			-92,
			-92,
			-29,
			-29,
			-29,
			-20,
			-15,
			-15,
			-15,
			-52,
			-52,
			-70,
			-87,
			-87,
			-87,
			-17,
			-17,
			-17,
			-11,
			-11,
			-11,
			-46,
			-46,
			-46,
			-64,
			-81,
			-81,
			-81,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-57,
			-57,
			-57,
			-57,
			-57,
			-57,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-57,
			-57,
			-57,
			-57,
			-57,
			-57,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-57,
			-57,
			-57,
			-57,
			-57,
			-57,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-57,
			-57,
			-57,
			-57,
			-57,
			-57,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-2,
			-57,
			-57,
			-57,
			-57,
			-57,
			-57
		],
		turnUpV: [
			39,
			39,
			39,
			39,
			39,
			39,
			35,
			34,
			34,
			34,
			34,
			34,
			34,
			49,
			49,
			49,
			49,
			40,
			33,
			28,
			29,
			33,
			37,
			37,
			37,
			37,
			55,
			55,
			55,
			45,
			34,
			25,
			22,
			24,
			29,
			33,
			38,
			38,
			38,
			51,
			51,
			51,
			40,
			27,
			20,
			20,
			19,
			23,
			29,
			34,
			34,
			34,
			46,
			46,
			46,
			35,
			25,
			25,
			25,
			19,
			19,
			24,
			29,
			29,
			29,
			42,
			42,
			42,
			32,
			32,
			32,
			17,
			17,
			17,
			20,
			24,
			24,
			24,
			29,
			29,
			29,
			29,
			29,
			29,
			29,
			16,
			16,
			16,
			16,
			16,
			16,
			29,
			29,
			29,
			29,
			29,
			29,
			29,
			16,
			16,
			16,
			16,
			16,
			16,
			29,
			29,
			29,
			29,
			29,
			29,
			29,
			16,
			16,
			16,
			16,
			16,
			16,
			29,
			29,
			29,
			29,
			29,
			29,
			29,
			16,
			16,
			16,
			16,
			16,
			16,
			29,
			29,
			29,
			29,
			29,
			29,
			29,
			16,
			16,
			16,
			16,
			16,
			16
		],
		turnDownU: [
			0,
			0,
			0,
			0,
			0,
			0,
			-3,
			-10,
			-10,
			-10,
			-10,
			-10,
			-10,
			6,
			6,
			6,
			6,
			8,
			5,
			0,
			-10,
			-18,
			-28,
			-28,
			-28,
			-28,
			4,
			4,
			4,
			9,
			13,
			13,
			6,
			-4,
			-17,
			-30,
			-44,
			-44,
			-44,
			5,
			5,
			5,
			12,
			21,
			20,
			20,
			0,
			-14,
			-32,
			-49,
			-49,
			-49,
			7,
			7,
			7,
			16,
			23,
			23,
			23,
			-16,
			-16,
			-35,
			-52,
			-52,
			-52,
			10,
			10,
			10,
			17,
			17,
			17,
			-20,
			-20,
			-20,
			-38,
			-56,
			-56,
			-56,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			-41,
			-41,
			-41,
			-41,
			-41,
			-41,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			-41,
			-41,
			-41,
			-41,
			-41,
			-41,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			-41,
			-41,
			-41,
			-41,
			-41,
			-41,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			-41,
			-41,
			-41,
			-41,
			-41,
			-41,
			16,
			16,
			16,
			16,
			16,
			16,
			16,
			-41,
			-41,
			-41,
			-41,
			-41,
			-41
		],
		turnDownV: [
			19,
			19,
			19,
			19,
			19,
			19,
			14,
			9,
			9,
			9,
			9,
			9,
			9,
			31,
			31,
			31,
			31,
			28,
			24,
			19,
			14,
			6,
			-3,
			-3,
			-3,
			-3,
			32,
			32,
			32,
			32,
			31,
			30,
			26,
			18,
			7,
			-5,
			-18,
			-18,
			-18,
			29,
			29,
			29,
			32,
			35,
			33,
			33,
			20,
			8,
			-7,
			-24,
			-24,
			-24,
			25,
			25,
			25,
			30,
			33,
			33,
			33,
			6,
			6,
			-11,
			-30,
			-30,
			-30,
			21,
			21,
			21,
			24,
			24,
			24,
			0,
			0,
			0,
			-16,
			-35,
			-35,
			-35,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			-23,
			-23,
			-23,
			-23,
			-23,
			-23,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			-23,
			-23,
			-23,
			-23,
			-23,
			-23,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			-23,
			-23,
			-23,
			-23,
			-23,
			-23,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			-23,
			-23,
			-23,
			-23,
			-23,
			-23,
			19,
			19,
			19,
			19,
			19,
			19,
			19,
			-23,
			-23,
			-23,
			-23,
			-23,
			-23
		]
	}
};
// src/engine/skullSurface.ts
const TURN_RAD = .66;
const TURN_ROWS = [
	0,
	.1,
	.2,
	.3,
	.4,
	.5,
	.6,
	.7,
	.8,
	.85,
	.9,
	.94,
	.97,
	.99,
	1
];
const TURN_NEAR = [
	[
		.172,
		.173,
		.176,
		.166,
		.134,
		.109,
		.101,
		.097,
		.094,
		.092,
		.088,
		.097,
		.111,
		.128,
		.133
	],
	[
		.268,
		.33,
		.34,
		.331,
		.286,
		.228,
		.205,
		.198,
		.189,
		.188,
		.179,
		.199,
		.232,
		.257,
		.275
	],
	[
		.117,
		.143,
		.151,
		.149,
		.13,
		.108,
		.09,
		.081,
		.083,
		.087,
		.09,
		.105,
		.113,
		.13,
		.136
	],
	[
		.182,
		.276,
		.298,
		.294,
		.268,
		.219,
		.181,
		.163,
		.169,
		.177,
		.181,
		.206,
		.23,
		.263,
		.282
	],
	[
		.055,
		.114,
		.13,
		.131,
		.124,
		.107,
		.082,
		.063,
		.072,
		.08,
		.092,
		.104,
		.119,
		.131,
		.145
	],
	[
		.111,
		.228,
		.26,
		.262,
		.251,
		.214,
		.163,
		.127,
		.143,
		.158,
		.179,
		.205,
		.231,
		.265,
		.282
	],
	[
		.013,
		.065,
		.082,
		.087,
		.087,
		.073,
		.058,
		.046,
		.053,
		.06,
		.069,
		.078,
		.099,
		.126,
		.139
	],
	[
		.009,
		.124,
		.163,
		.175,
		.175,
		.153,
		.121,
		.095,
		.099,
		.109,
		.119,
		.133,
		.175,
		.233,
		.273
	],
	[
		-.056,
		.016,
		.038,
		.048,
		.049,
		.042,
		.034,
		.034,
		.038,
		.043,
		.046,
		.048,
		.081,
		.125,
		.14
	],
	[
		-.108,
		.03,
		.07,
		.096,
		.102,
		.096,
		.076,
		.068,
		.064,
		.067,
		.07,
		.057,
		.073,
		.163,
		.226
	]
];
const TURN_FAR = [
	[
		.13,
		.056,
		.025,
		.012,
		.007,
		.012,
		.017,
		.041,
		.062,
		.072,
		.081,
		.091,
		.108,
		.121,
		.127
	],
	[
		.216,
		.115,
		.08,
		.065,
		.062,
		.067,
		.071,
		.114,
		.148,
		.159,
		.177,
		.196,
		.225,
		.249,
		.264
	],
	[
		.054,
		.034,
		.011,
		.002,
		.002,
		.005,
		.01,
		.033,
		.056,
		.063,
		.072,
		.084,
		.107,
		.121,
		.13
	],
	[
		.126,
		.08,
		.056,
		.049,
		.05,
		.057,
		.06,
		.097,
		.136,
		.143,
		.163,
		.185,
		.22,
		.248,
		.266
	],
	[
		.037,
		.006,
		-.005,
		-.006,
		-.004,
		.002,
		.007,
		.023,
		.05,
		.056,
		.061,
		.081,
		.104,
		.121,
		.129
	],
	[
		.081,
		.033,
		.028,
		.032,
		.037,
		.048,
		.051,
		.08,
		.125,
		.131,
		.139,
		.173,
		.213,
		.251,
		.266
	],
	[
		-.022,
		-.042,
		-.048,
		-.048,
		-.039,
		-.034,
		-.021,
		.004,
		.034,
		.039,
		.041,
		.063,
		.096,
		.117,
		.129
	],
	[
		-.029,
		-.061,
		-.059,
		-.049,
		-.032,
		-.022,
		-.005,
		.049,
		.093,
		.097,
		.11,
		.15,
		.208,
		.249,
		.267
	],
	[
		-.038,
		-.079,
		-.086,
		-.083,
		-.067,
		-.063,
		-.046,
		-.017,
		.015,
		.024,
		.03,
		.048,
		.078,
		.113,
		.132
	],
	[
		-.088,
		-.141,
		-.133,
		-.116,
		-.09,
		-.077,
		-.046,
		.02,
		.06,
		.067,
		.087,
		.13,
		.192,
		.248,
		.272
	]
];
function sampleRows(t, f) {
	f = Math.max(0, Math.min(1, f));
	let i = 0;
	while (i < TURN_ROWS.length - 2 && TURN_ROWS[i + 1] < f) i++;
	const g0 = TURN_ROWS[i], g1 = TURN_ROWS[i + 1];
	return t[i] + (t[i + 1] - t[i]) * (f - g0) / (g1 - g0);
}
/** Edge shift toward the turn at height f, for |yaw| and pitch in [-1, 1]. */
function turnShift(t, yaw, pitch, f) {
	const a = Math.min(1, Math.abs(yaw));
	const pt = (Math.max(-1, Math.min(1, pitch)) + 1) * 2;
	const pi = Math.min(3, Math.floor(pt)), pf = pt - pi;
	const at = (row) => {
		const half = sampleRows(t[row * 2], f);
		return a <= .5 ? half * a * 2 : half + (sampleRows(t[row * 2 + 1], f) - half) * (a * 2 - 1);
	};
	return at(pi) + (at(pi + 1) - at(pi)) * pf;
}
const EYE_SWAY = [
	1.11,
	1.02,
	.955,
	.79,
	.63
];
const NOSE_SWAY = [
	1.13,
	1.05,
	.99,
	.88,
	.79
];
const MOUTH_SWAY = [
	1.08,
	1.04,
	.99,
	.93,
	.875
];
const DEFAULT_FACE_TURN_SHAPE = {
	farEye: 0,
	tiltLevel: .074,
	tiltUp: .62,
	tiltDown: .65,
	foreheadUp: 0,
	lowerDown: 0,
	bow: 1,
	mouthBow: 0,
	neckUp: 0,
	jawShadowUp: 0,
	sideHairNear: 0,
	pitchExtra: 0,
	pitchExtraDown: 0,
	mouthDown: 0,
	neckFlareUp: 0,
	neckHang: 0,
	eyeInside: 0,
	eyeArch: 0,
	eyeLidDown: 0
};
const EYE_OPEN_UP = -.016;
const EYE_OPEN_DOWN = .111;
const EYE_FAR_UP = .064;
const EYE_FAR_DOWN = .075;
const EYE_NEAR_DOWN = .032;
const EAR_PITCH = .13;
const BANGS_LEAD_X = .15;
const FRINGE_UP_TURN = .92;
/** Height (eye spans below the eye line) above which the forehead starts to go with that hair. */
const FOREHEAD_FOLLOW_V = .1;
const BANGS_LEAD_Y = 0;
/**
* Hair and headwear move by the reference rig's hair keyforms. Cat ears stand on the
* fringe's crown; other headwear follows the reference's headdress.
*/
function hairKindOf(role) {
	switch (role) {
		case Role.HAIR_BANGS:
		case Role.CAT_EAR: return "bangs";
		case Role.HAIR_SIDE: return "side";
		case Role.BACK_HAIR_WARP:
		case Role.HAIR_BACK_STRAND: return "back";
		case Role.AHOGE:
		case Role.HEAD_FIN:
		case Role.MAID_HEADDRESS:
		case Role.PROP_HEAD: return "headwear";
		default: return null;
	}
}
function sampleTable(t, f) {
	const x = Math.max(0, Math.min(1, f)) * (t.length - 1);
	const i = Math.min(t.length - 2, Math.floor(x));
	return t[i] + (t[i + 1] - t[i]) * (x - i);
}
/** Room left between the far eye's outer corner and the face's outline, in eye distances. */
const EYE_INSIDE_MARGIN = .02;
var SkullSurface = class {
	chin = 1;
	mouth = .6;
	eyeAngle = 0;
	active = false;
	x = 0;
	y = 0;
	cx = 0;
	cy = 0;
	c = 1;
	s = 0;
	size = 1;
	sinX = 0;
	cosX = 1;
	sinY = 0;
	cosY = 1;
	yaw = 0;
	pitch = 0;
	du = 0;
	dv = 0;
	profile = null;
	/** Canvas points [inner, outer] of the eye on the canvas' left and right, for eyeInside. */
	eyeEnds = null;
	/** Set while reading where the eyes were drawn before eyeInside (the hair keeps off that). */
	eyesFree = false;
	/** Set while placing front hair that lies on the round of the skull (hairRootPin.arc). */
	round = false;
	/** Set while placing the back hair's outline, which lies on the head beside the side locks. */
	outline = false;
	/** With outline: the layer behind it, the back of the head, which a turn brings out. */
	behind = false;
	/** Share of its level turn the crown keeps while looking up (0: the measured corner). */
	crownUp = 0;
	shape = DEFAULT_FACE_TURN_SHAPE;
	/** Sideways shift of the face toward the turn, in span units. */
	pivotU = 0;
	/** Sideways shift the neck gives the whole head, in span units. */
	neckU = 0;
	/** Vertical shift the neck gives the whole head when it pitches, in span units. */
	neckV = 0;
	hair = {
		du: 0,
		dv: 0
	};
	solid = null;
	cheeks = new FaceProjection();
	rear = new RearHair();
	eyeFit = [{
		inner: 0,
		amount: NaN
	}, {
		inner: 0,
		amount: NaN
	}];
	/** Depth of the anchored part's middle in front of the solid's axis; NaN: on its surface. */
	anchorDepth = NaN;
	turnCos = 1;
	turnSin = 0;
	nodDrop = 0;
	nodSin = 0;
	carryYaw = 0;
	/** Offset of a point on the solid (or `depth` in front of its axis) as the head turns. */
	solidOffset(s, u, v, depth) {
		const x = u - s.u, h = Math.max(0, s.v - v);
		let z = depth;
		if (z !== z) {
			const e = Math.min(1, h / s.b), side = Math.max(-1, Math.min(1, x / s.a));
			z = this.outline && this.rear.active ? s.d * rimDepth(x / s.a, h / s.b) : s.hairRoundness !== void 0 && this.round ? s.d * frontDepth(x / s.a, h / s.b, s.hairRoundness) : s.d * Math.sqrt(1 - e * e * e * e) * (1 - side * side);
		}
		const dx = x * (this.turnCos - 1) + z * this.turnSin;
		z = z * this.turnCos - x * this.turnSin;
		this.hair.du = dx + this.carryYaw;
		this.hair.dv = h * this.nodDrop - z * this.nodSin;
	}
	/** Where a rigid part takes its offset, in span units; NaN to offset each point. */
	anchorU = NaN;
	anchorV = NaN;
	/** The anchor stands on the edge of the crown (a headband ear) rather than on the surface. */
	anchorLimb = true;
	/**
	* Moves a rigid part as one piece with the hair at a canvas point, raised by lift spans.
	* limb: the point is on the edge of the crown, so a fringe dome treats it as its outline.
	*/
	anchorAt(x, y, lift, limb = true) {
		this.anchorU = ((x - this.cx) * this.c + (y - this.cy) * this.s) / this.size;
		this.anchorV = (-(x - this.cx) * this.s + (y - this.cy) * this.c) / this.size - lift;
		this.anchorLimb = limb;
	}
	/** A HeadSolid from canvas px and degrees. */
	solidFrom(h) {
		const n = this.size, rad = Math.PI / 180;
		const uv = (p) => ({
			u: ((p[0] - this.cx) * this.c + (p[1] - this.cy) * this.s) / n,
			v: ((p[1] - this.cy) * this.c - (p[0] - this.cx) * this.s) / n
		});
		const solid = {
			...uv(h.at),
			hat: h.headwear ? { depth: h.headwear.depth / n } : null,
			back: (h.back ?? 0) / n,
			rearGain: rearGain(h.backKeys, this.yaw),
			faceDepth: (h.faceDepth ?? 0) / n,
			hairRoundness: h.hairRoundness,
			a: h.radii[0] / n,
			b: h.radii[1] / n,
			d: h.radii[2] / n,
			turn: h.turn * rad,
			up: h.up * rad,
			down: h.down * rad,
			neck: h.neck[0] / n,
			neckUp: h.neck[1] / n,
			neckDown: h.neck[2] / n
		};
		const yaw = Math.max(-1, Math.min(1, this.yaw));
		const pitch = Math.max(-1, Math.min(1, this.pitch));
		const nod = (pitch > 0 ? solid.up : solid.down) * pitch;
		this.turnCos = Math.cos(solid.turn * yaw);
		this.turnSin = Math.sin(solid.turn * yaw);
		this.nodDrop = 1 - Math.cos(nod);
		this.nodSin = Math.sin(nod);
		this.carryYaw = (solid.neck + (pitch > 0 ? solid.neckUp * pitch : -solid.neckDown * pitch)) * yaw;
		if (solid.faceDepth) {
			const tilt = -this.sinX * (this.shape.tiltLevel + this.shape.tiltDown * Math.max(0, -this.sinY) - this.shape.tiltUp * Math.max(0, this.sinY));
			this.cheeks.prepare(solid, this.yaw, this.pitch, tilt);
			this.eyeFit[0].amount = this.eyeFit[1].amount = NaN;
		}
		return solid;
	}
	clearAnchor() {
		this.anchorDepth = NaN;
		this.anchorU = this.anchorV = NaN;
	}
	/** Traces the front-view face outline row by row in the eye-line frame. */
	buildProfile(a, b) {
		if (!this.active) return null;
		const corners = [
			[b.x, b.y],
			[b.x + b.w, b.y],
			[b.x, b.y + b.h],
			[b.x + b.w, b.y + b.h]
		];
		let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
		for (const [x, y] of corners) {
			const u = ((x - this.cx) * this.c + (y - this.cy) * this.s) / this.size;
			const v = (-(x - this.cx) * this.s + (y - this.cy) * this.c) / this.size;
			uMin = Math.min(uMin, u);
			uMax = Math.max(uMax, u);
			vMin = Math.min(vMin, v);
			vMax = Math.max(vMax, v);
		}
		const step = .02, du = .008;
		const n = Math.ceil((vMax - vMin) / step) + 1;
		const L = new Float32Array(n).fill(NaN), R = new Float32Array(n).fill(NaN);
		for (let i = 0; i < n; i++) {
			const v = vMin + i * step;
			for (let u = uMin; u <= uMax; u += du) {
				const x = this.cx + (u * this.c - v * this.s) * this.size;
				const y = this.cy + (u * this.s + v * this.c) * this.size;
				const px = Math.floor((x - b.x) / b.w * a.w), py = Math.floor((y - b.y) / b.h * a.h);
				if (px < 0 || py < 0 || px >= a.w || py >= a.h || a.data[py * a.w + px] < 128) continue;
				if (Number.isNaN(L[i])) L[i] = u;
				R[i] = u;
			}
		}
		let first = -1, last = -1;
		for (let i = 0; i < n; i++) if (!Number.isNaN(L[i])) {
			if (first < 0) first = i;
			last = i;
		}
		if (first < 0 || last - first < 10) return null;
		const m = last - first + 1;
		const pl = new Float32Array(m), pr = new Float32Array(m);
		let width = 0, left = Infinity, right = -Infinity;
		for (let i = 0; i < m; i++) {
			const k = first + i;
			pl[i] = Number.isNaN(L[k]) ? pl[i - 1] : L[k];
			pr[i] = Number.isNaN(R[k]) ? pr[i - 1] : R[k];
			width = Math.max(width, pr[i] - pl[i]);
			left = Math.min(left, pl[i]);
			right = Math.max(right, pr[i]);
		}
		const v0 = vMin + first * step;
		return {
			v0,
			step,
			L: pl,
			R: pr,
			top: v0,
			bot: v0 + (m - 1) * step,
			width,
			left,
			right
		};
	}
	/** faceTurn.fairOutline: the shift that takes the waves out of the turned outline. */
	fair = new OutlineFair();
	/** Set while the face itself is placed: what follows the face keeps to the plain turn. */
	fairing = false;
	fairOut = /* @__PURE__ */ new Float32Array(2);
	/** The cheek-to-chin edges of the front view, finer than the profile. */
	buildFairRows(a, b) {
		const p = this.profile;
		if (!p) return null;
		const read = (i, j) => i < 0 || j < 0 || i >= a.w || j >= a.h ? 0 : a.data[j * a.w + i];
		const alphaAt = (u, v) => {
			const x = this.cx + (u * this.c - v * this.s) * this.size, y = this.cy + (u * this.s + v * this.c) * this.size;
			const px = (x - b.x) / b.w * a.w - .5, py = (y - b.y) / b.h * a.h - .5;
			const i = Math.floor(px), j = Math.floor(py), f = px - i, g = py - j;
			const top = read(i, j) + (read(i + 1, j) - read(i, j)) * f;
			return top + (read(i, j + 1) + (read(i + 1, j + 1) - read(i, j + 1)) * f - top) * g;
		};
		return traceFairRows(alphaAt, p.left - .05, p.right + .05, -.35, p.bot + .1);
	}
	prepareFair(rows, reach) {
		this.fairing = false;
		this.fair.prepare(rows, this.smooth(Math.abs(this.yaw) / .3), reach, this.size, (u, v, out) => {
			const x = this.cx + (u * this.c - v * this.s) * this.size, y = this.cy + (u * this.s + v * this.c) * this.size;
			this.project(x, y, Role.FACE_BASE, false);
			out[0] = this.x;
			out[1] = this.y;
			out[2] = x;
			out[3] = y;
		});
	}
	/** Front-view outline edges at height v. */
	edgesAt(v) {
		const p = this.profile;
		const t = Math.max(0, Math.min(p.L.length - 1, (v - p.v0) / p.step));
		const i = Math.min(p.L.length - 2, Math.floor(t)), f = t - i;
		return [p.L[i] + (p.L[i + 1] - p.L[i]) * f, p.R[i] + (p.R[i + 1] - p.R[i]) * f];
	}
	prepare(m, span, yaw, pitch) {
		this.active = span > 0;
		if (!this.active) return;
		const [a, b] = m.eyeLCenter, [d, e] = m.eyeRCenter;
		this.cx = (a + d) / 2;
		this.cy = (b + e) / 2;
		this.size = span;
		const angle = Math.atan2(b - e, a - d);
		this.c = Math.cos(angle);
		this.s = Math.sin(angle);
		this.chin = m.faceTurn?.chinHeight ?? 1;
		this.shape = {
			...DEFAULT_FACE_TURN_SHAPE,
			...m.faceTurn?.shape
		};
		this.mouth = Math.max(.35, ((m.mouthCenter[1] - this.cy) * this.c - (m.mouthCenter[0] - this.cx) * this.s) / span);
		this.eyeAngle = angle;
		this.yaw = yaw;
		this.pitch = pitch;
		const lift = pitch * .295;
		const turn = Math.min(1, Math.abs(yaw));
		this.sinX = Math.sin(TURN_RAD) * Math.sign(yaw) * turn;
		this.cosX = 1 - .28300000000000003 * turn;
		this.sinY = Math.sin(lift);
		this.cosY = Math.cos(lift);
		this.preparePlace(m.faceTurn?.place);
	}
	/** Shift of each feature this frame (faceTurn.place), in span units: du, dv and the far eye's dv. */
	placed = {
		eyes: {
			du: 0,
			dv: 0,
			far: 0
		},
		nose: {
			du: 0,
			dv: 0,
			far: 0
		},
		mouth: {
			du: 0,
			dv: 0,
			far: 0
		}
	};
	/** Shift of the near jaw corner this frame and its reach up the outline, in span units. */
	jaw = {
		in: 0,
		above: 1,
		out: 1
	};
	placing;
	/** Canvas y at rest of the closed-mouth vertex being placed, before the mouth's own motion. */
	restY = 0;
	preparePlace(place) {
		this.placing = place;
		if (!place) return;
		const REF = 20 / 30;
		const pitch = this.pitch / REF;
		const p = Math.max(-1, Math.min(1, pitch));
		const at = (k) => k ? k[1] + (k[2] - k[0]) / 2 * p + ((k[2] + k[0]) / 2 - k[1]) * p * p : 0;
		const side = Math.sin(TURN_RAD * this.yaw) / Math.sin(TURN_RAD * REF);
		const nod = Math.max(1, Math.abs(pitch));
		for (const key of [
			"eyes",
			"nose",
			"mouth"
		]) {
			const f = place[key], out = this.placed[key];
			let travel = side, keep = 1;
			if (f?.turnEnd !== void 0 && Math.abs(this.yaw) > REF) {
				keep += (f.turnEnd - 1) * this.smooth((Math.abs(this.yaw) - REF) / .33333333333333337);
				travel = Math.sign(this.yaw) * keep;
			}
			out.du = at(f?.turn) * travel / this.size;
			out.dv = f?.drop ? at([
				f.drop[0],
				0,
				f.drop[1]
			]) * nod * keep / this.size : 0;
			out.far = at(f?.far) * Math.abs(side) / this.size;
		}
		const past = Math.max(0, Math.abs(this.yaw) / REF - 1);
		const tuck = past > 0 ? Math.sign(this.yaw) * (1 + past * (1 - 2 * past)) : side;
		this.jaw.in = at(place.jaw?.turn) * tuck / this.size;
		this.jaw.above = place.jaw ? at(place.jaw.above) : 1;
		this.jaw.out = place.jaw?.hair ? at(place.jaw.hair.out) : 1;
	}
	smooth(t) {
		t = Math.max(0, Math.min(1, t));
		return t * t * (3 - 2 * t);
	}
	/** Canvas position at rest of the jaw corner that a turn tucks in, when hair goes with it. */
	jawCorner(out) {
		const jaw = this.placing?.jaw;
		if (!jaw?.hair || !this.jaw.in || !this.profile) return false;
		const u = this.edgesAt(jaw.corner)[this.yaw < 0 ? 1 : 0];
		out[0] = this.cx + (u * this.c - jaw.corner * this.s) * this.size;
		out[1] = this.cy + (u * this.s + jaw.corner * this.c) * this.size;
		return true;
	}
	/** How far (canvas px, face frame) hair at u, v spans from the live jaw corner goes in with it. */
	jawTuck(u, v, out) {
		const jaw = this.placing.jaw;
		const along = v < 0 ? -v / this.jaw.above : v / jaw.hair.below;
		const beside = this.yaw < 0 ? u : -u;
		const w = (1 - this.smooth(along)) * (1 - this.smooth(beside > 0 ? beside / this.jaw.out : -beside / jaw.across));
		out[0] = this.jaw.in * w * this.size;
		out[1] = -Math.abs(this.jaw.in) * jaw.lift * w * this.size;
	}
	strandWeight(x, y) {
		return this.smooth(((-(x - this.cx) * this.s + (y - this.cy) * this.c) / this.size + .55) / 1.4);
	}
	project(x, y, role, feature) {
		if (!this.yaw && !this.pitch) {
			this.x = x;
			this.y = y;
			return;
		}
		const u = ((x - this.cx) * this.c + (y - this.cy) * this.s) / this.size;
		const v = (-(x - this.cx) * this.s + (y - this.cy) * this.c) / this.size;
		const faceRole = role === Role.FACE_BASE || role === Role.FACE_EXTRA || role === Role.BLUSH;
		const shell = faceRole && this.solid?.faceDepth ? this.solid : null;
		if (shell) this.projectShell(u, v, shell);
		else this.offset(u, v, role, feature);
		let du = this.du, dv = this.dv;
		const p = this.profile;
		if (!shell && p && this.yaw && (faceRole || role === Role.EAR)) {
			const [l0, r0] = this.edgesAt(v);
			const f = (v - p.top) / (p.bot - p.top);
			const yaw = this.yaw, w = p.width * Math.sign(yaw);
			const near = turnShift(TURN_NEAR, yaw, this.pitch, f);
			const far = turnShift(TURN_FAR, yaw, this.pitch, f);
			this.offsetLevel(l0, v, role);
			let targetL = this.du + w * (yaw > 0 ? near : far) - this.pivotU;
			this.offsetLevel(r0, v, role);
			let targetR = this.du + w * (yaw > 0 ? far : near) - this.pivotU;
			const w0 = r0 - l0;
			const fold = .35 * w0 - (w0 + targetR - targetL);
			if (fold > 0) {
				targetL -= fold / 2;
				targetR += fold / 2;
			}
			this.offset(l0, v, role, false);
			const cL = targetL - this.du;
			this.offset(r0, v, role, false);
			const cR = targetR - this.du;
			const t = (u - l0) / Math.max(.001, w0);
			let corr = cL * (1 - this.smooth(t / .65)) + cR * this.smooth((t - .35) / .65);
			const narrow = 1 - this.smooth((w0 / p.width - .25) / .45);
			if (narrow > 0) {
				const tu = (u - (l0 + r0) / 2) / Math.max(w0, .12 * p.width) + .5;
				corr += (cL + (cR - cL) * this.smooth(tu) - corr) * narrow;
			}
			if (!faceRole) {
				const outside = Math.max(l0 - u, u - r0, 0);
				corr *= (1 - this.smooth(outside / .6)) * (1 - this.smooth((v - p.bot) / .5));
			}
			du += corr;
		}
		if (!shell && this.crownUp && this.pitch > 0 && (role === Role.FACE_BASE || role === Role.FACE_EXTRA)) du += this.foreheadUnderHair(u, v, du);
		if (feature && p && this.yaw && this.shape.eyeInside && !this.eyesFree && isEyeRole(role)) du += this.eyeInsideShift(u, u + du, role);
		if (this.placing && feature && !this.eyesFree) {
			const eye = isEyeRole(role);
			const move = eye ? this.placed.eyes : role === Role.NOSE || role === Role.MOUTH_CLOSED && this.restY < (this.placing.nose?.lineAbove ?? -Infinity) ? this.placed.nose : isMouthRole(role) ? this.placed.mouth : null;
			if (move) {
				du += move.du;
				dv += move.dv + (eye && u * this.yaw > 0 ? move.far : 0);
			}
		}
		const jaw = role === Role.FACE_BASE ? this.placing?.jaw : void 0;
		if (jaw && this.jaw.in && p) {
			const along = v < jaw.corner ? (jaw.corner - v) / this.jaw.above : (v - jaw.corner) / jaw.below;
			if (along < 1) {
				const [l, r] = this.edgesAt(v);
				const inside = Math.max(0, this.yaw < 0 ? r - u : u - l);
				const w = (1 - this.smooth(along)) * (1 - this.smooth(inside / jaw.across));
				du += this.jaw.in * w;
				dv -= Math.abs(this.jaw.in) * jaw.lift * w;
			}
		}
		const skin = role === Role.FACE_BASE ? this.placing?.nose?.skin : void 0;
		if (skin) {
			const w = this.smooth(1.4 * (1 - Math.hypot(x - skin[0], y - skin[1]) / skin[2]));
			du += this.placed.nose.du * w;
			dv += this.placed.nose.dv * w;
		}
		this.x = x + (du * this.c - dv * this.s) * this.size;
		this.y = y + (du * this.s + dv * this.c) * this.size;
		if (this.fairing && this.fair.active) {
			this.fair.read(u, v, this.x - x, this.y - y, this.fairOut);
			this.x += this.fairOut[0];
			this.y += this.fairOut[1];
		}
	}
	/**
	* Looking up while turned, the hair keeps most of its level turn (crownUp), so the forehead
	* goes along under it: at the top with the crown, above the brows with the fringe. Otherwise
	* it shows behind the crown on the near side and ends short of the fringe on the far side.
	*/
	foreheadUnderHair(u, v, du) {
		const w = this.smooth((FOREHEAD_FOLLOW_V - v) / 1) * Math.min(1, this.pitch) * Math.min(1, Math.abs(this.yaw));
		if (w <= 0) return 0;
		const out = this.hair;
		hairKeyformOffset(HAIR_KEYFORMS.side, 0, v, this.yaw, this.pitch, out, false, false, this.crownUp);
		const crown = out.du;
		hairKeyformOffset(HAIR_KEYFORMS.bangs, u, v, this.yaw, this.pitch, out, false, true, FRINGE_UP_TURN);
		const fringe = this.smooth((v + 1.5) / .8);
		return (crown + (out.du - crown) * fringe - this.neckU - du) * w;
	}
	/** Meet the crown at the hairline without applying the neck translation twice. */
	projectShell(u, v, solid) {
		const face = this.cheeks;
		face.offset(u, v);
		this.du = face.du - this.neckU;
		this.dv = face.dv;
		if (face.crown > 0) {
			this.solidOffset(solid, u, v, NaN);
			this.du += (this.hair.du - this.neckU - this.du) * face.crown;
			this.dv += (this.hair.dv - this.neckV - this.dv) * face.crown;
		}
	}
	/** Where the face's outline on the far side of the turn stands at live height v (span units). */
	farEdgeAt(v) {
		const p = this.profile, yaw = this.yaw, k = yaw > 0 ? 1 : 0;
		let row = v, at = 0;
		for (let i = 0; i < 4; i++) {
			const e = this.edgesAt(row)[k];
			if (this.solid?.faceDepth) {
				this.projectShell(e, row, this.solid);
				at = e + this.du;
				row += v - (row + this.dv);
				continue;
			}
			const far = turnShift(TURN_FAR, yaw, this.pitch, (row - p.top) / (p.bot - p.top));
			this.offsetLevel(e, row, Role.FACE_BASE);
			at = e + this.du + p.width * Math.sign(yaw) * far - this.pivotU;
			this.offset(e, row, Role.FACE_BASE, false);
			row += v - (row + this.dv);
		}
		return at;
	}
	/**
	* How far a point of the far eye moves back toward the nose so that the eye ends nearer the
	* face's outline. The whole eye narrows by one share about its inner corner, measured once at
	* the height of its corners: a share that varied over the eye would dent its round shape.
	*/
	eyeInsideShift(u, lu, role) {
		const dir = Math.sign(this.yaw);
		const ends = this.eyeEnds?.[dir > 0 ? 1 : 0];
		if (!ends || u * dir <= 0) return 0;
		const cached = this.solid?.faceDepth ? this.eyeFit[followsGaze(role) ? 1 : 0] : null;
		if (cached && !Number.isNaN(cached.amount)) return -(lu - cached.inner) * cached.amount;
		const [[xi, yi], [xo, yo]] = ends;
		const ui = ((xi - this.cx) * this.c + (yi - this.cy) * this.s) / this.size;
		const uo = ((xo - this.cx) * this.c + (yo - this.cy) * this.s) / this.size;
		const vo = (-(xo - this.cx) * this.s + (yo - this.cy) * this.c) / this.size;
		this.offset(ui, vo, role, true);
		const inner = ui + this.du;
		this.offset(uo, vo, role, true);
		const span = (uo + this.du - inner) * dir;
		const room = (this.farEdgeAt(vo + this.dv) - inner) * dir - EYE_INSIDE_MARGIN;
		const cut = span < .001 || room >= span ? 0 : 1 - Math.max(.3, room / span);
		if (!cached) return -(lu - inner) * cut * this.shape.eyeInside * this.smooth(Math.abs(this.yaw) / .3);
		cached.inner = inner;
		cached.amount = cut * this.shape.eyeInside * this.smooth(Math.abs(this.yaw) / .3);
		return -(lu - inner) * cached.amount;
	}
	/** offset() for the same pitch with the head facing forward. */
	offsetLevel(u, v, role) {
		const { sinX, cosX, yaw } = this;
		this.sinX = 0;
		this.cosX = 1;
		this.yaw = 0;
		this.offset(u, v, role, false);
		this.sinX = sinX;
		this.cosX = cosX;
		this.yaw = yaw;
	}
	offset(u, v, role, feature) {
		const kind = hairKindOf(role);
		if (kind) {
			const ownU = u, ownV = v;
			const anchored = !Number.isNaN(this.anchorU);
			if (anchored) {
				u = this.anchorU;
				v = this.anchorV;
			}
			const onShell = this.solid && (this.round || anchored && !this.anchorLimb);
			if (onShell && this.solid) this.solidOffset(this.solid, ownU, ownV, anchored ? this.anchorDepth : NaN);
			else if (kind === "back" && this.rear.active) this.rear.offset(u, v, this.hair);
			else hairKeyformOffset(HAIR_KEYFORMS[kind], u, v, this.yaw, this.pitch, this.hair, anchored && this.anchorLimb, this.round && !anchored, !this.crownUp ? 0 : anchored ? this.anchorLimb ? 0 : this.crownUp : this.round ? FRINGE_UP_TURN : kind === "back" || this.outline ? this.crownUp : 0, this.outline && this.rear.active);
			if (!onShell && this.solid && this.outline) {
				const { du, dv } = this.hair;
				this.solidOffset(this.solid, u, v, NaN);
				const rimU = (this.hair.du + du) / 2, rimV = (this.hair.dv + dv) / 2;
				this.hair.du = rimU;
				this.hair.dv = rimV;
				const hat = this.solid.hat;
				const w = hat ? .6 * smoothstep01(.2, .85, (this.solid.v - v) / this.solid.b) : 0;
				if (hat && w > 0) {
					this.solidOffset(this.solid, u, v, hat.depth);
					this.hair.du = rimU + (this.hair.du - rimU) * w;
					this.hair.dv = rimV + (this.hair.dv - rimV) * w;
				}
				if (this.behind) {
					const a = Math.min(1, Math.abs(this.yaw));
					const rimDu = this.hair.du, rimDv = this.hair.dv;
					this.solidOffset(this.solid, u, v, -this.solid.back);
					this.hair.du = rimDu + (this.hair.du - rimDu) * this.solid.rearGain;
					this.hair.dv = rimDv + (this.hair.dv - rimDv) * a * BEHIND_NOD;
				}
			}
			this.du = this.hair.du - this.neckU;
			this.dv = this.hair.dv - this.neckV;
			if (role === Role.HAIR_BANGS && !anchored && !this.round) {
				const front = this.smooth((v + 1.15) / 1.05);
				const nearSide = this.smooth((.25 - u * Math.sign(this.yaw)) / .7);
				const overLashes = this.smooth((Math.abs(u) - .4) / .3);
				this.du += BANGS_LEAD_X * this.yaw * front * nearSide * (1 - overLashes);
				this.dv += BANGS_LEAD_Y * this.pitch * front;
			}
			if (kind === "side" && this.shape.sideHairNear) {
				const nearSide = this.smooth((-u * Math.sign(this.yaw) - .2) / .4);
				this.du -= this.shape.sideHairNear * this.yaw * nearSide;
			}
			this.dv += this.foreheadDrop(v);
			if (this.shape.pitchExtra) {
				const front = kind === "bangs" || kind === "headwear" ? .6 * this.smooth((v + 1.6) / 1.2) : kind === "side" ? .15 : -.15;
				this.dv += this.pitchTurn(Math.min(v, .6), front);
			}
			return;
		}
		const cap = 1 - this.smooth((v + 1) / .85);
		const side = Math.min(1.24, Math.abs(u));
		const rim = this.smooth((side - .56) / .53);
		const jaw = this.smooth((v - .18) / .83);
		const shell = .32 - .12 * side * side;
		const temple = .28 + .06 * jaw;
		const cheek = temple + (1 - rim) * (.43 - .28 * jaw);
		let z = temple;
		let curvature = 0;
		if (feature || role === Role.BLUSH) {
			const lipsZ = isMouthRole(role);
			z = .83 - .42 * side * side - .12 * jaw + (role === Role.NOSE ? .12 : lipsZ ? .07 : 0);
			curvature = 1;
		} else if (role === Role.FACE_BASE || role === Role.FACE_EXTRA) {
			z = cheek;
			curvature = .6;
		} else if (role === Role.EAR) z = cheek;
		else z = .39;
		z += (shell - z) * cap;
		const h = v + .34;
		const dz = z * this.cosY + h * this.sinY * .24;
		const flatten = feature || role === Role.BLUSH ? 1 : .42 + .58 * curvature * (1 - rim) * (1 - cap);
		let du = u * (this.cosX - 1) * flatten + dz * this.sinX + this.pivotU;
		const S = this.shape;
		const tilt = -this.sinX * (S.tiltLevel + S.tiltDown * Math.max(0, -this.sinY) - S.tiltUp * Math.max(0, this.sinY));
		let dv = h * (this.cosY - 1) * .65 - z * this.sinY + tilt * u * .74;
		const up = Math.max(0, this.pitch), down = Math.max(0, -this.pitch);
		const depth = this.chin;
		const lower = this.smooth((v / depth - .25) / .73);
		const turn = this.yaw;
		const cross = tilt * u;
		const a = Math.min(1, Math.abs(turn));
		const chinLift = depth * up * a * (1.6 - .6 * a) * lower;
		if (feature || role === Role.BLUSH) {
			const nose = role === Role.NOSE;
			const lips = isMouthRole(role);
			if (feature) {
				const sway = sampleTable(nose ? NOSE_SWAY : lips ? MOUTH_SWAY : EYE_SWAY, (this.pitch + 1) / 2);
				du += dz * this.sinX * (sway - 1);
			}
			const center = lips ? this.mouth : nose ? this.mouth * .5 : 0;
			const eye = isEyeRole(role);
			const farEye = this.smooth((u * Math.sign(this.yaw) + .2) / .4);
			const turned = Math.min(1, Math.abs(this.yaw));
			const eyeOpen = EYE_OPEN_UP * up + EYE_OPEN_DOWN * down + turned * (farEye * (EYE_FAR_UP * up - EYE_FAR_DOWN * down) + (1 - farEye) * EYE_NEAR_DOWN * down);
			const foreshorten = (v - center) * (eye ? eyeOpen : .11 * up * up + .095 * down * down);
			const arc = Math.min(1, side * side);
			const rise = nose ? .16 : lips ? .145 : .125;
			dv = depth * (((nose ? .23 : lips ? .2 : .225) - .066 * S.bow * arc) * down - (rise - .095 * S.bow * arc) * up) - foreshorten + cross - .07 * chinLift;
			if (this.solid?.faceDepth) {
				if (nose) du -= turn * (.012 + .074 * up * up);
				if (lips) {
					du -= turn * (.005 + .071 * up + .036 * up * up + .011 * down - .027 * down * down);
					dv += .028 * up * up - .008 * down * down;
				}
				if (eye || role === Role.BROW) du += turn * .031 * up;
			}
			if (eye && this.solid?.faceDepth) {
				const anchor = Math.sign(u) * .5;
				const rotation = tilt * .55;
				dv += (u - anchor) * (rotation * (this.cosX - .4 * farEye * turned) - tilt);
				du -= rotation * v;
			}
			if (followsGaze(role)) dv += depth * (.022 * down - .012 * up);
			du += turn * (nose ? .058 : lips ? .04 : .01);
			du -= u * (.035 * up * up + .018 * down * down);
			if (eye && S.farEye) du += (u - Math.sign(u) * .5) * S.farEye * turned * farEye * (1 - .57 * up + .15 * down);
			if (eye && S.eyeArch) {
				const l = Math.max(-1.4, Math.min(1.4, (Math.abs(u) - .5) / .22));
				dv += depth * S.eyeArch * (up - .5 * down) * l * l;
			}
			if (eye && S.eyeLidDown) {
				const iris = followsGaze(role);
				dv += iris ? depth * .07 * S.eyeLidDown * down : -(v - .16) * S.eyeLidDown * down;
			}
			if (lips && S.mouthDown) dv -= S.mouthDown * down;
			if (lips && S.mouthBow) {
				const t = Math.min(1, u * u / .04);
				dv += S.mouthBow * (up - down) * t;
			}
		} else if (role === Role.FACE_BASE || role === Role.FACE_EXTRA || role === Role.EAR) {
			const cheekBand = this.smooth((v / depth + .26) / .7);
			const contour = this.smooth((v / depth - .55) / .45);
			const faceWeight = (1 - cap) * (1 - this.smooth((side - 1.06) / .34)) * (1 - this.smooth((v / depth - .96) / .42));
			const jawY = depth * (down * (.17 - .115 * lower) - up * (.2 - .235 * lower)) * (1 - .8 * rim) + (this.sinY > 0 ? cross * (1 - lower) : cross * (1 - .6 * lower)) - .09 * chinLift;
			dv += faceWeight * (jawY - dv);
			const eyeBand = this.smooth((v / depth + .45) / .45) * (1 - this.smooth((v / depth - .3) / .4));
			const underJaw = this.smooth((v / depth - .2) / .45);
			du += faceWeight * (u * (.085 * up * eyeBand + .145 * up * underJaw + .06 * up * contour - .035 * down * cheekBand) + turn * (.14 * contour - .038 * rim));
			const far = this.smooth((u * Math.sign(turn) - .45) / .5);
			const under = this.smooth((v / depth - .05) / .3) * (1 - this.smooth((v / depth - .62) / .3));
			du -= faceWeight * turn * far * (.075 * under - .03 * (1 - this.smooth((v / depth + .1) / .3)));
		}
		if (role === Role.EAR) dv = depth * EAR_PITCH * (up - down) + cross * .74;
		if (role === Role.FACE_BASE || role === Role.FACE_EXTRA) {
			const under = this.smooth((-.95 - v) / .65);
			if (under > 0) {
				hairKeyformOffset(HAIR_KEYFORMS.bangs, u, v, this.yaw, this.pitch, this.hair);
				du += (this.hair.du - this.neckU - du) * under;
				dv += (this.hair.dv - this.neckV - dv) * under;
			}
		}
		if (this.shape.lowerDown && v > .1 && role !== Role.EAR) dv -= this.shape.lowerDown * Math.max(0, -this.pitch) * (v - .1);
		dv += this.foreheadDrop(v);
		if (this.shape.pitchExtra) dv += this.pitchTurn(v, role === Role.EAR ? -.1 : z);
		this.du = du;
		this.dv = dv;
	}
	/**
	* Extra nod about an axis behind the face at ear height (faceTurn.shape.pitchExtra):
	* points far in front of the axis (the face) travel much further than the crown.
	*/
	pitchTurn(v, z) {
		const e = (this.pitch < 0 ? this.shape.pitchExtraDown || this.shape.pitchExtra : this.shape.pitchExtra) * this.pitch;
		return (v - .3) * (Math.cos(e) - 1) - (z + .3) * Math.sin(e);
	}
	/** Looking up, the forehead and crown sink toward the eye line (shape.foreheadUp). */
	foreheadDrop(v) {
		const k = this.shape.foreheadUp;
		return k ? k * Math.max(0, this.pitch) * Math.max(0, -v - .4) : 0;
	}
};
/** The head's shadow on silver-grey back hair: a cool, nearly neutral grey. */
/** Share of its own nod the back of the head takes: the neck and the hat hold it near the crown. */
const BEHIND_NOD = .5;
function smoothstep01(edge0, edge1, x) {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
	return t * t * (3 - 2 * t);
}
// src/engine/lipSeam.ts
function ease$3(lo, hi, x) {
	const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
	return t * t * (3 - 2 * t);
}
var LipSeam = class {
	width = 1;
	height = 1;
	openAlpha = 0;
	closedAlpha = 1;
	teeth = 1;
	offsetX = 0;
	offsetY = 0;
	curve = 0;
	tilt = 0;
	thickness = 1;
	material = null;
	paint = null;
	tooth = null;
	prepare(m, open, form, pucker, funnel, slide, fine) {
		this.openAlpha = ease$3(.025, .112, open);
		this.closedAlpha = 1 - ease$3(.055, .146, open);
		const [rx, ry] = m.radii;
		const f = form - m.form;
		const spread = fine.weigh(-.14, -.1, .065, .04);
		const closed = m.lineRadius * Math.max(.49, 1 + .232 * f - .28 * pucker - .12 * funnel + spread);
		const wide = rx * Math.max(.42, .92 + .27 * f - .27 * funnel - .34 * pucker + spread);
		const t = ease$3(.015, .68, open);
		this.width = closed + (wide - closed) * t * (2 - t);
		const parting = 2.25 * fine.upperUp + 2.4 * fine.lowerDown;
		const h = ry * (1.12 + .19 * funnel - .16 * pucker);
		this.height = (.61 + (h - .61) * open + parting * ease$3(0, .4, open)) * fine.pressed(.45);
		this.offsetX = slide * 6.7;
		this.offsetY = (this.height - .61) * .12 + fine.weigh(0, -1.84, -1.66, 1.8);
		const bend = .46 + .54 * ease$3(.4 * m.lineRadius, 1.43 * m.lineRadius, this.width);
		this.curve = (-2.75 * f + 1.18 * pucker + .8 * fine.shrug) * fine.pressed(.47) * bend;
		this.tilt = slide * -1.32;
		this.thickness = fine.pressed(.42);
		this.teeth = fine.teethAlpha * ease$3(.09, .34, open);
	}
	place(m, closed, x, y, u, v, out) {
		const dx = x - m.at[0];
		const t = closed ? dx / m.lineRadius : (u - .5) * 2.46;
		const arc = t * t * 1.06 / (1 + .1 * t * t);
		const k = closed ? (y - m.at[1] - m.slope * dx) * this.thickness : (v - .5) * 2.62 * this.height;
		out[0] = m.at[0] + this.offsetX + t * this.width;
		out[1] = m.at[1] + this.offsetY + m.slope * t * this.width + this.tilt * t + this.curve * arc + k;
	}
	bind(gl, p) {
		this.material = gl.getUniformLocation(p, "u_lip");
		this.paint = gl.getUniformLocation(p, "u_lipPaint");
		this.tooth = gl.getUniformLocation(p, "u_lipTooth");
	}
	use(gl, m, border) {
		gl.uniform3f(this.material, this.width, this.height, this.teeth);
		const ink = border ? m.edge : m.shade;
		gl.uniform4f(this.paint, ink[0], ink[1], m.tongue[0], m.tongue[1]);
		gl.uniform2f(this.tooth, m.tooth[0], m.tooth[1]);
	}
};
const LIP_PAINT = `
uniform vec3 u_lip;
uniform vec4 u_lipPaint;
uniform vec2 u_lipTooth;
vec3 lipColor(vec2 at){
 vec4 pigment=textureLod(u_tex,at,0.);
 return pigment.rgb/max(.001,pigment.a);
}
vec4 lipSurface(vec2 uv,bool border){
 vec2 q=(uv-.5)*vec2(2.46,2.62);
 float x2=q.x*q.x;
 float top=.81*sqrt(1.+.76*x2);
 float radius=q.y<0.?top:1.02;
 float vertical=q.y/radius;
 float d=x2+vertical*vertical-1.;
 float aa=max(.0001,length(vec2(dFdx(d),dFdy(d))));
 float cover=clamp(.5-d/aa,0.,1.);
 vec3 ink=lipColor(u_lipPaint.xy);
 if(!border){
   float shade=1.-.155*clamp(-q.y+.38*x2,0.,1.);
   return vec4(ink*shade,1.)*cover;
 }
 float wire=length(vec2(2.*q.x,2.*vertical/radius)/u_lip.xy);
 float side=smoothstep(.32,.94,abs(q.x));
 float thickness=mix(.66,.21,smoothstep(-.25,.87,q.y))+.45*side;
 thickness=min(thickness,.53*u_lip.y);
 float line=cover-clamp(.5-(d+thickness*wire)/aa,0.,1.);
 float tongueTop=.11+.51*(q.x-.08)*(q.x-.08)+.024*q.x;
 float soft=max(.018,.4*fwidth(q.y));
 float tongue=smoothstep(tongueTop-soft,tongueTop+soft,q.y);
 vec3 blush=lipColor(u_lipPaint.zw);
 float rim=smoothstep(.18,.96,q.y);
 vec3 tongueColor=blush*(.98+.055*rim-.09*x2);
 tongueColor+=vec3(.029,.026,.023)*smoothstep(.12,.56,q.y)*exp(-9.*x2);
 float toothEdge=-.56-.92*q.x*q.x+.04*q.x;
 float tooth=(1.-smoothstep(toothEdge-soft,toothEdge+soft,q.y))*u_lip.z;
 vec3 enamel=lipColor(u_lipTooth)*vec3(.99,.96,.93)*(.91+.09*smoothstep(-.80,-.59,q.y)-.10*x2);
 vec4 fill=vec4(tongueColor,1.)*tongue+vec4(enamel,1.)*tooth;
 float weight=mix(.93,.27,smoothstep(.14,1.,q.y))+.17*side;
 float a=min(1.,weight)*line;
 return vec4(ink*a,a)+fill*cover*(1.-a);
}
`;
// src/engine/textureSampling.ts
/** Integrate a rotated grid over one projected screen pixel at minification. */
const ART_SAMPLE = `
uniform vec2 u_filter;
vec4 pixel(vec2 uv){
 return textureLod(u_tex,uv,0.);
}
vec4 magnify(vec2 uv,vec2 res,float span){
  vec4 c=pixel(uv);
  vec2 t=fract(uv*res-.5);
  vec2 f=.5*t*(1.-t);
  vec2 p=vec2(1./res.x,0),q=vec2(0,1./res.y);
  vec4 l=pixel(uv-p),r=pixel(uv+p),h=pixel(uv-q),k=pixel(uv+q);
  // Retain the cubic curvature term only on monotone slopes.
  vec4 u=clamp(f.x*(2.*c-l-r),min(min(l,r)-c,vec4(0.)),max(max(l,r)-c,vec4(0.)));
  vec4 v=clamp(f.y*(2.*c-h-k),min(min(h,k)-c,vec4(0.)),max(max(h,k)-c,vec4(0.)));
  vec4 g=c+(.87*(1.-smoothstep(.11,.42,span)))*(u+v);
  g.a=clamp(g.a,0.,1.);
  g.rgb=clamp(g.rgb,vec3(0.),g.aaa);
  return g;
}
vec4 sampleArt(vec2 uv){
  if(u_filter.y<.5)return texture(u_tex,uv);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  vec2 res=vec2(textureSize(u_tex,0));
  vec2 a=dx*res,b=dy*res;
  float span=max(dot(a,a),dot(b,b));
  if(span<=.42)return magnify(uv,res,span);
  if(span<=.65)return pixel(uv);
  // A nearly edge-on triangle can span hundreds of texels along one
  // direction. Bound its reach by the transverse footprint so a pixel in
  // empty space cannot borrow ink from the other end of the layer.
  float jac=abs(a.x*b.y-a.y*b.x);
  float reach=min(1.,max(8.*jac/span,4.*inversesqrt(span)));
  dx*=reach;
  dy*=reach;
  span*=reach*reach;
  // Eight symmetric subpixel taps. Each sixteenth-grid offset uses
  // a distinct row and column so fine linework keeps moving smoothly.
  vec2 p=(7.*dx+5.*dy)*.0625, q=(7.*dy-5.*dx)*.0625;
  vec2 e=(3.*dx-dy)*.0625,h=(3.*dy+dx)*.0625;
  vec2 u=dx*u_filter.x,v=dy*u_filter.x;
  vec4 filtered=.125*(textureGrad(u_tex,uv+p,u,v)+textureGrad(u_tex,uv-p,u,v)
         +textureGrad(u_tex,uv+q,u,v)+textureGrad(u_tex,uv-q,u,v)
         +textureGrad(u_tex,uv+e,u,v)+textureGrad(u_tex,uv-e,u,v)
         +textureGrad(u_tex,uv+h,u,v)+textureGrad(u_tex,uv-h,u,v));
  return span>=1.51?filtered:mix(pixel(uv),filtered,smoothstep(.65,1.51,span));
}
`;
/** Use a common scale if a drawing buffer or a screen-space clip target reaches
* a driver limit. Clamp before resizing the canvas so the aspect ratio is preserved. */
function pixelRatio(cssWidth, cssHeight, dpr, maxW, maxH) {
	return Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, maxW / Math.max(cssWidth, 1), maxH / Math.max(cssHeight, 1));
}
function samplingForGroup(settings, group) {
	return settings?.filterGroups && !settings.filterGroups.includes(group) ? void 0 : settings;
}
/** GL limits and extensions belong to the context and must be re-read on restore. */
var TextureSampler = class {
	extension = null;
	maxAniso = 1;
	maxW = 1;
	maxH = 1;
	bias = null;
	lastScale = NaN;
	bind(gl, program) {
		const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
		const limit = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE));
		this.maxW = Math.min(limit, viewport[0]);
		this.maxH = Math.min(limit, viewport[1]);
		this.extension = gl.getExtension("EXT_texture_filter_anisotropic");
		this.maxAniso = this.extension ? gl.getParameter(this.extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
		this.bias = gl.getUniformLocation(program, "u_filter");
		this.lastScale = NaN;
	}
	upload(gl, settings) {
		if (this.extension && settings?.anisotropy && settings.anisotropy > 1) gl.texParameterf(gl.TEXTURE_2D, this.extension.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(this.maxAniso, settings.anisotropy));
	}
	use(gl, settings) {
		const scale = settings ? 2 ** settings.mipBias : 0;
		if (scale === this.lastScale) return;
		gl.uniform2f(this.bias, scale || 1, scale ? 1 : 0);
		this.lastScale = scale;
	}
	resize(c, settings, target) {
		const dpr = c.ownerDocument.defaultView?.devicePixelRatio || window.devicePixelRatio || 1;
		const explicit = target && Number.isFinite(target.width) && Number.isFinite(target.height) && target.width > 0 && target.height > 0;
		const w = explicit ? target.width : c.clientWidth;
		const h = explicit ? target.height : c.clientHeight;
		const scale = pixelRatio(w, h, explicit ? 1 : settings ? dpr : Math.min(2, dpr), this.maxW, this.maxH);
		const round = explicit || settings ? Math.round : Math.floor;
		const x = Math.max(1, round(w * scale)), y = Math.max(1, round(h * scale));
		if (y < c.height) c.height = y;
		if (x !== c.width) c.width = x;
		if (y !== c.height) c.height = y;
	}
};
// src/engine/cordBridge.ts
const CORD_UNIFORMS = `
uniform vec4 u_cordAxis;
uniform vec4 u_cordHeight;
uniform vec4 u_cordInk;
uniform vec2 u_cordRadius;
`;
const CORD_FINISH = `
  // Hermite arc in rest coordinates. Use the same mesh and occlusion as the
  // surviving pieces of the cord. Retain the original paint in the overlap.
  if(u_cordAxis.x > 0.0){
    vec2 p=v_uv*u_cordAxis.xz+u_cordAxis.yw;
    float t=clamp(p.x,0.,1.);
    vec4 a=u_cordHeight;
    float dy=((a.x*t+a.y)*t+a.z)*t;
    float slope=((3.*a.x*t+2.*a.y)*t+a.z)*a.w;
    float d=(p.y-dy)*inversesqrt(1.+slope*slope);
    float r=mix(u_cordRadius.x,u_cordRadius.y,t);
    float aa=max(1.e-4,length(vec2(dFdx(d),dFdy(d))));
    float coverage=clamp((r-abs(d))/aa+0.5,0.,1.)-clamp((-r-abs(d))/aa+0.5,0.,1.);
    float join=smoothstep(0.,0.049,t)*(1.-smoothstep(.88,1.,t));
    c.rgb=min(c.aaa,c.rgb+c.a*u_cordInk.w);
    c=mix(c,vec4(c.rgb+u_cordInk.rgb*(1.-c.a),1.)*coverage,join);
  }
`;
function hermite({ from, to }) {
	const width = to[0] - from[0], dy = to[1] - from[1];
	const m0 = from[2] * width, m1 = to[2] * width;
	return [
		m0 + m1 - 2 * dy,
		3 * dy - 2 * m0 - m1,
		m0,
		1 / width
	];
}
var CordMaterial = class {
	axis = null;
	height = null;
	ink = null;
	radius = null;
	active = false;
	bind(gl, program) {
		this.axis = gl.getUniformLocation(program, "u_cordAxis");
		this.height = gl.getUniformLocation(program, "u_cordHeight");
		this.ink = gl.getUniformLocation(program, "u_cordInk");
		this.radius = gl.getUniformLocation(program, "u_cordRadius");
		this.active = false;
	}
	layer(gl, b, bridge) {
		if (bridge) {
			const { from, to, ink } = bridge;
			const a = hermite(bridge);
			gl.uniform4f(this.axis, b.w * a[3], (b.x - from[0]) * a[3], b.h, b.y - from[1]);
			gl.uniform4f(this.height, ...a);
			gl.uniform4f(this.ink, ...ink, bridge.lift ?? 0);
			gl.uniform2f(this.radius, from[3] * .5, to[3] * .5);
			this.active = true;
		} else if (this.active) {
			gl.uniform4f(this.axis, 0, 0, 0, 0);
			this.active = false;
		}
	}
};
// src/engine/hairMaterial.ts
const HAIR_UNIFORMS = `
uniform vec4 u_hairWindow;
uniform vec4 u_hairFinish;
uniform vec4 u_napeBasis;
uniform vec4 u_napeTone;
uniform float u_shellCover;
`;
const HAIR_FINISH = `
  if (u_shellCover != 0.0) {
    float side = (0.5-v_uv.x) * sign(u_shellCover);
    float h = smoothstep(0.11,0.32,v_uv.y)*(1.0-smoothstep(0.71,0.97,v_uv.y));
    c *= smoothstep(-0.04,0.15,side)*h;
  }
  // Work on the painted layer in UV space, before any clip and in premultiplied colour.
  if (u_hairFinish.y != 0.0) {
    float neighbour = texture(u_tex, v_uv + vec2(u_hairFinish.y,0.0)).a;
    float v = (v_uv.y-u_hairFinish.z)/(u_hairFinish.w-u_hairFinish.z);
    float band = smoothstep(0.,0.18,v)*(1.-smoothstep(0.82,1.,v));
    vec3 ink = vec3(0.392,0.382,0.370)*c.a;
    c.rgb = mix(c.rgb,min(c.rgb,ink),band*(1.-neighbour));
  }
  if (u_napeTone.w > 0.0) {
    vec2 d = v_pos - u_napeBasis.xy;
    vec2 p = vec2(dot(d,u_napeBasis.zw), dot(d,vec2(-u_napeBasis.w,u_napeBasis.z)));
    float centre = 1.0-smoothstep(0.84,1.06,abs(p.x));
    float below = smoothstep(-0.94,-0.24,p.y) * (1.-smoothstep(0.5,0.92,p.y));
    c.rgb = mix(c.rgb, min(c.rgb, u_napeTone.rgb * c.a), u_napeTone.a * centre * below);
  }
`;
const HAIR_COVERAGE = `
  if (u_hairFinish.x != 0.0) {
    vec2 t = smoothstep(vec2(0.0),vec2(1.0),v_uv * u_hairWindow.xz + u_hairWindow.yw);
    float f = abs(u_hairFinish.x)*t.x*t.y;
    float back = f/max(1.e-5, 1.0 - outColor.a*(1.0-f));
    outColor *= u_hairFinish.x < 0.0 ? back : (1.0-f);
  }
`;
var HairMaterial = class {
	window = null;
	finish = null;
	basis = null;
	tone = null;
	cover = null;
	controls = /* @__PURE__ */ new Float32Array(4);
	changed = false;
	tinted = false;
	bind(gl, program) {
		this.cover = gl.getUniformLocation(program, "u_shellCover");
		this.window = gl.getUniformLocation(program, "u_hairWindow");
		this.finish = gl.getUniformLocation(program, "u_hairFinish");
		this.basis = gl.getUniformLocation(program, "u_napeBasis");
		this.tone = gl.getUniformLocation(program, "u_napeTone");
		this.controls[0] = 0;
		this.changed = this.tinted = false;
	}
	surface(gl, yaw) {
		gl.uniform1f(this.cover, yaw);
	}
	frame(gl, x, y, c, s) {
		gl.uniform4f(this.basis, x, y, c, s);
	}
	under(gl) {
		if (!(this.controls[0] > 0)) return false;
		this.controls[0] *= -1;
		gl.uniform4fv(this.finish, this.controls);
		return true;
	}
	layer(gl, b, f, shadow) {
		if (f) {
			const q = f.fadeY, t = f.fadeX, k = f.ink;
			const sy = q ? 1 / (q[1] - q[0]) : 0, sx = t ? 1 / (t[1] - t[0]) : 0;
			if (q || t) gl.uniform4f(this.window, b.w * sx, t ? (b.x - t[0]) * sx : 1, b.h * sy, q ? (b.y - q[0]) * sy : 1);
			const weight = q || t ? 1 : 0;
			const u = this.controls;
			u[0] = weight;
			u[1] = k ? k[2] / b.w : 0;
			u[2] = k ? (k[0] - b.y) / b.h : 0;
			u[3] = k ? (k[1] - b.y) / b.h : 1;
			gl.uniform4fv(this.finish, u);
			this.changed = true;
		} else if (this.changed) {
			this.controls[0] = 0;
			gl.uniform4f(this.finish, 0, 0, 0, 1);
			this.changed = false;
		}
		if (shadow && !this.tinted) {
			gl.uniform4f(this.tone, shadow[0], shadow[1], shadow[2], shadow[3]);
			this.tinted = true;
		} else if (!shadow && this.tinted) {
			gl.uniform4f(this.tone, 0, 0, 0, 0);
			this.tinted = false;
		}
	}
};
// src/engine/characterProgram.ts
/** Compile the shared character shaders. Material snippets live next to their uniforms. */
const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_canvasSize;
uniform vec2 u_viewportSize;
uniform float u_zoom;
uniform vec2 u_pan;
uniform vec2 u_offsetPx;
uniform vec4 u_cast;
uniform highp int u_mode;

out vec2 v_uv;
out vec2 v_pos;

void main() {
  v_uv = a_uv;
  v_pos = a_pos;
  if (u_mode == 10) {
    gl_Position=vec4(2.*((a_pos+u_offsetPx)*u_cast.xy+u_cast.zw)-1.,0.,1.);
    return;
  }
  float modelAspect = u_canvasSize.x / u_canvasSize.y;
  float viewAspect = u_viewportSize.x / u_viewportSize.y;

  float scaleX = 1.0;
  float scaleY = 1.0;
  if (viewAspect > modelAspect) {
    scaleX = modelAspect / viewAspect;
  } else {
    scaleY = viewAspect / modelAspect;
  }

  vec2 norm = ((a_pos + u_offsetPx) / u_canvasSize) * 2.0 - 1.0;
  norm.y = -norm.y;

  vec2 fitted = vec2(norm.x * scaleX, norm.y * scaleY) * u_zoom + u_pan;
  gl_Position = vec4(fitted, 0.0, 1.0);
}
`;
const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_pos;

uniform sampler2D u_tex;
${ART_SAMPLE}
${LIP_PAINT}
uniform float u_opacity;
uniform vec4 u_lashFold; // inner tip UV scale + offset, lower fringe start, strength
uniform float u_lidShade;
${HAIR_UNIFORMS}
${CORD_UNIFORMS}
uniform float u_alphaCutoff;
uniform float u_ledGlow;
uniform float u_cheekBlush;
uniform float u_sparkleBoost;
uniform vec2 u_headAngles;
uniform vec3 u_faceAxis;
uniform vec2 u_faceOrigin;
uniform vec3 u_nose;     // projected nose tip (rig px), interocular span (rig px)
uniform vec2 u_noseAxis; // cos/sin of the eye line after head roll
uniform vec2 u_faceEdge[24]; // front face outline (left, right) per row, span units
uniform vec3 u_faceRows;     // top, bottom row, 1 when the outline is known
uniform vec2 u_vClip; // x: texture-v cut (texels with smaller v are not drawn; < -0.5 disables), y: soft half-width in v
uniform highp int u_mode; // what to draw; see DrawMode
uniform vec3 u_shadowCol; // cast-shadow colour for mode 3
uniform vec2 u_castRamp; // fade a tilted brim from its lifted edge in the caster's rest UV
uniform sampler2D u_clipMask; // screen-sized coverage of the clipping part
uniform int u_useClip;
${CAST_FILTER}

out vec4 outColor;

void main() {
  if (u_mode == 1) {
    outColor = vec4(0.32, 0.78, 1.0, 0.44);
    return;
  }
  if (u_mode == 10) {
    float a=texture(u_tex,v_uv).a*u_opacity;
    if(u_castRamp.y>u_castRamp.x) a*=smoothstep(u_castRamp.x,u_castRamp.y,v_uv.x);
    outColor=vec4(a);
    return;
  }
  if (u_mode == 11 || u_mode == 12) {
    float a=texture(u_tex,v_uv).a;
    if(a<=.002)discard;
    float sa=u_opacity*castMask(v_pos*u_cast.xy+u_cast.zw);
    if (u_mode == 12)sa*=a;
    outColor=vec4(u_shadowCol*sa,sa);
    return;
  }
  if (u_mode == 8 || u_mode == 9) {
    outColor=lipSurface(v_uv,u_mode==9)*u_opacity;
    if(u_useClip == 1)outColor*=texelFetch(u_clipMask,ivec2(gl_FragCoord.xy),0).a;
    else if (u_useClip == 2) outColor *= 1.0 - texelFetch(u_clipMask,ivec2(gl_FragCoord.xy),0).a;
    return;
  }
  if (u_mode == 5) {
    // Stand-in tongue for a rig with no tongue-out layer: a capsule in the inner tongue's own
    // colour, straight-sided above and round at the tip, fading in below the lip.
    vec2 q = vec2((v_uv.x - 0.5) * 2.0, v_uv.y);
    float halfWidth = mix(0.72, 0.60, smoothstep(0.18, 0.64, q.y));
    float d = length(vec2(q.x / halfWidth, max(q.y - 0.54, 0.0) / 0.40));
    float soft = max(fwidth(d), 0.03);
    float cover = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, d)) * smoothstep(0.18, 0.42, q.y) * u_opacity;
    if (cover <= 0.002) discard;

    // The colour: the tongue art averaged down its middle (level 0, safe after the discard).
    vec4 sum = vec4(0.0);
    for (int k = 0; k < 4; k++) {
      vec4 t = textureLod(u_tex, vec2(0.5, 0.40 + 0.107 * float(k)), 0.0);
      if (t.a > 0.2) sum += vec4(clamp(t.rgb / t.a, 0.0, 1.0) * t.a, t.a);
    }
    vec3 flesh = sum.a > 0.01 ? sum.rgb / sum.a : vec3(0.95, 0.58, 0.58);

    // Darker under the lip and along the middle line, and toward the edge.
    float underLip = 0.20 * (1.0 - smoothstep(0.20, 0.50, q.y));
    float midLine = 0.10 * (1.0 - smoothstep(0.0, 0.14, abs(q.x))) * smoothstep(0.26, 0.42, q.y) * (1.0 - smoothstep(0.64, 0.80, q.y));
    float edge = 0.72 * smoothstep(0.76, 0.96, d) * smoothstep(0.28, 0.44, q.y);
    vec3 col = mix(flesh * (1.0 - underLip - midLine), flesh * vec3(0.54, 0.36, 0.40), edge);
    outColor = vec4(col * cover, cover);
    return;
  }

  vec4 c = (u_mode==2 || u_mode==3) ? texture(u_tex,v_uv) : sampleArt(v_uv);
${HAIR_FINISH}
${CORD_FINISH}
  c.rgb *= vec3(1.0) - vec3(0.94, 1.0, 0.90) * u_lidShade;
  if (u_lashFold.w > 0.0) {
    float inner = smoothstep(0.0, 1.0, u_lashFold.x * v_uv.x + u_lashFold.y);
    float low = smoothstep(u_lashFold.z, u_lashFold.z + 0.15, v_uv.y);
    c *= 1.0 - u_lashFold.w * max(inner, low);
  }
  if (u_vClip.x > -0.5) {
    // Sliding mouth_tongue_out: hide what is still inside the mouth (premultiplied, so scale all).
    c *= smoothstep(u_vClip.x - u_vClip.y, u_vClip.x + u_vClip.y, v_uv.y);
  }
  if (u_mode == 2) {
    if (c.a < u_alphaCutoff) discard;
    outColor = vec4(1.0);
    return;
  }
  if (u_mode == 4) {
    // Clip mask for the screen-sized clip texture: the same alpha threshold as the stencil
    // mask, spread over one screen pixel so the clipped part ends on an anti-aliased edge.
    float m = clamp((c.a - u_alphaCutoff) / max(fwidth(c.a), 1e-4) + 0.5, 0.0, 1.0);
    outColor = vec4(m);
    return;
  }

  if (c.a <= 0.002) discard;

  if (u_mode == 6) {
    outColor = vec4(c.a * u_opacity);
    return;
  }
  if (u_mode == 3 || u_mode == 7) {
    float sa = c.a * u_opacity;
    if(u_mode == 7) sa *= u_castStep.x > 0.0 ? castMask(gl_FragCoord.xy*u_cast.xy) : texelFetch(u_clipMask,ivec2(gl_FragCoord.xy),0).a;
    outColor = vec4(u_shadowCol * sa, sa);
    return;
  }

  if (u_ledGlow > 0.001 || u_sparkleBoost > 0.001 || u_cheekBlush > 0.001) {
    vec3 rgb = clamp(c.rgb / c.a, 0.0, 1.0);

    // Cybernetic cat-ear cyan/neon-lime LED emissive glow
    if (u_ledGlow > 0.001) {
      float cyanMask = smoothstep(0.34, 0.85, rgb.b) * smoothstep(0.24, 0.75, rgb.g);
      float limeMask = smoothstep(0.42, 0.85, rgb.g) * (1.0 - smoothstep(0.35, 0.75, rgb.r * 0.5));
      rgb += vec3(0.08, 0.30, 0.45) * cyanMask * u_ledGlow * 0.7;
      rgb += vec3(0.20, 0.46, 0.09) * limeMask * u_ledGlow * 0.7;
      rgb = min(rgb, vec3(1.0));
    }

    // Glossy Eye Jelly, Iris Glow & starry specular boost
    if (u_sparkleBoost > 0.001) {
      rgb = min(vec3(1.0), rgb * (1.0 + u_sparkleBoost * 0.32));
    }

    // Dynamic rosy cheek blush on earless face_base
    if (u_cheekBlush > 0.001) {
      vec2 leftCheek = vec2(0.23, 0.69);
      vec2 rightCheek = vec2(0.77, 0.69);
      float dL = length((v_uv - leftCheek) * vec2(1.0, 1.55));
      float dR = length((v_uv - rightCheek) * vec2(1.0, 1.55));
      float blush = (smoothstep(0.24, 0.02, dL) + smoothstep(0.24, 0.02, dR)) * u_cheekBlush * 0.38;
      rgb = mix(rgb, vec3(1.0, 0.44, 0.54), clamp(blush, 0.0, 0.48));
    }

    c.rgb = rgb * c.a;
  }

  if (u_headAngles.x != 0.0 || u_headAngles.y != 0.0) {
    // Face-local coordinates follow the painted eye line rather than screen space.
    vec2 r = v_uv * u_faceAxis.xy + u_faceOrigin;
    float ct = cos(u_faceAxis.z), st = sin(u_faceAxis.z);
    vec2 f = vec2(ct*r.x+st*r.y, -st*r.x+ct*r.y);
    float up = max(0.0,u_headAngles.y);
    float down = max(0.0,-u_headAngles.y);
    float side = smoothstep(0.33,1.04,abs(f.x));
    float shade = down*(0.038*smoothstep(0.10,0.74,f.y)+0.045*side);
    c.rgb *= vec3(1.0)-vec3(0.62,1.0,0.88)*shade;
    if (u_faceRows.z > 0.0 && u_headAngles.x != 0.0) {
      // Near side of a turned head: a pale side plane.
      float h = clamp((f.y-u_faceRows.x)/(u_faceRows.y-u_faceRows.x), 0.0, 1.0);
      float t = h*23.0;
      int i0 = int(floor(t));
      int i1 = min(i0+1, 23);
      vec2 e = mix(u_faceEdge[i0], u_faceEdge[i1], t-float(i0));
      float s = (f.x-e.x)/max(1e-3, e.y-e.x);
      float sn = u_headAngles.x > 0.0 ? s : 1.0-s;
      float k = smoothstep(0.05, 0.85, abs(u_headAngles.x));
      float plane = (1.0-smoothstep(0.10, 0.36, sn))*smoothstep(0.08, 0.30, h)*k;
      // The painted blush already warms the lower cheek; keep the plane itself pale.
      plane *= 1.0-0.6*smoothstep(0.55, 0.75, h);
      c.rgb *= vec3(1.0) - vec3(0.0, 0.028, 0.03)*plane;
    } else if (u_faceRows.z <= 0.0) {
      c.rgb *= vec3(1.0)-vec3(0.62,1.0,0.88)*smoothstep(0.18,0.92,-f.x*u_headAngles.x)*0.105;
    }
    if (u_nose.z > 0.0 && abs(u_headAngles.x) > 0.02) {
      // Nose in profile: a fold that points toward the turn, with the bridge
      // fading upward and the side plane shaded behind it.
      vec2 d = v_pos - u_nose.xy;
      vec2 q = vec2(u_noseAxis.x*d.x + u_noseAxis.y*d.y,
                   -u_noseAxis.y*d.x + u_noseAxis.x*d.y) / u_nose.z;
      float yaw = u_headAngles.x;
      float k = smoothstep(0.08, 0.75, abs(yaw));
      q.x *= sign(yaw);
      vec2 B = vec2(-0.05*k, -0.16);
      vec2 C = vec2(-0.035*k, 0.062);
      // Drawn like the painting around it: about one art pixel wide with a soft edge of its
      // own (an art pixel is ~0.01 span), not a crisp one-screen-pixel vector line.
      float aa = max(fwidth(q.x), fwidth(q.y));
      float soft = max(0.007, aa);
      float tU = clamp(dot(q,B)/dot(B,B), 0.0, 1.0);
      float tL = clamp(dot(q,C)/dot(C,C), 0.0, 1.0);
      float lineU = (1.0-smoothstep(0.002, 0.004+1.6*soft, length(q-B*tU)))
        * (1.0-tU)*(1.0-tU) * 0.22;
      float wL = 0.0045*(1.2-0.6*tL);
      float lineL = (1.0-smoothstep(wL-0.002, wL+soft, length(q-C*tL))) * (1.0-0.5*tL);
      float line = max(lineU, lineL) * k;
      float edge = q.y < 0.0 ? B.x*(q.y/B.y) : C.x*(q.y/C.y);
      float behind = edge - q.x;
      float plane = smoothstep(0.0, 0.015, behind) * (1.0-smoothstep(0.02, 0.10, behind))
        * smoothstep(-0.18, -0.06, q.y) * (1.0-smoothstep(0.04, 0.09, q.y)) * k;
      c.rgb *= vec3(1.0) - vec3(0.30, 0.70, 0.62)*plane*0.14;
      // The warm brown of the painted mouth line, not a saturated red.
      c.rgb = mix(c.rgb, c.rgb*vec3(0.80, 0.62, 0.58), line*0.75);
    }
  }
  outColor = vec4(c.rgb * u_opacity, c.a * u_opacity);
  if (u_useClip == 1) outColor *= texelFetch(u_clipMask, ivec2(gl_FragCoord.xy), 0).a;
  else if (u_useClip == 2) outColor *= 1.0 - texelFetch(u_clipMask, ivec2(gl_FragCoord.xy), 0).a;
${HAIR_COVERAGE}
}
`;
function compileShader(gl, type, src) {
	const sh = gl.createShader(type);
	if (!sh) throw new Error("Failed to create shader");
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(sh);
		gl.deleteShader(sh);
		throw new Error(`Shader compile error: ${log}`);
	}
	return sh;
}
function createProgram(gl) {
	const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
	const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
	const prog = gl.createProgram();
	if (!prog) throw new Error("Failed to create program");
	gl.attachShader(prog, vs);
	gl.attachShader(prog, fs);
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
	gl.deleteShader(vs);
	gl.deleteShader(fs);
	return prog;
}
// src/engine/hairRoots.ts
const CROWN_DEPTH_X = .38;
const CROWN_DEPTH_Y = .68;
const CROWN_PERSPECTIVE = .048;
/** Measure in rest-pose canvas coordinates, shared by segmented and single-layer hair. */
function hairRootBand(bangs, back, eyeY) {
	if (!bangs || !back) return null;
	const top = Math.max(bangs.y, back.y);
	const bottom = Math.min(bangs.y + bangs.h, back.y + back.h, eyeY);
	if (Math.min(bangs.x + bangs.w, back.x + back.w) - Math.max(bangs.x, back.x) <= 0 || bottom <= top || !Number.isFinite(bottom - top)) return null;
	const height = bottom - top;
	return {
		fixedUntil: bottom + height * .08,
		freeFrom: bottom + height * .68
	};
}
/** strandV spans the parent strand, never the individual mesh segment. */
function hairRootWeight(band, y, strandV) {
	if (!band || y >= band.freeFrom || strandV >= 1) return 0;
	const release = (y - band.fixedUntil) / (band.freeFrom - band.fixedUntil);
	const t = Math.max(release, (strandV - .8) / .2);
	if (t <= 0) return 1;
	return 1 - t * t * (3 - 2 * t);
}
// src/engine/gripBinding.ts
function clamp01(v) {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** Places the shoulder axis and grip point on grid vertices so interpolation neither weakens the grip offset nor drags the shoulder axis. */
function gripAxisBreaks(breaks, count, start, length, pivot, grip) {
	const points = new Set(breaks ?? Array.from({ length: count + 1 }, (_, i) => i / count));
	points.add(clamp01((pivot - start) / length));
	points.add(clamp01((grip - start) / length));
	return [...points].sort((a, b) => a - b);
}
/** Cell index and in-cell fraction for a normalized coordinate. */
function locate(t, n, breaks, out, slot) {
	if (!breaks) {
		const s = t * n;
		const i = Math.min(n - 1, Math.max(0, Math.floor(s)));
		out[slot] = i;
		out[slot + 1] = s - i;
		return;
	}
	let i = 0;
	while (i < n - 1 && breaks[i + 1] < t) i++;
	const span = breaks[i + 1] - breaks[i];
	out[slot] = i;
	out[slot + 1] = span > 1e-9 ? clamp01((t - breaks[i]) / span) : 0;
}
const cell = /* @__PURE__ */ new Float64Array(4);
/**
* Writes the deformed position of rest-pose canvas point (px, py) into out[0], out[1]
* using the same two triangles as the WebGL index buffer (top right to bottom left).
*/
function sampleGridInto(mesh, px, py, out) {
	const u = clamp01((px - mesh.x) / Math.max(1e-6, mesh.w));
	const v = clamp01((py - mesh.y) / Math.max(1e-6, mesh.h));
	locate(u, mesh.cols, mesh.uBreaks, cell, 0);
	locate(v, mesh.rows, mesh.vBreaks, cell, 2);
	const c = cell[0];
	const fu = cell[1];
	const r = cell[2];
	const fv = cell[3];
	const stride = mesh.cols + 1;
	const p = mesh.positions;
	const i00 = (r * stride + c) * 2;
	const i10 = i00 + 2;
	const i01 = i00 + stride * 2;
	const i11 = i01 + 2;
	const w11 = Math.max(0, fu + fv - 1);
	const w00 = Math.max(0, 1 - fu - fv);
	const w10 = fu - w11;
	const w01 = fv - w11;
	out[0] = p[i00] * w00 + p[i10] * w10 + p[i01] * w01 + p[i11] * w11;
	out[1] = p[i00 + 1] * w00 + p[i10 + 1] * w10 + p[i01 + 1] * w01 + p[i11 + 1] * w11;
}
/**
* Smooth 0..1 weight of a rest-pose point along the root -> grip axis: 0 at (and behind) the root
* pivot, 1 at (and beyond) the grip point, so the shoulder stays put while the hand follows.
*/
function gripWeight(px, py, rootX, rootY, gripX, gripY) {
	const ax = gripX - rootX;
	const ay = gripY - rootY;
	const len2 = ax * ax + ay * ay;
	if (len2 < 1e-6) return 1;
	const t = clamp01(((px - rootX) * ax + (py - rootY) * ay) / len2);
	return t * t * (3 - 2 * t);
}
/** Adds (dx, dy) to every deformed vertex, weighted by its rest-pose position along root -> grip. */
function applyGripOffsetInPlace(deformed, base, rootX, rootY, gripX, gripY, dx, dy) {
	if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return;
	for (let i = 0; i < base.length; i += 2) {
		const w = gripWeight(base[i], base[i + 1], rootX, rootY, gripX, gripY);
		if (w <= 0) continue;
		deformed[i] += dx * w;
		deformed[i + 1] += dy * w;
	}
}
// src/engine/headwear.ts
function strap(t) {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	const m = .185, k = 1 / .815;
	if (t < m) return .5 * k * t * t / m;
	if (t > .815) return 1 - .5 * k * (1 - t) * (1 - t) / m;
	return k * (t - .5 * m);
}
function ease$2(a, b, x) {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
const N = 36;
/** Inextensible strip along the long diagonal from the knot to the two ends.
* Each element has a local frame. The loop shares the root, then the long
* lengths bend in response to two independent samples of the pendulum. */
var Ribbon = class {
	px = /* @__PURE__ */ new Float64Array(37);
	py = /* @__PURE__ */ new Float64Array(37);
	angle = /* @__PURE__ */ new Float64Array(37);
	dx = 0;
	dy = 0;
	step = 1;
	scale = 1;
	fork = 0;
	charm = 0;
	prepare(spec, x, y, scale, root, roll, bias, mid, tail, charm) {
		const [a, b] = spec.ends;
		const vx = (a[0] + b[0]) / 2 - spec.tie[0], vy = (a[1] + b[1]) / 2 - spec.tie[1];
		const len = Math.hypot(vx, vy);
		this.dx = vx / len;
		this.dy = vy / len;
		this.step = len / N;
		this.scale = scale;
		this.px[0] = x;
		this.py[0] = y;
		this.angle[0] = root;
		const tilt = Math.sqrt(roll * roll + .0025) - .05;
		const lift = -.34 * roll + .33 * tilt + bias;
		this.fork = .032 * Math.tanh(.6 * (tail - .55 * mid) + .29 * charm);
		this.charm = .17 * Math.tanh(-.65 * charm - 1.22 * roll + .24 * tail);
		for (let i = 1; i <= N; i++) {
			const t = i / N;
			const bend = ease$2(.03, .65, t);
			const phi0 = root + lift * bend;
			const swing = -.11 * mid * bend - .145 * tail * ease$2(.39, .95, t);
			const excess = Math.max(0, phi0 - .32);
			this.angle[i] = phi0 + ease$2(.03, .68, t) * (.135 * Math.tanh(excess / .135) - excess) + swing * (1 - .26 * ease$2(.3, .68, phi0));
			const phi = (this.angle[i] + this.angle[i - 1]) * .5;
			const c = Math.cos(phi) * this.step * scale, s = Math.sin(phi) * this.step * scale;
			this.px[i] = this.px[i - 1] + c * this.dx - s * this.dy;
			this.py[i] = this.py[i - 1] + s * this.dx + c * this.dy;
		}
	}
	map(spec, x, y, out) {
		const [a, b] = spec.ends;
		const midX = (a[0] + b[0]) / 2;
		const sep = b[0] - a[0];
		const tail = ease$2(midX + .018 * sep, midX + .217 * sep, x + .6 * Math.min(y - a[1], 0));
		const length = this.step * N;
		const steered = ease$2(a[1] - .32 * length, a[1], y) * this.fork * (2 * tail - 1);
		const knotX = midX + .28 * length, knotY = a[1] - .32 * length;
		let c = Math.cos(steered), s = Math.sin(steered);
		let u = knotX + c * (x - knotX) - s * (y - knotY), v = knotY + s * (x - knotX) + c * (y - knotY);
		for (let i = 0; i < 2; i++) {
			const w = i ? tail : 1 - tail;
			if (w === 0) continue;
			const tx = spec.ends[i][0], ty = spec.ends[i][1];
			const theta = this.charm * (1 - .16 * i) * ease$2(-.042 * length, .036 * length, y - ty);
			if (theta === 0) continue;
			c = Math.cos(theta);
			s = Math.sin(theta);
			u += w * ((c - 1) * (x - tx) - s * (y - ty));
			v += w * (s * (x - tx) + (c - 1) * (y - ty));
		}
		u -= spec.tie[0];
		v -= spec.tie[1];
		const at = Math.max(0, Math.min(N, (this.dx * u + this.dy * v) / this.step));
		const i = Math.min(35, Math.floor(at)), f = at - i;
		const phi = this.angle[i] + f * (this.angle[i + 1] - this.angle[i]);
		const p = u - this.dx * at * this.step, q = v - this.dy * at * this.step;
		c = Math.cos(phi) * this.scale;
		s = Math.sin(phi) * this.scale;
		out[0] = this.px[i] + f * (this.px[i + 1] - this.px[i]) + c * p - s * q;
		out[1] = this.py[i] + f * (this.py[i + 1] - this.py[i]) + s * p + c * q;
	}
};
/** One rotating crown seat carries a cylindrical hat, its clip and its band.
* The hinge below the clip and the ribbon have independent angular motion.
* No hair, breath or ear control is applied a second time to these layers. */
var Headwear = class {
	shape = null;
	join;
	ribbon = new Ribbon();
	out = /* @__PURE__ */ new Float64Array(2);
	x = 0;
	y = 0;
	c = 1;
	s = 0;
	cr = 1;
	sr = 0;
	height = 1;
	opening = 1;
	rise = 1;
	width = 1;
	bend = 0;
	around = 0;
	seatX = 0;
	seatY = 0;
	clipC = 1;
	clipS = 0;
	pendant = 0;
	bandX = 0;
	bandY = 0;
	jewelX = 0;
	jewelY = 0;
	jewelC = 1;
	jewelS = 0;
	aspect = 1;
	clear() {
		this.shape = null;
	}
	layer(id) {
		const cap = this.shape;
		if (!cap) return;
		if (id === cap.part) return "hat-solid";
		if (id === this.join.part) return "hat-clip";
		if (id === cap.ribbon.part || id === cap.ribbon.returnPart) return "hat-ribbon";
		if (id === cap.band.part) return "hat-band";
	}
	prepare(worn, frame) {
		const { cx, cy, pinX, pinY, bandX, bandY, eye, roll, yaw, pitch, turn, nod, mid, tail, charm } = frame;
		const h = worn.shape;
		if (!h || !worn.join) {
			this.clear();
			return;
		}
		this.shape = h;
		this.join = worn.join;
		this.x = cx;
		this.y = cy;
		const dx = h.top[0] - h.brim[0], dy = h.top[1] - h.brim[1];
		this.height = Math.hypot(dx, dy);
		this.c = -dy / this.height;
		this.s = dx / this.height;
		const phi = Math.atan2(dx, -dy) - eye;
		const a = .57 * turn, b = .52 * nod;
		const vz = h.opening, r = Math.sqrt(1 - vz * vz);
		const vx = Math.sin(phi) * r, vy = -Math.cos(phi) * r;
		const ax = vx * Math.cos(a) + vz * Math.sin(a);
		const az = vz * Math.cos(a) - vx * Math.sin(a);
		const ay = vy * Math.cos(b) - az * Math.sin(b);
		const nz = az * Math.cos(b) + vy * Math.sin(b);
		const lean = .14 * Math.tanh((Math.atan2(ax, -ay) - phi) / .18);
		const angle = roll + phi + eye + lean;
		this.cr = Math.cos(angle);
		this.sr = Math.sin(angle);
		const depthScale = 1 - .024 * yaw + .009 * pitch;
		this.width = depthScale * (1 - .067 * yaw * yaw);
		this.rise = depthScale * (1 + .46 * (Math.hypot(ax, ay) / r - 1));
		this.opening = depthScale * (1 + .17 * Math.tanh((nz - vz) / .25));
		this.bend = .024 * pitch;
		this.around = .04 * yaw;
		this.hat(h, ...this.join.at);
		const clipAngle = roll + .105 * yaw + .02 * pitch, clipScale = 1 + .036 * yaw - .009 * pitch;
		this.clipC = Math.cos(clipAngle) * clipScale;
		this.clipS = Math.sin(clipAngle) * clipScale;
		const u = h.pin[0] - this.join.at[0], v = h.pin[1] - this.join.at[1];
		const rx = pinX - (this.out[0] + this.clipC * u - this.clipS * v);
		const ry = pinY - (this.out[1] + this.clipS * u + this.clipC * v);
		this.x += rx * .43;
		this.y += ry * .54;
		this.seatX = this.out[0] + rx * .945;
		this.seatY = this.out[1] + ry * .885;
		this.pendant = .21 * Math.tanh(-1.8 * roll - .47 * charm - .22 * yaw);
		this.pin(h, ...h.ribbon.tie);
		this.ribbon.prepare(h.ribbon, this.out[0], this.out[1], clipScale, clipAngle, roll, .218 * ease$2(0, 1.055, yaw) - .027 * pitch + .017 * pitch * pitch, mid, tail, charm);
		this.hat(h, ...h.band.end);
		this.bandX = (bandX - this.out[0]) * .9;
		this.bandY = (bandY - this.out[1]) * .9;
		this.hat(h, ...h.buckle.at);
		this.jewelX = this.out[0];
		this.jewelY = this.out[1];
		const rot = roll + lean;
		this.jewelC = Math.cos(rot) * depthScale;
		this.jewelS = Math.sin(rot) * depthScale;
		this.aspect = 1 - .042 * yaw * yaw;
	}
	hat(h, x, y) {
		const u = x - h.brim[0], v = y - h.brim[1];
		const a = u * this.c + v * this.s, b = v * this.c - u * this.s;
		const w = ease$2(-this.height, 0, b);
		const wall = ease$2(-.74 * this.height, -.11 * this.height, b);
		const offset = b + this.height * (1 - wall);
		const arc = h.radius * (1 - (a / h.radius) ** 2);
		const tx = a * this.width + this.around * arc * w;
		const ty = b * this.rise + (this.opening - this.rise) * offset + this.bend * arc * wall;
		this.out[0] = this.x + tx * this.cr - ty * this.sr;
		this.out[1] = this.y + tx * this.sr + ty * this.cr;
	}
	pin(h, x, y) {
		const [px, py] = h.pendant;
		const unit = h.radius;
		let dx = x - this.join.at[0], dy = y - this.join.at[1];
		if (y > py - .04 * unit) {
			const drop = Math.max(0, y - py);
			const across = x - px + .18 * drop;
			const left = ease$2(.106 * unit, .174 * unit + .48 * drop, -across);
			const right = ease$2(.009 * unit, .068 * unit, x - px - .429 * drop);
			const free = 1 - left - right;
			const angle = this.pendant * ease$2(-.04, .095, (y - py) / unit) * free;
			const c = Math.cos(angle) - 1, s = Math.sin(angle);
			dx += c * (x - px) - s * (y - py);
			dy += s * (x - px) + c * (y - py);
		}
		this.out[0] = this.seatX + this.clipC * dx - this.clipS * dy;
		this.out[1] = this.seatY + this.clipS * dx + this.clipC * dy;
		const w = 1 - strap(((y - this.join.at[1] - .49 * (x - this.join.at[0])) / this.join.reach + .025) / 1.032);
		if (w > 0) {
			const ax = this.out[0], ay = this.out[1];
			this.hat(h, x, y);
			this.out[0] = ax + (this.out[0] - ax) * w;
			this.out[1] = ay + (this.out[1] - ay) * w;
		}
	}
	map(layer, x, y) {
		const h = this.shape;
		if (layer === "hat-ribbon") this.ribbon.map(h.ribbon, x, y, this.out);
		else if (layer === "hat-clip") this.pin(h, x, y);
		else {
			this.hat(h, x, y);
			const dx = x - h.buckle.at[0], dy = y - h.buckle.at[1];
			const radius = h.buckle.radius;
			const r2 = (dx * dx + dy * dy) / (radius * radius);
			if (r2 < 7.5) {
				const t = r2 / 7.5;
				const blend = (1 - t) * (1 - t) * (1 - t) * (1 + 3 * t);
				this.out[0] += (this.jewelX + dx * this.aspect * this.jewelC - dy * this.jewelS - this.out[0]) * blend;
				this.out[1] += (this.jewelY + dx * this.aspect * this.jewelS + dy * this.jewelC - this.out[1]) * blend;
			}
			if (layer === "hat-solid" && x < this.join.at[0] + this.join.reach) {
				const u = x - this.join.at[0], v = y - this.join.at[1];
				const w = (1 - ease$2(.16, .62, (u + .28 * v) / this.join.reach)) * (1 - ease$2(.57, 1, v / this.join.reach));
				if (w > 0) {
					const a = this.out[0], b = this.out[1];
					this.pin(h, x, y);
					this.out[0] = a + (this.out[0] - a) * w;
					this.out[1] = b + (this.out[1] - b) * w;
				}
			}
			if (layer === "hat-band") {
				const t = ease$2(h.band.seat[1], h.band.end[1], y);
				this.out[0] += this.bandX * t;
				this.out[1] += this.bandY * t;
			}
		}
		return this.out;
	}
};
// src/engine/lidProjection.ts
function smooth(a, b, x) {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
var LidProjection = class {
	active = false;
	shade = 0;
	taper = 0;
	visibility = 1;
	lowerLift = 1;
	fold = 0;
	bow = 1;
	thick = 0;
	slope = 0;
	prepare(active, open, smile, away, angle) {
		this.active = active;
		this.shade = active ? .35 * (1 - smooth(.1, .5, open)) : 0;
		this.taper = active ? 1 - smooth(.05, .48, open) : 0;
		this.visibility = active ? smooth(.1, .195, open) : 1;
		this.lowerLift = active ? smooth(0, .35, open) : 1;
		this.fold = active ? 1 - smooth(0, .25, open) : 0;
		if (!active) return;
		this.bow = 1 - 1.85 * smile;
		this.thick = .128 * (1 - .35 * away);
		this.slope = Math.tan(angle);
	}
	/** Continue the parabola with a matching tangent past the corners to avoid hooks. */
	arc(t) {
		const x = Math.abs(t);
		const u = x <= .82 ? x : .82 + .43 * (1 - Math.exp((.82 - x) / .43));
		return this.bow * (1 - u * u);
	}
	/** Flatten the fan into a tapered stroke while keeping a positive vertical derivative.
	* A saturated curve alone made the empty margins sample distant mip levels. */
	upperY(eye, x, y, across, line, lifted) {
		const dy = (y - (eye.y + (x - (eye.x + eye.w * .5)) * this.slope)) / (.19 * eye.h);
		const taper = 1 - .82 * smooth(.53, 1.44, across);
		const ink = (this.thick - .024) * taper * dy / Math.sqrt(1 + dy * dy);
		return lifted + (line + eye.h * (ink + .024 * dy - .04) - lifted) * this.fold;
	}
};
// src/engine/bodice.ts
function ease$1(a, b, x) {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
/** Linear between tangent parabolic joins, with zero slope at each end. */
function ramp$1(t, edge) {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	if (t < edge) return t * t / (2 * edge * (1 - edge));
	if (t > 1 - edge) return 1 - (1 - t) * (1 - t) / (2 * edge * (1 - edge));
	return (t - edge * .5) / (1 - edge);
}
/** A metal ornament follows a projected point on the body, without inheriting
* the local shear of the fabric. Both lapels use these same two frames. */
var Frame = class {
	x0 = 0;
	y0 = 0;
	x = 0;
	y = 0;
	xx = 1;
	xy = 0;
	yx = 0;
	yy = 1;
	set(at, x, y, sx, sy, angle) {
		this.x0 = at[0];
		this.y0 = at[1];
		this.x = x;
		this.y = y;
		const c = Math.cos(angle), s = Math.sin(angle);
		this.xx = sx * c;
		this.xy = -sy * s;
		this.yx = sx * s;
		this.yy = sy * c;
	}
	projectX(x, y) {
		return this.x + this.xx * (x - this.x0) + this.xy * (y - this.y0);
	}
	projectY(x, y) {
		return this.y + this.yx * (x - this.x0) + this.yy * (y - this.y0);
	}
};
/** Protect a painted detail inside a softly blended ellipse. */
var RigidPatch = class extends Frame {
	invW = 1;
	invH = 1;
	falloff = 2;
	place(at, x, y, w, h, sx, angle, falloff) {
		this.set(at, x, y, sx, 1, angle);
		this.invW = 1 / w;
		this.invH = 1 / h;
		this.falloff = falloff;
	}
	apply(x, y, out, weight = 1) {
		const dx = x - this.x0, dy = y - this.y0;
		const u = dx * this.invW, v = dy * this.invH;
		const r2 = u * u + v * v;
		if (r2 >= this.falloff * this.falloff) return;
		const w = weight * (1 - ease$1(.8, this.falloff, Math.sqrt(r2)));
		out[0] += w * (this.projectX(x, y) - out[0]);
		out[1] += w * (this.projectY(x, y) - out[1]);
	}
};
var Bodice = class {
	choker = new Frame();
	buckle = new Frame();
	wrist = new RigidPatch();
	plush = new RigidPatch();
	neckX = 0;
	neckY = 0;
	span = 1;
	slide = 0;
	rise = 0;
	twist = 0;
	prepare(spec, span, yaw, nod, roll, pitchY) {
		this.span = span;
		this.neckX = spec.neck[0];
		this.neckY = spec.neck[1];
		this.slide = .212 * yaw * span;
		this.rise = (.079 * Math.abs(yaw) + .126 * Math.max(0, nod) + .034 * Math.abs(roll)) * span - .58 * pitchY;
		this.twist = .34 * roll;
	}
	/** Map the two lapels through the same pair of frames. A linear section
	* between rounded joins keeps each edge straight on a torso turn. */
	fit(x, y, out) {
		const a = this.choker, b = this.buckle;
		const top = (a.y0 - y) / this.span, bottom = (y - b.y0) / this.span;
		if (top >= .44 || bottom >= .96) return;
		const z = (y - a.y0) / (b.y0 - a.y0);
		const u = ease$1(-.06, .95, z);
		const width = .415 + .3 * u;
		const dist = Math.abs(x - (a.x0 + (b.x0 - a.x0) * u)) / this.span;
		const w = (1 - ease$1(width, width + .67, dist)) * (1 - ease$1(.115, .44, top)) * (1 - ease$1(.236, .96, bottom));
		if (w <= 0) return;
		const t = ramp$1((z - .143) / .65, .2);
		const px = a.projectX(x, y), py = a.projectY(x, y);
		out[0] += w * (px + t * (b.projectX(x, y) - px) - out[0]);
		out[1] += w * (py + t * (b.projectY(x, y) - py) - out[1]);
	}
	/** Only the neck follows the jaw. The two raised collar points stay on the shoulders. */
	neck(x, y, out) {
		const u = x - this.neckX, v = this.neckY - y;
		const w = ramp$1((v / this.span + .06) / .68, .16) * (1 - ease$1(.31, 1.12, Math.abs(u) / this.span));
		out[0] += w * (this.slide + this.twist * v - u * .43 * Math.abs(this.slide) / this.span);
		out[1] += w * (-this.rise + this.twist * u);
	}
	/** Apply the same frames on either side of a seam. The plush is painted on
	* the sleeve, so leave the shoulder corner free where it meets the lapel. */
	attach(x, y, out, body, toy) {
		const span = this.span;
		this.fit(x, y, out);
		if (body && y < this.neckY + .06 * span) this.neck(x, y, out);
		if (toy) {
			const v = (y - this.plush.y0) / span;
			const tuck = 1 - ease$1(.21, .657, (x - this.plush.x0) / span) * ease$1(-1.205, -.67, v) * (1 - ease$1(-.22, .75, v));
			this.plush.apply(x, y, out, tuck);
		} else if (x > this.wrist.x0 - span * .96) {
			const contact = ease$1(-.96, -.27, (x - this.wrist.x0) / span) * ease$1(-.86, -.28, (y - this.wrist.y0) / span);
			this.wrist.apply(x, y, out, contact);
		}
	}
};
/** Round the falloff at the clavicles so the torso turn has no vertical crease. */
function upperChest(lat) {
	const q = Math.min(1, lat * lat);
	return (1 - q) * (1 - q) * (1 + 1.45 * q);
}
// src/engine/skirtDrape.ts
function ease(a, b, x) {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
/** One skirt surface across the centre, both back panels and the attachments of the cord.
* The two springs control different lengths of cloth. The centre is painted on the
* same layer as the legs, so it gives way to the leg anchors before the stockings. */
var SkirtSurface = class {
	spec = null;
	span = 1;
	skirt = 0;
	ribbon = 0;
	flare = 0;
	lift = 0;
	x = 0;
	y = 0;
	planted = 0;
	prepare(spec, skirt, ribbon, breath) {
		this.spec = spec ?? null;
		if (!spec) return;
		this.span = spec.hem - spec.waist[1];
		this.skirt = skirt;
		this.ribbon = ribbon;
		this.flare = (.011 * skirt * skirt + .0025 * breath) * this.span;
		this.lift = .008 * skirt * skirt * this.span;
	}
	layer(id) {
		const q = this.spec;
		if (!q) return;
		if (id === q.panels[0].part) return "skirt-first";
		if (id === q.panels[1].part) return "skirt-second";
		if (id === q.cord) return "skirt-cord";
	}
	map(layer, x, y) {
		const spec = this.spec;
		const t = (y - spec.waist[1]) / this.span;
		const u = (x - spec.waist[0]) / spec.halfWidth;
		const outer = ease(.254, .87, Math.abs(u));
		const s = this.skirt, r = this.ribbon;
		const edge = ease(0, 1.025, t);
		const centre = ease(0, .75, t) * (1 - ease(.54, .975, t));
		const weight = edge * outer + centre * (1 - outer) * .41;
		let dx = this.span * weight * (s * .05 + r * .008 * edge) + u * outer * edge * this.flare;
		let dy = -weight * (s * u * this.span * .018 + this.lift);
		this.planted = 0;
		if (layer === "skirt-centre") {
			this.planted = ease(spec.hem, spec.feet, y);
			const leg = 1 - ease(1.025, 1.41, t);
			dx *= leg;
			dy *= leg;
		} else if (layer === "skirt-cord") {
			const sag = ease(1, 1.59, t);
			dx += sag * (this.span * (.048 * s + .058 * r) - dx);
			dy += sag * (this.span * (-.008 * r * r - .013 * s * u) - dy);
		} else if (t > 1) {
			const i = layer === "skirt-first" ? 0 : 1;
			const pivot = spec.panels[i].at;
			const a = -ease(1, 1.78, t) * (i ? .079 * r + .007 * s : .081 * r - .004 * s);
			const c = Math.cos(a) - 1, sn = Math.sin(a);
			dx += c * (x - pivot[0]) - sn * (y - pivot[1]);
			dy += sn * (x - pivot[0]) + c * (y - pivot[1]);
		}
		this.x = x + dx;
		this.y = y + dy;
	}
};
// src/engine/paintedCells.ts
/** Gather the cells touching ink, including a generous filtering border. A
* summed-area table of small tiles keeps thin (even one-alpha) lines, unlike
* downsampling the image. The original indices stay available for small
* views, procedurally drawn shapes and inspection of the complete mesh. */
function paintedCells(alpha, size, uv, grid) {
	const { w, h, data } = alpha;
	const stride = Math.ceil(w / 8) + 1, rows = Math.ceil(h / 8) + 1;
	const table = new Uint32Array(rows * stride);
	for (let y = 0; y < h; y++) {
		const at = y * w, row = ((y >> 3) + 1) * stride + 1;
		for (let x = 0; x < w; x++) if (data[at + x]) table[row + (x >> 3)] = 1;
	}
	for (let y = 1; y < rows; y++) {
		let total = 0;
		for (let i = y * stride + 1; i < (y + 1) * stride; i++) {
			total += table[i];
			table[i] = total + table[i - stride];
		}
	}
	const mx = 14 / size.w, my = 14 / size.h;
	const live = new Uint16Array(grid.length);
	let n = 0;
	for (let i = 0; i < grid.length; i += 6) {
		const tl = 2 * grid[i], br = 2 * grid[i + 5];
		const x0 = Math.max(0, Math.floor((uv[tl] - mx) * w / 8));
		const y0 = Math.max(0, Math.floor((uv[tl + 1] - my) * h / 8)) * stride;
		const x1 = Math.min(stride - 1, Math.ceil((uv[br] + mx) * w / 8));
		const y1 = Math.min(rows - 1, Math.ceil((uv[br + 1] + my) * h / 8)) * stride;
		if (table[y1 + x1] + table[y0 + x0] > table[y1 + x0] + table[y0 + x1]) for (let k = i; k < i + 6; k++) live[n++] = grid[k];
	}
	return n >= grid.length * .95 ? null : live.subarray(0, n);
}
// src/engine/eyeOverlays.ts
const unit = (v) => Number.isFinite(v) ? v <= 0 ? 0 : v >= 1 ? 1 : v : 0;
/** 0 below `from`, 1 above `to`, linear between. */
const ramp = (v, from, to) => unit((v - from) / (to - from));
/** As `ramp`, eased at both ends. */
const eased = (v, from, to) => {
	const t = ramp(v, from, to);
	return t * t * (3 - 2 * t);
};
/** Closed-eye layer: its own opacity times how far the eye has shut (both in [0, 1]). */
function closedEyeAlpha(layerOpacity, shut) {
	return unit(layerOpacity) * unit(shut);
}
/** ParamEyeStarry at which the star is fully opaque. */
const STAR_OPAQUE_AT = .15;
/** Size of the star when it first shows, as a fraction of its painted size. */
const STAR_SMALLEST = .35;
/** The star is gone once the eye is open less than this, and whole from STAR_WHOLE_ABOVE up. */
const STAR_GONE_BELOW = .04;
const STAR_WHOLE_ABOVE = .16;
/** How fast the star fades as the closed-eye layer comes in: gone a little before the eye is fully shut. */
const STAR_SHUT_FADE = 1.2;
/**
* How much of the star shows for a ParamEyeStarry value. The overlay is mostly a translucent
* glow, which reads as a grey cross over the pupil when faded in linearly. So it turns opaque
* almost at once, and partial values show a smaller star instead (see starScale).
*/
function starReveal(starry) {
	return eased(Number.isFinite(starry) ? starry : 0, 0, STAR_OPAQUE_AT);
}
/** Size of the star for a ParamEyeStarry value: 1 at full, down to STAR_SMALLEST. */
function starScale(starry) {
	return STAR_SMALLEST + .65 * eased(unit(starry), 0, 1);
}
/**
* Star overlay alpha: the layer's opacity, times the reveal, fading out as the eye shuts.
* @param shut    how far the closed-eye layer has come in (0 = open)
* @param eyeOpen the eye-open parameter
*/
function starAlpha(layerOpacity, starry, shut, eyeOpen) {
	const shutNow = Number.isFinite(shut) && shut > 0 ? shut : 0;
	const stillOpen = ramp(Number.isFinite(eyeOpen) ? eyeOpen : 0, STAR_GONE_BELOW, STAR_WHOLE_ABOVE);
	return unit(layerOpacity) * starReveal(starry) * Math.max(0, 1 - shutNow * STAR_SHUT_FADE) * stillOpen;
}
/**
* One eye's gaze along an axis, in [-1, 1]: the shared gaze plus (the character's left eye) or
* minus (her right eye) the difference between the eyes.
*/
function eyeGaze(shared, difference, leftEye) {
	const s = Number.isFinite(shared) ? shared : 0;
	const d = Number.isFinite(difference) ? difference : 0;
	const v = leftEye ? s + d : s - d;
	return (v <= -1 ? -1 : v >= 1 ? 1 : v) + 0;
}
/** A rig that gives no travel of its own and draws the eye in one layer: everything moves together. */
const GAZE_TRAVEL_ONE_LAYER = Object.freeze({
	irisX: 9.5,
	irisUpY: 6.5,
	irisDownY: 6.5,
	pupilX: 9.5,
	pupilUpY: 6.5,
	pupilDownY: 6.5,
	highlightMainX: 10,
	highlightMainY: 6.8,
	highlightSubX: 9,
	highlightSubY: 6
});
/** The same for a rig with a pupil layer of its own: the pupil leads, the iris follows behind it. */
const GAZE_TRAVEL_OWN_PUPIL = Object.freeze({
	irisX: 4.4,
	irisUpY: 2.4,
	irisDownY: 3.2,
	pupilX: 10.4,
	pupilUpY: 6.6,
	pupilDownY: 5.4,
	highlightMainX: 9.2,
	highlightMainY: 5.8,
	highlightSubX: 5,
	highlightSubY: 3.2
});
/** The star overlay of a one-layer eye with no travel of its own. */
const STAR_TRAVEL_ONE_LAYER_X = 9.6;
const STAR_TRAVEL_ONE_LAYER_Y = 6.5;
/** The travel in force for an eye: the rig's own (pack.json render.eyeGaze) when it gives one. */
function gazeTravel(own, hasOwnPupil) {
	return own ?? (hasOwnPupil ? GAZE_TRAVEL_OWN_PUPIL : GAZE_TRAVEL_ONE_LAYER);
}
/** The star overlay rides with the main highlight, except on a one-layer eye with no travel of its own. */
function starTravelX(own, hasOwnPupil) {
	return own || hasOwnPupil ? gazeTravel(own, hasOwnPupil).highlightMainX : STAR_TRAVEL_ONE_LAYER_X;
}
function starTravelY(own, hasOwnPupil) {
	return own || hasOwnPupil ? gazeTravel(own, hasOwnPupil).highlightMainY : STAR_TRAVEL_ONE_LAYER_Y;
}
// src/engine/glue.ts
/** Vertex pairs [iA, iB, ...] (indices into each part's vertex list) for one glue. */
function gluePairs(restA, restB, near, within) {
	const inBox = (x, y) => !within || x >= within.x && x <= within.x + within.w && y >= within.y && y <= within.y + within.h;
	const nearest = (P, i, Q) => {
		const x = P[2 * i], y = P[2 * i + 1];
		let best = -1, bd = near * near;
		for (let j = 0; j < Q.length / 2; j++) {
			if (!inBox(Q[2 * j], Q[2 * j + 1])) continue;
			const d = (Q[2 * j] - x) ** 2 + (Q[2 * j + 1] - y) ** 2;
			if (d <= bd) {
				bd = d;
				best = j;
			}
		}
		return best;
	};
	const seen = /* @__PURE__ */ new Set();
	const pairs = [];
	const push = (ia, ib) => {
		const k = ia * 65536 + ib;
		if (!seen.has(k)) {
			seen.add(k);
			pairs.push(ia, ib);
		}
	};
	for (let i = 0; i < restA.length / 2; i++) {
		if (!inBox(restA[2 * i], restA[2 * i + 1])) continue;
		const j = nearest(restA, i, restB);
		if (j >= 0) push(i, j);
	}
	for (let j = 0; j < restB.length / 2; j++) {
		if (!inBox(restB[2 * j], restB[2 * j + 1])) continue;
		const i = nearest(restB, j, restA);
		if (i >= 0) push(i, j);
	}
	return pairs;
}
/** Strength at the current parameter value. */
function glueStrengthAt(s, params) {
	if (typeof s === "number") return s;
	const v = params[s.param];
	const { keys, values } = s;
	if (!(v > keys[0])) return values[0];
	if (v >= keys[keys.length - 1]) return values[values.length - 1];
	let k = 0;
	while (k < keys.length - 2 && v > keys[k + 1]) k++;
	const t = (v - keys[k]) / (keys[k + 1] - keys[k]);
	return values[k] * (1 - t) + values[k + 1] * t;
}
/**
* Applies a set of glues in place. Each entry: the two sides, its pairs, weight and strength.
*
* First the fully closed seam is solved (a vertex in several pairs needs a few rounds: each round
* moves every glued vertex to the mean of its pairs' meeting points, read from the previous
* round), then every glued vertex moves `strength` of the way from where the deformers put it to
* that closed position. So strength 1 closes the seam and 0.5 closes half of it, whatever the
* number of rounds, and the result does not depend on the order of glues or pairs.
*/
function applyGlues(entries, rounds = 8) {
	const live = entries.filter((g) => g.strength > 0 && g.pairs.length);
	if (!live.length) return;
	const sides = /* @__PURE__ */ new Map();
	const side = (g) => {
		let e = sides.get(g.live);
		if (!e) {
			e = {
				rest: g.rest,
				pre: g.live.slice(),
				cur: g.live.slice(),
				s: new Float32Array(g.live.length / 2),
				n: new Float32Array(g.live.length / 2)
			};
			sides.set(g.live, e);
		}
		return e;
	};
	for (const g of live) {
		const ea = side(g.a), eb = side(g.b);
		for (let k = 0; k < g.pairs.length; k += 2) {
			const ia = g.pairs[k], ib = g.pairs[k + 1];
			ea.s[ia] += g.strength;
			ea.n[ia]++;
			eb.s[ib] += g.strength;
			eb.n[ib]++;
		}
	}
	for (let round = 0; round < rounds; round++) {
		const sum = /* @__PURE__ */ new Map();
		for (const e of sides.values()) sum.set(e.cur, new Float32Array(e.cur.length));
		for (const g of live) {
			const ea = side(g.a), eb = side(g.b), w = g.weight;
			const sa = sum.get(ea.cur), sb = sum.get(eb.cur);
			for (let k = 0; k < g.pairs.length; k += 2) {
				const ia = g.pairs[k], ib = g.pairs[k + 1];
				const dax = ea.cur[2 * ia] - ea.rest[2 * ia], day = ea.cur[2 * ia + 1] - ea.rest[2 * ia + 1];
				const dbx = eb.cur[2 * ib] - eb.rest[2 * ib], dby = eb.cur[2 * ib + 1] - eb.rest[2 * ib + 1];
				const mx = w * dax + (1 - w) * dbx, my = w * day + (1 - w) * dby;
				sa[2 * ia] += ea.rest[2 * ia] + mx;
				sa[2 * ia + 1] += ea.rest[2 * ia + 1] + my;
				sb[2 * ib] += eb.rest[2 * ib] + mx;
				sb[2 * ib + 1] += eb.rest[2 * ib + 1] + my;
			}
		}
		for (const e of sides.values()) {
			const sm = sum.get(e.cur);
			for (let i = 0; i < e.n.length; i++) {
				if (!e.n[i]) continue;
				e.cur[2 * i] = sm[2 * i] / e.n[i];
				e.cur[2 * i + 1] = sm[2 * i + 1] / e.n[i];
			}
		}
	}
	for (const [out, e] of sides) for (let i = 0; i < e.n.length; i++) {
		if (!e.n[i]) continue;
		const s = Math.min(1, e.s[i] / e.n[i]);
		out[2 * i] = e.pre[2 * i] + s * (e.cur[2 * i] - e.pre[2 * i]);
		out[2 * i + 1] = e.pre[2 * i + 1] + s * (e.cur[2 * i + 1] - e.pre[2 * i + 1]);
	}
}
// src/engine/bodyShift.ts
/**
* Moving the whole body: sideways, up and down, and toward or away from the viewer
* (ParamBodyPosX / Y / Z, each -1..1).
*
* Every point of the character goes through one smooth field of the canvas position, whatever
* part it belongs to. Parts that touch therefore stay touching: a seam between face and neck,
* or collar and chest, cannot open. The field is stronger higher up, so the head and shoulders
* travel and grow more than the waist, which reads as leaning rather than sliding.
*/
const signedUnit = (v) => Number.isFinite(v) ? (v <= -1 ? -1 : v >= 1 ? 1 : v) + 0 : 0;
const atLeastOne = (v) => Number.isFinite(v) && v > 1 ? v : 1;
/** Height over which the field grows from the waist up, in upper-body spans. */
const RISE_SPAN = 1.15;
/** Leaning in: growth at the waist, and the extra at the top (width, height). */
const LEAN_GROW = .055;
const LEAN_GROW_TOP_X = .085;
const LEAN_GROW_TOP_Y = .075;
/** Sideways travel at the waist and the extra at the top, in canvas widths. */
const SIDE_TRAVEL = .032;
const SIDE_TRAVEL_TOP = .058;
/** Vertical travel: less upward than downward, so rising keeps the head in the picture. */
const RISE_TRAVEL = .042;
const SINK_TRAVEL = .068;
/** Leaning in also bows the top down a little. */
const LEAN_BOW = .022;
var BodyShift = class {
	/** False when all three parameters are at rest: `project` then returns points unchanged. */
	active = false;
	x = 0;
	y = 0;
	z = 0;
	canvasWidth = 1;
	waistX = .5;
	waistY = .88;
	/** Height the lean scales about: the upper chest, so a lean in enlarges the head without pushing it off the top. */
	chestY = .4;
	upperSpan = 1;
	verticalReach = 1;
	/**
	* @param waistX, waistY the body pivot (canvas px); defaults to the lower middle of the canvas
	* @param neckY          the base of the neck (canvas px)
	* @param upperSpan      height of the upper body (canvas px)
	*/
	set(posX, posY, posZ, canvasWidth, canvasHeight, waistX, waistY, neckY, upperSpan) {
		this.x = signedUnit(posX);
		this.y = signedUnit(posY);
		this.z = signedUnit(posZ);
		this.active = Math.abs(this.x) > 1e-5 || Math.abs(this.y) > 1e-5 || Math.abs(this.z) > 1e-5;
		const width = atLeastOne(canvasWidth);
		const height = atLeastOne(canvasHeight);
		const span = atLeastOne(upperSpan);
		this.canvasWidth = width;
		this.upperSpan = span;
		this.waistX = Number.isFinite(waistX) ? waistX : width * .5;
		this.waistY = Number.isFinite(waistY) ? waistY : height * .88;
		this.chestY = (Number.isFinite(neckY) ? neckY : this.waistY - span * .85) + span * .12;
		this.verticalReach = Math.min(height, span * 2.2);
		return this;
	}
	/**
	* Moves a point (canvas px) through the field into out[0], out[1].
	* @param weight 0..1, how much of the shift this point takes
	* @returns the local scale, for effects sized in screen pixels
	*/
	/** How far she leans toward the viewer, -1 to 1 (0 at rest). */
	get lean() {
		return this.z;
	}
	/** Back to rest: project() returns points unchanged until set() is called again. */
	rest() {
		this.x = this.y = this.z = 0;
		this.active = false;
		return this;
	}
	project(x, y, out, weight = 1) {
		const w = Math.max(0, signedUnit(weight));
		if (!this.active || w === 0) {
			out[0] = x;
			out[1] = y;
			return 1;
		}
		const px = this.x * w;
		const py = this.y * w;
		const pz = this.z * w;
		const up = (this.waistY - y) / (this.upperSpan * RISE_SPAN);
		const t = up <= 0 ? 0 : up >= 1 ? 1 : up;
		const high = t * t * (3 - 2 * t);
		const growX = 1 + pz * (LEAN_GROW + LEAN_GROW_TOP_X * high);
		const growY = 1 + pz * (LEAN_GROW + LEAN_GROW_TOP_Y * high);
		const sideways = px * this.canvasWidth * (SIDE_TRAVEL + SIDE_TRAVEL_TOP * high);
		const vertical = (py >= 0 ? -py * RISE_TRAVEL : -py * SINK_TRAVEL) * this.verticalReach * (.45 + .55 * high);
		const bow = pz * LEAN_BOW * this.verticalReach * high;
		out[0] = this.waistX + (x - this.waistX) * growX + sideways;
		out[1] = this.chestY + (y - this.chestY) * growY + vertical + bow;
		return (growX + growY) * .5;
	}
};
// src/engine/webglRenderer.ts
const PARAM_KEYS = PARAM_DEFINITIONS.map((d) => d.id);
/** A parameter's value this frame; one that is not a number counts as the parameter at rest. */
const PARAM_REST = PARAM_DEFINITIONS.map((d) => d.defaultValue);
const paramOrRest = (p, i) => {
	const v = p[PARAM_KEYS[i]];
	return Number.isFinite(v) ? v : PARAM_REST[i];
};
/** Clamped to 0..1; anything that is not a number is 0. */
const unit01 = (v) => v > 0 ? v < 1 ? v : 1 : 0;
const BODY_ROLL_SWING = .54;
const BODY_ROLL_SINK = .0041;
const BODY_BOW_SINK = .43;
const BODY_BACK_RISE = .1;
const BODY_PITCH_NECK = .04;
const BODY_UPPER = .8;
const CAT_EAR_FAR_NARROW = .2;
const STRAND_GROUP_LAG = 0;
/** Share of a front strand's length over which its curve sets in below the hat (hairRootPin.arc). */
const CROWN_EASE = .25;
/** Share of the level turn the crown and hat keep when the head also looks up, and the fringe's tips. */
const CROWN_UP_TURN = .75;
/** Where that curve has come down to level, in fringe heights below the fringe's top. */
const ARC_END = 1.1;
/** y at x on a line given by points in order of x, level past its ends. */
function polylineY(line, x) {
	if (x <= line[0][0]) return line[0][1];
	for (let i = 1; i < line.length; i++) {
		const [x1, y1] = line[i];
		if (x > x1) continue;
		const [x0, y0] = line[i - 1];
		return y0 + (y1 - y0) * (x - x0) / Math.max(1e-6, x1 - x0);
	}
	return line[line.length - 1][1];
}
/**
* Canvas x whose turn a strandGroup piece takes: its own middle, or the x the rig names. Pieces
* naming the same x move as one, so the cut between them never opens.
*/
function strandGroupX(group, b) {
	if (typeof group === "number") return group;
	return group ? b.x + b.w / 2 : NaN;
}
/** Looking down and aside: share of a fringe tip's overlap with the far eye that it lifts by. */
const FAR_EYE_LIFT = 1.1;
const EYE_CLEAR_TURN = .03;
const CAT_EAR_SEAT = .5;
/** The role whose head-surface motion a part with headAnchor of each kind takes. */
const HEAD_ANCHOR_ROLE = {
	bangs: Role.HAIR_BANGS,
	side: Role.HAIR_SIDE,
	back: Role.BACK_HAIR_WARP,
	headwear: Role.MAID_HEADDRESS
};
function readAlpha(img) {
	try {
		const w = img.naturalWidth, h = img.naturalHeight;
		if (!w || !h || typeof document === "undefined") return null;
		const cv = document.createElement("canvas");
		cv.width = w;
		cv.height = h;
		const ctx = cv.getContext("2d", { willReadFrequently: true });
		if (!ctx) return null;
		ctx.drawImage(img, 0, 0);
		const d = ctx.getImageData(0, 0, w, h).data;
		const a = new Uint8Array(w * h);
		for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
		return {
			w,
			h,
			data: a
		};
	} catch {
		return null;
	}
}
/**
* For every vertex, the signed distance (canvas px, + inside) to an alpha map's half-alpha
* contour and the contour's inward normal at the nearest point, as [d, nx, ny] triples.
*/
function outlineDistances(alpha, bounds, verts) {
	const { w, h, data } = alpha;
	const sx = bounds.w / w, sy = bounds.h / h;
	const at = (i, j) => data[Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))];
	const pts = [];
	const push = (fi, fj, i, j) => {
		let gx = (at(i + 1, j) - at(i - 1, j)) / sx;
		let gy = (at(i, j + 1) - at(i, j - 1)) / sy;
		const g = Math.hypot(gx, gy);
		if (g < 1e-6) return;
		gx /= g;
		gy /= g;
		pts.push(bounds.x + (fi + .5) * sx, bounds.y + (fj + .5) * sy, gx, gy);
	};
	for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
		const a = data[j * w + i] - 127.5;
		if (i + 1 < w) {
			const b = data[j * w + i + 1] - 127.5;
			if (a < 0 !== b < 0) push(i + a / (a - b), j, a > b ? i : i + 1, j);
		}
		if (j + 1 < h) {
			const b = data[(j + 1) * w + i] - 127.5;
			if (a < 0 !== b < 0) push(i, j + a / (a - b), i, a > b ? j : j + 1);
		}
	}
	const out = new Float32Array(verts.length / 2 * 3);
	for (let v = 0, o = 0; v < verts.length; v += 2, o += 3) {
		const x = verts[v], y = verts[v + 1];
		let best = Infinity, k = -1;
		for (let q = 0; q < pts.length; q += 4) {
			const dd = (x - pts[q]) ** 2 + (y - pts[q + 1]) ** 2;
			if (dd < best) {
				best = dd;
				k = q;
			}
		}
		if (k < 0) {
			out[o] = 1e9;
			continue;
		}
		out[o] = (x - pts[k]) * pts[k + 2] + (y - pts[k + 1]) * pts[k + 3];
		out[o + 1] = pts[k + 2];
		out[o + 2] = pts[k + 3];
	}
	return out;
}
/** Fills lineDist for the mouth layers whose outline keeps its width (render.mouthLine). */
function measureMouthLines(parts, partMap) {
	const cavity = partMap.get("mouth_cavity");
	for (const part of parts) {
		const ref = part.role === Role.MOUTH_POUT ? part : part.role === Role.MOUTH_CAVITY ? cavity : void 0;
		part.lineDist = ref?.alpha ? outlineDistances(ref.alpha, ref.meta.bounds, part.basePositions) : null;
	}
}
/** Depth of the curve of a shut lid, as a share of the eye's width. */
const LID_SHUT_BOW = .1;
const DEFAULT_RENDER_CONFIG = { bangsShadow: {
	alpha: .2,
	offsetY: 11
} };
const BustMode = {
	NONE: 0,
	/** Soft cloth/skin: every vertex samples the shared bust field (zero-seam across layers). */
	SOFT: 1,
	/** Rigid trinket resting on the chest: translates as one piece by the field at its anchor. */
	RIGID: 2
};
function buildGlue(spec, partMap) {
	const a = partMap.get(spec.a), b = partMap.get(spec.b);
	if (!a || !b) return null;
	const pairs = gluePairs(a.basePositions, b.basePositions, spec.near, spec.within);
	if (!pairs.length) console.warn(`Glue "${spec.id}": no vertices of "${spec.a}" and "${spec.b}" lie within ${spec.near} px of each other; it does nothing.`);
	a.glued = b.glued = true;
	return {
		spec,
		a,
		b,
		pairs
	};
}
/** Soft back-hair shadow: (dx, dy) in units of `soft` and each tap's share of the alpha (sum 1). */
const BACK_SHADOW_TAPS = [
	0,
	0,
	.2,
	-.5,
	0,
	.12,
	.5,
	0,
	.12,
	0,
	-.5,
	.12,
	0,
	.5,
	.12,
	-1,
	-1,
	.08,
	1,
	-1,
	.08,
	-1,
	1,
	.08,
	1,
	1,
	.08
];
const BACK_SHADOW_CENTER = [
	0,
	0,
	1
];
/** The fringe's shadow on the skin: a soft cool violet. */
const FRINGE_SHADOW_COLOR = [
	.24,
	.19,
	.42
];
const BACK_HAIR_SHADOW_COLOR = [
	.3,
	.3,
	.36
];
const NO_LAYERS = {
	fringe: [],
	cavity: [],
	pout: [],
	tongue: [],
	tongueOut: [],
	backHairCasters: [],
	brim: [],
	crown: [],
	backHairUnder: [],
	backHairLast: null,
	backHairDome: null,
	strands: []
};
/** Opacity as the rig and the layer switches give it; a hidden part counts as 0. */
const ownAlpha = (part) => part.meta.visible ? part.meta.opacity : 0;
/** Opacity as drawn this frame, after the parameters had their say; a hidden part counts as 0. */
const liveAlpha = (part) => part.meta.visible ? part.liveOpacity : 0;
/** The fringe layer that, while shown, casts the forehead shadow by itself. */
const isMainFringe = (part) => part.meta.id === "hair_bangs" || part.meta.id.startsWith("hair_bangs_");
const MAX_RIG_CACHE = 2;
function loadImage(url) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => {
			if (typeof img.decode === "function") img.decode().then(() => resolve(img), () => resolve(img));
			else resolve(img);
		};
		img.onerror = (e) => reject(/* @__PURE__ */ new Error(`Failed to load ${url}: ${String(e)}`));
		img.src = url;
	});
}
function hashIdToPhase(id) {
	const key = id.replace(/_(upper|lower)$/, "");
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0) % 1e3 / 500 - 1;
}
/** Which torso layers ride the bust field, and how. Arms, skirts and legs never do. */
function classifyBustMode(role, meta, bust) {
	if (!bust || bust.amount <= 0) return BustMode.NONE;
	const b = meta.bounds;
	const x0 = Math.min(bust.left[0], bust.right[0]) - bust.radius[0];
	const x1 = Math.max(bust.left[0], bust.right[0]) + bust.radius[0];
	const y0 = Math.min(bust.left[1], bust.right[1]) - bust.radius[1];
	const y1 = Math.max(bust.left[1], bust.right[1]) + bust.radius[1];
	if (b.x > x1 || b.x + b.w < x0 || b.y > y1 || b.y + b.h < y0) return BustMode.NONE;
	switch (role) {
		case Role.BODY_INNER:
		case Role.BODY_GENERIC:
		case Role.JACKET_TORSO:
		case Role.STRAP: return BustMode.SOFT;
		case Role.CHEST_ACCESSORY: {
			const id = meta.id;
			return id.startsWith("bodice_") || id.startsWith("shoulder_lace_") ? BustMode.SOFT : BustMode.RIGID;
		}
		case Role.FALLBACK_BODY: return meta.group === "body" ? BustMode.SOFT : BustMode.RIGID;
		default: return BustMode.NONE;
	}
}
/**
* Normalized mesh breakpoints along one axis: the authored uniform grid, with every coarse cell
* that overlaps [bandLo, bandHi] split down to ~fineStep. Keeps the original breakpoints, so
* vertices outside the chest band are exactly where they were.
*/
function buildAxisBreaks(start, len, baseCount, bandLo, bandHi, fineStep) {
	const out = [0];
	const coarse = len / baseCount;
	for (let i = 0; i < baseCount; i++) {
		const a = start + i * coarse;
		const bEnd = a + coarse;
		const subdiv = fineStep > 0 && bEnd > bandLo && a < bandHi ? Math.max(1, Math.ceil(coarse / fineStep)) : 1;
		for (let k = 1; k <= subdiv; k++) out.push((i + k / subdiv) / baseCount);
	}
	out[out.length - 1] = 1;
	return out;
}
/** Splits the cells of `breaks` (0-1 along an axis) that overlap [bandLo, bandHi] to `fineStep`. */
function refineAxisBreaks(breaks, start, len, bandLo, bandHi, fineStep) {
	const out = [breaks[0]];
	for (let i = 1; i < breaks.length; i++) {
		const a = breaks[i - 1], b = breaks[i];
		const pa = start + a * len, pb = start + b * len;
		const subdiv = pb > bandLo && pa < bandHi ? Math.max(1, Math.ceil((pb - pa) / fineStep)) : 1;
		for (let k = 1; k <= subdiv; k++) out.push(a + (b - a) * k / subdiv);
	}
	return out;
}
function computeUnifiedAnchors(manifest, parts, partMap) {
	const W = manifest.canvasWidth;
	const H = manifest.canvasHeight;
	const headBase0X = manifest.headPivot[0];
	const headBase0Y = manifest.headPivot[1];
	const neckBase0X = manifest.neckPivot[0];
	const neckBase0Y = manifest.neckPivot[1];
	const tailSpines = computeTailSpineSet(parts, partMap, W, H);
	const skirt = computeUnifiedSkirtBounds(parts, partMap);
	const backHairCore = partMap.get("hair_back_core") ?? partMap.get("back_hair");
	const sideHairL = partMap.get("hair_side_L");
	const sideHairR = partMap.get("hair_side_R");
	const extentOf = (id) => {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const [pid, p] of partMap) {
			if (pid !== id && !pid.startsWith(id + "_")) continue;
			const b = p.meta.bounds;
			x0 = Math.min(x0, b.x);
			y0 = Math.min(y0, b.y);
			x1 = Math.max(x1, b.x + b.w);
			y1 = Math.max(y1, b.y + b.h);
		}
		return x0 < x1 ? {
			x: x0,
			y: y0,
			w: x1 - x0,
			h: y1 - y0
		} : null;
	};
	const bangsExt = extentOf("hair_bangs");
	const sideLExt = extentOf("hair_side_L");
	const sideRExt = extentOf("hair_side_R");
	const armL = resolveArmAnchor(parts, partMap, "L");
	const armR = resolveArmAnchor(parts, partMap, "R");
	const finL = resolveHeadFinAnchor(parts, partMap, "L");
	const finR = resolveHeadFinAnchor(parts, partMap, "R");
	const headdressBase = partMap.get("maid_headdress_base") ?? partMap.get("maid_headdress");
	const scleraL = partMap.get("eye_L_sclera");
	const scleraR = partMap.get("eye_R_sclera");
	let eyeGazeScaleX = 1;
	let eyeGazeScaleY = 1;
	let eyeBlinkScale = 1;
	if (scleraL || scleraR) {
		const avgW = scleraL && scleraR ? (scleraL.meta.bounds.w + scleraR.meta.bounds.w) * .5 : (scleraL ?? scleraR).meta.bounds.w;
		const avgH = scleraL && scleraR ? (scleraL.meta.bounds.h + scleraR.meta.bounds.h) * .5 : (scleraL ?? scleraR).meta.bounds.h;
		eyeGazeScaleX = Math.max(.48, Math.min(1, avgW / 64));
		eyeGazeScaleY = Math.max(.45, Math.min(1, avgH / 48));
		eyeBlinkScale = Math.max(.55, Math.min(1, avgH / 48));
	}
	return {
		headBase0X,
		headBase0Y,
		neckBase0X,
		neckBase0Y,
		tailSpines,
		...skirt,
		hairRoots: hairRootBand(bangsExt ?? void 0, backHairCore?.meta.bounds, (manifest.eyeLCenter[1] + manifest.eyeRCenter[1]) * .5),
		hasBackHairBounds: Boolean(backHairCore),
		backHairTopY: backHairCore ? backHairCore.meta.bounds.y : 0,
		backHairH: backHairCore ? Math.max(1, backHairCore.meta.bounds.h) : 1,
		hasBangsBounds: Boolean(bangsExt),
		bangsTopY: bangsExt ? bangsExt.y : 0,
		bangsH: bangsExt ? Math.max(1, bangsExt.h) : 1,
		bangsCx: bangsExt ? bangsExt.x + bangsExt.w / 2 : 0,
		bangsHalfW: bangsExt ? Math.max(1, bangsExt.w / 2) : 1,
		hasSideHairL: Boolean(sideHairL),
		sideHairLRootX: sideHairL ? sideHairL.rootX : 0,
		sideHairLRootY: sideHairL ? sideHairL.rootY : 0,
		sideHairLTopY: sideLExt ? sideLExt.y : 0,
		sideHairLH: sideLExt ? Math.max(1, sideLExt.h) : 1,
		hasSideHairR: Boolean(sideHairR),
		sideHairRRootX: sideHairR ? sideHairR.rootX : 0,
		sideHairRRootY: sideHairR ? sideHairR.rootY : 0,
		sideHairRTopY: sideRExt ? sideRExt.y : 0,
		sideHairRH: sideRExt ? Math.max(1, sideRExt.h) : 1,
		hasArmL: Boolean(armL),
		armLRootX: armL ? armL.rootX : 0,
		armLRootY: armL ? armL.rootY : 0,
		armLTopY: armL ? armL.meta.bounds.y : 0,
		armLH: armL ? Math.max(1, armL.meta.bounds.h) : 1,
		hasArmR: Boolean(armR),
		armRRootX: armR ? armR.rootX : 0,
		armRRootY: armR ? armR.rootY : 0,
		armRTopY: armR ? armR.meta.bounds.y : 0,
		armRH: armR ? Math.max(1, armR.meta.bounds.h) : 1,
		hasHeadFinL: Boolean(finL),
		headFinLRootX: finL ? finL.rootX : 0,
		headFinLRootY: finL ? finL.rootY : 0,
		hasHeadFinR: Boolean(finR),
		headFinRRootX: finR ? finR.rootX : 0,
		headFinRRootY: finR ? finR.rootY : 0,
		hasHeaddressBase: Boolean(headdressBase),
		headdressRootX: headdressBase ? headdressBase.rootX : 0,
		headdressRootY: headdressBase ? headdressBase.rootY : 0,
		eyeGazeScaleX,
		eyeGazeScaleY,
		eyeBlinkScale
	};
}
/** How far a full closed-mouth pucker presses the mouth corners down, in rig pixels. */
const CLOSED_PUCKER_CORNER_DROP_PX = 5.5;
/** Samples a part's vertex blend shapes on its current rest positions (at load, after a move). */
function sampleVertexBlends(part) {
	if (!part.vertexBlendSpecs) return;
	const n = part.basePositions.length;
	part.vertexBlends = part.vertexBlendSpecs.map((spec) => ({
		param: spec.param,
		keys: spec.keys,
		forms: spec.shapes.map((sh) => {
			const f = new Float32Array(n);
			addVertexShapeInto(sh, part.basePositions, f);
			return f;
		})
	}));
	part.vertexOffset = new Float32Array(n);
}
var Live2DWebGLRenderer = class {
	defaultAssets;
	loaderIds = /* @__PURE__ */ new WeakMap();
	nextLoaderId = 1;
	canvas;
	gl;
	program;
	manifest = null;
	renderConfig = DEFAULT_RENDER_CONFIG;
	hasIndependentPupilsL = false;
	hasIndependentPupilsR = false;
	parts = [];
	partMap = /* @__PURE__ */ new Map();
	layers = NO_LAYERS;
	fringeFrame = new FringeFrame();
	tongue = new TongueFrame();
	fine = new MouthDetail();
	lips = new LipSeam();
	lashThroughParts = [];
	browParts = [];
	head9AxisDeformers = [];
	head9AxisStates = [];
	h9LocalSet = false;
	h9LocalX = 0;
	h9LocalY = 0;
	h9MapOut = /* @__PURE__ */ new Float32Array(2);
	head9AxisDirty = false;
	glues = [];
	armSwing = DEFAULT_ARM_SWING;
	armOutLimit = [Infinity, Infinity];
	anchors = null;
	rigCache = [];
	disposed = false;
	contextLost = false;
	hasVisibleAnimatedProp = false;
	onContextRestoredCallback = null;
	loadVersion = 0;
	faceWarpDx = /* @__PURE__ */ new Float32Array(16);
	faceWarpDy = /* @__PURE__ */ new Float32Array(16);
	backHairWarpDx = /* @__PURE__ */ new Float32Array(16);
	backHairWarpDy = /* @__PURE__ */ new Float32Array(16);
	skirtWarpDx = /* @__PURE__ */ new Float32Array(16);
	skirtWarpDy = /* @__PURE__ */ new Float32Array(16);
	warpOut = /* @__PURE__ */ new Float32Array(2);
	/** Scratch point for helpers that hand back a position (float32, like the vertex buffers). */
	xy = /* @__PURE__ */ new Float32Array(2);
	tmpX = 0;
	tmpY = 0;
	lastParams = new Float32Array(PARAM_KEYS.length);
	lastParamsValid = false;
	lastTurnOn = false;
	hitPixel = /* @__PURE__ */ new Uint8Array(4);
	neckJoin;
	skull = new SkullSurface();
	skullRole = Role.FACE_BASE;
	poseSpan = 0;
	/** Length scale for long hair hanging back down on a head tilt; 0 leaves the hair rigid. */
	hangSpan = 0;
	shoulderLift = 0;
	shoulderSlope = 0;
	/** Whether the rig's head deformers run this frame: the viewer's switch, on a rig that has them. */
	fTurnOn = false;
	/**
	* The head's turn and nod as the built-in parallax sees them (-1 to 1): scaled down, or to
	* nothing, by a rig whose deformers do the turning.
	*/
	fTurnX = 0;
	fTurnY = 0;
	fAx = 0;
	fAy = 0;
	fAzRad = 0;
	fBx = 0;
	fBy = 0;
	fBzRad = 0;
	fBreath = 0;
	fBodyPivotX = 0;
	fBodyPivotY = 0;
	fNeckBase0X = 0;
	fNeckBase0Y = 0;
	fNeckCollarY = 0;
	fNeckSpan = 24;
	fHeadBase0X = 0;
	fHeadBase0Y = 0;
	fUpperSpan = 1;
	fLiveNeckBaseX = 0;
	fLiveNeckBaseY = 0;
	fLiveBodyRollAtNeck = 0;
	/** Share of the body's lean the neck takes back, keeping the head upright. */
	fNeckUpright = 0;
	/** Height of the head over the chest that a forward or back lean adds, in px. */
	fNeckPitchY = 0;
	fNeckRoll = 0;
	fNeckFollowX = 0;
	/** The collar's top edge comes from the pack: below it the body, not the neck, moves it. */
	fCollarPinned = false;
	/** Where the chest's breathing swell starts (the rig's own collar line). */
	fChestTopY = 0;
	fLiveHeadPivotX = 0;
	fLiveHeadPivotY = 0;
	fCosHeadRoll = 1;
	fSinHeadRoll = 0;
	/** The head's tilt relative to the body (radians): the part long hanging hair takes back. */
	fHeadOwnRoll = 0;
	fOpenL = 1;
	fOpenR = 1;
	fSmileL = 0;
	fSmileR = 0;
	/** Where each eye looks, -1 to 1: left x, left y, right x, right y. */
	look = [
		0,
		0,
		0,
		0
	];
	fStarry = 0;
	fMouthOpen = 0;
	fMouthForm = 0;
	fMouthFunnel = 0;
	fMouthPucker = 0;
	fMouthX = 0;
	/** Whether any mouth cavity layer shows this frame. */
	fCavityShown = false;
	/** ParamNoseSneer, 0 to 1. */
	fSneer = 0;
	fCheekPuff = 0;
	fClosedFactorL = 0;
	fClosedFactorR = 0;
	/** The part of fClosedFactor that comes from a smile, not a blink (render.lashBend). */
	fSmileClosedL = 0;
	fSmileClosedR = 0;
	fLashBend = false;
	layout = rigLayout([], DEFAULT_RENDER_CONFIG);
	lidL = new LidProjection();
	lidR = new LidProjection();
	fMouthLine = false;
	fPoutBlend = 0;
	fOpenAlpha = 0;
	fClosedMouthAlpha = 1;
	fMouthScaleX = 1;
	fMouthScaleY = 1;
	fMouthShiftX = 0;
	fTailTravelActive = false;
	fTimeSec = 0;
	fBustActive = false;
	fBustDX = 0;
	fBustDY = 0;
	fBustSquash = 0;
	fBustLX = 0;
	fBustLY = 0;
	fBustRX = 0;
	fBustRY = 0;
	fBustInvRx = 1;
	fBustInvRy = 1;
	fBustRx = 1;
	fBustRy = 1;
	uCanvasSize = null;
	uViewportSize = null;
	uZoom = null;
	uPan = null;
	uOffsetPx = null;
	uTex = null;
	uOpacity = null;
	uAlphaCutoff = null;
	uLedGlow = null;
	uCheekBlush = null;
	uSparkleBoost = null;
	uHeadAngles = null;
	uFaceAxis = null;
	uFaceOrigin = null;
	uNose = null;
	uNoseAxis = null;
	uFaceEdge = null;
	uFaceRows = null;
	faceEdgeData = /* @__PURE__ */ new Float32Array(48);
	noseRest = null;
	facePass = false;
	uMode = null;
	castTransform = /* @__PURE__ */ new Float32Array(4);
	uCastStep = null;
	uCastRamp = null;
	uCast = null;
	uShadowCol = null;
	hairMaterial = new HairMaterial();
	bodice = new Bodice();
	skirtSurface = new SkirtSurface();
	cullEmpty = false;
	sampling = new TextureSampler();
	cordMaterial = new CordMaterial();
	headwear = new Headwear();
	napePivot = /* @__PURE__ */ new Float32Array(2);
	napeActive = false;
	uLidShade = null;
	lidShade = 0;
	uLashFold = null;
	lashFoldActive = false;
	uVClip = null;
	cachedVClipX = NaN;
	cachedVClipY = NaN;
	vClipScratch = /* @__PURE__ */ new Float32Array(2);
	uClipMask = null;
	uUseClip = null;
	clipFbo = null;
	clipTex = null;
	clipW = 0;
	clipH = 0;
	bodyShift = new BodyShift();
	cachedProgram = null;
	cachedVao = null;
	cachedTexUnit = -1;
	cachedBoundTexture = null;
	cachedArrayBuffer = null;
	cachedBlendEnabled = null;
	cachedBlendSrc = -1;
	cachedBlendDst = -1;
	cachedStencilTest = null;
	cachedColorMask = null;
	cachedTexUniformBound = false;
	cachedMode = -1;
	cachedOpacity = NaN;
	cachedAlphaCutoff = NaN;
	cachedLedGlow = NaN;
	cachedCheekBlush = NaN;
	cachedSparkleBoost = NaN;
	cachedOffsetX = NaN;
	cachedOffsetY = NaN;
	cachedCanvasW = NaN;
	cachedCanvasH = NaN;
	cachedViewportW = NaN;
	cachedViewportH = NaN;
	cachedZoom = NaN;
	cachedPanX = NaN;
	cachedPanY = NaN;
	/** Forgets the loaded character: its parts, its lists and what the last frame left behind. */
	dropCharacter() {
		this.parts = [];
		this.partMap.clear();
		this.layers = NO_LAYERS;
		this.lashThroughParts = [];
		this.browParts = [];
		this.head9AxisDeformers = [];
		this.head9AxisStates = [];
		this.lastTurnOn = false;
		this.tongue.set(0).plan(NO_LAYERS.cavity, NO_LAYERS.tongue, NO_LAYERS.tongueOut, ownAlpha, liveAlpha);
		this.fCavityShown = false;
		this.bodyShift.rest();
		this.lastParamsValid = false;
		this.anchors = null;
	}
	handleContextLost = (e) => {
		e.preventDefault();
		this.contextLost = true;
		this.loadVersion++;
		this.rigCache = [];
		this.dropCharacter();
		this.clipFbo = null;
		this.clipTex = null;
		this.clipW = 0;
		this.clipH = 0;
		this.resetGlStateCache();
	};
	handleContextRestored = () => {
		if (this.disposed) return;
		this.contextLost = false;
		this.initProgramAndUniforms();
		this.onContextRestoredCallback?.();
	};
	constructor(canvas, options) {
		this.defaultAssets = options ?? {};
		this.canvas = canvas;
		this.onContextRestoredCallback = options?.onContextRestored ?? null;
		const gl = canvas.getContext("webgl2", {
			alpha: true,
			antialias: true,
			premultipliedAlpha: true,
			stencil: true,
			preserveDrawingBuffer: true
		});
		if (!gl) throw new Error("WebGL2 is not supported in this browser.");
		this.gl = gl;
		this.program = createProgram(gl);
		this.bindUniformLocations();
		this.resetGlStateCache();
		canvas.addEventListener("webglcontextlost", this.handleContextLost);
		canvas.addEventListener("webglcontextrestored", this.handleContextRestored);
	}
	initProgramAndUniforms() {
		this.program = createProgram(this.gl);
		this.bindUniformLocations();
		this.resetGlStateCache();
	}
	bindUniformLocations() {
		const gl = this.gl;
		this.uCanvasSize = gl.getUniformLocation(this.program, "u_canvasSize");
		this.uViewportSize = gl.getUniformLocation(this.program, "u_viewportSize");
		this.uZoom = gl.getUniformLocation(this.program, "u_zoom");
		this.uPan = gl.getUniformLocation(this.program, "u_pan");
		this.uOffsetPx = gl.getUniformLocation(this.program, "u_offsetPx");
		this.uTex = gl.getUniformLocation(this.program, "u_tex");
		this.uOpacity = gl.getUniformLocation(this.program, "u_opacity");
		this.uAlphaCutoff = gl.getUniformLocation(this.program, "u_alphaCutoff");
		this.uLedGlow = gl.getUniformLocation(this.program, "u_ledGlow");
		this.uCheekBlush = gl.getUniformLocation(this.program, "u_cheekBlush");
		this.uSparkleBoost = gl.getUniformLocation(this.program, "u_sparkleBoost");
		this.uHeadAngles = gl.getUniformLocation(this.program, "u_headAngles");
		this.uFaceOrigin = gl.getUniformLocation(this.program, "u_faceOrigin");
		this.uNose = gl.getUniformLocation(this.program, "u_nose");
		this.uNoseAxis = gl.getUniformLocation(this.program, "u_noseAxis");
		this.uFaceEdge = gl.getUniformLocation(this.program, "u_faceEdge");
		this.uFaceRows = gl.getUniformLocation(this.program, "u_faceRows");
		this.uFaceAxis = gl.getUniformLocation(this.program, "u_faceAxis");
		this.uMode = gl.getUniformLocation(this.program, "u_mode");
		this.uCastStep = gl.getUniformLocation(this.program, "u_castStep");
		this.uCastRamp = gl.getUniformLocation(this.program, "u_castRamp");
		this.uCast = gl.getUniformLocation(this.program, "u_cast");
		this.uShadowCol = gl.getUniformLocation(this.program, "u_shadowCol");
		gl.useProgram(this.program);
		gl.uniform3f(this.uShadowCol, ...FRINGE_SHADOW_COLOR);
		this.hairMaterial.bind(gl, this.program);
		this.cordMaterial.bind(gl, this.program);
		this.sampling.bind(gl, this.program);
		this.lips.bind(gl, this.program);
		this.uLidShade = gl.getUniformLocation(this.program, "u_lidShade");
		this.lidShade = 0;
		this.uLashFold = gl.getUniformLocation(this.program, "u_lashFold");
		this.lashFoldActive = false;
		this.uVClip = gl.getUniformLocation(this.program, "u_vClip");
		this.uClipMask = gl.getUniformLocation(this.program, "u_clipMask");
		this.uUseClip = gl.getUniformLocation(this.program, "u_useClip");
	}
	resetGlStateCache() {
		this.cachedProgram = null;
		this.cachedVao = null;
		this.cachedTexUnit = -1;
		this.cachedBoundTexture = null;
		this.cachedArrayBuffer = null;
		this.cachedBlendEnabled = null;
		this.cachedBlendSrc = -1;
		this.cachedBlendDst = -1;
		this.cachedStencilTest = null;
		this.cachedColorMask = null;
		this.cachedTexUniformBound = false;
		this.cachedMode = -1;
		this.cachedVClipX = NaN;
		this.cachedVClipY = NaN;
		this.cachedOpacity = NaN;
		this.cachedAlphaCutoff = NaN;
		this.cachedLedGlow = NaN;
		this.cachedCheekBlush = NaN;
		this.cachedSparkleBoost = NaN;
		this.cachedOffsetX = NaN;
		this.cachedOffsetY = NaN;
		this.cachedCanvasW = NaN;
		this.cachedCanvasH = NaN;
		this.cachedViewportW = NaN;
		this.cachedViewportH = NaN;
		this.cachedZoom = NaN;
		this.cachedPanX = NaN;
		this.cachedPanY = NaN;
	}
	getRigCacheKey(manifest, config = DEFAULT_RENDER_CONFIG) {
		return `${manifest.packId}::${manifest.contentHash}::${JSON.stringify(config)}`;
	}
	releaseParts(parts) {
		const gl = this.gl;
		gl.bindVertexArray(null);
		for (const old of parts) {
			gl.deleteVertexArray(old.vao);
			gl.deleteVertexArray(old.wireVao);
			gl.deleteTexture(old.texture);
			gl.deleteBuffer(old.vertexBuffer);
			gl.deleteBuffer(old.uvBuffer);
			gl.deleteBuffer(old.indexBuffer);
			gl.deleteBuffer(old.wireIndexBuffer);
		}
	}
	activateRigEntry(entry, incomingManifest) {
		const incomingMap = /* @__PURE__ */ new Map();
		for (const m of incomingManifest.parts) incomingMap.set(m.id, m);
		for (const p of entry.parts) {
			const m = incomingMap.get(p.meta.id);
			if (m) {
				p.meta.visible = m.visible;
				p.meta.opacity = m.opacity;
			}
			p.needsDeform = true;
			p.bufferDirty = true;
		}
		this.manifest = incomingManifest;
		this.renderConfig = entry.renderConfig;
		this.hasIndependentPupilsL = entry.hasIndependentPupilsL;
		this.hasIndependentPupilsR = entry.hasIndependentPupilsR;
		this.parts = entry.parts;
		this.partMap = entry.partMap;
		this.glues = entry.glues;
		this.armSwing = entry.armSwing;
		this.armOutLimit = entry.armOutLimit;
		this.layers = entry.layers;
		this.lashThroughParts = entry.lashThroughParts;
		this.browParts = entry.browParts;
		this.head9AxisDeformers = entry.head9AxisDeformers;
		this.head9AxisStates = entry.head9AxisDeformers.map((d) => d.state);
		this.anchors = entry.anchors;
		this.layout = rigLayout(this.parts, this.renderConfig);
		this.refreshClothAnchors();
		this.hasVisibleAnimatedProp = entry.parts.some((p) => p.meta.visible && (p.role === Role.PROP_FLOAT || p.role === Role.PROP_HAND));
		this.lastParamsValid = false;
		this.lastTurnOn = false;
		this.resetGlStateCache();
	}
	/** Editors call this after changing deformer keyforms in place, so the next frame redeforms. */
	markHead9AxisDirty() {
		this.head9AxisDirty = true;
	}
	/** Live deformed vertex positions of a part (canvas px, x/y interleaved), or null. */
	getPartDeformedPositions(partId) {
		const part = this.partMap.get(partId);
		return part ? part.deformedPositions : null;
	}
	/** Rest vertex positions of a part (canvas px, x/y interleaved), or null. */
	getPartBasePositions(partId) {
		const part = this.partMap.get(partId);
		return part ? part.basePositions : null;
	}
	async loadRig(manifest, renderConfig = DEFAULT_RENDER_CONFIG, signal, loadOptions) {
		if (this.contextLost || this.disposed || signal?.aborted) return;
		const gl = this.gl;
		const version = ++this.loadVersion;
		const resolve = loadOptions?.resolveAssetUrl ?? this.defaultAssets?.resolveAssetUrl;
		const loader = loadOptions?.loadImage ?? this.defaultAssets?.loadImage;
		let cacheKey = this.getRigCacheKey(manifest, renderConfig);
		const sources = resolve && new Map(manifest.parts.map((part) => [part, resolve(part.src, part)]));
		if (sources) cacheKey += "::" + JSON.stringify([...sources.values()]);
		if (loader) {
			if (!this.loaderIds.has(loader)) this.loaderIds.set(loader, this.nextLoaderId++);
			cacheKey += "::loader:" + this.loaderIds.get(loader);
		}
		const cachedIdx = this.rigCache.findIndex((c) => c.key === cacheKey);
		if (cachedIdx >= 0) {
			const [entry] = this.rigCache.splice(cachedIdx, 1);
			entry.renderConfig = renderConfig;
			this.rigCache.unshift(entry);
			this.activateRigEntry(entry, manifest);
			return;
		}
		const sorted = [...manifest.parts].sort((a, b) => a.zIndex - b.zIndex);
		const readImage = loader ?? loadImage;
		const images = await Promise.all(sorted.map((part) => readImage(sources?.get(part) ?? part.src)));
		if (signal?.aborted || this.disposed || this.contextLost || version !== this.loadVersion) return;
		const recheckIdx = this.rigCache.findIndex((c) => c.key === cacheKey);
		if (recheckIdx >= 0) {
			const [entry] = this.rigCache.splice(recheckIdx, 1);
			entry.renderConfig = renderConfig;
			this.rigCache.unshift(entry);
			this.activateRigEntry(entry, manifest);
			return;
		}
		const newParts = [];
		const armArtL = [], armArtR = [];
		const newPartMap = /* @__PURE__ */ new Map();
		const leadLayers = /* @__PURE__ */ new Set();
		{
			const taken = /* @__PURE__ */ new Set();
			for (const meta of sorted) {
				const { role, side } = resolveRole(meta);
				const slot = `${role}/${side}`;
				if (!taken.has(slot)) leadLayers.add(meta.id);
				taken.add(slot);
			}
		}
		try {
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
			for (let i = 0; i < sorted.length; i++) {
				const meta = sorted[i];
				const img = images[i];
				let alphaCache;
				const alphaMap = () => alphaCache === void 0 ? alphaCache = readAlpha(img) : alphaCache;
				const resolved = resolveRole(meta);
				const faceMesh = resolved.role === Role.FACE_BASE && manifest.faceTurn ? manifest.faceTurn.fairOutline ? 56 : 28 : 0;
				const lineMesh = renderConfig.mouthLine === true && (resolved.role === Role.MOUTH_CAVITY || resolved.role === Role.MOUTH_POUT);
				const baseCols = Math.max(2, meta.meshCols, faceMesh, lineMesh ? Math.round(meta.bounds.w) : 0);
				const baseRows = Math.max(2, meta.meshRows, faceMesh, lineMesh ? Math.round(meta.bounds.h) : 0);
				if ((baseCols + 1) * (baseRows + 1) > 65535) throw new Error(`Mesh exceeds the WebGL index limit for "${meta.id}"`);
				const bustMode = classifyBustMode(resolved.role, meta, manifest.bust);
				let uBreaks = null;
				let vBreaks = null;
				const drape = renderConfig.backHairGlobe?.drapeDepth && resolved.role === Role.BACK_HAIR_WARP;
				if (drape && meta.globeLayer === "base" && !meta.mesh && !meta.grip) {
					const alpha = alphaMap();
					if (alpha) {
						const focus = paintedGrid(alpha, baseCols, baseRows);
						uBreaks = focus.u;
						vBreaks = focus.v;
					}
				}
				if (bustMode === BustMode.SOFT && manifest.bust) {
					const bc = manifest.bust;
					const fine = Math.max(4, Math.min(bc.radius[0], bc.radius[1]) / 5);
					const ub = buildAxisBreaks(meta.bounds.x, meta.bounds.w, baseCols, Math.min(bc.left[0], bc.right[0]) - bc.radius[0], Math.max(bc.left[0], bc.right[0]) + bc.radius[0], fine);
					const vb = buildAxisBreaks(meta.bounds.y, meta.bounds.h, baseRows, Math.min(bc.left[1], bc.right[1]) - bc.radius[1], Math.max(bc.left[1], bc.right[1]) + bc.radius[1], fine);
					const extra = meta.grip ? 2 : 0;
					if ((ub.length + extra) * (vb.length + extra) <= 65535) {
						uBreaks = ub;
						vBreaks = vb;
					}
				}
				if (resolved.role === Role.FACE_BASE && manifest.faceTurn?.fairOutline && !meta.mesh && !meta.grip) {
					const { y, h } = meta.bounds;
					vBreaks = refineAxisBreaks(Array.from({ length: baseRows + 1 }, (_, i) => i / baseRows), y, h, y + .84 * h, y + h, h / 160);
				}
				const headwear = renderConfig.headSolid?.headwear;
				const cap = headwear?.shape, seam = headwear?.join;
				if (cap && seam && !meta.mesh && !meta.grip && (meta.id === cap.part || meta.id === seam.part)) {
					const alpha = alphaMap();
					const focus = alpha && paintedGrid(alpha, baseCols, baseRows);
					const [sx, sy] = seam.at;
					const { x, y, w, h } = meta.bounds;
					const hat = meta.id === cap.part;
					const reach = seam.reach;
					const ub = focus?.u ?? Array.from({ length: baseCols + 1 }, (_, i) => i / baseCols);
					const vb = focus?.v ?? Array.from({ length: baseRows + 1 }, (_, i) => i / baseRows);
					const u = hat ? refineAxisBreaks(ub, x, w, sx - .22 * reach, sx + .44 * reach, Math.max(w / baseCols / 4, .055 * reach)) : ub;
					const v = refineAxisBreaks(vb, y, h, sy - .11 * reach, sy + (hat ? .44 : 1) * reach, Math.max(h / baseRows / 4, (hat ? .055 : .042) * reach));
					if (u.length * v.length <= 65535) {
						uBreaks = u;
						vBreaks = v;
					}
				}
				const fittings = renderConfig.bodice;
				if (fittings && resolved.role === Role.BODY_INNER && !meta.mesh && !meta.grip) {
					const { x, y, w, h } = meta.bounds;
					const range = fittings.buckle[1] - fittings.neck[1];
					const cx = fittings.neck[0];
					const ub = buildAxisBreaks(x, w, baseCols, cx - 1.32 * range, cx + 1.32 * range, Math.max(w / baseCols / 6, range / 14));
					const vb = buildAxisBreaks(y, h, baseRows, fittings.neck[1] - .9 * range, fittings.buckle[1] + range, Math.max(h / baseRows / 6, range / 14));
					if (ub.length * vb.length <= 6e4) {
						uBreaks = ub;
						vBreaks = vb;
					}
				}
				const collarTop = renderConfig.collarTop;
				if (collarTop !== void 0 && resolved.role === Role.BODY_INNER) {
					const cy = collarTop * manifest.canvasHeight;
					vBreaks = refineAxisBreaks(vBreaks ?? Array.from({ length: baseRows + 1 }, (_, i) => i / baseRows), meta.bounds.y, meta.bounds.h, cy - 48, cy + 8, 3);
				}
				if (meta.grip) {
					const { x, y, w, h } = meta.bounds;
					uBreaks = gripAxisBreaks(uBreaks, baseCols, x, w, meta.pivot[0], meta.grip.at[0]);
					vBreaks = gripAxisBreaks(vBreaks, baseRows, y, h, meta.pivot[1], meta.grip.at[1]);
				}
				const cols = uBreaks ? uBreaks.length - 1 : baseCols;
				const rows = vBreaks ? vBreaks.length - 1 : baseRows;
				const meshReason = meta.mesh ? gridOnlyReason({
					faceTurnFace: faceMesh > 0,
					mouthLine: lineMesh,
					softBust: bustMode === BustMode.SOFT && !!manifest.bust,
					collarNeck: collarTop !== void 0 && resolved.role === Role.BODY_INNER,
					grip: !!meta.grip || sorted.some((q) => q.grip?.part === meta.id)
				}) : null;
				if (meshReason) console.warn(`Part "${meta.id}" keeps its grid (${meshReason}); its mesh is not used.`);
				const customMesh = meta.mesh && !meshReason ? meta.mesh : null;
				const vertCount = customMesh ? customMesh.vertices.length / 2 : (cols + 1) * (rows + 1);
				if (vertCount > 65535) throw new Error(`Mesh exceeds the WebGL index limit for "${meta.id}"`);
				const tex = gl.createTexture();
				gl.bindTexture(gl.TEXTURE_2D, tex);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				const sampling = samplingForGroup(renderConfig.sampling, meta.group);
				this.sampling.upload(gl, sampling);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
				gl.generateMipmap(gl.TEXTURE_2D);
				const basePositions = new Float32Array(vertCount * 2);
				const deformedPositions = new Float32Array(vertCount * 2);
				const uvs = new Float32Array(vertCount * 2);
				let vi = 0;
				if (customMesh) {
					const mv = customMesh.vertices;
					for (; vi < mv.length; vi += 2) {
						basePositions[vi] = deformedPositions[vi] = mv[vi];
						basePositions[vi + 1] = deformedPositions[vi + 1] = mv[vi + 1];
						uvs[vi] = (mv[vi] - meta.bounds.x) / meta.bounds.w;
						uvs[vi + 1] = (mv[vi + 1] - meta.bounds.y) / meta.bounds.h;
					}
				}
				for (let r = 0; r <= rows && !customMesh; r++) {
					const v = vBreaks ? vBreaks[r] : r / rows;
					const py = meta.bounds.y + v * meta.bounds.h;
					for (let c = 0; c <= cols; c++) {
						const u = uBreaks ? uBreaks[c] : c / cols;
						const px = meta.bounds.x + u * meta.bounds.w;
						basePositions[vi] = px;
						basePositions[vi + 1] = py;
						deformedPositions[vi] = px;
						deformedPositions[vi + 1] = py;
						uvs[vi] = u;
						uvs[vi + 1] = v;
						vi += 2;
					}
				}
				let indices = new Uint16Array(customMesh ? 0 : rows * cols * 6);
				let wireIndices = new Uint16Array(customMesh ? 0 : rows * cols * 10);
				if (customMesh) {
					indices = Uint16Array.from(customMesh.triangles);
					const edges = /* @__PURE__ */ new Set();
					const wire = [];
					const t = customMesh.triangles;
					for (let k = 0; k < t.length; k += 3) for (const [a, b] of [
						[t[k], t[k + 1]],
						[t[k + 1], t[k + 2]],
						[t[k + 2], t[k]]
					]) {
						const key = Math.min(a, b) * 65536 + Math.max(a, b);
						if (!edges.has(key)) {
							edges.add(key);
							wire.push(a, b);
						}
					}
					wireIndices = Uint16Array.from(wire);
				}
				let ii = 0;
				let wi = 0;
				for (let r = 0; r < rows && !customMesh; r++) for (let c = 0; c < cols; c++) {
					const tl = r * (cols + 1) + c;
					const tr = tl + 1;
					const bl = tl + (cols + 1);
					const br = bl + 1;
					indices[ii++] = tl;
					indices[ii++] = bl;
					indices[ii++] = tr;
					indices[ii++] = tr;
					indices[ii++] = bl;
					indices[ii++] = br;
					wireIndices[wi++] = tl;
					wireIndices[wi++] = tr;
					wireIndices[wi++] = tr;
					wireIndices[wi++] = br;
					wireIndices[wi++] = br;
					wireIndices[wi++] = bl;
					wireIndices[wi++] = bl;
					wireIndices[wi++] = tl;
					wireIndices[wi++] = tr;
					wireIndices[wi++] = bl;
				}
				gl.bindVertexArray(null);
				this.cachedVao = null;
				const vertexBuffer = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
				gl.bufferData(gl.ARRAY_BUFFER, deformedPositions, gl.DYNAMIC_DRAW);
				const uvBuffer = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
				gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
				const indexBuffer = gl.createBuffer();
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
				const alpha = sampling && !customMesh && meta.bounds.w * meta.bounds.h >= 13e3 && meta.id !== renderConfig.cordBridge?.part && meta.id !== renderConfig.lipSeam?.lip && meta.id !== renderConfig.lipSeam?.cavity ? alphaMap() : null;
				const subset = alpha && paintedCells(alpha, meta.bounds, uvs, indices);
				if (subset) {
					gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.byteLength + subset.byteLength, gl.STATIC_DRAW);
					gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices);
					gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, indices.byteLength, subset);
				} else gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
				const wireIndexBuffer = gl.createBuffer();
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIndexBuffer);
				gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIndices, gl.STATIC_DRAW);
				const vao = gl.createVertexArray();
				gl.bindVertexArray(vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
				gl.enableVertexAttribArray(1);
				gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
				const wireVao = gl.createVertexArray();
				gl.bindVertexArray(wireVao);
				gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
				gl.enableVertexAttribArray(1);
				gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIndexBuffer);
				gl.bindVertexArray(null);
				const rootX = meta.pivot[0];
				const rootY = meta.pivot[1];
				const opacityBlends = (manifest.blends ?? []).flatMap((b) => b.parts.filter((t) => t.part === meta.id).map((t) => ({
					param: b.param,
					keys: b.keys,
					values: t.opacity
				})));
				if (manifest.armSwing?.keepInFrame && resolved.role === Role.ARM_LIMB) {
					const al = alphaMap();
					if (al) {
						const pts = resolved.side >= 0 ? armArtL : armArtR;
						const at = (x, y) => x >= 0 && y >= 0 && x < al.w && y < al.h && al.data[y * al.w + x] > 24;
						for (let ty = 0; ty < al.h; ty++) for (let tx = 0; tx < al.w; tx++) {
							if (!at(tx, ty) || at(tx - 1, ty) && at(tx + 1, ty) && at(tx, ty - 1) && at(tx, ty + 1)) continue;
							pts.push(meta.bounds.x + (tx + .5) / al.w * meta.bounds.w, meta.bounds.y + (ty + .5) / al.h * meta.bounds.h);
						}
					}
				}
				const vertexBlendSpecs = (manifest.blends ?? []).flatMap((b) => b.parts.filter((t) => t.part === meta.id && t.shapes).map((t) => {
					let shapes = t.shapes;
					if (shapes.some((sh) => sh.offsets) && (!customMesh || customMesh.hash !== t.meshHash)) {
						console.warn(`Blend "${b.id}" has raw vertex offsets for "${meta.id}", which is not drawn on that mesh; only its brushes apply.`);
						shapes = shapes.map((sh) => ({ brushes: sh.brushes }));
					}
					return {
						param: b.param,
						keys: b.keys,
						shapes
					};
				}));
				const loaded = {
					meta: { ...meta },
					blendOpacity: opacityBlends.length ? opacityBlends : null,
					vertexBlendSpecs: vertexBlendSpecs.length ? vertexBlendSpecs : null,
					vertexBlends: null,
					vertexOffset: null,
					cavityTongue: resolved.role === Role.MOUTH_CAVITY && isCavityTongueName(meta.id),
					head9AxisDeformerChain: [],
					role: resolved.role,
					bustMode,
					bustAnchorX: meta.bounds.x + meta.bounds.w * .5,
					bustAnchorY: meta.bounds.y + meta.bounds.h * .75,
					sideSign: resolved.side,
					isBowHead: meta.id.startsWith("bow_head_"),
					isNeckSubPart: meta.id.includes("neck"),
					isIrisGlow: meta.id.includes("iris_glow"),
					isTailGlow: meta.id.includes("whale_tail_glow"),
					isSkirtPanel: meta.id.startsWith("skirt_panel_"),
					isSkirtRibbon: meta.id.startsWith("skirt_ribbon_"),
					isBackLayer: meta.id.endsWith("_back"),
					hashPhase: leadLayers.has(meta.id) ? 0 : hashIdToPhase(meta.id),
					rootX,
					rootY,
					texture: tex,
					sampling,
					vertexBuffer,
					uvBuffer,
					indexBuffer,
					wireIndexBuffer,
					vao,
					wireVao,
					indexCount: indices.length,
					paintedCount: subset?.length ?? indices.length,
					triangles: indices,
					wireIndexCount: wireIndices.length,
					basePositions,
					deformedPositions,
					uvs,
					grid: {
						positions: deformedPositions,
						cols,
						rows,
						uBreaks,
						vBreaks,
						...meta.bounds
					},
					alpha: faceMesh || renderConfig.lashBend === true && resolved.role === Role.EYE_SCLERA || resolved.role === Role.BODY_INNER && (manifest.faceTurn?.shape?.neckHang ?? 0) > 0 || lineMesh && (meta.id === "mouth_cavity" || resolved.role === Role.MOUTH_POUT) || renderConfig.backHairGlobe !== void 0 && resolved.role === Role.BACK_HAIR_WARP && !meta.globeLayer && !(drape && meta.strand) ? alphaMap() : null,
					drapeWeights: fittings && meta.drape ? bindDrape(meta.drape, uvs) : null,
					lineDist: null,
					globeW: null,
					strand: null,
					strandAt: null,
					liveOpacity: meta.opacity,
					liveLedGlow: 0,
					liveCheekBlush: 0,
					liveSparkleBoost: 0,
					needsDeform: true,
					glued: false,
					bufferDirty: true,
					lastMetaOpacity: meta.opacity
				};
				sampleVertexBlends(loaded);
				newParts.push(loaded);
				newPartMap.set(meta.id, loaded);
			}
		} catch (err) {
			this.releaseParts(newParts);
			throw err;
		}
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		if (renderConfig.mouthLine === true) measureMouthLines(newParts, newPartMap);
		const head9AxisDeformers = [];
		if (manifest.head9Axis?.deformers) {
			const indexById = /* @__PURE__ */ new Map();
			const parentIndex = [];
			for (const def of manifest.head9Axis.deformers) {
				indexById.set(def.id, head9AxisDeformers.length);
				parentIndex.push(def.parent !== void 0 ? indexById.get(def.parent) ?? -1 : -1);
				const n = head9AxisDeformerPointCount(def);
				const cubic = def.type !== "rotation" && !def.lattice;
				head9AxisDeformers.push({
					state: createHead9AxisDeformerState(def, parentIndex[parentIndex.length - 1]),
					rotation: def.type === "rotation",
					rot: new Float32Array([0, 1]),
					sampleDx: cubic ? /* @__PURE__ */ new Float32Array(16) : null,
					sampleDy: cubic ? /* @__PURE__ */ new Float32Array(16) : null,
					id: def.id,
					cols: def.lattice ? def.lattice[0] : 0,
					rows: def.lattice ? def.lattice[1] : 0,
					zeros: new Float32Array(n),
					bounds: def.bounds,
					invW: 1 / Math.max(1e-6, def.bounds.w),
					invH: 1 / Math.max(1e-6, def.bounds.h),
					gridSet: def,
					keyforms: compileKeyforms(def.keyforms ?? legacyPosesToKeyforms(def), n),
					blends: [],
					blendDx: new Float32Array(n),
					blendDy: new Float32Array(n),
					blendRot: new Float32Array([0, 1]),
					liveDx: new Float32Array(n),
					liveDy: new Float32Array(n),
					active: false
				});
			}
			for (const blend of manifest.blends ?? []) for (const t of blend.deformers) {
				const target = head9AxisDeformers[t.deformer];
				if (target) target.blends.push(compileKeyforms(t.keyforms, target.blendDx.length));
			}
			manifest.head9Axis.deformers.forEach((def, di) => {
				for (const partId of def.parts) {
					const part = newPartMap.get(partId);
					if (!part) continue;
					const chain = [];
					for (let k = di; k >= 0 && chain.length < 32; k = parentIndex[k]) chain.push(k);
					part.head9AxisDeformerChain = chain;
				}
			});
		}
		const lashThroughParts = newParts.filter((p) => p.role === Role.EYE_LASHES_UPPER || p.role === Role.EYE_CREASE || p.role === Role.EYE_CLOSED);
		const browParts = newParts.filter((p) => p.role === Role.BROW);
		const hatShape = renderConfig.headSolid?.headwear?.shape;
		const layers = {
			brim: hatShape?.contact ? newParts.filter((p) => p.meta.id === hatShape.part) : [],
			crown: hatShape?.contact ? newParts.filter((p) => p.role === Role.FACE_BASE || p.role === Role.HAIR_BANGS || p.role === Role.HAIR_SIDE && p.meta.group === "hair") : [],
			fringe: newParts.filter((p) => p.role === Role.HAIR_BANGS),
			pout: newParts.filter((p) => p.role === Role.MOUTH_POUT),
			cavity: newParts.filter((p) => p.role === Role.MOUTH_CAVITY && !p.cavityTongue),
			tongue: newParts.filter((p) => p.role === Role.MOUTH_TONGUE || p.cavityTongue),
			tongueOut: newParts.filter((p) => p.role === Role.MOUTH_TONGUE_OUT),
			backHairCasters: newParts.filter((p) => p.role === Role.FACE_BASE || p.role === Role.HAIR_SIDE || p.role === Role.HAIR_BANGS),
			backHairUnder: newParts.filter((p) => p.role === Role.BACK_HAIR_WARP && p.meta.globeLayer !== "fill" && p.meta.globeLayer !== "line"),
			backHairLast: newParts.filter((p) => p.role === Role.BACK_HAIR_WARP).pop() ?? null,
			backHairDome: newParts.find((p) => p.meta.globeLayer === "behind") ?? null,
			strands: []
		};
		const strandMap = buildStrands(new Map(newParts.flatMap((p) => p.meta.strand ? [[p.meta.id, p.meta.strand]] : [])));
		layers.strands.push(...strandMap.values());
		for (const p of newParts) {
			const strand = strandMap.get(p.meta.id);
			if (!strand) continue;
			p.strand = strand;
			this.bindStrand(p, manifest, renderConfig);
		}
		const hasIndependentPupilsL = newParts.some((p) => p.role === Role.EYE_PUPIL && p.sideSign > 0);
		const hasIndependentPupilsR = newParts.some((p) => p.role === Role.EYE_PUPIL && p.sideSign < 0);
		const anchors = computeUnifiedAnchors(manifest, newParts, newPartMap);
		const glues = (manifest.glue ?? []).map((g) => buildGlue(g, newPartMap)).filter((g) => g !== null);
		const armSwing = manifest.armSwing ?? DEFAULT_ARM_SWING;
		const armOutLimit = [Infinity, Infinity];
		if (armSwing.keepInFrame) {
			const maxA = armSwing.out + .3;
			if (anchors.hasArmL && armArtL.length) armOutLimit[0] = outwardSwingLimit(armArtL, [anchors.armLRootX, anchors.armLRootY], "L", manifest.canvasWidth, maxA);
			if (anchors.hasArmR && armArtR.length) armOutLimit[1] = outwardSwingLimit(armArtR, [anchors.armRRootX, anchors.armRRootY], "R", manifest.canvasWidth, maxA);
		}
		const newEntry = {
			glues,
			armSwing,
			armOutLimit,
			key: cacheKey,
			manifest,
			renderConfig,
			parts: newParts,
			partMap: newPartMap,
			layers,
			lashThroughParts,
			browParts,
			head9AxisDeformers,
			hasIndependentPupilsL,
			hasIndependentPupilsR,
			anchors
		};
		this.rigCache.unshift(newEntry);
		while (this.rigCache.length > MAX_RIG_CACHE) {
			const evicted = this.rigCache.pop();
			this.releaseParts(evicted.parts);
		}
		this.activateRigEntry(newEntry, manifest);
	}
	/**
	* Moves / resizes one loaded part in place (no texture reload): rebuilds its rest-pose grid from
	* the stored UVs and re-roots its pivot. Used for live placement of user-attached accessories.
	*/
	/** Rest and deformed mesh vertices of a loaded part, in rig pixels (read-only views, updated by render()). */
	getPartPositions(partId) {
		const part = this.partMap.get(partId);
		return part ? {
			base: part.basePositions,
			deformed: part.deformedPositions
		} : null;
	}
	/** The part's triangles as drawn: vertex index triples into getPartPositions' arrays. */
	getPartTriangles(partId) {
		return this.partMap.get(partId)?.triangles ?? null;
	}
	/** A part's opacity in the last rendered frame (after expressions, eye/mouth layer swaps, angle fades). */
	getPartLiveOpacity(partId) {
		const part = this.partMap.get(partId);
		return part ? part.meta.visible ? part.liveOpacity : 0 : null;
	}
	bindStrand(p, manifest, config) {
		const strand = p.strand;
		if (!strand) return;
		const at = new Float32Array(p.basePositions.length / 2);
		for (let k = 0; k < at.length; k++) at[k] = strand.locate(p.basePositions[2 * k], p.basePositions[2 * k + 1]);
		p.strandAt = at;
		if (config.backHairGlobe?.drapeDepth && manifest.faceTurn && config.headSolid) {
			const span = Math.hypot(manifest.eyeLCenter[0] - manifest.eyeRCenter[0], manifest.eyeLCenter[1] - manifest.eyeRCenter[1]);
			if (span > 0) strand.bindGrid(p.basePositions, at, p.grid.cols, p.grid.rows, span);
		}
	}
	updatePartGeometry(partId, bounds, pivot) {
		const part = this.partMap.get(partId);
		if (!part) return false;
		part.meta.bounds = {
			x: bounds.x,
			y: bounds.y,
			w: bounds.w,
			h: bounds.h
		};
		part.grid = {
			...part.grid,
			...part.meta.bounds
		};
		part.meta.pivot = [pivot[0], pivot[1]];
		part.rootX = pivot[0];
		part.rootY = pivot[1];
		const base = part.basePositions;
		const uvs = part.uvs;
		for (let i = 0; i < base.length; i += 2) {
			base[i] = bounds.x + uvs[i] * bounds.w;
			base[i + 1] = bounds.y + uvs[i + 1] * bounds.h;
		}
		if (part.strand && this.manifest) this.bindStrand(part, this.manifest, this.renderConfig);
		sampleVertexBlends(part);
		for (const g of this.glues) if (g.a === part || g.b === part) g.pairs = gluePairs(g.a.basePositions, g.b.basePositions, g.spec.near, g.spec.within);
		part.bustAnchorX = bounds.x + bounds.w * .5;
		part.bustAnchorY = bounds.y + bounds.h * .75;
		const bustMode = classifyBustMode(part.role, part.meta, this.manifest?.bust ?? null);
		part.bustMode = bustMode === BustMode.SOFT ? BustMode.RIGID : bustMode;
		part.needsDeform = true;
		part.bufferDirty = true;
		if (this.fMouthLine && (part.role === Role.MOUTH_CAVITY || part.role === Role.MOUTH_POUT)) {
			measureMouthLines(this.parts, this.partMap);
			for (const p of this.parts) if (p.lineDist) p.needsDeform = true;
		}
		this.lastParamsValid = false;
		return true;
	}
	/** Visibility changes the shared frame for layered cloth and split tails. */
	refreshClothAnchors() {
		if (!this.anchors || !this.manifest) return;
		this.anchors.tailSpines = computeTailSpineSet(this.parts, this.partMap, this.manifest.canvasWidth, this.manifest.canvasHeight);
		Object.assign(this.anchors, computeUnifiedSkirtBounds(this.parts, this.partMap));
	}
	updatePartState(partStates) {
		let refreshCloth = false;
		let anyAnimProp = false;
		for (const p of this.parts) {
			const st = partStates[p.meta.id];
			if (st) {
				const toggled = p.meta.visible !== st.visible;
				const faded = p.meta.opacity !== st.opacity;
				if (toggled) {
					p.meta.visible = st.visible;
					if (p.role === Role.WHALE_TAIL || p.role === Role.SKIRT_PLEATED || p.role === Role.CLOTH_SWAY) refreshCloth = true;
					if (st.visible) p.needsDeform = true;
					else this.lastParamsValid = false;
				}
				if (faded) {
					p.meta.opacity = st.opacity;
					p.needsDeform = true;
				}
				if ((toggled || faded) && (p.role === Role.MOUTH_TONGUE_OUT || p.role === Role.MOUTH_CAVITY || p.role === Role.MOUTH_POUT)) this.lastParamsValid = false;
			}
			if (p.meta.visible && (p.role === Role.PROP_FLOAT || p.role === Role.PROP_HAND)) anyAnimProp = true;
		}
		if (refreshCloth) {
			this.refreshClothAnchors();
			this.lastParamsValid = false;
		}
		this.hasVisibleAnimatedProp = anyAnimProp;
	}
	shouldDeformFrame(p) {
		const lp = this.lastParams;
		let changed = !this.lastParamsValid;
		if (changed) {
			for (let i = 0; i < PARAM_KEYS.length; i++) lp[i] = paramOrRest(p, i);
			this.lastParamsValid = true;
		} else {
			const eps = 1e-5;
			for (let i = 0; i < PARAM_KEYS.length; i++) {
				const val = paramOrRest(p, i);
				if (Math.abs(val - lp[i]) > eps) {
					lp[i] = val;
					changed = true;
				}
			}
		}
		return changed || p.ParamEyeStarry > .001 || Math.abs(p.ParamTailSway) > .002 || this.hasVisibleAnimatedProp;
	}
	/** How far this eye's layers travel with the gaze: the rig's own figures, or the defaults for its kind of eye. */
	gazeTravelFor(leftEye) {
		return gazeTravel(this.renderConfig.eyeGaze, leftEye ? this.hasIndependentPupilsL : this.hasIndependentPupilsR);
	}
	rotate2DInPlace(x, y, px, py, rad) {
		const dx = x - px;
		const dy = y - py;
		const c = Math.cos(rad);
		const s = Math.sin(rad);
		this.tmpX = px + dx * c - dy * s;
		this.tmpY = py + dx * s + dy * c;
	}
	/**
	* Local bust mesh-deformation field, evaluated in rest-pose canvas space.
	*
	* Two elliptical soft-body regions (L/R) with a C1 (1 − d²)² falloff that reaches exactly zero
	* at the rim, so the deformed patch stays welded to the untouched torso. Each region:
	*  - translates by the physics offset, weighted toward the lower curve (the upper slope is
	*    tethered to the rib cage), and
	*  - squashes/stretches about its centre with ~constant area (sag = taller & narrower).
	* Every torso layer samples this same field, so shirt, jacket, straps and skin move as one.
	*/
	applyBustFieldInPlace(x, y) {
		let sdx = 0;
		let sdy = 0;
		let wsum = 0;
		for (let side = 0; side < 2; side++) {
			const cx = side === 0 ? this.fBustLX : this.fBustRX;
			const cy = side === 0 ? this.fBustLY : this.fBustRY;
			const lx = (x - cx) * this.fBustInvRx;
			const ly = (y - cy) * this.fBustInvRy;
			const d2 = lx * lx + ly * ly;
			if (d2 >= 1) continue;
			const f = 1 - d2;
			const w = f * f;
			const tRaw = (ly + 1) / 1.6;
			const t = tRaw <= 0 ? 0 : tRaw >= 1 ? 1 : tRaw;
			const wh = w * (.35 + .65 * t * t * (3 - 2 * t));
			sdx += this.fBustDX * wh - lx * this.fBustRx * this.fBustSquash * .5 * wh;
			sdy += this.fBustDY * wh + ly * this.fBustRy * this.fBustSquash * wh;
			wsum += w;
		}
		if (wsum > 1) {
			sdx /= wsum;
			sdy /= wsum;
		}
		this.tmpX = x + sdx;
		this.tmpY = y + sdy;
	}
	evalBodyPointInPlace(xIn, yIn, depthParallax, applyBreathLift, atNeckJoint = false) {
		const uwRaw = (this.fBodyPivotY - yIn) / this.fUpperSpan;
		const uw = uwRaw < 0 ? 0 : uwRaw > 1.05 ? 1.05 : uwRaw;
		let chest = 0;
		if (this.poseSpan) {
			const t = Math.min(1, Math.max(0, 1 - (yIn - this.fNeckBase0Y) / (4.6 * this.poseSpan)));
			chest = t * t * (3 - 2 * t);
		}
		let nx = xIn + this.fBx * 16 * uw * depthParallax * (1 - chest);
		let lift = this.fBy * 8.5 * uw;
		if (this.poseSpan) {
			const t = Math.min(1, uw / BODY_UPPER), upper = t * t * (3 - 2 * t);
			lift = this.poseSpan * upper * (BODY_BACK_RISE * Math.max(0, this.fBy) - BODY_BOW_SINK * Math.max(0, -this.fBy) - BODY_ROLL_SINK * Math.abs(this.fBzRad) * 180 / Math.PI);
		}
		let ny = yIn - lift * depthParallax - (applyBreathLift ? this.fBreath * 7.2 * uw : 0);
		nx = this.fBodyPivotX + (nx - this.fBodyPivotX) * (1 - Math.abs(this.fBx) * .05 * uw);
		const torso = this.poseSpan ? this.renderConfig.torsoTurn : void 0;
		if (torso && chest > 0) {
			const fitted = !atNeckJoint && !!this.renderConfig.bodice;
			const half = (fitted ? 2.46 : 2.2) * this.poseSpan;
			const lat = Math.max(-1, Math.min(1, (xIn - this.fNeckBase0X) / half));
			const c = Math.max(0, Math.min(1, (yIn - this.fNeckCollarY + (fitted ? .34 : 0) * this.poseSpan) / ((fitted ? 1.49 : .5) * this.poseSpan)));
			const w = chest * c * c * (3 - 2 * c);
			const front = fitted ? upperChest(lat) : Math.sqrt(1 - lat * lat);
			nx += this.fBx * torso.front * this.poseSpan * front * w * depthParallax;
			ny -= this.fBx * torso.clavicle * this.poseSpan * lat * w;
		}
		if (this.poseSpan) {
			const lateral = xIn - this.fNeckBase0X;
			nx += chest * lateral * this.shoulderLift * .14 / this.poseSpan;
			ny += chest * (this.shoulderSlope * lateral - this.shoulderLift);
		}
		const uwRoll = .32 + .68 * uw;
		const rollTheta = this.fBzRad * .52 * (uwRoll < 1 ? uwRoll : 1) * (this.poseSpan ? BODY_ROLL_SWING : 1);
		this.rotate2DInPlace(nx, ny, this.fBodyPivotX, this.fBodyPivotY, rollTheta);
	}
	applyHeadTransformInPlace(x, y, depthParallaxX, depthParallaxY, perspScale, facialFeature = false) {
		if (!this.h9LocalSet) {
			this.h9LocalX = x;
			this.h9LocalY = y;
			this.h9LocalSet = true;
		}
		if (this.skull.active) {
			this.skull.project(x, y, this.skullRole, facialFeature);
			const dx = this.skull.x - this.fHeadBase0X;
			const dy = this.skull.y - this.fHeadBase0Y;
			this.tmpX = this.fLiveHeadPivotX + dx * this.fCosHeadRoll - dy * this.fSinHeadRoll;
			this.tmpY = this.fLiveHeadPivotY + dx * this.fSinHeadRoll + dy * this.fCosHeadRoll;
			return;
		}
		let rx = x - this.fHeadBase0X + this.fTurnX * 14.5 * depthParallaxX;
		let ry = y - this.fHeadBase0Y - this.fTurnY * 10.5 * depthParallaxY;
		const shrinkX = 1 - Math.abs(this.fTurnX) * perspScale;
		const rxNorm = rx / 180;
		const symCurveY = -(rxNorm * rxNorm) * this.fTurnY * 2.2 * depthParallaxX;
		rx *= shrinkX;
		ry += symCurveY;
		this.tmpX = this.fLiveHeadPivotX + rx * this.fCosHeadRoll - ry * this.fSinHeadRoll;
		this.tmpY = this.fLiveHeadPivotY + rx * this.fSinHeadRoll + ry * this.fCosHeadRoll;
	}
	faceProfileCache = null;
	jawCache = null;
	/** Canvas y of the face's lower edge at canvas x (rest pose), NaN past the face. */
	artTopCache = /* @__PURE__ */ new WeakMap();
	/** Canvas y of the first opaque pixel of a part's art in the column at canvas x. */
	artTopAt(part, x) {
		if (!part.alpha) return NaN;
		const { w, h, data } = part.alpha;
		let tops = this.artTopCache.get(part);
		if (!tops) {
			tops = new Float32Array(w).fill(NaN);
			for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (data[j * w + i] > 127) {
				tops[i] = j;
				break;
			}
			this.artTopCache.set(part, tops);
		}
		const b = part.meta.bounds;
		const i = Math.floor((x - b.x) / b.w * w);
		if (i < 0 || i >= w) return NaN;
		return b.y + tops[i] / h * b.h;
	}
	jawYAt(x) {
		let c = this.jawCache;
		const part = this.partMap.get("face_base");
		if (!part?.alpha) return NaN;
		if (!c || c.part !== part) {
			const { w, h, data } = part.alpha;
			let ys = new Float32Array(w).fill(NaN);
			for (let i = 0; i < w; i++) for (let j = h - 1; j >= 0; j--) {
				const a0 = data[j * w + i];
				if (a0 > 127) {
					const a1 = j + 1 < h ? data[(j + 1) * w + i] : 0;
					ys[i] = j + .5 + (a0 - 127.5) / Math.max(1, a0 - a1);
					break;
				}
			}
			for (let pass = 0; pass < 2; pass++) {
				const sm = new Float32Array(ys);
				for (let i = 1; i + 1 < w; i++) if (ys[i - 1] === ys[i - 1] && ys[i + 1] === ys[i + 1]) sm[i] = (ys[i - 1] + 2 * ys[i] + ys[i + 1]) / 4;
				ys = sm;
			}
			c = this.jawCache = {
				part,
				ys
			};
		}
		const b = part.meta.bounds, n = c.ys.length;
		const f = (x - b.x) / b.w * n - .5;
		const i0 = Math.floor(f);
		if (i0 < 0 || i0 + 1 >= n) return NaN;
		const t = f - i0;
		return b.y + (c.ys[i0] * (1 - t) + c.ys[i0 + 1] * t) / part.alpha.h * b.h;
	}
	lidCache = [];
	/**
	* The open (MOUTH_CAVITY) or rounded (MOUTH_POUT) mouth's own shape change for a rest point,
	* before the head transform, into tmpX/tmpY. u and v default to the point's place in b.
	*/
	mouthShapeInPlace(role, b, px, py, u = (px - b.x) / b.w, v = (py - b.y) / b.h) {
		const cx = b.x + b.w * .5;
		if (role === Role.MOUTH_POUT) {
			const fine = this.fine;
			const sx = Math.max(.42, .72 + this.fMouthFunnel * .4 - this.fMouthPucker * .2 - fine.weigh(.14, .08, 0, 0));
			const sy = (.52 + this.fMouthOpen * .68 + this.fMouthFunnel * .16 - this.fMouthPucker * .14 + fine.weigh(0, 0, .1, .12)) * fine.pressed(.3);
			const cy = b.y + b.h * .5;
			this.tmpX = cx + (px - cx) * sx + this.fMouthShiftX * .85;
			this.tmpY = cy + (py - cy) * sy + fine.lipShiftY(v, 3, 1.6, 1.8);
			return;
		}
		const topY = b.y + b.h * .24;
		const cornerLift = evalBezierPath1D(u, 1, 0, 0, 1) * (1 - v * .65);
		this.tmpX = cx + (px - cx) * Math.max(.42, this.fMouthScaleX) + this.fMouthShiftX;
		const shaped = topY + (py - topY) * this.fMouthScaleY - this.fMouthForm * 4.2 * cornerLift - this.fMouthX * (u - .5) * 4.8;
		this.tmpY = shaped + this.fine.cavityShiftY(u, v);
	}
	/**
	* Moves a mouth vertex near the outline so it keeps its rest distance to the outline after
	* mouthShapeInPlace stretches the mouth: the outline itself moves and bends as before, but
	* a line drawn along it keeps its width however wide or flat the mouth gets. Reads and
	* writes tmpX/tmpY (the vertex's plain shape change).
	*/
	keepMouthLineInPlace(part, i, role, b, px, py) {
		const ld = part.lineDist;
		const k = (i >> 1) * 3;
		const d = ld[k], nx = ld[k + 1], ny = ld[k + 2];
		const ad = Math.abs(d);
		const w = ad < 1.5 ? 1 : Math.max(0, (3 - ad) / 1.5);
		if (w <= 0) return;
		const mx = this.tmpX, my = this.tmpY;
		const qx = px - d * nx, qy = py - d * ny, e = .5;
		this.mouthShapeInPlace(role, b, qx, qy);
		const ox = this.tmpX, oy = this.tmpY;
		this.mouthShapeInPlace(role, b, qx + e, qy);
		const a = (this.tmpX - ox) / e, c = (this.tmpY - oy) / e;
		this.mouthShapeInPlace(role, b, qx, qy + e);
		const bb = (this.tmpX - ox) / e;
		let tx = (this.tmpY - oy) / e * nx - c * ny, ty = -bb * nx + a * ny;
		const tl = Math.hypot(tx, ty) || 1;
		tx /= tl;
		ty /= tl;
		this.tmpX = mx + w * (ox + d * tx - mx);
		this.tmpY = my + w * (oy + d * ty - my);
	}
	/**
	* Canvas y of an eye white's top (or bottom) edge at canvas x (rest pose), smoothed over a
	* few pixels and held at its end values past the white's sides; NaN without the white's
	* alpha.
	*/
	lidYAt(left, x, bottom = false) {
		const c = this.lidEdges(left);
		if (!c) return NaN;
		const ys = bottom ? c.bot : c.top;
		const b = c.part.meta.bounds, n = ys.length;
		const f = Math.max(c.i0, Math.min(c.i1, (x - b.x) / b.w * n - .5));
		const k = Math.min(c.i1 - 1, Math.floor(f));
		const t = Math.max(0, Math.min(1, f - k));
		const yy = k < c.i0 ? ys[c.i0] : ys[k] * (1 - t) + ys[k + 1] * t;
		return b.y + yy / c.part.alpha.h * b.h;
	}
	/** How far canvas x lies past the sides of the eye white's drawn part (0 inside). */
	lidOutside(left, x) {
		const c = this.lidEdges(left);
		if (!c) return 0;
		const b = c.part.meta.bounds, n = c.top.length;
		const xa = b.x + (c.i0 + .5) / n * b.w, xb = b.x + (c.i1 + .5) / n * b.w;
		return Math.max(0, xa - x, x - xb);
	}
	/** How far canvas x lies from the middle of the eye white: 1 at its drawn sides. */
	lidAcross(left, x) {
		const c = this.lidEdges(left);
		if (!c) return 0;
		const b = c.part.meta.bounds, n = c.top.length;
		const mid = b.x + ((c.i0 + c.i1) / 2 + .5) / n * b.w;
		return Math.abs(x - mid) / Math.max(1, (c.i1 - c.i0) / 2 * b.w / n);
	}
	/** How far the head has turned this eye to the far side: 0 not at all, 1 fully. */
	lidAway(left) {
		return Math.max(0, Math.min(1, -this.lidInnerSide(left) * this.fTurnX));
	}
	/** Which way the nose lies from this eye: 1 for larger canvas x, -1 for smaller. */
	lidInnerSide(left) {
		const a = this.partMap.get(left ? "eye_L_sclera" : "eye_R_sclera")?.meta.bounds;
		const b = this.partMap.get(left ? "eye_R_sclera" : "eye_L_sclera")?.meta.bounds;
		return a && b ? Math.sign(b.x + b.w / 2 - a.x - a.w / 2) : 0;
	}
	/**
	* Canvas y, at canvas x, of the line an eye shuts onto (rest pose). A head drawn tilted has
	* its eyes on a slanted line: a lid that shut level would lie askew on that face. An eye
	* opened wider than drawn (open > 1) grows straight up and down.
	*/
	shutLineY(left, x, open) {
		const a = this.partMap.get(left ? "eye_L_sclera" : "eye_R_sclera").meta.bounds;
		const cy = a.y + a.h * .58;
		const b = this.partMap.get(left ? "eye_R_sclera" : "eye_L_sclera")?.meta.bounds;
		if (!this.fLashBend || !this.layout.projectLids || !b || open > 1) return cy;
		const slope = (b.y + b.h / 2 - a.y - a.h / 2) / (b.x + b.w / 2 - a.x - a.w / 2 || 1);
		const t = (x - a.x - a.w / 2) / (a.w / 2);
		const depth = LID_SHUT_BOW * a.w * Math.max(0, 1 - open) * (1 - .55 * this.lidAway(left));
		const lid = left ? this.lidL : this.lidR;
		const bow = depth * (lid.active ? lid.arc(t) : Math.max(-.6, 1 - t * t));
		return cy + slope * (t * a.w) * .5 + bow;
	}
	lidEdges(left) {
		const part = this.partMap.get(left ? "eye_L_sclera" : "eye_R_sclera");
		if (!part?.alpha) return null;
		let c = this.lidCache.find((e) => e.part === part);
		if (!c) {
			const { w, h, data } = part.alpha;
			const top = new Float32Array(w).fill(NaN);
			const bot = new Float32Array(w).fill(NaN);
			let i0 = -1, i1 = -1;
			for (let i = 0; i < w; i++) {
				for (let j = 0; j < h; j++) {
					const a1 = data[j * w + i];
					if (a1 > 127) {
						const a0 = j > 0 ? data[(j - 1) * w + i] : 0;
						top[i] = j + .5 - (a1 - 127.5) / Math.max(1, a1 - a0);
						if (i0 < 0) i0 = i;
						i1 = i;
						break;
					}
				}
				for (let j = h - 1; j >= 0; j--) {
					const a0 = data[j * w + i];
					if (a0 > 127) {
						const a1 = j + 1 < h ? data[(j + 1) * w + i] : 0;
						bot[i] = j + .5 + (a0 - 127.5) / Math.max(1, a0 - a1);
						break;
					}
				}
			}
			if (i0 < 0) return null;
			const r = Math.max(1, Math.round(2.5 * w / part.meta.bounds.w));
			const smooth = (ys) => {
				for (let i = i0 + 1; i <= i1; i++) if (ys[i] !== ys[i]) ys[i] = ys[i - 1];
				for (let pass = 0; pass < 2; pass++) {
					const sm = new Float32Array(ys);
					for (let i = i0; i <= i1; i++) {
						let sum = 0;
						for (let k = -r; k <= r; k++) sum += ys[Math.max(i0, Math.min(i1, i + k))];
						sm[i] = sum / (2 * r + 1);
					}
					ys.set(sm);
				}
			};
			smooth(top);
			smooth(bot);
			c = {
				part,
				top,
				bot,
				i0,
				i1
			};
			this.lidCache = [...this.lidCache.filter((e) => this.parts.includes(e.part)), c];
		}
		return c;
	}
	/** Where face_base draws its rest point (x, y) this frame (the FACE_BASE deform). */
	faceRestToLiveInPlace(x, y) {
		const face = this.partMap.get("face_base");
		const b = face ? face.meta.bounds : {
			x: 0,
			y: 0,
			w: 1,
			h: 1
		};
		const u = (x - b.x) / b.w, v = (y - b.y) / b.h;
		evalCubicWarpDeltaInto(u, v, this.faceWarpDx, this.faceWarpDy, this.warpOut);
		const chinLock = 1 - Math.pow(Math.max(0, (v - .58) / .42), 1.5) * .68;
		const role = this.skullRole;
		this.skullRole = Role.FACE_BASE;
		this.applyHeadTransformInPlace(x + this.warpOut[0], y + this.warpOut[1], .42 * chinLock, .36 * chinLock, .055);
		this.skullRole = role;
	}
	/** Inner and outer ends of the upper lashes, for the eye on the canvas' left, then right. */
	eyeEndsFor() {
		const r = this.partMap.get("eye_R_lashes_upper")?.meta.bounds, l = this.partMap.get("eye_L_lashes_upper")?.meta.bounds;
		if (!l || !r) return null;
		const trim = .04;
		return [[[r.x + r.w * .96, r.y + r.h * .6], [r.x + r.w * trim, r.y + r.h * .6]], [[l.x + l.w * trim, l.y + l.h * .6], [l.x + l.w * .96, l.y + l.h * .6]]];
	}
	faceProfileFor(manifest) {
		if (!this.skull.active) return null;
		const part = this.parts.find((p) => p.role === Role.FACE_BASE && p.alpha && !p.meta.roleAs);
		if (!part?.alpha) return null;
		const c = this.faceProfileCache;
		if (c && c.part === part && c.span === this.poseSpan) return c.profile;
		this.skull.prepare(manifest, this.poseSpan, 0, 0);
		const profile = this.skull.buildProfile(part.alpha, part.meta.bounds);
		this.skull.prepare(manifest, this.poseSpan, this.fTurnX, this.fTurnY);
		this.faceProfileCache = {
			part,
			span: this.poseSpan,
			profile
		};
		return profile;
	}
	fairRowsCache = null;
	fairRowsFor() {
		const profile = this.skull.profile, part = this.faceProfileCache?.part;
		if (!profile || !part?.alpha) return null;
		if (this.fairRowsCache?.profile !== profile) this.fairRowsCache = {
			profile,
			rows: this.skull.buildFairRows(part.alpha, part.meta.bounds)
		};
		return this.fairRowsCache.rows;
	}
	/** Projects the painted nose tip the same way the nose part is deformed. */
	setNoseUniforms(manifest) {
		const gl = this.gl;
		if (this.noseRest?.manifest !== manifest) {
			const nose = manifest.parts.find((p) => p.id === "nose");
			this.noseRest = nose ? {
				manifest,
				x: nose.bounds.x + nose.bounds.w / 2,
				y: nose.bounds.y + nose.bounds.h * .6
			} : {
				manifest,
				x: NaN,
				y: NaN
			};
		}
		const rest = this.noseRest;
		if (!Number.isFinite(rest.x)) {
			gl.uniform3f(this.uNose, 0, 0, 0);
			return;
		}
		const role = this.skullRole;
		this.skullRole = Role.NOSE;
		this.applyHeadTransformInPlace(rest.x, rest.y + noseWrinkleLiftY(this.fSneer), .88, .78, .04, true);
		this.skullRole = role;
		const grown = this.bodyShift.project(this.tmpX, this.tmpY, this.xy);
		const angle = this.skull.eyeAngle + Math.atan2(this.fSinHeadRoll, this.fCosHeadRoll);
		gl.uniform3f(this.uNose, this.xy[0], this.xy[1], this.poseSpan * grown);
		gl.uniform2f(this.uNoseAxis, Math.cos(angle), Math.sin(angle));
	}
	locks = new FrontHair();
	prepareLocks(anchors, p) {
		const locks = this.locks, span = this.poseSpan;
		locks.active = this.skull.active && !!span && anchors.hasBangsBounds && this.skull.solid?.hairRoundness !== void 0 && !!this.renderConfig.frontHairUnified;
		if (!locks.active) return;
		this.prepareTuck();
		locks.prepare(span, p.ParamHairFront, p.ParamHairSide1, p.ParamHairSide2);
		this.readyEyeGuard();
		const g = this.eyeGuard;
		if (!g.ready) return;
		const role = this.skullRole;
		this.skullRole = Role.HAIR_SIDE;
		this.skull.round = true;
		const yaw = Math.min(1, Math.abs(this.fTurnX));
		const turn = yaw < .12 ? yaw * yaw * (2 / .12 - yaw / .0144) : yaw;
		for (let k = 0; k < 2; k++) {
			const sign = k === 0 ? 1 : -1;
			const overlap = span * .13;
			const x = g.restX[k] - sign * overlap, y = g.restY[k] + span * .085;
			locks.swing(x, y, anchors);
			this.applyHeadTransformInPlace(x + locks.dx, y + locks.dy, 0, 0, 0);
			const gap = ((this.tmpX - g.liveX[k]) * this.fCosHeadRoll + (this.tmpY - g.liveY[k]) * this.fSinHeadRoll) * sign;
			const want = -overlap * g.width[k] * (1 - .68 * turn) + EYE_CLEAR_TURN * span * turn;
			locks.setGuard(k, x, y, want - gap, turn);
		}
		this.skull.round = false;
		this.skullRole = role;
	}
	relaxHairInPlace(restY, restX) {
		if (!this.hangSpan) return;
		const below = Math.max(0, restY - this.fNeckBase0Y);
		const hang = this.renderConfig.hairHang;
		if (hang === void 0) {
			const weight = Math.min(1, below / (2 * this.hangSpan));
			this.tmpX += below * this.fSinHeadRoll * weight * .58;
			this.tmpY += below * (1 - this.fCosHeadRoll) * weight * .58;
			return;
		}
		const weight = Math.min(1, below / (4 * this.hangSpan));
		const w = hang * (restX !== void 0 && this.skull.rear.active ? releaseTilt(restX - this.fHeadBase0X, restY - this.fHeadBase0Y, this.hangSpan) : weight * weight * (3 - 2 * weight));
		this.rotate2DInPlace(this.tmpX, this.tmpY, this.fLiveHeadPivotX, this.fLiveHeadPivotY, -this.fHeadOwnRoll * w);
	}
	/**
	* render.frontHairUnified: bangs and side locks as one head of hair. Every point moves by the
	* same function of its height (one sway, one depth), so where a side lock meets the bangs
	* both layers move together and nothing slides or doubles.
	*/
	frontHairInPlace(x, y, bx0, by0, anchors, p, groupX = NaN, stiffAt, partId) {
		if (this.locks.active) {
			this.locks.swing(bx0, by0, anchors);
			this.placeOnCrown(x + this.locks.dx, y + this.locks.dy, bx0, by0, stiffAt, partId);
			const clearance = this.locks.clearance(bx0, by0);
			this.tmpX += clearance * this.fCosHeadRoll;
			this.tmpY += clearance * this.fSinHeadRoll;
			if (this.tuck.on) this.tuckHairInPlace();
			this.relaxHairInPlace(by0);
			return;
		}
		const onL = bx0 > anchors.bangsCx ? anchors.hasSideHairL : !anchors.hasSideHairR;
		const lockTop = onL ? anchors.sideHairLTopY : anchors.sideHairRTopY;
		const lockH = onL ? anchors.sideHairLH : anchors.sideHairRH;
		const t = Math.max(0, Math.min(1, (by0 - lockTop) / lockH));
		const tf = anchors.hasBangsBounds ? Math.max(0, Math.min(1, (by0 - anchors.bangsTopY) / anchors.bangsH)) : t;
		const off = anchors.hasBangsBounds ? Math.abs(bx0 - anchors.bangsCx) / anchors.bangsHalfW : 1.2;
		const e0 = Math.max(0, Math.min(1, (off - .45) / .75));
		const beside = e0 * e0 * (3 - 2 * e0);
		const rise = Math.min(1, t / .7);
		const wide = 1 + .3 * Math.max(0, Math.min(1, off - 1));
		const lockX = (p.ParamHairSide1 * 11 * rise * rise * (3 - 2 * rise) + p.ParamHairSide2 * 22 * t * t) * wide;
		const fringeX = p.ParamHairFront * 9 * Math.pow(tf, 1.6);
		const swayX = fringeX + (lockX - fringeX) * beside;
		const liftY = -Math.abs(p.ParamHairSide2) * 5 * t * t * beside;
		const hx = x + swayX, hy = y + liftY;
		const rootW = hairRootWeight(anchors.hairRoots, by0, t);
		if (!this.skull.active || !anchors.hasBangsBounds) {
			this.applyHairTransformInPlace(hx, hy, rootW, .82, .8, .05);
			this.relaxHairInPlace(by0);
			return;
		}
		const pin = this.renderConfig.hairRootPin;
		if (this.skull.solid) {
			this.placeOnCrown(hx, hy, bx0, by0, stiffAt, partId);
			if (this.poseSpan) this.clearEyesInPlace(bx0, by0, beside, 0, wide);
			this.relaxHairInPlace(by0);
			return;
		}
		const yRef = anchors.bangsTopY + .8 * anchors.bangsH;
		let k = 1;
		if (pin) k = Math.max(0, (by0 - pin.at[1]) / Math.max(1, yRef - pin.at[1]));
		const fringe = groupX === groupX;
		this.skull.round = !!pin?.arc;
		const hang = by0 >= yRef && !fringe;
		if (hang && !pin?.arc) this.frontFieldInPlace(hx, hy, bx0, rootW, anchors);
		else {
			const yRead = hang ? hy : yRef;
			this.frontFieldInPlace(hx, yRead, bx0, rootW, anchors);
			const drop = yRead - hy;
			const refX = this.tmpX - hx + drop * this.fSinHeadRoll, refY = this.tmpY - yRead - drop * (this.fCosHeadRoll - 1);
			let rootX = refX, rootY = refY;
			if (pin) {
				this.crownSeatInPlace(hx, hy, pin);
				rootX = this.tmpX - hx;
				rootY = this.tmpY - hy;
			}
			if (pin?.arc) {
				const top = pin.edge ? polylineY(pin.edge, bx0) : anchors.bangsTopY;
				const end = anchors.bangsTopY + ARC_END * anchors.bangsH;
				const t = Math.max(0, Math.min(1, (by0 - top) / Math.max(1, end - top)));
				const q = (t < CROWN_EASE ? t * t / (2 * CROWN_EASE) : t - CROWN_EASE / 2) / (1 - CROWN_EASE / 2);
				const bow = pin.arc * q * (2 - q) + (1 - pin.arc) * t;
				const turn = Math.min(1, Math.abs(this.fAx) * 2);
				const down = hang ? 1 : k + Math.max(0, t - k) * turn;
				const a = this.skull.eyeAngle, cr = this.fCosHeadRoll, sr = this.fSinHeadRoll;
				const ex = Math.cos(a) * cr - Math.sin(a) * sr, ey = Math.cos(a) * sr + Math.sin(a) * cr;
				const dx = refX - rootX, dy = refY - rootY;
				const across = (dx * ex + dy * ey) * bow, along = (dy * ex - dx * ey) * down;
				this.tmpX = hx + rootX + ex * across - ey * along;
				this.tmpY = hy + rootY + ey * across + ex * along;
			} else {
				this.tmpX = hx + rootX + (refX - rootX) * k;
				this.tmpY = hy + rootY + (refY - rootY) * k;
			}
		}
		this.skull.round = false;
		if (groupX === groupX && this.poseSpan) {
			const lag = Math.min(1, Math.abs(groupX - anchors.bangsCx) / anchors.bangsHalfW);
			this.tmpX -= STRAND_GROUP_LAG * this.poseSpan * this.fAx * lag * Math.min(1, k);
		}
		if (this.poseSpan) this.clearEyesInPlace(bx0, by0, beside, fringe ? Math.min(1, k) : 0, wide);
		this.relaxHairInPlace(by0);
	}
	/**
	* The front hair's turn at a point: the front of a dome over the fringe, the side of the
	* head toward the side locks, chosen by where the point lies (not by its layer), so where a
	* side lock overlaps the fringe both move alike.
	*/
	frontFieldInPlace(x, y, bx0, rootW, anchors) {
		const role = this.skullRole;
		this.skullRole = Role.HAIR_SIDE;
		this.applyHairTransformInPlace(x, y, rootW, .82, .8, .05);
		const sx = this.tmpX, sy = this.tmpY;
		this.skullRole = Role.HAIR_BANGS;
		this.applyHairTransformInPlace(x, y, rootW, .82, .8, .05);
		this.skullRole = role;
		const e = Math.max(0, Math.min(1, (Math.abs(bx0 - anchors.bangsCx) / anchors.bangsHalfW - .45) / .75));
		const side = e * e * (3 - 2 * e);
		this.tmpX += (sx - this.tmpX) * side;
		this.tmpY += (sy - this.tmpY) * side;
	}
	/** The live jaw corner the near front hair goes in with (faceTurn.place.jaw.hair). */
	tuck = {
		on: false,
		x: 0,
		y: 0,
		c: 1,
		s: 0,
		at: /* @__PURE__ */ new Float32Array(2)
	};
	prepareTuck() {
		const t = this.tuck;
		t.on = this.skull.active && this.skull.jawCorner(t.at);
		if (!t.on) return;
		const role = this.skullRole, keepX = this.tmpX, keepY = this.tmpY;
		this.skullRole = Role.FACE_BASE;
		this.applyHeadTransformInPlace(t.at[0], t.at[1], 0, 0, 0);
		this.skullRole = role;
		const a = this.skull.eyeAngle;
		t.c = Math.cos(a) * this.fCosHeadRoll - Math.sin(a) * this.fSinHeadRoll;
		t.s = Math.sin(a) * this.fCosHeadRoll + Math.cos(a) * this.fSinHeadRoll;
		this.skull.jawTuck(0, 0, t.at);
		t.x = this.tmpX - (t.at[0] * t.c - t.at[1] * t.s);
		t.y = this.tmpY - (t.at[0] * t.s + t.at[1] * t.c);
		this.tmpX = keepX;
		this.tmpY = keepY;
	}
	/** One field over where the hair lies, so the layers of the front hair never slide apart. */
	tuckHairInPlace() {
		const t = this.tuck, x = (this.tmpX - t.x) / this.poseSpan, y = (this.tmpY - t.y) / this.poseSpan;
		this.skull.jawTuck(x * t.c + y * t.s, y * t.c - x * t.s, t.at);
		this.tmpX += t.at[0] * t.c - t.at[1] * t.s;
		this.tmpY += t.at[0] * t.s + t.at[1] * t.c;
	}
	placeOnCrown(hx, hy, bx0, by0, stiffAt, partId) {
		const pin = this.renderConfig.hairRootPin;
		const role = this.skullRole;
		this.skullRole = Role.HAIR_SIDE;
		this.skull.round = true;
		this.applyHeadTransformInPlace(hx, hy, 0, 0, 0);
		if (stiffAt) {
			const sx = this.tmpX, sy = this.tmpY;
			this.applyHeadTransformInPlace(stiffAt[0], stiffAt[1], 0, 0, 0);
			const ox = hx - stiffAt[0], oy = hy - stiffAt[1], c = this.fCosHeadRoll, s = this.fSinHeadRoll;
			this.tmpX = (sx + this.tmpX + ox * c - oy * s) / 2;
			this.tmpY = (sy + this.tmpY + ox * s + oy * c) / 2;
		}
		this.skull.round = false;
		this.skullRole = role;
		const join = this.renderConfig.headSolid?.headwear?.join;
		if (join && pin && partId === join.part) {
			const w = 1 - .5 * smoothstep01(.25, 1, Math.hypot(bx0 - join.at[0], by0 - join.at[1]) / join.reach);
			const sx = this.tmpX, sy = this.tmpY;
			this.crownSeatInPlace(hx, hy, pin);
			this.tmpX = sx + (this.tmpX - sx) * w;
			this.tmpY = sy + (this.tmpY - sy) * w;
		}
	}
	/** render.hairRootPin: where a point riding rigidly with the crown seat goes (tmpX, tmpY). */
	crownSeatInPlace(x, y, pin) {
		const role = this.skullRole;
		const worn = this.renderConfig.headSolid?.headwear;
		const at = pin.at;
		this.skull.anchorAt(at[0], at[1], 0, false);
		if (worn) this.skull.anchorDepth = worn.depth / this.poseSpan;
		this.skullRole = HEAD_ANCHOR_ROLE[pin.kind];
		this.applyHeadTransformInPlace(x, y, 0, 0, 0);
		this.skull.clearAnchor();
		this.skullRole = role;
	}
	/**
	* Accumulate caster coverage once in the reusable clip mask
	* target. Drawing-space projection includes contributors just outside the
	* cropped view. The stencil prevents overlapping locks darkening twice.
	*/
	drawSoftCast(receivers, casters, alpha, soft, color, offset) {
		const gl = this.gl;
		const dx = this.cachedViewportW, dy = this.cachedViewportH;
		const proj = this.castTransform;
		const crown = receivers === this.layers.crown;
		const group = crown || receivers === this.layers.backHairUnder;
		const radius = (crown ? this.renderConfig.headSolid?.headwear?.shape?.contact : group ? this.renderConfig.backHairShadow : this.renderConfig.neckShadow)?.soft ?? soft;
		castProjection(proj, this.cachedCanvasW, this.cachedCanvasH, dx, dy, this.cachedZoom, this.cachedPanX, this.cachedPanY, radius);
		this.beginMask(dx, dy);
		gl.uniform4fv(this.uCast, proj);
		const ramp = crown ? this.renderConfig.headSolid?.headwear?.shape?.contact?.ramp : void 0;
		gl.uniform2f(this.uCastRamp, ramp?.[0] ?? 0, ramp?.[1] ?? 0);
		const off = [0, 0];
		for (const caster of casters) {
			const a = liveAlpha(caster);
			if (a > .002 && offset(caster, off)) this.drawPartMesh(caster, a, 0, 0, 0, 10, off[0], off[1]);
		}
		this.bindMask();
		gl.uniform2f(this.uCastStep, proj[0] * soft * .62, proj[1] * soft * .62);
		gl.uniform3f(this.uShadowCol, ...color);
		if (group) {
			this.setStencilTest(true);
			gl.clear(gl.STENCIL_BUFFER_BIT);
			gl.stencilFunc(gl.EQUAL, 0, 255);
			gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
		}
		this.setBlend(true, gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
		for (const part of receivers) if (liveAlpha(part) > .002) this.drawPartMesh(part, alpha, 0, 0, 0, group ? 11 : 12);
		this.setBlend(true, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		if (group) this.setStencilTest(false);
		this.endClip();
		gl.uniform3f(this.uShadowCol, ...FRINGE_SHADOW_COLOR);
	}
	/**
	* Casts the live silhouettes of `casters` onto `receivers`, clipped to them, as a soft shadow:
	* a ring of taps `soft` px wide, each pixel darkened once however many casters and taps
	* cover it. `offset` gives each caster's offset (false: it casts nothing).
	*/
	drawCastShadow(receivers, casters, alpha, soft, color, offset) {
		const gl = this.gl;
		if (this.renderConfig.light?.softCast && soft > 0) {
			this.drawSoftCast(receivers, casters, alpha, soft, color, offset);
			return;
		}
		const off = [0, 0];
		this.setStencilTest(true);
		gl.uniform3f(this.uShadowCol, color[0], color[1], color[2]);
		const taps = soft > 0 ? BACK_SHADOW_TAPS : BACK_SHADOW_CENTER;
		gl.clear(gl.STENCIL_BUFFER_BIT);
		this.setColorMask(false);
		gl.stencilFunc(gl.ALWAYS, 255, 255);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
		for (const receiver of receivers) if (receiver.meta.visible) this.drawPartMesh(receiver, 1, 0, 0, 0, 2);
		this.setColorMask(true);
		for (let ti = 0; ti < taps.length; ti += 3) {
			const tx = taps[ti] * soft;
			const ty = taps[ti + 1] * soft;
			const ta = alpha * taps[ti + 2];
			gl.stencilFunc(gl.LESS, 254 - ti / 3, 255);
			for (const caster of casters) {
				const a = caster.meta.visible ? caster.liveOpacity : 0;
				if (a <= .002 || !offset(caster, off)) continue;
				this.drawPartMesh(caster, ta * a, 0, 0, 0, 3, off[0] + tx, off[1] + ty);
			}
		}
		gl.uniform3f(this.uShadowCol, ...FRINGE_SHADOW_COLOR);
		this.setStencilTest(false);
	}
	/**
	* Keeps front hair off the eyes. At rest the art decides how the hair frames them; when the
	* head turns the eyes travel further than the hair beside them, and a swinging lock adds to
	* it. So a lock level with an eye is eased outward by whatever it has gained on the eye's
	* outer corner, plus a little more on a turn, and fringe tips are lifted by whatever they
	* have dropped toward the lashes. Above and below the eye the push fades out along the strand.
	*/
	clearEyesInPlace(bx0, by0, beside, tips, wide) {
		const g = this.eyeGuard;
		if (!g.ready) this.readyEyeGuard();
		if (!g.ready) return;
		const side = bx0 > g.midX ? 0 : 1, out = side ? -1 : 1;
		const hx = this.tmpX, hy = this.tmpY, c = this.fCosHeadRoll, s = this.fSinHeadRoll;
		const relX = (hx - g.liveX[side]) * c + (hy - g.liveY[side]) * s;
		let px = 0, py = 0;
		if (beside > 0) {
			const turn = Math.min(1, Math.abs(this.fAx) * 1.3);
			const a = out * (bx0 - g.restX[side]);
			const gained = (a < 0 ? a * g.width[side] * (1 - .75 * turn) : a * (1 - .45 * turn)) + EYE_CLEAR_TURN * this.poseSpan * turn - out * relX;
			const d = Math.abs(by0 - g.restY[side]) / this.poseSpan;
			const near = Math.max(0, Math.min(1, (1.15 - d) / .8));
			if (gained > 0) px = out * gained * near * near * (3 - 2 * near) * beside * (1 - (wide - 1) * 1.6);
		}
		if (tips > 0) {
			const drop = (k) => -(hx - g.liveX[k]) * s + (hy - g.liveY[k]) * c - (by0 - g.restY[k]);
			const m = Math.max(0, Math.min(1, (bx0 - g.restX[1]) / (g.restX[0] - g.restX[1])));
			const left = drop(1), dropped = left + (drop(0) - left) * m * m * (3 - 2 * m);
			if (dropped > 0) py = -dropped * tips * tips * (1 - beside);
			const far = smoothstep01(-.45, .05, (bx0 - g.midX) * Math.sign(this.fAx) / this.poseSpan);
			const bow = Math.max(0, -this.fAy) * Math.abs(this.fAx);
			const low = by0 - g.restY[this.fAx > 0 ? 0 : 1] + .2 * this.poseSpan;
			if (low > 0) py -= FAR_EYE_LIFT * low * bow * far;
		}
		this.tmpX = hx + px * c - py * s;
		this.tmpY = hy + px * s + py * c;
	}
	/** Where the outer corners of the two eyes are this frame (0: the eye on the right of the canvas). */
	eyeGuard = {
		ready: false,
		midX: 0,
		restX: [0, 0],
		restY: [0, 0],
		liveX: [0, 0],
		liveY: [0, 0],
		width: [1, 1]
	};
	readyEyeGuard() {
		const g = this.eyeGuard, l = this.partMap.get("eye_L_lashes_upper")?.meta.bounds, r = this.partMap.get("eye_R_lashes_upper")?.meta.bounds;
		if (!l || !r) return;
		const keepX = this.tmpX, keepY = this.tmpY, role = this.skullRole;
		g.midX = (l.x + l.w + r.x) / 2;
		this.skullRole = Role.EYE_LASHES_UPPER;
		this.skull.eyesFree = true;
		for (const [k, x, y, inner] of [[
			0,
			l.x + l.w,
			l.y + l.h * .6,
			l.x
		], [
			1,
			r.x,
			r.y + r.h * .6,
			r.x + r.w
		]]) {
			this.applyHeadTransformInPlace(inner, y, .72, .68, .05, true);
			const ix = this.tmpX, iy = this.tmpY;
			this.applyHeadTransformInPlace(x, y, .72, .68, .05, true);
			g.width[k] = Math.min(1, Math.hypot(this.tmpX - ix, this.tmpY - iy) / Math.max(1, Math.abs(x - inner)));
			g.restX[k] = x;
			g.restY[k] = y;
			g.liveX[k] = this.tmpX;
			g.liveY[k] = this.tmpY;
		}
		this.skull.eyesFree = false;
		this.skullRole = role;
		this.tmpX = keepX;
		this.tmpY = keepY;
		g.ready = true;
	}
	/** Follow the crown at the root. Hand over to the hanging lengths from jaw to shoulder. */
	blendHairRim(x, y, ry, behind) {
		if (ry < this.fNeckBase0Y + 1.7999999999999998 * this.poseSpan) {
			const t = smoothstep01(-.6, 1.7999999999999998, (ry - this.fNeckBase0Y) / this.poseSpan);
			const bx = this.tmpX, by = this.tmpY;
			const role = this.skullRole;
			this.skullRole = Role.HAIR_SIDE;
			this.skull.outline = true;
			this.skull.behind = behind;
			this.applyHeadTransformInPlace(x, y, 0, 0, 0);
			this.skull.outline = false;
			this.skull.behind = false;
			this.skullRole = role;
			this.tmpX += (bx - this.tmpX) * t;
			this.tmpY += (by - this.tmpY) * t;
		}
	}
	/** Shared projection for the simulated centre lines and their painted meshes. */
	drapeRear(x, y, rx, ry) {
		this.applyHeadTransformInPlace(x, y, 0, 0, 0);
		this.blendHairRim(x, y, ry, false);
		this.relaxHairInPlace(ry, rx);
	}
	projectLength = (x, y, rx, ry, out) => {
		this.drapeRear(x, y, rx, ry);
		out[0] = this.tmpX;
		out[1] = this.tmpY;
	};
	/** Sideways swing of the inner back hair at a rest height: none at the nape, most at its ends. */
	innerBackSway(restY, p) {
		if (!this.poseSpan) return 0;
		const t = Math.max(0, Math.min(1, (restY - this.fNeckBase0Y) / (2.5 * this.poseSpan)));
		return p.ParamHairBack1 * 6 * t * t * (3 - 2 * t) + p.ParamHairBack2 * 9 * t * t;
	}
	/** render.backHairGlobe weights for the back hair's vertices, traced once from its alpha. */
	globeWeights(part) {
		const globe = this.renderConfig.backHairGlobe;
		if (!globe || !part.alpha) return null;
		if (part.globeW) return part.globeW;
		const { w: aw, h: ah, data } = part.alpha;
		const b = part.meta.bounds;
		const left = new Float32Array(ah).fill(NaN), right = new Float32Array(ah).fill(NaN);
		for (let j = 0; j < ah; j++) {
			for (let i = 0; i < aw; i++) if (data[j * aw + i] > 127) {
				left[j] = i;
				break;
			}
			for (let i = aw - 1; i >= 0; i--) if (data[j * aw + i] > 127) {
				right[j] = i;
				break;
			}
		}
		const span = Math.max(1, Math.round(ah * 24 / b.h));
		const edge = (arr, j) => {
			let s = 0, n = 0;
			for (let k = Math.max(0, j - span); k <= Math.min(ah - 1, j + span); k++) if (arr[k] === arr[k]) {
				s += arr[k];
				n++;
			}
			return n ? s / n : NaN;
		};
		const verts = part.basePositions;
		const out = new Float32Array(verts.length / 2);
		for (let k = 0; k < out.length; k++) {
			const j = Math.max(0, Math.min(ah - 1, Math.round((verts[k * 2 + 1] - b.y) / b.h * ah)));
			const l = edge(left, j), r = edge(right, j);
			if (l !== l || r !== r) {
				out[k] = 0;
				continue;
			}
			const xi = (verts[k * 2] - b.x) / b.w * aw;
			const d = Math.min(xi - l, r - xi) * b.w / aw;
			const t = Math.max(0, Math.min(1, d / globe.rim));
			out[k] = t * t * (3 - 2 * t);
		}
		part.globeW = out;
		return out;
	}
	applyHairTransformInPlace(x, y, rootWeight, depthX, depthY, perspective) {
		this.applyHeadTransformInPlace(x, y, depthX + (CROWN_DEPTH_X - depthX) * rootWeight, depthY + (CROWN_DEPTH_Y - depthY) * rootWeight, perspective + (CROWN_PERSPECTIVE - perspective) * rootWeight);
	}
	applyNeckDeformInPlace(xIn, yIn) {
		const neckT = Math.max(0, Math.min(1.4, (this.fNeckCollarY - yIn) / this.fNeckSpan));
		if (neckT <= 1e-4) {
			this.evalBodyPointInPlace(xIn, yIn, 1, true);
			return;
		}
		const clampedT = neckT < 1 ? neckT : 1;
		const smoothW = clampedT * clampedT * (3 - 2 * clampedT);
		const overTab = neckT > 1 ? neckT - 1 : 0;
		let lx = xIn - this.fNeckBase0X;
		let ly = yIn - this.fNeckBase0Y;
		lx *= 1 - overTab * (.14 + Math.abs(this.fAx) * .16);
		const flareUp = this.manifest?.faceTurn?.shape?.neckFlareUp ?? 0;
		if (flareUp && this.fAy > 0) {
			const top = neckT < 1 ? neckT : 1;
			lx *= 1 + flareUp * this.fAy * top * top;
		}
		ly *= 1 + this.fAy * .14 * clampedT;
		lx += this.fNeckFollowX * smoothW;
		const localBend = this.fNeckRoll * smoothW + this.fAzRad * .36 * overTab;
		this.rotate2DInPlace(lx, ly, 0, 0, localBend);
		const bxLocal = this.tmpX;
		const byLocal = this.tmpY;
		this.rotate2DInPlace(bxLocal, byLocal, 0, 0, this.fLiveBodyRollAtNeck * (1 - this.fNeckUpright * smoothW));
		this.tmpX += this.fLiveNeckBaseX;
		this.tmpY += this.fLiveNeckBaseY + this.fNeckPitchY * smoothW;
		if (this.skull.active && !this.neckJoin) {
			const overlap = Math.max(0, Math.min(1, (this.fNeckCollarY - yIn) / (this.poseSpan * .72)));
			const bend = Math.abs(this.fAx) * .1 + Math.max(0, this.fAy) * .24 + Math.abs(this.fAzRad) * .09;
			this.tmpX += overlap * this.fAx * this.poseSpan * .115;
			this.tmpY -= overlap * bend * this.poseSpan;
		}
		if (this.fCollarPinned && smoothW < 1) {
			const nx = this.tmpX, ny = this.tmpY;
			this.evalBodyPointInPlace(xIn, yIn, 1, true);
			this.tmpX += (nx - this.tmpX) * smoothW;
			this.tmpY += (ny - this.tmpY) * smoothW;
		}
	}
	/**
	* Computes all frame-constant FK pivots, expression scalars, and shared 4x4 Bezier warp grids
	* ONCE per frame instead of 117x per frame — zero closures, zero allocations.
	*/
	prepareFrameKinematics(p, manifest, anchors, timeSec, turnOn) {
		const W = manifest.canvasWidth;
		const H = manifest.canvasHeight;
		this.fTurnOn = turnOn;
		this.fTimeSec = timeSec;
		this.fAx = p.ParamAngleX / 30;
		this.fAy = p.ParamAngleY / 30;
		const parallax = turnOn && manifest.head9Axis && this.head9AxisDeformers.length > 0 ? manifest.head9Axis.parallaxScale : 1;
		this.fTurnX = this.fAx * parallax;
		this.fTurnY = this.fAy * parallax;
		for (let di = 0; di < this.head9AxisDeformers.length; di++) {
			const def = this.head9AxisDeformers[di];
			def.active = turnOn && evalKeyformsInto(def.keyforms, p, def.liveDx, def.liveDy);
			if (def.rotation) {
				if (turnOn) evalKeyformsRotationInto(def.keyforms, p, def.rot);
				else {
					def.rot[0] = 0;
					def.rot[1] = 1;
				}
			}
			if (turnOn) for (let bi = 0; bi < def.blends.length; bi++) {
				const b = def.blends[bi];
				if (evalKeyformsInto(b, p, def.blendDx, def.blendDy)) {
					for (let k = 0; k < def.liveDx.length; k++) {
						def.liveDx[k] += def.blendDx[k];
						def.liveDy[k] += def.blendDy[k];
					}
					def.active = true;
				}
				if (def.rotation) {
					evalKeyformsRotationInto(b, p, def.blendRot);
					def.rot[0] += def.blendRot[0];
					def.rot[1] += def.blendRot[1] - 1;
				}
			}
			if (def.rotation && (def.rot[0] !== 0 || def.rot[1] !== 1)) def.active = true;
			let srcDx = def.liveDx;
			let srcDy = def.liveDy;
			if (def.sampleDx && def.sampleDy) {
				for (let k = 0; k < 16; k++) {
					evalCubicWarpDeltaInto(k % 4 / 3, Math.floor(k / 4) / 3, def.liveDx, def.liveDy, this.warpOut);
					def.sampleDx[k] = this.warpOut[0];
					def.sampleDy[k] = this.warpOut[1];
				}
				srcDx = def.sampleDx;
				srcDy = def.sampleDy;
			}
			updateHead9AxisDeformerState(this.head9AxisStates, di, srcDx, srcDy, def.rot[0], def.rot[1], this.h9MapOut);
		}
		this.fAzRad = p.ParamAngleZ * Math.PI / 180;
		this.fBx = p.ParamBodyAngleX / 15;
		this.fBy = p.ParamBodyAngleY / 10;
		this.fBzRad = p.ParamBodyAngleZ * Math.PI / 180;
		this.fBreath = p.ParamBreath;
		this.fBodyPivotX = W * .5;
		this.fBodyPivotY = H * .88;
		this.fNeckBase0X = anchors.neckBase0X;
		this.fNeckBase0Y = anchors.neckBase0Y;
		const collarTop = this.renderConfig.collarTop;
		this.fCollarPinned = collarTop !== void 0;
		this.fLashBend = this.renderConfig.lashBend === true;
		this.fMouthLine = this.renderConfig.mouthLine === true;
		this.fChestTopY = anchors.neckBase0Y + 8;
		this.fNeckCollarY = collarTop !== void 0 ? collarTop * H : this.fChestTopY;
		this.fHeadBase0X = anchors.headBase0X;
		this.fHeadBase0Y = anchors.headBase0Y;
		this.fNeckSpan = Math.max(24, this.fNeckCollarY - this.fHeadBase0Y);
		this.fUpperSpan = Math.max(1, this.fBodyPivotY - this.fHeadBase0Y);
		this.bodyShift.set(p.ParamBodyPosX, p.ParamBodyPosY, p.ParamBodyPosZ, W, H, this.fBodyPivotX, this.fBodyPivotY, this.fNeckBase0Y, this.fUpperSpan);
		const eyeSpan = Math.max(40, Math.min(120, Math.hypot(manifest.eyeLCenter[0] - manifest.eyeRCenter[0], manifest.eyeLCenter[1] - manifest.eyeRCenter[1])));
		this.poseSpan = manifest.faceTurn ? eyeSpan : 0;
		this.hangSpan = this.poseSpan || (this.renderConfig.hairHang !== void 0 ? eyeSpan : 0);
		this.neckJoin = manifest.faceTurn?.neckJoin;
		this.skull.prepare(manifest, this.poseSpan, this.fTurnX, this.fTurnY);
		const hs = this.renderConfig.headSolid;
		this.skull.solid = hs && this.poseSpan ? this.skull.solidFrom(hs) : null;
		const depth = this.renderConfig.backHairGlobe?.drapeDepth;
		this.skull.rear.prepare(this.skull.solid && depth ? depth / this.poseSpan : 0, this.fTurnX, this.fTurnY, this.skull.solid?.turn ?? 0);
		this.skull.crownUp = this.renderConfig.hairRootPin?.arc ? CROWN_UP_TURN : 0;
		this.skull.profile = this.faceProfileFor(manifest);
		this.skull.eyeEnds = this.eyeEndsFor();
		this.shoulderLift = this.poseSpan * .06 * this.fAy * (1 - .65 * Math.min(1, Math.abs(this.fBy))) * (this.renderConfig.shoulderLift ?? 1);
		this.skull.pivotU = this.poseSpan ? .075 * this.fTurnX : 0;
		this.shoulderSlope = this.fAzRad * .135 * (1 - Math.min(1, Math.abs(this.fBzRad) * 4));
		this.evalBodyPointInPlace(this.fNeckBase0X, this.fNeckBase0Y, 1, true, true);
		this.fLiveNeckBaseX = this.tmpX;
		this.fLiveNeckBaseY = this.tmpY;
		const neckBaseUWRaw = (this.fBodyPivotY - this.fNeckBase0Y) / this.fUpperSpan;
		const neckRollW = .32 + .68 * (neckBaseUWRaw < 0 ? 0 : neckBaseUWRaw > 1.05 ? 1.05 : neckBaseUWRaw);
		this.fLiveBodyRollAtNeck = this.fBzRad * .52 * (neckRollW < 1 ? neckRollW : 1) * (this.poseSpan ? BODY_ROLL_SWING : 1);
		this.fNeckUpright = this.poseSpan ? 1 : 0;
		const bodyRollAtHead = this.fLiveBodyRollAtNeck * (1 - this.fNeckUpright);
		this.fNeckRoll = this.fAzRad * .32;
		this.fNeckFollowX = this.fAx * (this.skull.active ? this.poseSpan * .035 : 6.5);
		this.skull.neckU = this.poseSpan ? this.fNeckFollowX / this.poseSpan : 0;
		const neckUp = manifest.faceTurn?.shape?.neckUp ?? 0;
		const neckLenScale = 1 + this.fAy * (this.skull.active ? .08 : .14) + neckUp * Math.max(0, this.fAy);
		const neckVecX = this.fHeadBase0X - this.fNeckBase0X + this.fNeckFollowX;
		const neckVecY = (this.fHeadBase0Y - this.fNeckBase0Y) * neckLenScale;
		this.skull.neckV = this.poseSpan ? ((this.fHeadBase0Y - this.fNeckBase0Y) * (neckLenScale - 1) - this.shoulderLift) / this.poseSpan : 0;
		this.rotate2DInPlace(this.fLiveNeckBaseX + neckVecX, this.fLiveNeckBaseY + neckVecY, this.fLiveNeckBaseX, this.fLiveNeckBaseY, bodyRollAtHead + this.fNeckRoll);
		this.fNeckPitchY = this.poseSpan * BODY_PITCH_NECK * this.fBy;
		this.fLiveHeadPivotX = this.tmpX;
		this.fLiveHeadPivotY = this.tmpY + this.fNeckPitchY;
		const totalHeadRoll = bodyRollAtHead + this.fAzRad * (this.poseSpan ? .65 : .78);
		this.fCosHeadRoll = Math.cos(totalHeadRoll);
		this.fSinHeadRoll = Math.sin(totalHeadRoll);
		this.fHeadOwnRoll = totalHeadRoll - bodyRollAtHead;
		this.fOpenL = Math.max(0, Math.min(1.25, p.ParamEyeLOpen));
		this.fOpenR = Math.max(0, Math.min(1.25, p.ParamEyeROpen));
		this.fSmileL = Math.max(0, Math.min(1, p.ParamEyeLSmile));
		this.fSmileR = Math.max(0, Math.min(1, p.ParamEyeRSmile));
		this.look[0] = eyeGaze(p.ParamEyeBallX, p.ParamEyeBallDiffX, true);
		this.look[1] = eyeGaze(p.ParamEyeBallY, p.ParamEyeBallDiffY, true);
		this.look[2] = eyeGaze(p.ParamEyeBallX, p.ParamEyeBallDiffX, false);
		this.look[3] = eyeGaze(p.ParamEyeBallY, p.ParamEyeBallDiffY, false);
		this.fStarry = Math.max(0, Math.min(1, p.ParamEyeStarry));
		const hasVisibleTongueOut = this.layers.tongueOut.some((part) => ownAlpha(part) > 0);
		this.tongue.set(p.ParamMouthTongueOut, hasVisibleTongueOut);
		this.fMouthOpen = Math.max(unit01(p.ParamMouthOpenY), this.tongue.mouthOpenFloor);
		this.fMouthForm = Math.max(-1, Math.min(1, p.ParamMouthForm));
		this.fMouthFunnel = Math.max(0, Math.min(1, p.ParamMouthFunnel));
		this.fMouthPucker = Math.max(0, Math.min(1, p.ParamMouthPucker));
		this.fMouthX = Math.max(-1, Math.min(1, p.ParamMouthX));
		this.fine.set(this.fMouthOpen, this.fMouthFunnel, this.fMouthPucker, p.ParamMouthPress, p.ParamMouthShrug, p.ParamMouthUpperUp, p.ParamMouthLowerDown);
		this.fSneer = unit01(p.ParamNoseSneer);
		this.fCheekPuff = Math.max(0, Math.min(1, p.ParamCheekPuff));
		const bend = this.fLashBend && this.renderConfig.smileBend === true;
		this.lidL.prepare(bend && !!this.lidEdges(true), this.fOpenL, this.fSmileL, this.lidAway(true), this.skull.eyeAngle);
		this.lidR.prepare(bend && !!this.lidEdges(false), this.fOpenR, this.fSmileR, this.lidAway(false), this.skull.eyeAngle);
		this.fSmileClosedL = !this.lidL.active && this.fSmileL > .76 && this.fOpenL < .45 ? (this.fSmileL - .76) / .24 : 0;
		this.fSmileClosedR = !this.lidR.active && this.fSmileR > .76 && this.fOpenR < .45 ? (this.fSmileR - .76) / .24 : 0;
		this.fClosedFactorL = Math.max(this.fOpenL < .32 ? (.32 - this.fOpenL) / .32 : 0, this.fSmileClosedL);
		this.fClosedFactorR = Math.max(this.fOpenR < .32 ? (.32 - this.fOpenR) / .32 : 0, this.fSmileClosedR);
		const openT = smoothstep01(.1, .16, this.fMouthOpen);
		this.fOpenAlpha = openT;
		this.fClosedMouthAlpha = 1 - openT;
		const seam = this.renderConfig.lipSeam;
		if (seam) {
			this.lips.prepare(seam, this.fMouthOpen, this.fMouthForm, this.fMouthPucker, this.fMouthFunnel, this.fMouthX, this.fine);
			this.fOpenAlpha = this.lips.openAlpha;
			this.fClosedMouthAlpha = this.lips.closedAlpha;
		}
		const poutDriver = Math.max(this.fMouthPucker, this.fMouthFunnel);
		const hasPout = this.layers.pout.some((part) => ownAlpha(part) > 0);
		this.fPoutBlend = computePoutBlend(poutDriver, this.tongue.poutKeep, hasPout);
		this.fCavityShown = mouthCavityDrawn(this.layers.cavity, ownAlpha, this.fOpenAlpha, this.fPoutBlend);
		this.tongue.plan(this.layers.cavity, this.layers.tongue, this.layers.tongueOut, ownAlpha, liveAlpha);
		const fineScale = this.fine.weigh(-.14, -.1, .08, .06);
		this.fMouthScaleX = this.layout.authoredMouth ? .86 + this.fMouthForm * .28 - this.fMouthFunnel * .32 - this.fMouthPucker * .38 + fineScale : computeMouthScaleX(this.fMouthForm, this.fMouthFunnel, this.fMouthPucker, fineScale, hasPout);
		this.fMouthScaleY = this.fine.heightScale;
		this.fMouthShiftX = this.fMouthX * 7.5;
		this.fTailTravelActive = Math.abs(p.ParamTailSway) > .002;
		const bust = manifest.bust;
		const bustX = p.ParamBustX || 0;
		const bustY = p.ParamBustY || 0;
		if (bust && bust.amount > 0 && Math.abs(bustX) + Math.abs(bustY) > 1e-4) {
			const amt = Math.min(1.5, bust.amount);
			this.fBustActive = true;
			this.fBustLX = bust.left[0];
			this.fBustLY = bust.left[1];
			this.fBustRX = bust.right[0];
			this.fBustRY = bust.right[1];
			this.fBustRx = bust.radius[0];
			this.fBustRy = bust.radius[1];
			this.fBustInvRx = 1 / bust.radius[0];
			this.fBustInvRy = 1 / bust.radius[1];
			this.fBustDX = bustX * bust.radius[0] * .2 * amt;
			this.fBustDY = bustY * bust.radius[1] * .26 * amt;
			this.fBustSquash = bustY * .09 * amt;
		} else this.fBustActive = false;
		this.faceWarpDx.fill(0);
		this.faceWarpDy.fill(0);
		const puffX = this.fCheekPuff * 12;
		const jawDrop = this.fMouthOpen * 5.8 + this.fine.weigh(0, -2.2, 0, 2.4);
		const midFaceLift = 0 - this.fSneer * 2 - this.fine.weigh(0, 0, 1.1, 0);
		const turnCheek = this.skull.active ? 0 : this.fTurnX * 6.2;
		this.faceWarpDx[8] = -puffX + turnCheek * .65;
		this.faceWarpDx[9] = -puffX * .3 + turnCheek;
		this.faceWarpDx[10] = puffX * .3 + turnCheek;
		this.faceWarpDx[11] = puffX + turnCheek * .65;
		this.faceWarpDy[8] = this.fCheekPuff * 2.5;
		this.faceWarpDy[9] = this.faceWarpDy[10] = midFaceLift;
		this.faceWarpDy[11] = this.fCheekPuff * 2.5;
		this.faceWarpDx[12] = -puffX * .4 + turnCheek * .22;
		this.faceWarpDx[13] = turnCheek * .18;
		this.faceWarpDx[14] = turnCheek * .18;
		this.faceWarpDx[15] = puffX * .4 + turnCheek * .22;
		this.faceWarpDy[13] = jawDrop;
		this.faceWarpDy[14] = jawDrop;
		this.backHairWarpDx.fill(0);
		this.backHairWarpDy.fill(0);
		const s1 = p.ParamHairBack1 * 19;
		const s2 = p.ParamHairBack2 * 36;
		const breathSpread = this.fBreath * 5.2;
		for (let c = 0; c < 4; c++) {
			const side = (c - 1.5) / 1.5;
			this.backHairWarpDx[4 + c] = s1 * .5;
			this.backHairWarpDx[8 + c] = s1 * .95 + side * breathSpread * .5;
			this.backHairWarpDx[12 + c] = s2 + side * breathSpread;
			this.backHairWarpDy[8 + c] = -Math.abs(s1) * .14;
			this.backHairWarpDy[12 + c] = -Math.abs(s2) * .19;
		}
		const prevRole = this.skullRole;
		this.skullRole = Role.BACK_HAIR_WARP;
		for (const strand of this.layers.strands) {
			strand.update([p.ParamHairBack1, p.ParamHairBack2], [p.ParamHairBackOut1 ?? 0, p.ParamHairBackOut2 ?? 0], this.innerBackSway(strand.spec.path[0][1], p), this.xy);
			if (this.skull.rear.active) strand.constrain(this.projectLength, this.poseSpan, this.xy);
		}
		this.skullRole = prevRole;
		this.eyeGuard.ready = false;
		this.prepareLocks(anchors, p);
		const reach = manifest.faceTurn?.fairOutline;
		this.skull.prepareFair(reach ? this.fairRowsFor() : null, reach ?? 0);
		const worn = hs?.headwear, shape = worn?.shape, seat = this.renderConfig.hairRootPin;
		if (worn && shape && seat && this.skull.solid) {
			this.crownSeatInPlace(shape.brim[0], shape.brim[1], seat);
			const cx = this.tmpX, cy = this.tmpY;
			const [px, py] = shape.pin;
			this.placeOnCrown(px, py, px, py);
			const pinX = this.tmpX, pinY = this.tmpY;
			const [tx, ty] = shape.band.end;
			this.placeOnCrown(tx, ty, tx, ty);
			const nod = (this.fTurnY > 0 ? this.skull.solid.up : this.skull.solid.down) * this.fTurnY;
			this.headwear.prepare(worn, {
				cx,
				cy,
				pinX,
				pinY,
				bandX: this.tmpX,
				bandY: this.tmpY,
				eye: this.skull.eyeAngle,
				roll: totalHeadRoll,
				yaw: this.fTurnX,
				pitch: this.fTurnY,
				turn: this.skull.solid.turn * this.fTurnX,
				nod,
				mid: p.ParamHeadRibbon1 ?? 0,
				tail: p.ParamHeadRibbon2 ?? 0,
				charm: p.ParamHeadPendant ?? 0
			});
		} else this.headwear.clear();
		const fittings = this.renderConfig.bodice;
		if (fittings && this.poseSpan) {
			const span = this.poseSpan;
			const angle = this.fLiveBodyRollAtNeck + .74 * this.shoulderSlope;
			const scale = 1 - .034 * this.fBx * this.fBx;
			this.bodice.prepare(fittings, span, this.fAx, this.fAy, this.fAzRad, this.fNeckPitchY);
			this.evalBodyPointInPlace(...fittings.choker, 1, true);
			this.bodice.choker.set(fittings.choker, this.tmpX + span * (.016 * this.fAx + .021 * this.fBx), this.tmpY, scale, 1, angle + .051 * this.fAzRad);
			this.evalBodyPointInPlace(...fittings.buckle, 1, true);
			this.bodice.buckle.set(fittings.buckle, this.tmpX - .008 * span * this.fBx, this.tmpY, scale, 1, angle);
			this.evalBodyPointInPlace(...fittings.wrist, 1, true);
			this.bodice.wrist.place(fittings.wrist, this.tmpX, this.tmpY, span * .69, span * .55, scale, angle, 2.1);
			this.evalBodyPointInPlace(...fittings.plush.at, 1, true);
			this.bodice.plush.place(fittings.plush.at, this.tmpX, this.tmpY, span * .99, span * 1.54, 1 - .016 * this.fBx * this.fBx, angle, 1.78);
		}
		this.skirtSurface.prepare(this.renderConfig.skirtDrape, p.ParamSkirtSway, p.ParamRibbonSway, this.fBreath);
		this.skirtWarpDx.fill(0);
		this.skirtWarpDy.fill(0);
		const sway1 = p.ParamSkirtSway * 16;
		const sway2 = p.ParamSkirtSway * 34;
		const flare = Math.abs(p.ParamSkirtSway) * 15 + this.fBreath * 4;
		for (let c = 0; c < 4; c++) {
			const side = (c - 1.5) / 1.5;
			this.skirtWarpDx[4 + c] = sway1 * .45 + side * flare * .25;
			this.skirtWarpDx[8 + c] = sway1 * .95 + side * flare * .65;
			this.skirtWarpDx[12 + c] = sway2 + side * flare;
			this.skirtWarpDy[8 + c] = -Math.abs(sway1) * .12 - side * p.ParamSkirtSway * 3.5;
			this.skirtWarpDy[12 + c] = -Math.abs(sway2) * .18 - side * p.ParamSkirtSway * 6;
		}
	}
	gripTarget = /* @__PURE__ */ new Float32Array(2);
	gripSelf = /* @__PURE__ */ new Float32Array(2);
	/**
	* Rig-declared grip bindings (`grip: { part, at }`): after every part has been deformed this
	* frame, pull each gripping part so its `at` point lands exactly where the same rest-pose point
	* of the target part now is (e.g. a hand holding up a skirt follows the skirt sway).
	*/
	applyGlue(params) {
		const entries = [];
		for (const g of this.glues) {
			if (!g.a.meta.visible || !g.b.meta.visible || !g.pairs.length) continue;
			const strength = glueStrengthAt(g.spec.strength, params);
			if (!(strength > 0)) continue;
			entries.push({
				a: {
					rest: g.a.basePositions,
					live: g.a.deformedPositions
				},
				b: {
					rest: g.b.basePositions,
					live: g.b.deformedPositions
				},
				pairs: g.pairs,
				weight: g.spec.weight,
				strength
			});
			g.a.bufferDirty = g.b.bufferDirty = true;
		}
		if (entries.length) applyGlues(entries);
	}
	/** Vertex pairs of a glue as found at rest ([iA, iB, ...]), or null if it is not loaded. */
	getGluePairs(glueId) {
		return this.glues.find((g) => g.spec.id === glueId)?.pairs ?? null;
	}
	applyGripBindings() {
		for (let i = 0; i < this.parts.length; i++) {
			const part = this.parts[i];
			const grip = part.meta.grip;
			if (!grip || !part.meta.visible) continue;
			const target = this.partMap.get(grip.part);
			if (!target || !target.meta.visible) continue;
			const [gx, gy] = grip.at;
			sampleGridInto(target.grid, gx, gy, this.gripTarget);
			sampleGridInto(part.grid, gx, gy, this.gripSelf);
			applyGripOffsetInPlace(part.deformedPositions, part.basePositions, part.rootX, part.rootY, gx, gy, this.gripTarget[0] - this.gripSelf[0], this.gripTarget[1] - this.gripSelf[1]);
			part.bufferDirty = true;
		}
	}
	deformPart(part, p, anchors) {
		const role = part.role;
		const lip = this.renderConfig.lipSeam;
		const seam = lip && (part.meta.id === lip.line || part.meta.id === lip.cavity || part.meta.id === lip.lip) ? lip : null;
		const base = part.basePositions;
		let restOffset = null;
		if (part.vertexBlends) {
			const off = part.vertexOffset;
			let any = false;
			for (const vb of part.vertexBlends) {
				const [k0, k1, t] = blendSegment(vb.keys, p[vb.param]);
				if (k0 === 0 && k1 === 0) continue;
				if (!any) {
					off.fill(0);
					any = true;
				}
				const f0 = vb.forms[k0], f1 = vb.forms[k1], s0 = 1 - t;
				for (let i = 0; i < off.length; i++) off[i] += s0 * f0[i] + t * f1[i];
			}
			if (any) restOffset = off;
		}
		const dst = part.deformedPositions;
		const uvs = part.uvs;
		const b = part.meta.bounds;
		this.skullRole = role;
		const fittings = this.poseSpan ? this.renderConfig.bodice : void 0;
		const fittedPanel = fittings && (role === Role.BODY_INNER || role === Role.ARM_LIMB || part.meta.id === fittings.lapel);
		const carriesPlush = part.meta.id === fittings?.plush.part;
		const projection = this.headwear.layer(part.meta.id) ?? this.skirtSurface.layer(part.meta.id) ?? role;
		const headAnchor = this.skull.active && projection === role ? part.meta.headAnchor : void 0;
		if (headAnchor) {
			const worn = this.renderConfig.headSolid?.headwear;
			const at = headAnchor.at;
			this.skull.anchorAt(at[0], at[1], 0, false);
			if (worn) this.skull.anchorDepth = worn.depth / this.poseSpan;
			this.skullRole = HEAD_ANCHOR_ROLE[headAnchor.kind];
		}
		const ax = this.skull.active ? 0 : this.fAx;
		const axFlat = this.skull.active ? 0 : this.fTurnX;
		const ay = this.fAy;
		const bx = this.fBx;
		const bzRad = this.fBzRad;
		const breath = this.fBreath;
		const openL = this.fOpenL;
		const openR = this.fOpenR;
		const smileL = this.fSmileL;
		const smileR = this.fSmileR;
		const starry = this.fStarry;
		const mouthOpen = this.fMouthOpen;
		const mouthForm = this.fMouthForm;
		const mouthPucker = this.fMouthPucker;
		const mouthX = this.fMouthX;
		const fine = this.fine;
		const sneer = this.fSneer;
		const ribbonTurn = -p.ParamRibbonSway;
		const skirtTurn = -p.ParamSkirtSway;
		const cheekPuff = this.fCheekPuff;
		const timeSec = this.fTimeSec;
		let drapeOffset = 0;
		if (role === Role.ARM_LIMB && part.meta.drape) {
			const idle = fittings ? sleeveFlutter(timeSec, part.hashPhase) : Math.sin(timeSec * 1.35 + part.hashPhase * 2.7) * .06 + Math.sin(timeSec * .83 + 1.3) * .04;
			const input = p.ParamRibbonSway * .8 + p.ParamSkirtSway * .35 + idle;
			drapeOffset = (fittings ? drapeDrive(input) : input) * (part.meta.drape.amp ?? 30);
		}
		let opacity = part.meta.opacity;
		let ledGlow = 0;
		let cheekBlush = 0;
		let sparkleBoost = 0;
		const isLeftPart = part.sideSign >= 0;
		const lookX = this.look[isLeftPart ? 0 : 2];
		const lookY = this.look[isLeftPart ? 1 : 3];
		const ownPupil = isLeftPart ? this.hasIndependentPupilsL : this.hasIndependentPupilsR;
		const lid = isLeftPart ? this.lidL : this.lidR;
		const lashBends = this.fLashBend && this.lidEdges(isLeftPart) !== null;
		const eyeClosedF = lashBends ? isLeftPart ? this.fSmileClosedL : this.fSmileClosedR : isLeftPart ? this.fClosedFactorL : this.fClosedFactorR;
		if (role === Role.EYE_CLOSED) opacity = closedEyeAlpha(part.meta.opacity, eyeClosedF);
		else if (role === Role.EYE_SCLERA || role === Role.EYE_IRIS || role === Role.EYE_PUPIL || role === Role.EYE_HIGHLIGHT_MAIN || role === Role.EYE_HIGHLIGHT_SUB || role === Role.EYE_LASHES_UPPER || role === Role.EYE_LASHES_LOWER || role === Role.EYE_GENERIC) {
			const eyeOpenVal = isLeftPart ? openL : openR;
			const bentUpper = lashBends && role === Role.EYE_LASHES_UPPER;
			const closedF = lashBends && role === Role.EYE_LASHES_LOWER ? isLeftPart ? this.fClosedFactorL : this.fClosedFactorR : eyeClosedF;
			const closeFade = bentUpper ? 1 : lid.active ? lid.visibility : eyeOpenVal < .16 ? Math.max(0, (eyeOpenVal - .04) / .12) : 1;
			opacity *= Math.max(0, 1 - closedF * 1.15) * closeFade;
		} else if (role === Role.EYE_STARRY) {
			const eyeOpenVal = isLeftPart ? openL : openR;
			opacity = starAlpha(part.meta.opacity, starry, eyeClosedF, eyeOpenVal);
		} else if (role === Role.EYE_CREASE) opacity *= Math.max(.28, 1 - eyeClosedF * .7);
		if (role === Role.MOUTH_CLOSED) opacity *= this.fClosedMouthAlpha;
		else if (role === Role.MOUTH_POUT) opacity *= this.fOpenAlpha * this.fPoutBlend;
		else if (role === Role.MOUTH_TONGUE || part.cavityTongue) {
			const clipped = part.meta.clipBy !== void 0 && part.meta.clipBy !== "";
			opacity = this.tongue.innerAlpha(part.meta.opacity * fine.cavityAlpha, this.fOpenAlpha, this.fPoutBlend, clipped, this.fCavityShown);
		} else if (role === Role.MOUTH_CAVITY) {
			const dim = part.meta.id.startsWith("mouth_lip_open") ? 1 : fine.cavityAlpha;
			opacity *= this.fOpenAlpha * (1 - this.fPoutBlend) * dim;
		} else if (role === Role.MOUTH_TONGUE_OUT) opacity = this.tongue.outLayerAlpha(part.meta.opacity, this.fOpenAlpha, this.tongue.hasOutLayer);
		else if (role === Role.MOUTH_TEETH) opacity *= this.fOpenAlpha * (1 - this.fPoutBlend) * fine.teethAlpha;
		else if (role === Role.MOUTH_GENERIC) opacity *= Math.max(.15, this.fOpenAlpha) * fine.cavityAlpha;
		if (role === Role.CAT_EAR && (part.meta.ledGlow ?? this.manifest?.capabilities.ledGlow)) ledGlow = Math.max(0, (p.ParamCatEarGlow - .45) * .95);
		if (role === Role.BUTTERFLY) sparkleBoost = .25 + (smileL + smileR) * .2 + Math.abs(p.ParamCatEarBounce) * .35;
		if (role === Role.FACE_BASE && !part.meta.roleAs) {
			cheekBlush = this.partMap.has("blush_L") || this.partMap.has("blush_R") ? 0 : Math.max(0, p.ParamCheek);
			if (this.renderConfig.cheekCurve !== void 0) cheekBlush = Math.min(1, cheekBlush) ** this.renderConfig.cheekCurve;
		}
		if (role === Role.BLUSH) opacity *= Math.max(.15, Math.min(.88, .2 + p.ParamCheek * .68));
		if (role === Role.EYE_HIGHLIGHT_MAIN || role === Role.EYE_HIGHLIGHT_SUB || role === Role.EYE_STARRY) sparkleBoost = .7 + (smileL + smileR) * .35 + starry * .45;
		else if (part.isIrisGlow) sparkleBoost = .42 + (smileL + smileR) * .25 + starry * .35;
		else if (part.isTailGlow) sparkleBoost = .22 + Math.abs(p.ParamTailSway) * .25;
		if (role === Role.NECK_SHADOW && !this.fCollarPinned) opacity *= Math.max(.35, Math.min(1, .72 - ay * .35));
		if (part.meta.angleOpacity) opacity *= angleFade(part.meta.angleOpacity, this.fTurnOn ? p.ParamAngleX : 0, this.fTurnOn ? p.ParamAngleY : 0);
		const rootX = part.rootX;
		const rootY = part.rootY;
		const boxCx = b.x + b.w * .5;
		const boxCy = b.y + b.h * .5;
		const strandLag = part.hashPhase * .14;
		const tailSpine = selectTailSpine(anchors.tailSpines, part.sideSign);
		const isLeftArm = part.sideSign >= 0;
		const armShX = isLeftArm ? anchors.hasArmL ? anchors.armLRootX : rootX : anchors.hasArmR ? anchors.armRRootX : rootX;
		const armShY = isLeftArm ? anchors.hasArmL ? anchors.armLRootY : rootY : anchors.hasArmR ? anchors.armRRootY : rootY;
		const armTopY = isLeftArm ? anchors.hasArmL ? anchors.armLTopY : b.y : anchors.hasArmR ? anchors.armRTopY : b.y;
		const armH = isLeftArm ? anchors.hasArmL ? anchors.armLH : Math.max(1, b.h) : anchors.hasArmR ? anchors.armRH : Math.max(1, b.h);
		let armAngle = 0, liveShX = 0, liveShY = 0, shRoll = 0;
		if (role === Role.ARM_LIMB) {
			const param = isLeftArm ? p.ParamArmL : p.ParamArmR;
			const dir = isLeftArm ? -1 : 1;
			const sw = this.armSwing;
			armAngle = ((fittings ? sleeveBreath(breath) : (breath - .5) * .048) + param * (param > 0 ? sw.out : sw.in)) * dir + skirtTurn * .058;
			if (sw.keepInFrame && armAngle * dir > 0) armAngle = easeOutward(armAngle * dir, this.armOutLimit[isLeftArm ? 0 : 1]) * dir;
			this.evalBodyPointInPlace(armShX, armShY, 1, true);
			liveShX = this.tmpX;
			liveShY = this.tmpY;
			const upper = Math.max(0, Math.min(1, (this.fBodyPivotY - armShY) / this.fUpperSpan));
			shRoll = bzRad * .52 * (.32 + .68 * upper) * (this.poseSpan ? BODY_ROLL_SWING : 1);
		}
		const sideParentRootX = isLeftPart ? anchors.hasSideHairL ? anchors.sideHairLRootX : rootX : anchors.hasSideHairR ? anchors.sideHairRRootX : rootX;
		const sideParentRootY = isLeftPart ? anchors.hasSideHairL ? anchors.sideHairLRootY : rootY : anchors.hasSideHairR ? anchors.sideHairRRootY : rootY;
		const hasSideParent = isLeftPart ? anchors.hasSideHairL : anchors.hasSideHairR;
		const sideParentTopY = isLeftPart ? anchors.hasSideHairL ? anchors.sideHairLTopY : b.y : anchors.hasSideHairR ? anchors.sideHairRTopY : b.y;
		const sideParentH = isLeftPart ? anchors.hasSideHairL ? anchors.sideHairLH : Math.max(1, b.h) : anchors.hasSideHairR ? anchors.sideHairRH : Math.max(1, b.h);
		const finRootX = role === Role.HEAD_FIN ? isLeftPart ? anchors.hasHeadFinL ? anchors.headFinLRootX : rootX : anchors.hasHeadFinR ? anchors.headFinRRootX : rootX : rootX;
		const finRootY = role === Role.HEAD_FIN ? isLeftPart ? anchors.hasHeadFinL ? anchors.headFinLRootY : rootY : anchors.hasHeadFinR ? anchors.headFinRRootY : rootY : rootY;
		const hdRootX = !part.isBowHead && anchors.hasHeaddressBase ? anchors.headdressRootX : rootX;
		const hdRootY = !part.isBowHead && anchors.hasHeaddressBase ? anchors.headdressRootY : rootY;
		const bustSoft = this.fBustActive && part.bustMode === BustMode.SOFT;
		let bustRigidDx = 0;
		let bustRigidDy = 0;
		if (this.fBustActive && part.bustMode === BustMode.RIGID) {
			this.applyBustFieldInPlace(part.bustAnchorX, part.bustAnchorY);
			bustRigidDx = (this.tmpX - part.bustAnchorX) * .8;
			bustRigidDy = (this.tmpY - part.bustAnchorY) * .8;
		}
		const h9Chain = this.fTurnOn ? part.head9AxisDeformerChain : null;
		const h9ChainActive = h9Chain !== null && h9Chain.length > 0;
		for (let i = 0; i < base.length; i += 2) {
			const bx0 = restOffset ? base[i] + restOffset[i] : base[i];
			const by0 = restOffset ? base[i + 1] + restOffset[i + 1] : base[i + 1];
			const u = uvs[i];
			const v = uvs[i + 1];
			let x = bx0;
			let y = by0;
			if (bustSoft) {
				this.applyBustFieldInPlace(bx0, by0);
				x = this.tmpX;
				y = this.tmpY;
			} else {
				x += bustRigidDx;
				y += bustRigidDy;
			}
			const h9StartX = x;
			const h9StartY = y;
			this.h9LocalSet = false;
			switch (projection) {
				case "hat-solid":
				case "hat-clip":
				case "hat-band":
				case "hat-ribbon": {
					const q = this.headwear.map(projection, x, y);
					x = q[0];
					y = q[1];
					break;
				}
				case "skirt-cord":
				case "skirt-first":
				case "skirt-second":
					this.skirtSurface.map(projection, x, y);
					this.evalBodyPointInPlace(this.skirtSurface.x, this.skirtSurface.y, 1, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.BODY_INNER: {
					const dress = this.renderConfig.skirtDrape;
					if (dress && by0 >= dress.waist[1]) {
						if (by0 >= dress.feet) {
							x = bx0;
							y = by0;
							break;
						}
						this.skirtSurface.map("skirt-centre", x, y);
						this.evalBodyPointInPlace(this.skirtSurface.x, this.skirtSurface.y, 1, true);
						const fixed = this.skirtSurface.planted;
						x = this.tmpX + (bx0 - this.tmpX) * fixed;
						y = this.tmpY + (by0 - this.tmpY) * fixed;
						break;
					}
					if (fittings) {
						this.evalBodyPointInPlace(x, y, 1, true);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					if (by0 < this.fNeckCollarY) {
						this.applyNeckDeformInPlace(x, y);
						x = this.tmpX;
						y = this.tmpY;
						const hang = this.fCollarPinned ? this.manifest?.faceTurn?.shape?.neckHang ?? 0 : 0;
						const jawY = hang ? this.jawYAt(bx0) : NaN;
						const top = jawY === jawY ? this.artTopAt(part, bx0) : NaN;
						if (top === top) {
							const nx = x, ny = y;
							this.faceRestToLiveInPlace(bx0, jawY);
							const target = this.tmpY + (top - jawY);
							this.applyNeckDeformInPlace(bx0, top);
							const t = Math.max(0, Math.min(1, (by0 - top) / Math.max(1, this.fNeckCollarY - top)));
							y = ny + (target - this.tmpY) * (1 - t) * hang;
							x = nx;
						}
						if (this.neckJoin) {
							const outer = Math.min(1, Math.abs(this.fAzRad) * 4) * Math.max(0, Math.min(1, (Math.abs(bx0 - this.fNeckBase0X) / this.poseSpan - .65) / 1.15));
							this.evalBodyPointInPlace(bx0, by0, 1, true);
							x += (this.tmpX - x) * outer;
							y += (this.tmpY - y) * outer;
						}
					} else {
						const chestBell = Math.sin(Math.min(1, Math.max(0, (by0 - this.fChestTopY) / 240)) * Math.PI);
						x += (u - .5) * chestBell * breath * 4.8;
						this.evalBodyPointInPlace(x, y, 1, true);
						x = this.tmpX;
						y = this.tmpY;
					}
					break;
				}
				case Role.BODY_GENERIC:
					if (part.isNeckSubPart && by0 < this.fNeckCollarY) {
						this.applyNeckDeformInPlace(x, y);
						x = this.tmpX;
						y = this.tmpY;
					} else {
						const chestBell = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
						x += (u - .5) * chestBell * breath * 3.8;
						this.evalBodyPointInPlace(x, y, 1, true);
						x = this.tmpX;
						y = this.tmpY;
					}
					break;
				case Role.JACKET_TORSO: {
					const lapelSpread = (u - .5) * (breath * 7.8 + Math.abs(bx) * 3.5) * (.35 + v * .65);
					const hemFloat = p.ParamSkirtSway * 7 * v * Math.sqrt(v);
					x += lapelSpread + hemFloat;
					this.evalBodyPointInPlace(x, y, 1.1, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.SKIRT_PLEATED: {
					const shared = anchors.hasSkirtBounds && this.layout.worldSkirt;
					const su = shared ? unit01((bx0 - anchors.skirtX) / anchors.skirtW) : u;
					const sv = shared ? unit01((by0 - anchors.skirtY) / anchors.skirtH) : v;
					evalCubicWarpDeltaInto(su, sv, this.skirtWarpDx, this.skirtWarpDy, this.warpOut);
					x += this.warpOut[0];
					y += this.warpOut[1];
					this.evalBodyPointInPlace(x, y, 1.05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.CLOTH_SWAY: {
					if (anchors.hasSkirtBounds) {
						const su = Math.max(0, Math.min(1, (bx0 - anchors.skirtX) / anchors.skirtW));
						const sv = Math.max(0, Math.min(1, (by0 - anchors.skirtY) / anchors.skirtH));
						evalCubicWarpDeltaInto(su, sv, this.skirtWarpDx, this.skirtWarpDy, this.warpOut);
						const panelMult = part.isSkirtPanel ? 1 + strandLag * .35 : 1;
						x += this.warpOut[0] * panelMult;
						y += this.warpOut[1];
						if (part.isBackLayer) {
							const tailSpan = Math.max(1, b.y + b.h - (anchors.skirtY + anchors.skirtH));
							const extraV = Math.max(0, (by0 - (anchors.skirtY + anchors.skirtH)) / tailSpan);
							x += p.ParamSkirtSway * 14 * extraV;
							y -= Math.abs(p.ParamSkirtSway) * 3.5 * extraV;
						}
						if (part.isSkirtRibbon) {
							const tipPow = v * Math.sqrt(v);
							x += p.ParamRibbonSway * 10 * tipPow;
							y -= Math.abs(p.ParamRibbonSway) * 2.5 * tipPow;
						}
					} else {
						const midW = Math.sin(v * Math.PI * .85);
						const tipPow = v * Math.sqrt(v);
						x += p.ParamSkirtSway * (18 * midW + 26 * tipPow) + p.ParamRibbonSway * 8 * tipPow;
						y -= Math.abs(p.ParamSkirtSway) * 5.2 * tipPow;
					}
					const depthScale = part.isBackLayer ? .94 : 1.05;
					this.evalBodyPointInPlace(x, y, depthScale, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.STRAP: {
					const isLeft = part.sideSign >= 0;
					const tipPow = Math.pow(v, 1.55);
					x += p.ParamRibbonSway * 22 * tipPow + (isLeft ? 1 : -1) * breath * 2.2 * tipPow;
					y -= Math.abs(p.ParamRibbonSway) * 4.5 * tipPow;
					this.rotate2DInPlace(x, y, rootX, rootY, ribbonTurn * .05);
					this.evalBodyPointInPlace(this.tmpX, this.tmpY, 1.14, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.HIP_POUCH: {
					const pouchWeight = Math.min(1, v / .42);
					const ribbonExtra = Math.pow(Math.max(0, (v - .32) / .68), 1.45);
					x += p.ParamSkirtSway * 14 * pouchWeight + p.ParamRibbonSway * 32 * ribbonExtra;
					y -= Math.abs(p.ParamRibbonSway) * 5.5 * ribbonExtra;
					this.rotate2DInPlace(x, y, rootX, rootY, skirtTurn * .03 + ribbonTurn * .04);
					this.evalBodyPointInPlace(this.tmpX, this.tmpY, 1.12, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.WAIST_RIBBON: {
					const midW = Math.sin(v * Math.PI * .85);
					const tipPow = Math.pow(Math.max(0, (v - .16) / .84), 1.45);
					x += (p.ParamSkirtSway * 16 * midW + p.ParamRibbonSway * 38 * tipPow + breath * 3 * tipPow) * (1 + strandLag * .25);
					y -= Math.abs(p.ParamRibbonSway) * 7.5 * tipPow;
					this.rotate2DInPlace(x, y, rootX, rootY, skirtTurn * .03 + ribbonTurn * .05);
					this.evalBodyPointInPlace(this.tmpX, this.tmpY, 1.09, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.RIBBON: {
					const tipPow = Math.pow(v, 1.35);
					x += (Math.sin(v * Math.PI) * p.ParamSkirtSway * 10 + p.ParamRibbonSway * 34 * tipPow) * (1 + strandLag * .25);
					y -= Math.abs(p.ParamRibbonSway) * 6.5 * tipPow;
					this.rotate2DInPlace(x, y, rootX, rootY, ribbonTurn * .06);
					this.evalBodyPointInPlace(this.tmpX, this.tmpY, .96, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.WHALE_TAIL: {
					const proj = (x - tailSpine.rootX) * tailSpine.dirX + (y - tailSpine.rootY) * tailSpine.dirY;
					const s = Math.max(0, Math.min(1, proj / tailSpine.maxProj));
					const wave1 = Math.sin(s * Math.PI * 1.15);
					const sTip = Math.pow(s, 1.55);
					const travelingWave = this.fTailTravelActive ? Math.sin(s * Math.PI * 1.75 - timeSec * 2.1) * (2.6 + Math.abs(p.ParamTailSway) * 5.5) * s : 0;
					const dispPerp = (p.ParamTailSway * 22 + bx * 8) * wave1 + (p.ParamTailSway * 40 - bx * 10) * sTip + travelingWave;
					const dispSpine = -Math.abs(p.ParamTailSway) * 6.5 * sTip + (breath - .5) * 3.5 * s;
					x += tailSpine.perpX * dispPerp + tailSpine.dirX * dispSpine;
					y += tailSpine.perpY * dispPerp + tailSpine.dirY * dispSpine;
					const rotBase = bx * .06 - p.ParamTailSway * .14;
					this.rotate2DInPlace(x, y, tailSpine.rootX, tailSpine.rootY, rotBase * Math.min(1, s * 1.35));
					this.evalBodyPointInPlace(this.tmpX, this.tmpY, .92, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.ARM_LIMB: {
					const drape = part.meta.drape;
					const drapeW = part.drapeWeights ? part.drapeWeights[i / 2] : drape ? sampleDrape(drape, (bx0 - part.meta.bounds.x) / part.meta.bounds.w, (by0 - part.meta.bounds.y) / part.meta.bounds.h) : 0;
					if (drape) {
						if (drapeW > 0) {
							const swing = drapeOffset * drapeW;
							x += swing;
							y -= Math.abs(swing) * .16 * drapeW;
						}
					} else {
						const armV = Math.max(0, Math.min(1, (by0 - armTopY) / armH));
						x += p.ParamRibbonSway * 9.5 * Math.pow(armV, 1.65);
					}
					const follow = part.meta.followBody;
					if (follow === 1 && drapeW === 0) {
						this.evalBodyPointInPlace(x, y, 1, true);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					const preX = x;
					const preY = y;
					this.rotate2DInPlace(x, y, armShX, armShY, armAngle * (1 - .6 * drapeW));
					const swungX = this.tmpX;
					const swungY = this.tmpY;
					const armLocalX = swungX - armShX;
					const armLocalY = swungY - armShY;
					this.rotate2DInPlace(armLocalX, armLocalY, 0, 0, shRoll * (1 - .5 * drapeW));
					x = liveShX + this.tmpX;
					y = liveShY + this.tmpY;
					if (follow) {
						const own = 1 - follow * (1 - drapeW);
						this.evalBodyPointInPlace(preX + (swungX - preX) * own, preY + (swungY - preY) * own, 1, true);
						const k = follow * (1 - .5 * drapeW);
						x += (this.tmpX - x) * k;
						y += (this.tmpY - y) * k;
					}
					break;
				}
				case Role.LOWER_BODY:
					this.evalBodyPointInPlace(x, y, .98, false);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.CHEST_ACCESSORY: {
					if (fittedPanel) {
						this.evalBodyPointInPlace(x, y, 1, true);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					x += (u - .5) * breath * 2.8;
					const depthScale = part.isBackLayer ? .94 : 1.04;
					this.evalBodyPointInPlace(x, y, depthScale, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.NECK_SHADOW: {
					const jawY = this.fCollarPinned ? this.jawYAt(x) : NaN;
					if (jawY === jawY) {
						const anchorY = jawY - 2;
						this.faceRestToLiveInPlace(x, anchorY);
						const reach = 1 + (this.manifest?.faceTurn?.shape?.jawShadowUp ?? 0) * Math.max(0, this.fAy);
						const below = (y - anchorY) * reach;
						x = this.tmpX - below * this.fSinHeadRoll;
						y = this.tmpY + below * this.fCosHeadRoll;
						break;
					}
					this.applyNeckDeformInPlace(x + ax * 4.5, y - ay * 4.5);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.TWINTAIL: {
					const sideSign = isLeftPart ? 1 : -1;
					const midW = Math.sin(v * Math.PI * .9);
					const tipW = Math.pow(v, 1.65);
					const asym = (isLeftPart ? 1.06 : .94) * (1 + strandLag * .25);
					const sway1 = (p.ParamHairBack1 * 22 + p.ParamHairSide1 * 10) * asym;
					const sway2 = (p.ParamHairBack2 * 48 + p.ParamHairSide2 * 18) * asym;
					const outwardBreath = sideSign * (breath * 5.5 + Math.abs(p.ParamHairBack2) * 8) * tipW;
					x += sway1 * midW + sway2 * tipW + outwardBreath;
					y -= Math.abs(sway2) * .14 * tipW;
					this.rotate2DInPlace(x, y, rootX, rootY, p.ParamHairBack1 * -.11);
					const parallaxX = -.34 + axFlat * sideSign * .08 + part.hashPhase * .03;
					if (part.meta.group === "accessory") {
						const d = Math.hypot(bx0 - rootX, by0 - rootY) / 140;
						const knot = d < 1 ? (1 - d) * (1 - d) : 0;
						this.applyHairTransformInPlace(this.tmpX, this.tmpY, knot, parallaxX * .5, -.11, .045);
					} else this.applyHeadTransformInPlace(this.tmpX, this.tmpY, parallaxX, -.22, .045);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.BUTTERFLY: {
					const sideSign = isLeftPart ? 1 : -1;
					const flutter = ((smileL + smileR) * .5 * .1 + p.ParamCatEarBounce * .19) * sideSign;
					const wingStretch = 1 + p.ParamCatEarBounce * .06;
					x = rootX + (x - rootX) * wingStretch;
					y = rootY + (y - rootY) * (1 + Math.abs(p.ParamCatEarBounce) * .04);
					this.rotate2DInPlace(x, y, rootX, rootY, flutter);
					this.applyHeadTransformInPlace(this.tmpX, this.tmpY, -.22, .06, .05);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.BACK_HAIR_WARP: {
					if (part.strand && part.strandAt) {
						const at = part.strandAt[i >> 1];
						if (this.skull.rear.active) {
							part.strand.mapBound(bx0, by0, at, i, this.xy);
							this.drapeRear(this.xy[0], this.xy[1], bx0, by0);
							part.strand.takeUp(at, this.xy, i);
							x = this.tmpX + this.xy[0];
							y = this.tmpY + this.xy[1];
							break;
						}
						part.strand.map(bx0, by0, at, this.xy);
						x = this.xy[0];
						y = this.xy[1];
					} else if (this.layers.strands.length) x += this.innerBackSway(by0, p);
					else {
						evalCubicWarpDeltaInto(u, v, this.backHairWarpDx, this.backHairWarpDy, this.warpOut);
						x += this.warpOut[0];
						y += this.warpOut[1];
						if (this.skull.active) {
							const free = 1 - (1 - this.skull.strandWeight(bx0, by0)) * Math.min(1, 4 * (Math.abs(p.ParamHairBack1) + Math.abs(p.ParamHairBack2)));
							x = bx0 + (x - bx0) * free;
							y = by0 + (y - by0) * free;
						}
					}
					this.applyHairTransformInPlace(x, y, hairRootWeight(anchors.hairRoots, by0, v), -.45, -.32, .04);
					const layer = part.meta.globeLayer;
					const globeW = this.skull.active && !layer ? this.globeWeights(part) : null;
					if (this.skull.active && (part.strand || layer && layer !== "fill")) this.blendHairRim(x, y, by0, layer === "behind");
					if (globeW) {
						const below = Math.max(0, Math.min(1, (by0 - this.fNeckBase0Y + .6 * this.poseSpan) / (1.2 * this.poseSpan)));
						const w = 1 - (1 - globeW[i >> 1]) * (1 - below * below * (3 - 2 * below));
						const bx = this.tmpX, by = this.tmpY;
						const role = this.skullRole;
						this.skullRole = Role.HAIR_SIDE;
						this.skull.outline = true;
						this.applyHeadTransformInPlace(x, y, 0, 0, 0);
						this.skull.outline = false;
						this.skullRole = role;
						const rx = this.tmpX, ry = this.tmpY;
						this.tmpX = rx + (bx - rx) * w;
						this.tmpY = ry + (by - ry) * w;
					}
					this.relaxHairInPlace(by0, bx0);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.HAIR_BACK_STRAND: {
					const gv = anchors.hasBackHairBounds ? Math.max(0, Math.min(1, (by0 - anchors.backHairTopY) / anchors.backHairH)) : v;
					const midW = Math.sin(gv * Math.PI * .88);
					const tipW = Math.pow(gv, 1.6);
					const phaseScale = 1 + strandLag * .55;
					const sway1 = p.ParamHairBack1 * 18 * phaseScale;
					const sway2 = p.ParamHairBack2 * 36 * phaseScale;
					const sideSpread = (bx0 - this.fHeadBase0X) / 220 * breath * 5 * tipW;
					x += sway1 * midW + sway2 * tipW + sideSpread;
					y -= Math.abs(sway2) * .15 * tipW;
					if (this.skull.active) {
						const free = 1 - (1 - this.skull.strandWeight(bx0, by0)) * Math.min(1, 4 * (Math.abs(p.ParamHairBack1) + Math.abs(p.ParamHairBack2)));
						x = bx0 + (x - bx0) * free;
						y = by0 + (y - by0) * free;
					}
					this.applyHairTransformInPlace(x, y, hairRootWeight(anchors.hairRoots, by0, gv), -.45, -.32, .04);
					this.relaxHairInPlace(by0);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.CAT_EAR:
				case Role.HEAD_FIN: {
					const sideSign = isLeftPart ? 1 : -1;
					const perk = ((smileL + smileR) * .5 * .12 + p.ParamCatEarBounce * .17) * sideSign;
					const squash = 1 + p.ParamCatEarBounce * .055;
					y = finRootY + (y - finRootY) * squash;
					const flex = this.skull.active && role === Role.CAT_EAR ? Math.max(0, Math.min(1, (finRootY - by0) / this.poseSpan)) : 1;
					y = by0 + (y - by0) * flex;
					if (this.skull.active && role === Role.CAT_EAR) {
						const near = -this.fTurnX * sideSign * flex;
						x += (x - finRootX) * Math.min(0, near) * CAT_EAR_FAR_NARROW;
						y += (y - finRootY) * near * .085;
					}
					this.rotate2DInPlace(x, y, finRootX, finRootY, perk * flex);
					x = finRootX + (this.tmpX - finRootX) * (1 + axFlat * sideSign * .09);
					y = this.tmpY;
					if (this.skull.active && role === Role.CAT_EAR) this.skull.anchorAt(finRootX, finRootY, CAT_EAR_SEAT);
					this.applyHeadTransformInPlace(x, y, -.14, .1, .05);
					this.skull.clearAnchor();
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.MAID_HEADDRESS: {
					const edgeFlex = Math.pow(Math.abs(u - .5) * 2, 1.4);
					if (part.isBowHead) {
						const wingSide = part.sideSign !== 0 ? part.sideSign : u < .5 ? -1 : 1;
						x = rootX + (x - rootX) * (1 + p.ParamCatEarBounce * .045);
						y += p.ParamCatEarBounce * 2.6 * edgeFlex;
						this.rotate2DInPlace(x, y, rootX, rootY, p.ParamCatEarBounce * .08 * wingSide);
					} else {
						y += p.ParamCatEarBounce * 2 * edgeFlex - breath * 1 * (1 - v);
						this.rotate2DInPlace(x, y, hdRootX, hdRootY, p.ParamCatEarBounce * .025);
					}
					this.applyHeadTransformInPlace(this.tmpX, this.tmpY, CROWN_DEPTH_X, CROWN_DEPTH_Y, CROWN_PERSPECTIVE);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EAR: {
					const sideSign = isLeftPart ? 1 : -1;
					x = rootX + (x - rootX) * Math.max(.62, 1 + axFlat * sideSign * .2);
					this.applyHeadTransformInPlace(x, y, -.32, -.18, .04);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.FACE_BASE: {
					evalCubicWarpDeltaInto(u, v, this.faceWarpDx, this.faceWarpDy, this.warpOut);
					x += this.warpOut[0];
					y += this.warpOut[1];
					const chinLock = 1 - Math.pow(Math.max(0, (v - .58) / .42), 1.5) * .68;
					this.skull.fairing = true;
					this.applyHeadTransformInPlace(x, y, .42 * chinLock, .36 * chinLock, .055);
					this.skull.fairing = false;
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.FACE_EXTRA:
					this.applyHeadTransformInPlace(x, y, .45, .38, .05);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.BLUSH:
					x += (u - .5) * cheekPuff * 4.5;
					y -= sneer * 2.4;
					this.applyHeadTransformInPlace(x, y, .58, .52, .052);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.NOSE:
					wrinkleNoseInto(x, y, boxCx, boxCy, sneer, this.xy);
					this.applyHeadTransformInPlace(this.xy[0], this.xy[1], .88, .78, .04, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.GLASSES:
					this.applyHeadTransformInPlace(x, y, .84, .76, .045, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.EYE_SCLERA: {
					const open = isLeftPart ? openL : openR;
					const smile = isLeftPart ? smileL : smileR;
					const eyeCy = this.fLashBend ? this.shutLineY(isLeftPart, x, open) : b.y + b.h * .58;
					const lidScaleY = .05 + Math.max(.04, open) * .95;
					y = eyeCy + (y - eyeCy) * lidScaleY;
					if (smile > .01 && v > .5) {
						const arch = evalBezierPath1D(u, 0, 1, 1, 0);
						const room = lid.lowerLift;
						y -= smile * 4.2 * arch * ((v - .5) / .5) * room;
					}
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .72, .68, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_IRIS: {
					const eg = this.gazeTravelFor(isLeftPart);
					const hasIndependentPupil = isLeftPart ? this.hasIndependentPupilsL : this.hasIndependentPupilsR;
					const open = isLeftPart ? openL : openR;
					const irisScaleY = lookY >= 0 ? eg.irisUpY : eg.irisDownY;
					const jellyX = hasIndependentPupil ? .9 : 1.2;
					const jellyY = hasIndependentPupil ? .8 : 1;
					const gazeX = lookX * eg.irisX * anchors.eyeGazeScaleX + p.ParamEyeJellyX * jellyX * Math.max(.55, anchors.eyeGazeScaleX);
					const gazeY = -lookY * irisScaleY * anchors.eyeGazeScaleY + p.ParamEyeJellyY * jellyY * Math.max(.55, anchors.eyeGazeScaleY);
					const pupilScale = open > 1.02 ? 1 - (open - 1.02) * .2 : 1;
					const jellySquashX = hasIndependentPupil ? 1 + p.ParamEyeJellyX * .032 - p.ParamEyeJellyY * .024 : 1 + p.ParamEyeJellyX * .038 - p.ParamEyeJellyY * .028;
					const jellySquashY = hasIndependentPupil ? 1 - p.ParamEyeJellyX * .024 + p.ParamEyeJellyY * .036 : 1 - p.ParamEyeJellyX * .028 + p.ParamEyeJellyY * .042;
					x = boxCx + (x - boxCx) * pupilScale * jellySquashX + gazeX;
					y = boxCy + (y - boxCy) * pupilScale * jellySquashY + gazeY;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .09);
					this.applyHeadTransformInPlace(x, y, .74, .69, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_PUPIL: {
					const eg = this.gazeTravelFor(isLeftPart);
					const open = isLeftPart ? openL : openR;
					const pupilScaleY = lookY >= 0 ? eg.pupilUpY : eg.pupilDownY;
					const gazeX = lookX * eg.pupilX * anchors.eyeGazeScaleX + p.ParamEyeJellyX * 1.5 * Math.max(.55, anchors.eyeGazeScaleX);
					const gazeY = -lookY * pupilScaleY * anchors.eyeGazeScaleY + p.ParamEyeJellyY * 1.25 * Math.max(.55, anchors.eyeGazeScaleY);
					const blinkScale = open > 1.02 ? 1 - (open - 1.02) * .24 : 1;
					const gazeForeshortenX = 1 - Math.abs(lookX) * .08;
					const gazeForeshortenY = 1 - Math.abs(lookY) * .06;
					const jellySquashX = 1 + p.ParamEyeJellyX * .042 - p.ParamEyeJellyY * .03;
					const jellySquashY = 1 - p.ParamEyeJellyX * .03 + p.ParamEyeJellyY * .046;
					x = boxCx + (x - boxCx) * blinkScale * gazeForeshortenX * jellySquashX + gazeX;
					y = boxCy + (y - boxCy) * blinkScale * gazeForeshortenY * jellySquashY + gazeY;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .09);
					this.applyHeadTransformInPlace(x, y, .74, .69, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_HIGHLIGHT_MAIN: {
					const eg = this.gazeTravelFor(isLeftPart);
					const open = isLeftPart ? openL : openR;
					const gazeX = lookX * eg.highlightMainX * anchors.eyeGazeScaleX + p.ParamEyeJellyX * 3.6 * Math.max(.55, anchors.eyeGazeScaleX);
					const gazeY = -lookY * eg.highlightMainY * anchors.eyeGazeScaleY + p.ParamEyeJellyY * 3 * Math.max(.55, anchors.eyeGazeScaleY);
					const blinkSquishY = .68 + Math.min(1, open) * .32;
					const blinkSpreadX = 1 + (1 - Math.min(1, open)) * .18;
					x = boxCx + (x - boxCx) * blinkSpreadX + gazeX;
					y = boxCy + (y - boxCy) * blinkSquishY + gazeY;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .09);
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_HIGHLIGHT_SUB: {
					const eg = this.gazeTravelFor(isLeftPart);
					x += lookX * eg.highlightSubX * anchors.eyeGazeScaleX - p.ParamEyeJellyX * 1.8 * Math.max(.55, anchors.eyeGazeScaleX);
					y += -lookY * eg.highlightSubY * anchors.eyeGazeScaleY + p.ParamEyeJellyY * 2.2 * Math.max(.55, anchors.eyeGazeScaleY);
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .09);
					this.applyHeadTransformInPlace(x, y, .75, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_STARRY: {
					const twinkle = (.62 + .08 * Math.sin(timeSec * 5.2 + (isLeftPart ? .8 : 0))) * starScale(this.fStarry);
					const starRot = Math.sin(timeSec * 2.4 + (isLeftPart ? .5 : 0)) * .07;
					const gazeX = lookX * starTravelX(this.renderConfig.eyeGaze, ownPupil) * anchors.eyeGazeScaleX + p.ParamEyeJellyX * 3 * Math.max(.55, anchors.eyeGazeScaleX);
					const gazeY = -lookY * starTravelY(this.renderConfig.eyeGaze, ownPupil) * anchors.eyeGazeScaleY + p.ParamEyeJellyY * 2.6 * Math.max(.55, anchors.eyeGazeScaleY);
					x = boxCx + (x - boxCx) * twinkle;
					y = boxCy + (y - boxCy) * twinkle;
					this.rotate2DInPlace(x, y, boxCx, boxCy, starRot);
					x = this.tmpX + gazeX;
					y = this.tmpY + gazeY;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .09);
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_LASHES_UPPER: {
					const open = isLeftPart ? openL : openR;
					const smile = isLeftPart ? smileL : smileR;
					const closeAmt = Math.max(0, 1 - open);
					const wideAmt = Math.max(0, open - 1);
					const lid0 = this.fLashBend ? this.lidYAt(isLeftPart, x) : NaN;
					if (lid0 === lid0) {
						const sc = this.partMap.get(isLeftPart ? "eye_L_sclera" : "eye_R_sclera").meta.bounds;
						const eyeCy = this.shutLineY(isLeftPart, x, open);
						const lidScaleY = .05 + Math.max(.04, open) * .95;
						const inner = (x - (sc.x + sc.w / 2)) * this.lidInnerSide(isLeftPart) > 0;
						const shut = this.layout.projectLids ? smoothstep01(.5, 1, closeAmt) : 0;
						const follow = !this.layout.projectLids ? Math.max(0, 1 - this.lidOutside(isLeftPart, x) / 10) : inner ? 1 - smoothstep01(0, 34, this.lidOutside(isLeftPart, x)) : open > 1 ? Math.max(0, 1 - this.lidOutside(isLeftPart, x) / 10) : 1 - smoothstep01(0, 44, this.lidOutside(isLeftPart, x));
						const reach = follow + (1 - follow) * shut;
						const c = Math.min(1, closeAmt) * reach;
						const fold = shut * (y < lid0 ? smoothstep01(.7, 1.6, this.lidAcross(isLeftPart, x)) : 1);
						const open0 = (y < lid0 ? 1 - .4 * c : 1 - .62 * c) * (1 - .45 * shut * this.lidAway(isLeftPart));
						const thin = open0 + (.05 - open0) * fold;
						const cover = (this.lidYAt(isLeftPart, x, true) - lid0) * lidScaleY * smoothstep01(.6, 1, c);
						const lifted = lid0 + ((lid0 - eyeCy) * (lidScaleY - 1) + cover) * reach + (y - lid0) * thin;
						y = lid.fold > 0 ? lid.upperY(sc, x, y, this.lidAcross(isLeftPart, x), eyeCy, lifted) : lifted;
					} else {
						const dropCurve = evalBezierPath1D(u, .55, 1.12, 1.12, .55);
						y += (closeAmt * 18 * dropCurve - wideAmt * 4.5 * dropCurve) * anchors.eyeBlinkScale;
					}
					if (smile > .01) {
						const smileArc = evalBezierPath1D(u, .15, -.45, -.45, .15);
						y += smile * 3.2 * smileArc;
					}
					const wingWeight = isLeftPart ? Math.pow(u, 2.2) : Math.pow(1 - u, 2.2);
					y += p.ParamLashWiggle * 3 * wingWeight;
					x += p.ParamLashWiggle * 1.1 * wingWeight * (isLeftPart ? 1 : -1);
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .73, .69, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_LASHES_LOWER: {
					const smile = isLeftPart ? smileL : smileR;
					const arch = evalBezierPath1D(u, .1, 1, 1, .1);
					const bot0 = this.fLashBend ? this.lidYAt(isLeftPart, x, true) : NaN;
					if (bot0 === bot0) {
						const open = isLeftPart ? openL : openR;
						const sc = this.partMap.get(isLeftPart ? "eye_L_sclera" : "eye_R_sclera").meta.bounds;
						const eyeCy = this.shutLineY(isLeftPart, x, open);
						const lidScaleY = .05 + Math.max(.04, open) * .95;
						let dy = (bot0 - eyeCy) * (lidScaleY - 1);
						const vs = (bot0 - sc.y) / sc.h;
						if (smile > .01 && vs > .5) {
							const us = Math.max(0, Math.min(1, (x - sc.x) / sc.w));
							const room = lid.lowerLift;
							dy -= smile * 4.2 * evalBezierPath1D(us, 0, 1, 1, 0) * ((vs - .5) / .5) * room;
						}
						const reach = Math.max(0, 1 - this.lidOutside(isLeftPart, x) / 10);
						y += dy * reach - smile * 4.2 * arch * (1 - reach);
					} else y -= smile * 4.2 * arch;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .72, .68, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_CREASE: {
					const open = isLeftPart ? openL : openR;
					const smile = isLeftPart ? smileL : smileR;
					const closeAmt = Math.max(0, 1 - open);
					const wideAmt = Math.max(0, open - 1);
					const curve = evalBezierPath1D(u, .5, 1.08, 1.08, .5);
					y += (closeAmt * 11 * curve - wideAmt * 5 * curve) * anchors.eyeBlinkScale - smile * 1.8 * curve;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .74, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_CLOSED: {
					const smile = isLeftPart ? smileL : smileR;
					const arch = evalBezierPath1D(u, .1, 1.1, 1.1, .1);
					y += (.55 - smile) * 6 * arch;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .73, .69, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.EYE_GENERIC: {
					const lidScaleY = .25 + Math.max(.05, isLeftPart ? openL : openR) * .75;
					y = boxCy + (y - boxCy) * lidScaleY;
					const sideSign = isLeftPart ? 1 : -1;
					x = boxCx + (x - boxCx) * (1 - Math.max(0, -axFlat * sideSign) * .1);
					this.applyHeadTransformInPlace(x, y, .73, .69, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.BROW: {
					const browY = isLeftPart ? p.ParamBrowLY : p.ParamBrowRY;
					const browAngle = isLeftPart ? p.ParamBrowLAngle : p.ParamBrowRAngle;
					const browForm = isLeftPart ? p.ParamBrowLForm : p.ParamBrowRForm;
					const archCurve = evalBezierPath1D(u, -.3, 1, 1, -.3);
					y -= browForm * 3.8 * archCurve;
					const angleRad = browAngle * .22 * (isLeftPart ? -1 : 1);
					this.rotate2DInPlace(x, y, boxCx, boxCy, angleRad);
					x = this.tmpX;
					y = this.tmpY - browY * 10.5;
					this.applyHeadTransformInPlace(x, y, .76, .74, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.MOUTH_CLOSED: {
					this.skull.restY = by0;
					if (seam) {
						this.lips.place(seam, true, x, y, u, v, this.xy);
						this.applyHeadTransformInPlace(this.xy[0], this.xy[1], .76, .7, .05, true);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					const cornerCurve = evalBezierPath1D(u, 1, -.15, -.15, 1);
					const widthFactor = Math.max(.45, .92 + mouthForm * .22 - mouthPucker * .36 + fine.weigh(-.14, -.1, .06, 0));
					x = boxCx + (x - boxCx) * widthFactor + this.fMouthShiftX;
					if (fine.press > 0) y = boxCy + (y - boxCy) * fine.pressed(.42);
					y -= mouthForm * 5 * cornerCurve * fine.pressed(.35);
					if (mouthPucker > 0) y += mouthPucker * CLOSED_PUCKER_CORNER_DROP_PX * cornerCurve;
					y -= mouthX * (u - .5) * 6;
					if (fine.shrug > 0) y -= fine.shrug * 4.4 * evalBezierPath1D(u, -.35, 1, 1, -.35);
					if (fine.upperUp > 0 || fine.lowerDown > 0) y += fine.lipShiftY(v, 0, 1.8, 1.8);
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.MOUTH_POUT:
					this.mouthShapeInPlace(Role.MOUTH_POUT, b, x, y, u, v);
					if (part.lineDist && this.fMouthLine) this.keepMouthLineInPlace(part, i, role, b, x, y);
					x = this.tmpX;
					y = this.tmpY;
					this.applyHeadTransformInPlace(x, y, .77, .71, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.MOUTH_CAVITY:
					if (seam) {
						this.lips.place(seam, false, x, y, u, v, this.xy);
						this.applyHeadTransformInPlace(this.xy[0], this.xy[1], .76, .7, .05, true);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					this.mouthShapeInPlace(role, b, x, y, u, v);
					if (part.lineDist && this.fMouthLine) this.keepMouthLineInPlace(part, i, role, b, x, y);
					x = this.tmpX;
					y = this.tmpY;
					if (part.cavityTongue && this.tongue.stretch > 0) {
						this.tongue.stretchInto(x, y, v, b, this.fMouthShiftX, mouthX, this.xy);
						x = this.xy[0];
						y = this.xy[1];
					}
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.MOUTH_TEETH: {
					const topY = b.y + b.h * .22;
					const teethScaleY = (.55 + mouthOpen * .45 + fine.upperUp * .18) * fine.pressed(.26);
					x = boxCx + (x - boxCx) * Math.max(.55, this.fMouthScaleX * .94) + this.fMouthShiftX * .96;
					y = topY + (y - topY) * teethScaleY - mouthForm * 1.5 - mouthX * (u - .5) * 3.6 - fine.weigh(0, 2.2, 2.2, 0);
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.MOUTH_TONGUE:
					this.tongue.deformInnerInto(x, y, u, v, b, this.fMouthScaleX, this.fMouthShiftX, mouthOpen, mouthPucker, mouthX, this.xy);
					this.applyHeadTransformInPlace(this.xy[0], this.xy[1], .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.MOUTH_TONGUE_OUT:
					this.tongue.deformOutLayerInto(x, y, u, v, b, this.fMouthScaleX, this.fMouthShiftX, mouthX, this.xy);
					this.applyHeadTransformInPlace(this.xy[0], this.xy[1], .77, .71, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.MOUTH_GENERIC: {
					const genericScaleY = (.4 + mouthOpen * .65 + fine.weigh(0, 0, .1, .12)) * fine.pressed(.3);
					x = boxCx + (x - boxCx) * Math.max(.5, this.fMouthScaleX) + this.fMouthShiftX;
					y = boxCy + (y - boxCy) * genericScaleY + fine.lipShiftY(v, 2.4, 1.4, 1.6);
					this.applyHeadTransformInPlace(x, y, .76, .7, .05, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.HAIR_SIDE: {
					if (this.renderConfig.frontHairUnified) {
						this.frontHairInPlace(x, y, bx0, by0, anchors, p, strandGroupX(part.meta.strandGroup, b), part.meta.group === "accessory" ? [b.x + b.w / 2, b.y + b.h / 2] : void 0, part.meta.id);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					const gv = Math.max(0, Math.min(1, (by0 - sideParentTopY) / sideParentH));
					const midW = Math.sin(gv * Math.PI * .85);
					const tipW = Math.pow(gv, 1.75);
					const asym = (isLeftPart ? 1.05 : .95) * (1 + strandLag * .35);
					const swayX = (p.ParamHairSide1 * 15 * midW + p.ParamHairSide2 * 30 * tipW) * asym;
					const liftY = -Math.abs(p.ParamHairSide2) * 6 * tipW;
					const free = this.skull.active ? this.skull.strandWeight(bx0, by0) : 1;
					x += swayX * free;
					y += liftY * free;
					this.rotate2DInPlace(x, y, sideParentRootX, sideParentRootY, -p.ParamHairSide1 * .05 * free);
					const parallaxX = .76 + axFlat * (isLeftPart ? 1 : -1) * .12;
					const rootWeight = hairRootWeight(anchors.hairRoots, by0, hasSideParent ? gv : 0);
					this.applyHairTransformInPlace(this.tmpX, this.tmpY, rootWeight, parallaxX, .76, .05);
					this.relaxHairInPlace(by0);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.HAIR_BANGS: {
					if (this.renderConfig.frontHairUnified) {
						this.frontHairInPlace(x, y, bx0, by0, anchors, p, strandGroupX(part.meta.strandGroup, b), part.meta.group === "accessory" ? [b.x + b.w / 2, b.y + b.h / 2] : void 0, part.meta.id);
						x = this.tmpX;
						y = this.tmpY;
						break;
					}
					const gv = anchors.hasBangsBounds ? Math.max(0, Math.min(1, (by0 - anchors.bangsTopY) / anchors.bangsH)) : v;
					const tipW = Math.pow(Math.max(0, (gv - .18) / .82), 1.65);
					const phaseScale = 1 + strandLag * .4;
					x += p.ParamHairFront * 15 * tipW * phaseScale * (this.skull.active ? this.skull.strandWeight(bx0, by0) : 1);
					y -= Math.abs(p.ParamHairFront) * 2.8 * tipW;
					this.applyHairTransformInPlace(x, y, hairRootWeight(anchors.hairRoots, by0, gv), .88, .82, .05);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.AHOGE: {
					const tipFlex = 1 - v;
					y = rootY + (y - rootY) * (1 + p.ParamCatEarBounce * .085);
					x += p.ParamAhoge * 11 * tipFlex * tipFlex;
					this.rotate2DInPlace(x, y, rootX, rootY, p.ParamAhoge * .36);
					this.applyHeadTransformInPlace(this.tmpX, this.tmpY, .72, .88, .04);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.PROP_HEAD:
					y -= p.ParamCatEarBounce * 5.2;
					this.rotate2DInPlace(x, y, rootX, rootY, p.ParamAhoge * .045);
					this.applyHeadTransformInPlace(this.tmpX, this.tmpY, .92, .94, .06);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.PROP_HAND: {
					const armSwing = rootX < this.fHeadBase0X ? p.ParamArmR : p.ParamArmL;
					const bob = Math.sin(timeSec * 2.2 + part.hashPhase * 3.1) * 3.4 - this.fBreath * 3.2;
					const sway = Math.cos(timeSec * 1.5 + part.hashPhase * 2.4) * 2.2 + p.ParamRibbonSway * 5;
					this.rotate2DInPlace(x, y, rootX, rootY, armSwing * .14 + Math.sin(timeSec * 1.8 + part.hashPhase * 3) * .028);
					this.evalBodyPointInPlace(this.tmpX + sway + armSwing * 10, this.tmpY + bob - Math.abs(armSwing) * 4, .45, true);
					x = this.tmpX;
					y = this.tmpY;
					break;
				}
				case Role.PROP_FLOAT: {
					const bob = Math.sin(timeSec * 2.4 + part.hashPhase * 4.2) * 5.2;
					const drift = Math.cos(timeSec * 1.6 + part.hashPhase * 2.8) * 2.4;
					const tilt = Math.sin(timeSec * 1.9 + part.hashPhase * 3.5) * .042 + this.fAzRad * .25;
					this.rotate2DInPlace(x, y, rootX, rootY, tilt);
					x = this.tmpX + drift + this.fAx * .26;
					y = this.tmpY + bob + this.fAy * .16;
					break;
				}
				case Role.FALLBACK_HEAD:
					this.applyHeadTransformInPlace(x, y, .35, .35, .05);
					x = this.tmpX;
					y = this.tmpY;
					break;
				case Role.FALLBACK_BODY:
				default:
					this.evalBodyPointInPlace(x, y, 1, true);
					x = this.tmpX;
					y = this.tmpY;
			}
			if (fittedPanel && by0 <= fittings.buckle[1] + 2.92 * this.poseSpan) {
				this.warpOut[0] = x;
				this.warpOut[1] = y;
				this.bodice.attach(bx0, by0, this.warpOut, role === Role.BODY_INNER, carriesPlush);
				x = this.warpOut[0];
				y = this.warpOut[1];
			}
			if (this.neckJoin && (role === Role.BODY_INNER || role === Role.NECK_SHADOW || role === Role.FACE_BASE)) {
				const [jx, jy] = this.neckJoin;
				const d = Math.hypot((bx0 - jx) * .76, by0 - jy) / this.poseSpan;
				if (d < 1.22) {
					const t = Math.min(1, Math.max(0, (1.22 - d) / .88));
					const w = t * t * (3 - 2 * t);
					this.skull.project(bx0, by0, Role.FACE_BASE, false);
					const dx = this.skull.x - this.fHeadBase0X, dy = this.skull.y - this.fHeadBase0Y;
					const hx = this.fLiveHeadPivotX + dx * this.fCosHeadRoll - dy * this.fSinHeadRoll;
					const hy = this.fLiveHeadPivotY + dx * this.fSinHeadRoll + dy * this.fCosHeadRoll;
					this.evalBodyPointInPlace(bx0, by0, 1, true);
					const blend = w * Math.min(1, 6 * (Math.abs(this.fAx) + Math.abs(this.fAy) + Math.abs(this.fAzRad)));
					x += (hx * .68 + this.tmpX * .32 - x) * blend;
					y += (hy * .68 + this.tmpY * .32 - y) * blend;
					if (role === Role.BODY_INNER) y -= blend * this.poseSpan * (.095 * Math.abs(this.fAy) + .03 * Math.abs(this.fAx));
				}
			}
			if (h9ChainActive) {
				const lx = this.h9LocalSet ? bx0 + this.h9LocalX - h9StartX : bx0;
				const ly = this.h9LocalSet ? by0 + this.h9LocalY - h9StartY : by0;
				mapHead9AxisPointInto(this.head9AxisStates, h9Chain[0], lx, ly, this.h9MapOut);
				const h9dx = this.h9MapOut[0] - lx;
				const h9dy = this.h9MapOut[1] - ly;
				const cosRoll = this.fCosHeadRoll;
				const sinRoll = this.fSinHeadRoll;
				x += cosRoll * h9dx - sinRoll * h9dy;
				y += sinRoll * h9dx + cosRoll * h9dy;
			}
			if (this.bodyShift.active) {
				this.bodyShift.project(x, y, this.xy, role === Role.PROP_FLOAT ? .45 : 1);
				x = this.xy[0];
				y = this.xy[1];
			}
			dst[i] = x;
			dst[i + 1] = y;
		}
		if (headAnchor) this.skull.clearAnchor();
		if (part.blendOpacity) {
			for (const b of part.blendOpacity) opacity += evalBlendScalar(b.keys, b.values, p[b.param]);
			opacity = opacity < 0 ? 0 : opacity > 1 ? 1 : opacity;
		}
		part.liveOpacity = opacity;
		part.liveLedGlow = ledGlow;
		part.liveCheekBlush = cheekBlush;
		part.liveSparkleBoost = sparkleBoost;
		part.needsDeform = false;
		part.bufferDirty = true;
		part.lastMetaOpacity = part.meta.opacity;
	}
	/** One mask target shared by the eye clips and successive cast shadows. */
	beginMask(w, h) {
		const gl = this.gl;
		if (!this.clipFbo || !this.clipTex || this.clipW !== w || this.clipH !== h) {
			if (!this.clipTex) this.clipTex = gl.createTexture();
			if (!this.clipFbo) this.clipFbo = gl.createFramebuffer();
			gl.activeTexture(gl.TEXTURE1);
			this.cachedTexUnit = 1;
			gl.bindTexture(gl.TEXTURE_2D, this.clipTex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.clipFbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.clipTex, 0);
			this.clipW = w;
			this.clipH = h;
		} else gl.bindFramebuffer(gl.FRAMEBUFFER, this.clipFbo);
		this.setStencilTest(false);
		this.setColorMask(true);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}
	bindMask(inverse = false) {
		const gl = this.gl;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.activeTexture(gl.TEXTURE1);
		this.cachedTexUnit = 1;
		gl.bindTexture(gl.TEXTURE_2D, this.clipTex);
		gl.uniform1i(this.uUseClip, inverse ? 2 : 1);
	}
	/** Unbinds the clip texture, so the next mask can be drawn into it. */
	endClip() {
		const gl = this.gl;
		gl.uniform1i(this.uUseClip, 0);
		gl.activeTexture(gl.TEXTURE1);
		this.cachedTexUnit = 1;
		gl.bindTexture(gl.TEXTURE_2D, null);
	}
	setStencilTest(enabled) {
		if (this.cachedStencilTest !== enabled) {
			if (enabled) this.gl.enable(this.gl.STENCIL_TEST);
			else this.gl.disable(this.gl.STENCIL_TEST);
			this.cachedStencilTest = enabled;
		}
	}
	setColorMask(writeColor) {
		if (this.cachedColorMask !== writeColor) {
			this.gl.colorMask(writeColor, writeColor, writeColor, writeColor);
			this.cachedColorMask = writeColor;
		}
	}
	setBlend(enabled, src, dst) {
		if (this.cachedBlendEnabled !== enabled) {
			if (enabled) this.gl.enable(this.gl.BLEND);
			else this.gl.disable(this.gl.BLEND);
			this.cachedBlendEnabled = enabled;
		}
		if (enabled && (this.cachedBlendSrc !== src || this.cachedBlendDst !== dst)) {
			this.gl.blendFunc(src, dst);
			this.cachedBlendSrc = src;
			this.cachedBlendDst = dst;
		}
	}
	drawPartMesh(part, opacity, ledGlow, cheekBlush, sparkleBoost, mode, offsetX = 0, offsetY = 0) {
		const gl = this.gl;
		if (mode === 0 && part.role === Role.FACE_BASE && this.skull.active && this.manifest) {
			const { eyeLCenter: l, eyeRCenter: r } = this.manifest;
			const b = part.meta.bounds, unit = this.poseSpan;
			gl.uniform2f(this.uHeadAngles, this.fTurnX, this.fTurnY);
			gl.uniform3f(this.uFaceAxis, b.w / unit, b.h / unit, this.skull.eyeAngle);
			gl.uniform2f(this.uFaceOrigin, (b.x - (l[0] + r[0]) / 2) / unit, (b.y - (l[1] + r[1]) / 2) / unit);
			this.setNoseUniforms(this.manifest);
			const prof = this.skull.profile;
			if (prof) {
				for (let i = 0; i < 24; i++) {
					const [el, er] = this.skull.edgesAt(prof.top + (prof.bot - prof.top) * i / 23);
					this.faceEdgeData[i * 2] = el;
					this.faceEdgeData[i * 2 + 1] = er;
				}
				gl.uniform2fv(this.uFaceEdge, this.faceEdgeData);
				gl.uniform3f(this.uFaceRows, prof.top, prof.bot, 1);
			} else gl.uniform3f(this.uFaceRows, 0, 1, 0);
			this.facePass = true;
		} else if (this.facePass) {
			gl.uniform2f(this.uHeadAngles, 0, 0);
			this.facePass = false;
		}
		if (part.bufferDirty) {
			if (this.cachedArrayBuffer !== part.vertexBuffer) {
				gl.bindBuffer(gl.ARRAY_BUFFER, part.vertexBuffer);
				this.cachedArrayBuffer = part.vertexBuffer;
			}
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, part.deformedPositions);
			part.bufferDirty = false;
		}
		const targetVao = mode === 1 ? part.wireVao : part.vao;
		if (this.cachedVao !== targetVao) {
			gl.bindVertexArray(targetVao);
			this.cachedVao = targetVao;
		}
		if (mode !== 1) {
			if (this.cachedTexUnit !== 0) {
				gl.activeTexture(gl.TEXTURE0);
				this.cachedTexUnit = 0;
			}
			if (this.cachedBoundTexture !== part.texture) {
				gl.bindTexture(gl.TEXTURE_2D, part.texture);
				this.cachedBoundTexture = part.texture;
				this.sampling.use(gl, part.sampling);
			}
			if (!this.cachedTexUniformBound) {
				gl.uniform1i(this.uTex, 0);
				this.cachedTexUniformBound = true;
			}
		}
		if (this.cachedOffsetX !== offsetX || this.cachedOffsetY !== offsetY) {
			gl.uniform2f(this.uOffsetPx, offsetX, offsetY);
			this.cachedOffsetX = offsetX;
			this.cachedOffsetY = offsetY;
		}
		if (this.cachedOpacity !== opacity) {
			gl.uniform1f(this.uOpacity, opacity);
			this.cachedOpacity = opacity;
		}
		const cutoff = (mode === 2 || mode === 4) && part.role === Role.MOUTH_CAVITY ? this.layout.cavityCutoff : .32;
		if (this.cachedAlphaCutoff !== cutoff) {
			gl.uniform1f(this.uAlphaCutoff, cutoff);
			this.cachedAlphaCutoff = cutoff;
		}
		if (this.cachedLedGlow !== ledGlow) {
			gl.uniform1f(this.uLedGlow, ledGlow);
			this.cachedLedGlow = ledGlow;
		}
		if (this.cachedCheekBlush !== cheekBlush) {
			gl.uniform1f(this.uCheekBlush, cheekBlush);
			this.cachedCheekBlush = cheekBlush;
		}
		if (this.cachedSparkleBoost !== sparkleBoost) {
			gl.uniform1f(this.uSparkleBoost, sparkleBoost);
			this.cachedSparkleBoost = sparkleBoost;
		}
		const seam = this.renderConfig.lipSeam;
		if (seam && mode === 0 && (part.meta.id === seam.lip || part.meta.id === seam.cavity)) {
			const border = part.meta.id === seam.lip;
			mode = border ? 9 : 8;
			this.lips.use(gl, seam, border);
		}
		if (this.cachedMode !== mode) {
			gl.uniform1i(this.uMode, mode);
			this.cachedMode = mode;
		}
		const globe = this.renderConfig.backHairGlobe;
		const cord = this.renderConfig.cordBridge;
		this.cordMaterial.layer(gl, part.meta.bounds, cord?.part === part.meta.id ? cord : void 0);
		this.hairMaterial.layer(gl, part.meta.bounds, globe?.finish?.[part.meta.id], this.napeActive && part.meta.globeLayer && part.meta.globeLayer !== "line" ? globe?.nape : void 0);
		const lid = part.sideSign >= 0 ? this.lidL : this.lidR;
		const shade = lid.shade > 0 && (part.role === Role.EYE_SCLERA || followsGaze(part.role)) ? lid.shade : 0;
		if (this.lidShade !== shade) {
			gl.uniform1f(this.uLidShade, shade);
			this.lidShade = shade;
		}
		let feather = false;
		if (lid.taper > 0 && part.role === Role.EYE_LASHES_UPPER) {
			const left = part.sideSign >= 0;
			const eye = this.lidEdges(left)?.part.meta.bounds;
			if (eye) {
				const b = part.meta.bounds;
				const side = this.lidInnerSide(left);
				const start = eye.x + eye.w * (.5 + side * .394);
				const scale = side / (eye.w * .22);
				const low = (eye.y - b.y + eye.h * .135) / b.h;
				gl.uniform4f(this.uLashFold, scale * b.w, scale * (b.x - start), low, lid.taper);
				feather = true;
			}
		}
		if (!feather && this.lashFoldActive) gl.uniform4f(this.uLashFold, 0, 0, 0, 0);
		this.lashFoldActive = feather;
		let vClipX = -1;
		let vClipY = 0;
		if (mode === 0 && part.role === Role.MOUTH_TONGUE_OUT) {
			this.tongue.outLayerCutInto(part.meta.bounds.h, this.vClipScratch);
			vClipX = this.vClipScratch[0];
			vClipY = this.vClipScratch[1];
		}
		if (this.cachedVClipX !== vClipX || this.cachedVClipY !== vClipY) {
			gl.uniform2f(this.uVClip, vClipX, vClipY);
			this.cachedVClipX = vClipX;
			this.cachedVClipY = vClipY;
		}
		const count = this.cullEmpty && mode !== 5 ? part.paintedCount : part.indexCount;
		const offset = count === part.indexCount ? 0 : part.triangles.byteLength;
		if (mode === 1) gl.drawElements(gl.LINES, part.wireIndexCount, gl.UNSIGNED_SHORT, 0);
		else {
			gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, offset);
			if (mode === 0 && this.hairMaterial.under(gl)) {
				const src = this.cachedBlendSrc, dst = this.cachedBlendDst;
				this.setBlend(true, gl.ONE_MINUS_DST_ALPHA, gl.ONE);
				gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, offset);
				this.setBlend(true, src, dst);
			}
		}
	}
	getManifest() {
		return this.manifest;
	}
	render(params, options, sizeOverride) {
		if (this.contextLost) return;
		const gl = this.gl;
		const manifest = this.manifest;
		const anchors = this.anchors;
		if (!manifest || !anchors || this.parts.length === 0) return;
		this.sampling.resize(this.canvas, this.renderConfig.sampling, sizeOverride);
		const displayW = gl.drawingBufferWidth, displayH = gl.drawingBufferHeight;
		if (!displayW || !displayH) return;
		this.cullEmpty = options.zoom * Math.min(displayW / manifest.canvasWidth, displayH / manifest.canvasHeight) >= .66;
		this.setStencilTest(false);
		this.setColorMask(true);
		gl.viewport(0, 0, displayW, displayH);
		gl.clearStencil(0);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
		if (this.cachedProgram !== this.program) {
			gl.useProgram(this.program);
			this.cachedProgram = this.program;
			this.cachedTexUniformBound = false;
			gl.uniform1i(this.uClipMask, 1);
			gl.uniform1i(this.uUseClip, 0);
		}
		if (this.cachedCanvasW !== manifest.canvasWidth || this.cachedCanvasH !== manifest.canvasHeight) {
			gl.uniform2f(this.uCanvasSize, manifest.canvasWidth, manifest.canvasHeight);
			this.cachedCanvasW = manifest.canvasWidth;
			this.cachedCanvasH = manifest.canvasHeight;
		}
		if (this.cachedViewportW !== displayW || this.cachedViewportH !== displayH) {
			gl.uniform2f(this.uViewportSize, displayW, displayH);
			this.cachedViewportW = displayW;
			this.cachedViewportH = displayH;
		}
		if (this.cachedZoom !== options.zoom) {
			gl.uniform1f(this.uZoom, options.zoom);
			this.cachedZoom = options.zoom;
		}
		if (this.cachedPanX !== options.panX || this.cachedPanY !== options.panY) {
			gl.uniform2f(this.uPan, options.panX, options.panY);
			this.cachedPanX = options.panX;
			this.cachedPanY = options.panY;
		}
		this.setBlend(true, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const timeSec = options.timeSec ?? performance.now() / 1e3;
		const turnOn = headTurnOn(options.head9AxisEnabled, manifest.capabilities);
		const turnSwitched = turnOn !== this.lastTurnOn;
		this.lastTurnOn = turnOn;
		const frameChanged = this.shouldDeformFrame(params) || turnSwitched || this.head9AxisDirty;
		this.head9AxisDirty = false;
		let anyDirty = frameChanged;
		if (!anyDirty) for (let i = 0; i < this.parts.length; i++) {
			const part = this.parts[i];
			if (part.meta.visible && part.needsDeform) {
				anyDirty = true;
				break;
			}
		}
		let glueDirty = false;
		if (this.glues.length) {
			glueDirty = frameChanged;
			for (const g of this.glues) if (g.a.needsDeform || g.b.needsDeform || g.a.meta.grip || g.b.meta.grip) glueDirty = true;
			if (glueDirty) anyDirty = true;
		}
		if (anyDirty) {
			this.prepareFrameKinematics(params, manifest, anchors, timeSec, turnOn);
			for (let i = 0; i < this.parts.length; i++) {
				const part = this.parts[i];
				if (!part.meta.visible) continue;
				if (frameChanged || part.needsDeform || part.meta.grip || glueDirty && part.glued) this.deformPart(part, params, anchors);
			}
			this.applyGripBindings();
			if (glueDirty) this.applyGlue(params);
		}
		const layers = this.layers;
		const tongue = this.tongue.plan(layers.cavity, layers.tongue, layers.tongueOut, ownAlpha, liveAlpha);
		const tongueOverLip = tongue.overLipPass ? layers.cavity[tongue.overLipAfter] : null;
		const axNorm = params.ParamAngleX / 30;
		const light = this.renderConfig.light;
		let castX = 0, castY = 0, castSoft = 1;
		if (light) {
			const yaw = params.ParamAngleX / 30 * TURN_RAD + params.ParamBodyAngleX * Math.PI / 180;
			const pitch = params.ParamAngleY / 30 * .295 + params.ParamBodyAngleY * Math.PI / 180;
			const [lx, ly, lz] = light.dir;
			const ndl = Math.max(.2, Math.sin(yaw) * Math.cos(pitch) * lx - Math.sin(pitch) * ly + Math.cos(yaw) * Math.cos(pitch) * lz);
			castSoft = lightReach(lz, ndl, light.maxReach);
			const scaled = light.maxReach !== void 0 && ndl < lz;
			castX = scaled ? -lx * (castSoft / lz) : -lx / ndl;
			castY = scaled ? -ly * (castSoft / lz) : -ly / ndl;
		}
		this.napeActive = false;
		if (this.renderConfig.backHairGlobe?.nape && this.poseSpan) {
			const face = this.partMap.get("face_base");
			if (face?.grid) {
				this.napeActive = true;
				sampleGridInto(face.grid, this.fHeadBase0X, this.fHeadBase0Y, this.napePivot);
				const dx = this.poseSpan * .36 * this.fTurnX;
				this.hairMaterial.frame(gl, this.napePivot[0] - dx * this.fCosHeadRoll, this.napePivot[1] - dx * this.fSinHeadRoll, this.fCosHeadRoll / this.poseSpan, this.fSinHeadRoll / this.poseSpan);
			}
		}
		const fringe = this.fringeFrame.scan(layers.fringe, liveAlpha, isMainFringe);
		const fringeLast = fringe.overPassAfter >= 0 ? layers.fringe[fringe.overPassAfter] : null;
		let lastMask = null;
		for (const part of this.parts) {
			if (part.meta.maskOnly || !isDrawn(liveAlpha(part))) continue;
			const clipBy = part.role === Role.MOUTH_TONGUE_OUT ? void 0 : part.meta.clipBy;
			const inverse = part.meta.clipInvert === true;
			const maskPart = clipBy ? this.partMap.get(clipBy) : void 0;
			const visibleMask = maskPart && maskPart.meta.visible && maskPart.liveOpacity > .01;
			if (clipBy && (visibleMask || !inverse)) {
				if (visibleMask) {
					if (!this.skull.active) {
						this.setStencilTest(true);
						gl.clear(gl.STENCIL_BUFFER_BIT);
						this.setColorMask(false);
						gl.stencilFunc(gl.ALWAYS, 1, 255);
						gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
						this.drawPartMesh(maskPart, 1, 0, 0, 0, 2);
						this.setColorMask(true);
						gl.stencilFunc(inverse ? gl.NOTEQUAL : gl.EQUAL, 1, 255);
						gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
						this.drawPartMesh(part, part.liveOpacity, part.liveLedGlow, part.liveCheekBlush, part.liveSparkleBoost, 0);
						this.setStencilTest(false);
					} else {
						if (lastMask !== maskPart) {
							this.beginMask(displayW, displayH);
							this.drawPartMesh(maskPart, 1, 0, 0, 0, 4);
							lastMask = maskPart;
						}
						this.bindMask(inverse);
						const multiply = part.role === Role.NECK_SHADOW && this.fCollarPinned || part.meta.blend === "multiply";
						if (multiply) this.setBlend(true, gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
						this.drawPartMesh(part, part.liveOpacity, part.liveLedGlow, part.liveCheekBlush, part.liveSparkleBoost, 0);
						if (multiply) this.setBlend(true, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
						this.endClip();
					}
				}
			} else this.drawPartMesh(part, part.liveOpacity, part.liveLedGlow, part.liveCheekBlush, part.liveSparkleBoost, 0);
			if (part === tongueOverLip) for (const inner of layers.tongue) {
				if (!inner.meta.visible) continue;
				const alpha = tongue.overLipAlpha(inner.meta.opacity, this.fOpenAlpha);
				if (isDrawn(alpha)) this.drawPartMesh(inner, alpha, 0, 0, 0, 5);
			}
			if (part === layers.backHairLast && this.renderConfig.backHairGlobe?.cover) {
				const back = layers.backHairDome;
				const strength = smoothstep01(.006, .365, Math.abs(this.fTurnX));
				if (back && isDrawn(liveAlpha(back)) && strength > 0) {
					this.setBlend(true, gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
					this.hairMaterial.surface(gl, this.fTurnX);
					this.drawPartMesh(back, strength * back.liveOpacity, 0, 0, 0, 0);
					this.hairMaterial.surface(gl, 0);
					this.setBlend(true, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				}
			}
			const backShadow = this.renderConfig.backHairShadow;
			if (backShadow && part === layers.backHairLast && layers.backHairCasters.length) {
				const depth = light ? backShadow.depth : void 0;
				if (light?.softCast) lastMask = null;
				this.drawCastShadow(layers.backHairUnder, layers.backHairCasters, backShadow.alpha, depth ? backShadow.soft * castSoft : backShadow.soft, backShadow.color ?? BACK_HAIR_SHADOW_COLOR, (caster, out) => {
					if (!depth) {
						out[0] = backShadow.offsetX;
						out[1] = backShadow.offsetY;
						return true;
					}
					const d = caster.role === Role.FACE_BASE ? depth.face : caster.role === Role.HAIR_BANGS ? depth.bangs : depth.side;
					out[0] = castX * d;
					out[1] = castY * d;
					return true;
				});
			}
			const neckShadow = light ? this.renderConfig.neckShadow : void 0;
			if (neckShadow && part.role === Role.BODY_INNER && layers.backHairCasters.length) {
				if (light?.softCast) lastMask = null;
				this.drawCastShadow([part], layers.backHairCasters, neckShadow.alpha, neckShadow.soft * castSoft, neckShadow.color ?? FRINGE_SHADOW_COLOR, (caster, out) => {
					const d = caster.role === Role.FACE_BASE ? neckShadow.depth.face : caster.role === Role.HAIR_SIDE ? neckShadow.depth.side : -1;
					if (d < 0) return false;
					out[0] = castX * d;
					out[1] = castY * d;
					return true;
				});
			}
			if (part.role === Role.FACE_BASE && fringe.active) {
				const shadow = this.renderConfig.bangsShadow;
				const joined = shadow.singleLayer;
				if (joined) {
					lastMask = null;
					this.beginMask(displayW, displayH);
				} else {
					this.setStencilTest(true);
					gl.clear(gl.STENCIL_BUFFER_BIT);
					this.setColorMask(false);
					gl.stencilFunc(gl.ALWAYS, 1, 255);
					gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
					this.drawPartMesh(part, 1, 0, 0, 0, 2);
					this.setColorMask(true);
					gl.stencilFunc(gl.EQUAL, 1, 255);
					gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
				}
				const [red, green, blue] = shadow.color ?? FRINGE_SHADOW_COLOR;
				gl.uniform3f(this.uShadowCol, red, green, blue);
				const reach = 1 + this.bodyShift.lean * .13;
				const lit = light && shadow.depth !== void 0;
				const shadowX = (lit ? castX * shadow.depth : -axNorm * 4.5) * reach;
				const shadowY = (lit ? castY * shadow.depth : shadow.offsetY) * reach;
				for (const caster of layers.fringe) {
					if (!drivesFringeEffects(liveAlpha(caster))) continue;
					if (fringe.mainCastsAlone && !isMainFringe(caster)) continue;
					const inset = shadow.inset?.[caster.meta.id];
					const wrap = typeof inset === "number" ? inset * Math.cos(this.fTurnX * TURN_RAD) : 0;
					this.drawPartMesh(caster, fringeShadowAlpha(joined ? 1 : shadow.alpha, caster.liveOpacity), 0, 0, 0, joined ? 6 : 3, shadowX + wrap * this.fCosHeadRoll, shadowY + wrap * this.fSinHeadRoll);
				}
				if (joined) {
					this.bindMask();
					const radius = (shadow.soft ?? 0) * castSoft * options.zoom * Math.min(displayW / manifest.canvasWidth, displayH / manifest.canvasHeight);
					gl.uniform4f(this.uCast, 1 / displayW, 1 / displayH, 0, 0);
					gl.uniform2f(this.uCastStep, radius / displayW, radius / displayH);
					this.drawPartMesh(part, fringeShadowAlpha(shadow.alpha, part.liveOpacity), 0, 0, 0, 7);
					this.endClip();
				} else this.setStencilTest(false);
			}
			if (part === fringeLast) {
				const contact = this.renderConfig.headSolid?.headwear?.shape?.contact;
				if (light?.softCast && contact && contact.alpha > 0 && layers.brim.length && isDrawn(liveAlpha(layers.brim[0]))) {
					lastMask = null;
					this.drawSoftCast(layers.crown, layers.brim, contact.alpha, contact.soft * castSoft, this.renderConfig.backHairShadow?.color ?? BACK_HAIR_SHADOW_COLOR, (_, out) => {
						out[0] = castX * contact.depth;
						out[1] = castY * contact.depth;
						return true;
					});
				}
				const through = this.renderConfig.sideHairThrough;
				if (through !== void 0) {
					lastMask = null;
					this.beginMask(displayW, displayH);
					const angle = 1 - .58 * smoothstep01(.26, .95, Math.abs(this.fTurnX));
					for (const strand of layers.backHairCasters) {
						if (strand.role !== Role.HAIR_SIDE || strand.meta.group !== "hair" || strand.meta.zIndex > fringeLast.meta.zIndex || !drivesFringeEffects(liveAlpha(strand))) continue;
						this.drawPartMesh(strand, through * angle * strand.liveOpacity, 0, 0, 0, 6);
					}
					for (const strand of layers.fringe) if (drivesFringeEffects(liveAlpha(strand))) this.drawPartMesh(strand, strand.liveOpacity, 0, 0, 0, 6);
					this.bindMask();
				} else {
					this.setStencilTest(true);
					gl.clear(gl.STENCIL_BUFFER_BIT);
					this.setColorMask(false);
					gl.stencilFunc(gl.ALWAYS, 1, 255);
					gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
					for (const strand of layers.fringe) if (drivesFringeEffects(liveAlpha(strand))) this.drawPartMesh(strand, 1, 0, 0, 0, 2);
					this.setColorMask(true);
					gl.stencilFunc(gl.EQUAL, 1, 255);
					gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
				}
				for (let li = 0; li < this.lashThroughParts.length; li++) {
					const tp = this.lashThroughParts[li];
					if (tp.meta.visible && tp.liveOpacity > .02) this.drawPartMesh(tp, tp.liveOpacity * .28, 0, 0, 0, 0);
				}
				for (let bi = 0; bi < this.browParts.length; bi++) {
					const bp = this.browParts[bi];
					if (bp.meta.visible && bp.liveOpacity > .02) this.drawPartMesh(bp, bp.liveOpacity * .68, 0, 0, 0, 0);
				}
				if (through !== void 0) this.endClip();
				else this.setStencilTest(false);
			}
		}
		if (options.showMeshWireframe) {
			this.setBlend(true, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
			for (const part of this.parts) {
				if (!part.meta.visible || part.liveOpacity <= .05) continue;
				this.drawPartMesh(part, .45, 0, 0, 0, 1);
			}
		}
		gl.bindVertexArray(null);
		this.cachedVao = null;
	}
	isOpaqueAtClientPoint(clientX, clientY, alphaThreshold = 12) {
		if (this.disposed || this.gl.isContextLost()) return false;
		const coords = resolveCanvasPixelCoords(clientX, clientY, this.canvas.getBoundingClientRect(), this.canvas.width, this.canvas.height);
		if (!coords) return false;
		this.hitPixel[3] = 0;
		this.gl.readPixels(coords.glX, coords.glY, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.hitPixel);
		return this.hitPixel[3] >= alphaThreshold;
	}
	/** Midpoint of the eyes at rest, in client pixels, in the view last drawn. */
	faceClientPoint() {
		const m = this.manifest;
		if (!m || this.disposed) return null;
		const r = this.canvas.getBoundingClientRect();
		if (r.width <= 0 || r.height <= 0) return null;
		const modelAspect = m.canvasWidth / m.canvasHeight;
		const viewAspect = r.width / r.height;
		const sx = viewAspect > modelAspect ? modelAspect / viewAspect : 1;
		const sy = viewAspect > modelAspect ? 1 : viewAspect / modelAspect;
		const zoom = Number.isFinite(this.cachedZoom) ? this.cachedZoom : 1;
		const panX = Number.isFinite(this.cachedPanX) ? this.cachedPanX : 0;
		const panY = Number.isFinite(this.cachedPanY) ? this.cachedPanY : 0;
		const ex = (m.eyeLCenter[0] + m.eyeRCenter[0]) / 2;
		const ey = (m.eyeLCenter[1] + m.eyeRCenter[1]) / 2;
		const clipX = (ex / m.canvasWidth * 2 - 1) * sx * zoom + panX;
		const clipY = -(ey / m.canvasHeight * 2 - 1) * sy * zoom + panY;
		return {
			x: r.left + (clipX + 1) / 2 * r.width,
			y: r.top + (1 - clipY) / 2 * r.height
		};
	}
	captureSnapshot() {
		return this.canvas.toDataURL("image/png");
	}
	dispose() {
		this.loadVersion++;
		this.disposed = true;
		this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
		this.canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
		const gl = this.gl;
		if (!this.contextLost) {
			for (const entry of this.rigCache) this.releaseParts(entry.parts);
			gl.bindVertexArray(null);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
			gl.deleteProgram(this.program);
			if (this.clipFbo) gl.deleteFramebuffer(this.clipFbo);
			if (this.clipTex) gl.deleteTexture(this.clipTex);
		}
		this.clipFbo = null;
		this.clipTex = null;
		this.rigCache = [];
		this.dropCharacter();
		this.manifest = null;
		this.resetGlStateCache();
	}
};
// src/sdk/player.ts
function createDefaultPhysicsConfig(overrides) {
	return {
		enabled: true,
		hairStiffness: 1,
		hairDamping: .9,
		eyeJellyIntensity: 1,
		clothIntensity: 1,
		earBounce: 1,
		bustIntensity: .7,
		bustSoftness: .55,
		breathEnabled: true,
		breathSpeed: 1,
		breathAmp: 1,
		autoBlink: true,
		blinkInterval: 3.6,
		ledPulse: true,
		...overrides
	};
}
function createDefaultRenderOptions(overrides) {
	return {
		showMeshWireframe: false,
		showPivots: false,
		showBounds: false,
		head9AxisEnabled: true,
		backgroundStyle: "transparent",
		zoom: 1,
		panX: 0,
		panY: -.04,
		...overrides
	};
}
function clamp(v, lo, hi) {
	return v < lo ? lo : v > hi ? hi : v;
}
/**
* Framework-free high-level character player wrapping `Live2DWebGLRenderer` and
* `Live2DPhysicsEngine` with an optional `requestAnimationFrame` loop, smooth
* expression blending, cursor follow, and deterministic `step(dt)` execution.
*/
var CuteRigPlayer = class {
	renderer;
	physics;
	canvas;
	defaultFetch;
	defaultResolveAssetUrl;
	defaultLoadImage;
	onError;
	manifest = null;
	physicsConfig;
	renderOptions;
	partStates = {};
	cursorFollowEnabled;
	cursorTargetX = 0;
	cursorTargetY = 0;
	cursorSmoothX = 0;
	cursorSmoothY = 0;
	activeExpressionId = null;
	expressionTarget = {};
	expressionCurrent = {};
	manualOverrides = {};
	externalForce = null;
	latestParams = createDefaultParams();
	workingParams = createDefaultParams();
	playing = false;
	rafId = null;
	lastFrameMs = null;
	loadAbort = null;
	disposed = false;
	pointerAttached = false;
	constructor(canvas, options) {
		this.canvas = canvas;
		this.defaultFetch = options?.fetch;
		this.defaultResolveAssetUrl = options?.resolveAssetUrl;
		this.defaultLoadImage = options?.loadImage;
		this.onError = options?.onError;
		if (options?.renderer) this.renderer = options.renderer;
		else {
			if (!canvas) throw new Error("CuteRigPlayer requires an HTMLCanvasElement (or options.renderer).");
			const rendererOpts = {
				resolveAssetUrl: options?.resolveAssetUrl,
				loadImage: options?.loadImage
			};
			this.renderer = new Live2DWebGLRenderer(canvas, rendererOpts);
		}
		this.physics = new Live2DPhysicsEngine();
		this.physicsConfig = createDefaultPhysicsConfig({
			...options?.autoBlink !== void 0 ? { autoBlink: options.autoBlink } : {},
			...options?.autoBreath !== void 0 ? { breathEnabled: options.autoBreath } : {},
			...options?.physicsConfig
		});
		this.renderOptions = createDefaultRenderOptions({ ...options?.renderOptions });
		if (options?.view) this.setView(options.view);
		this.cursorFollowEnabled = options?.cursorFollow ?? true;
		if (this.cursorFollowEnabled) this.attachPointerListener();
	}
	handlePointerMove = (event) => {
		if (!this.cursorFollowEnabled || this.disposed) return;
		if (this.canvas) {
			const rect = this.canvas.getBoundingClientRect();
			if (rect.width > 0 && rect.height > 0) {
				const cx = rect.left + rect.width * .5;
				const cy = rect.top + rect.height * .42;
				const radius = Math.max(rect.width, rect.height) * .6;
				const nx = clamp((event.clientX - cx) / radius, -1, 1);
				const ny = clamp(-(event.clientY - cy) / radius, -1, 1);
				this.cursorTargetX = nx;
				this.cursorTargetY = ny;
				return;
			}
		}
		if (typeof window !== "undefined" && window.innerWidth > 0 && window.innerHeight > 0) {
			this.cursorTargetX = clamp(event.clientX / window.innerWidth * 2 - 1, -1, 1);
			this.cursorTargetY = clamp(-(event.clientY / window.innerHeight * 2 - 1), -1, 1);
		}
	};
	attachPointerListener() {
		if (this.pointerAttached || typeof window === "undefined") return;
		window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
		this.pointerAttached = true;
	}
	detachPointerListener() {
		if (!this.pointerAttached || typeof window === "undefined") return;
		window.removeEventListener("pointermove", this.handlePointerMove);
		this.pointerAttached = false;
	}
	async loadRigUrl(rigUrl, options) {
		if (this.disposed) throw new Error("Cannot load rig on a destroyed CuteRigPlayer.");
		this.loadAbort?.abort();
		const controller = new AbortController();
		this.loadAbort = controller;
		const signal = options?.signal;
		const onExternalAbort = () => controller.abort();
		if (signal) {
			if (signal.aborted) controller.abort();
			else signal.addEventListener("abort", onExternalAbort, { once: true });
		}
		try {
			const manifest = await loadRigFromUrl(rigUrl, {
				fetch: options?.fetch ?? this.defaultFetch,
				resolveAssetUrl: options?.resolveAssetUrl,
				characterId: options?.characterId,
				signal: controller.signal
			});
			if (controller.signal.aborted || this.disposed) return manifest;
			await this.loadManifest(manifest, options?.renderConfig, controller.signal);
			return manifest;
		} finally {
			signal?.removeEventListener("abort", onExternalAbort);
			if (this.loadAbort === controller) this.loadAbort = null;
		}
	}
	async loadManifest(manifest, renderConfig, signal) {
		if (this.disposed || signal?.aborted) return;
		await this.renderer.loadRig(manifest, renderConfig, signal, {
			resolveAssetUrl: this.defaultResolveAssetUrl,
			loadImage: this.defaultLoadImage
		});
		if (this.disposed || signal?.aborted) return;
		this.manifest = manifest;
		this.physics.setChains(manifest.physics, manifest.physicsFps);
		this.physics.setHairTuning(renderConfig?.hairPhysics);
		this.physics.reset();
		const states = {};
		for (const part of manifest.parts) states[part.id] = {
			visible: part.visible,
			opacity: part.opacity
		};
		this.partStates = states;
		this.activeExpressionId = null;
		this.expressionTarget = {};
		this.expressionCurrent = {};
		this.step(0);
	}
	getManifest() {
		return this.manifest;
	}
	getExpressions() {
		return this.manifest?.expressions ?? [];
	}
	getActiveExpression() {
		return this.activeExpressionId;
	}
	setExpression(id) {
		if (id === null || id === "" || id === "neutral") {
			this.activeExpressionId = null;
			this.expressionTarget = {};
			return true;
		}
		const preset = this.manifest?.expressions?.find((e) => e.id === id);
		if (!preset) return false;
		this.activeExpressionId = preset.id;
		this.expressionTarget = { ...preset.params };
		return true;
	}
	setParam(id, value) {
		if (!Number.isFinite(value)) return;
		this.manualOverrides[id] = value;
	}
	setParams(patch) {
		for (const [key, value] of Object.entries(patch)) if (typeof value === "number" && Number.isFinite(value)) this.manualOverrides[key] = value;
	}
	clearParamOverrides() {
		this.manualOverrides = {};
	}
	setExternalForce(force) {
		this.externalForce = force;
	}
	setCursor(x, y) {
		if (!Number.isFinite(x) || !Number.isFinite(y)) return;
		this.cursorTargetX = clamp(x, -1, 1);
		this.cursorTargetY = clamp(y, -1, 1);
	}
	setCursorFollow(enabled) {
		const next = Boolean(enabled);
		this.cursorFollowEnabled = next;
		if (next) this.attachPointerListener();
		else {
			this.detachPointerListener();
			this.cursorTargetX = 0;
			this.cursorTargetY = 0;
		}
	}
	setView(view) {
		if (view.zoom !== void 0 && Number.isFinite(view.zoom)) this.renderOptions.zoom = clamp(view.zoom, .25, 4);
		if (view.panX !== void 0 && Number.isFinite(view.panX)) this.renderOptions.panX = clamp(view.panX, -2, 2);
		if (view.panY !== void 0 && Number.isFinite(view.panY)) this.renderOptions.panY = clamp(view.panY, -2, 2);
	}
	setPhysicsConfig(patch) {
		this.physicsConfig = {
			...this.physicsConfig,
			...patch
		};
	}
	setRenderOptions(patch) {
		this.renderOptions = {
			...this.renderOptions,
			...patch
		};
	}
	setPartState(partId, state) {
		const current = this.partStates[partId] ?? {
			visible: true,
			opacity: 1
		};
		const next = {
			visible: state.visible ?? current.visible,
			opacity: state.opacity !== void 0 && Number.isFinite(state.opacity) ? clamp(state.opacity, 0, 1) : current.opacity
		};
		this.partStates[partId] = next;
		this.renderer.updatePartState({ [partId]: next });
	}
	getParams() {
		return { ...this.latestParams };
	}
	step(dtSec, nowSec) {
		const dt = Number.isFinite(dtSec) ? clamp(dtSec, 0, .1) : 0;
		const base = createDefaultParams();
		const working = this.workingParams;
		for (const key of Object.keys(base)) working[key] = base[key];
		const cursorAlpha = dt > 0 ? 1 - Math.exp(-8 * dt) : 1;
		this.cursorSmoothX += (this.cursorTargetX - this.cursorSmoothX) * cursorAlpha;
		this.cursorSmoothY += (this.cursorTargetY - this.cursorSmoothY) * cursorAlpha;
		if (Math.abs(this.cursorSmoothX) > 1e-4 || Math.abs(this.cursorSmoothY) > 1e-4) {
			working.ParamAngleX += this.cursorSmoothX * 22;
			working.ParamAngleY += this.cursorSmoothY * 18;
			working.ParamAngleZ += -this.cursorSmoothX * 4;
			working.ParamEyeBallX += this.cursorSmoothX * .75;
			working.ParamEyeBallY += this.cursorSmoothY * .65;
			working.ParamBodyAngleX += this.cursorSmoothX * 6;
		}
		const exprAlpha = dt > 0 ? 1 - Math.exp(-10 * dt) : 1;
		const exprKeys = /* @__PURE__ */ new Set([...Object.keys(this.expressionCurrent), ...Object.keys(this.expressionTarget)]);
		for (const key of exprKeys) {
			const restVal = base[key];
			const cur = this.expressionCurrent[key] ?? restVal;
			const next = cur + ((this.expressionTarget[key] ?? restVal) - cur) * exprAlpha;
			if (this.expressionTarget[key] === void 0 && Math.abs(next - restVal) < .001) delete this.expressionCurrent[key];
			else {
				this.expressionCurrent[key] = next;
				working[key] = next;
			}
		}
		for (const [key, value] of Object.entries(this.manualOverrides)) if (typeof value === "number" && Number.isFinite(value)) working[key] = value;
		const solved = this.physics.update(dt, working, this.physicsConfig, this.physicsConfig.autoBlink, this.externalForce ?? void 0);
		this.latestParams = { ...solved };
		const opts = nowSec !== void 0 ? {
			...this.renderOptions,
			timeSec: nowSec
		} : this.renderOptions;
		this.renderer.render(solved, opts);
		return this.latestParams;
	}
	rafLoop = (nowMs) => {
		if (!this.playing || this.disposed) return;
		const dt = this.lastFrameMs === null ? 1 / 60 : (nowMs - this.lastFrameMs) / 1e3;
		this.lastFrameMs = nowMs;
		try {
			this.step(dt, nowMs / 1e3);
		} catch (err) {
			this.onError?.(err);
		}
		if (this.playing && !this.disposed && typeof requestAnimationFrame === "function") this.rafId = requestAnimationFrame(this.rafLoop);
	};
	play() {
		if (this.playing || this.disposed) return;
		this.playing = true;
		this.lastFrameMs = null;
		if (typeof requestAnimationFrame === "function") this.rafId = requestAnimationFrame(this.rafLoop);
	}
	pause() {
		this.playing = false;
		this.lastFrameMs = null;
		if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
	}
	isPlaying() {
		return this.playing;
	}
	destroy() {
		if (this.disposed) return;
		this.disposed = true;
		this.pause();
		this.loadAbort?.abort();
		this.loadAbort = null;
		this.detachPointerListener();
		this.renderer.dispose();
	}
};
/**
* Convenience helper to create a `CuteRigPlayer`, optionally load a rig from
* `options.rigUrl` or `options.manifest`, and start its animation loop.
*/
async function createPlayer(canvas, options) {
	const player = new CuteRigPlayer(canvas, options);
	try {
		if (options?.rigUrl) await player.loadRigUrl(options.rigUrl, { renderConfig: options.renderConfig });
		else if (options?.manifest) await player.loadManifest(options.manifest, options.renderConfig);
		if (options?.autoPlay !== false) player.play();
		return player;
	} catch (err) {
		player.destroy();
		throw err;
	}
}
// src/engine/modelMotions.ts
const FADE_IN = .15;
const FADE_OUT = .3;
const REST = createDefaultParams();
const RANGES = new Map(PARAM_DEFINITIONS.map((d) => [d.id, d]));
const EYES = /* @__PURE__ */ new Set(["ParamEyeLOpen", "ParamEyeROpen"]);
const near = (now, goal, step) => now < goal ? Math.min(goal, now + step) : Math.max(goal, now - step);
/** Reads the file, leaving out what cannot be played. */
function parseModelMotions(data) {
	const list = data?.motions;
	if (!Array.isArray(list)) return [];
	const seen = /* @__PURE__ */ new Set();
	return list.flatMap((m) => {
		const { id, durationSec, keyframes } = m ?? {};
		if (typeof id !== "string" || !id.trim() || seen.has(id)) return [];
		if (!Number.isFinite(durationSec) || durationSec <= 0 || !Array.isArray(keyframes) || keyframes.length < 2) return [];
		for (const key of keyframes) {
			const params = key?.params;
			if (!params || typeof params !== "object" || Array.isArray(params) || !Object.values(params).every(Number.isFinite)) return [];
		}
		seen.add(id);
		const label = m.name ?? m.summary;
		return [{
			id,
			name: typeof label === "string" && label.trim() ? label : id,
			kind: (m.kind ?? (m.loop ? "idle" : "click")) === "idle" ? "idle" : "click",
			durationSec,
			keyframes
		}];
	});
}
function valuesAt({ keyframes, durationSec }, sec) {
	const at = Math.max(0, Math.min(1, sec / durationSec)) * (keyframes.length - 1);
	const i = Math.min(keyframes.length - 2, Math.floor(at));
	const [a, b] = [keyframes[i].params, keyframes[i + 1].params];
	return Object.fromEntries(Object.entries(a).map(([p, v]) => [p, v + ((b[p] ?? v) - v) * (at - i)]));
}
var ModelMotionPlayer = class {
	idle = [];
	idles = [];
	idleWeight = 0;
	clicks = [];
	onChange;
	/** `onChange` hears which click motion plays now. */
	constructor(onChange = () => void 0) {
		this.onChange = onChange;
	}
	setIdle(motions) {
		this.idle = motions.filter((m) => m.kind === "idle");
		for (const p of this.idles) p.ending = true;
	}
	play(motion) {
		for (const p of this.clicks) p.ending = true;
		this.clicks.push({
			motion,
			sec: 0,
			weight: 0,
			ending: false
		});
		this.onChange(motion.id);
	}
	stop() {
		if (this.clicks.some((p) => !p.ending)) this.onChange(null);
		for (const p of this.clicks) p.ending = true;
	}
	/** Changes `working` in place. True when the motions blink by themselves. */
	sample(working, dt, idleOn) {
		const eyes = this.sampleIdle(working, dt, idleOn);
		return this.sampleClicks(working, dt) || eyes;
	}
	sampleIdle(working, dt, on) {
		this.idleWeight = near(this.idleWeight, on ? 1 : 0, dt / FADE_OUT);
		const now = this.idles.find((p) => !p.ending);
		if (now && now.sec >= now.motion.durationSec && !this.repeats(now.motion)) now.ending = true;
		if (this.idle.length && (!now || now.ending)) {
			const next = now ? this.idle.findIndex((m) => m.id === now.motion.id) + 1 : 0;
			const motion = this.idle[next % this.idle.length];
			this.idles.push({
				motion,
				sec: 0,
				weight: this.idles.length ? 0 : 1,
				ending: false
			});
		}
		let eyes = false;
		for (const p of this.idles) {
			p.sec += dt;
			if (this.repeats(p.motion) && !p.ending) p.sec %= p.motion.durationSec;
			p.weight = near(p.weight, p.ending ? 0 : 1, dt / FADE_OUT);
			const w = p.weight * this.idleWeight;
			for (const [param, v] of Object.entries(valuesAt(p.motion, p.sec))) {
				const id = param;
				if (!RANGES.has(id)) continue;
				const rest = REST[id];
				if (EYES.has(param)) {
					working[id] *= 1 + (v / rest - 1) * w;
					eyes ||= w > 0;
				} else working[id] = within(param, working[id] + (v - rest) * w);
			}
		}
		this.idles = this.idles.filter((p) => !p.ending || p.weight > 0);
		return eyes;
	}
	/** Alone, and ending as it began: it can go round without a fade. */
	repeats(motion) {
		if (this.idle.length !== 1 || this.idle[0] !== motion) return false;
		const [a, b] = [motion.keyframes[0].params, motion.keyframes.at(-1).params];
		return Object.keys(a).every((p) => Math.abs(a[p] - b[p]) < .001);
	}
	sampleClicks(working, dt) {
		let eyes = false;
		for (const p of this.clicks) {
			p.sec += dt;
			if (p.sec >= p.motion.durationSec && !p.ending) {
				p.ending = true;
				this.onChange(null);
			}
			p.weight = near(p.weight, p.ending ? 0 : 1, dt / (p.ending ? FADE_OUT : FADE_IN));
			const w = p.weight * p.weight * (3 - 2 * p.weight);
			for (const [param, v] of Object.entries(valuesAt(p.motion, p.sec))) {
				const id = param;
				if (!RANGES.has(id)) continue;
				working[id] += (v - working[id]) * w;
				eyes ||= EYES.has(param) && w > 0;
			}
		}
		this.clicks = this.clicks.filter((p) => !p.ending || p.weight > 0);
		return eyes;
	}
};
function within(param, v) {
	const range = RANGES.get(param);
	return range ? Math.max(range.min, Math.min(range.max, v)) : v;
}
export { CuteRigPlayer, DEFAULT_PHYSICS_CHAINS, EXPRESSION_PRESETS, Live2DPhysicsEngine, Live2DWebGLRenderer, ModelMotionPlayer, MouthDetail, PARAM_DEFINITIONS, PART_GROUPS, ROLE_NAMES, Role, TONGUE_OPENS_MOUTH, TONGUE_STARTS, TongueFrame, VOWEL_PRESETS, computeMouthScaleX, computePoutBlend, computeTailSpineSet, computeUnifiedSkirtBounds, createDefaultParams, createDefaultPhysicsConfig, createDefaultRenderOptions, createPlayer, deriveRigCapabilities, extraLabels, extraMirrorChannels, followsGaze, haveParamsChanged, isEyeRole, isMouthRole, isRigRole, loadRigFromUrl, movesWithHead, parseModelMotions, parseRigManifest, refineRender, resolveArmAnchor, resolveCanvasPixelCoords, resolveHeadFinAnchor, resolveRigAssetUrl, resolveRole, rigLayout, roleFromName, selectTailSpine };

//# sourceMappingURL=index.js.map