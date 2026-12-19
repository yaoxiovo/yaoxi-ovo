// src/engine/bezierWarp.ts
/**
* 2D Mesh Deformation Primitives
*
* Our own implementations of standard 2D animation math:
* 1. 2D Cubic Bezier Warp Deformer (4x4 Bernstein polynomial surface FFD)
* 2. 1D Cubic Bezier Path Deformer (for silky-smooth eyelids, lashes, brows & AIUEO lips)
* 3. Coupled Multi-Stage Pendulum Chain (N-node damped angular ODE)
* 4. One-Euro Adaptive Low-Pass Filter (gold-standard jitter-free zero-lag face tracking)
*/
/**
* Evaluates a 4x4 Cubic Bezier Warp Deformer (16 control-point delta offsets in pixels, row-major
* j*4 + i) at normalized local ArtMesh coordinates (u, v) in [0, 1]^2, writing [dx, dy] into a
* preallocated output buffer.
*
* V'(u, v) = V(u, v) + sum_{i=0..3} sum_{j=0..3} B_i(u) * B_j(v) * dP_{j,i}
*/
function evalCubicWarpDeltaInto(u, v, gridDx, gridDy, out) {
	const su = 1 - u;
	const su2 = su * su;
	const u2 = u * u;
	const bu0 = su2 * su;
	const bu1 = 3 * su2 * u;
	const bu2 = 3 * su * u2;
	const bu3 = u2 * u;
	const sv = 1 - v;
	const sv2 = sv * sv;
	const v2 = v * v;
	const bv0 = sv2 * sv;
	const bv1 = 3 * sv2 * v;
	const bv2 = 3 * sv * v2;
	const bv3 = v2 * v;
	out[0] = bv0 * (bu0 * gridDx[0] + bu1 * gridDx[1] + bu2 * gridDx[2] + bu3 * gridDx[3]) + bv1 * (bu0 * gridDx[4] + bu1 * gridDx[5] + bu2 * gridDx[6] + bu3 * gridDx[7]) + bv2 * (bu0 * gridDx[8] + bu1 * gridDx[9] + bu2 * gridDx[10] + bu3 * gridDx[11]) + bv3 * (bu0 * gridDx[12] + bu1 * gridDx[13] + bu2 * gridDx[14] + bu3 * gridDx[15]);
	out[1] = bv0 * (bu0 * gridDy[0] + bu1 * gridDy[1] + bu2 * gridDy[2] + bu3 * gridDy[3]) + bv1 * (bu0 * gridDy[4] + bu1 * gridDy[5] + bu2 * gridDy[6] + bu3 * gridDy[7]) + bv2 * (bu0 * gridDy[8] + bu1 * gridDy[9] + bu2 * gridDy[10] + bu3 * gridDy[11]) + bv3 * (bu0 * gridDy[12] + bu1 * gridDy[13] + bu2 * gridDy[14] + bu3 * gridDy[15]);
}
/**
* Evaluates a 1D Cubic Bezier curve displacement along u in [0, 1].
* Ideal for upper/lower eyelashes, double-eyelid creases, eyebrows, and AIUEO lips.
*/
function evalBezierPath1D(u, p0, p1, p2, p3) {
	const s = 1 - u;
	const s2 = s * s;
	const t2 = u * u;
	return s2 * s * p0 + 3 * s2 * u * p1 + 3 * s * t2 * p2 + t2 * u * p3;
}
/** Below this the output is the input unchanged; above it, eases into the limit. */
const SOFT_KNEE = .75;
/**
* Eases a node output into +-OUTPUT_LIMIT instead of cutting it off: identical up to the knee,
* then an exponential approach with matching slope, so a hard swing slows into the end of its
* range instead of stopping flat against it (the "hits a wall" look of a plain clamp).
*/
function softLimit(v) {
	const a = Math.abs(v);
	if (a <= SOFT_KNEE) return v;
	const room = .5;
	return Math.sign(v) * (SOFT_KNEE + room * (1 - Math.exp(-(a - SOFT_KNEE) / room)));
}
var MultiPendulumChain = class {
	nodes;
	configs;
	constructor(configs) {
		this.configs = configs;
		this.nodes = configs.map(() => ({
			angle: 0,
			vel: 0,
			prevAngle: 0
		}));
	}
	reset() {
		for (const n of this.nodes) {
			n.angle = 0;
			n.vel = 0;
			n.prevAngle = 0;
		}
	}
	/**
	* Advances the coupled N-stage pendulum chain by dt seconds.
	* @param dt timestep (seconds)
	* @param targetAngle static gravity target (e.g. from head roll / body tilt)
	* @param rootImpulse dynamic inertial acceleration impulse from head/body velocity
	* @param stiffnessMult global stiffness multiplier from Studio Physics panel
	* @param dampingMult global damping multiplier from Studio Physics panel
	* @returns array of normalized deflections [-1..1] for each stage (root -> tip)
	*/
	step(dt, targetAngle, rootImpulse, stiffnessMult = 1, dampingMult = 1) {
		const out = new Array(this.nodes.length);
		this.stepInto(dt, targetAngle, rootImpulse, stiffnessMult, dampingMult, out);
		return out;
	}
	/**
	* Zero-GC variant of step() writing stage outputs into a preallocated array or Float32Array.
	*/
	stepInto(dt, targetAngle, rootImpulse, stiffnessMult = 1, dampingMult = 1, out) {
		let parentAccel = rootImpulse;
		let parentAngle = targetAngle;
		for (let i = 0; i < this.nodes.length; i++) {
			const cfg = this.configs[i];
			const st = this.nodes[i];
			st.prevAngle = st.angle;
			const k = cfg.stiffness * stiffnessMult / Math.max(.35, cfg.length);
			const c = cfg.damping * dampingMult;
			const force = (parentAngle - st.angle) * k + parentAccel * cfg.reaction;
			st.vel += force * dt;
			st.vel *= Math.exp(-c * dt);
			st.angle += st.vel * dt;
			if (st.angle > 1.35) {
				st.angle = 1.35;
				st.vel *= -.2;
			} else if (st.angle < -1.35) {
				st.angle = -1.35;
				st.vel *= -.2;
			}
			const segVel = (st.angle - st.prevAngle) / Math.max(.001, dt);
			parentAccel = parentAccel * .45 + segVel * .95;
			parentAngle = st.angle * .85 + targetAngle * .15;
			out[i] = softLimit(st.angle * cfg.scale);
		}
	}
	getOutputs() {
		return this.nodes.map((n, i) => softLimit(n.angle * this.configs[i].scale));
	}
};
/**
* One-Euro Adaptive Low-Pass Filter (Casiez et al., CHI 2012)
* Standard in pro VTuber face-tracking pipelines (VSeeFace / VBridger / Kalidokit):
* eliminates micro-jitter when holding still while maintaining crisp zero-lag response on fast motion.
*/
var OneEuroFilter = class {
	xPrev = null;
	dxPrev = 0;
	minCutoff;
	beta;
	dCutoff;
	constructor(minCutoff = 1.6, beta = .06, dCutoff = 1) {
		this.minCutoff = minCutoff;
		this.beta = beta;
		this.dCutoff = dCutoff;
	}
	alpha(cutoff, dt) {
		return 1 / (1 + 1 / (2 * Math.PI * cutoff) / Math.max(.001, dt));
	}
	setParams(minCutoff, beta) {
		this.minCutoff = minCutoff;
		this.beta = beta;
	}
	reset() {
		this.xPrev = null;
		this.dxPrev = 0;
	}
	filter(x, dt) {
		if (this.xPrev === null) {
			this.xPrev = x;
			return x;
		}
		const dx = (x - this.xPrev) / Math.max(.001, dt);
		const ad = this.alpha(this.dCutoff, dt);
		const dxHat = ad * dx + (1 - ad) * this.dxPrev;
		const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
		const a = this.alpha(cutoff, dt);
		const xHat = a * x + (1 - a) * this.xPrev;
		this.xPrev = xHat;
		this.dxPrev = dxHat;
		return xHat;
	}
};
// src/engine/bangsLayers.ts
/**
* Fringe layers for one frame. A character's fringe may be one layer or several strands, each
* with its own live opacity. Two effects hang off it: the shadow the fringe casts on the
* forehead, and the pass that redraws brows and lashes faintly over the fringe. This works out,
* from the strands as they are this frame, whether those effects run, which strand casts the
* shadow, and after which strand the over-fringe pass goes.
*/
/** A layer fainter than this is not drawn in the main pass. */
const DRAW_FLOOR = .004;
/** A fringe layer fainter than this casts no shadow and gets no over-fringe pass. */
const EFFECT_FLOOR = .02;
const usable = (opacity) => Number.isFinite(opacity) ? opacity : 0;
/** The layer is drawn in the main pass. Pass 0 for a hidden layer. */
function isDrawn(opacity) {
	return usable(opacity) > DRAW_FLOOR;
}
/** The fringe layer is strong enough to cast a shadow and to be drawn over. */
function drivesFringeEffects(opacity) {
	return usable(opacity) > EFFECT_FLOOR;
}
/** Forehead shadow alpha: the configured alpha scaled by how opaque the casting layer is, in [0, 1]. */
function fringeShadowAlpha(configuredAlpha, casterOpacity) {
	const alpha = usable(configuredAlpha) * usable(casterOpacity);
	return alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha;
}
/**
* The fringe this frame. Reused across frames: `scan` overwrites every field and allocates nothing.
*/
var FringeFrame = class {
	/** Some fringe layer is strong enough for the shadow and the over-fringe pass. */
	active = false;
	/**
	* The main fringe layer is one of them, so it alone casts the shadow. With several strands
	* casting, their shadows would stack where they overlap.
	*/
	mainCastsAlone = false;
	/** Index (in the scanned list) of the last fringe layer drawn; the over-fringe pass follows it. -1 when not active. */
	overPassAfter = -1;
	/**
	* @param layers   the fringe layers in draw order
	* @param opacityOf live opacity of a layer, 0 when it is hidden
	* @param isMain    the layer is the main fringe (the whole fringe when it is not split into strands)
	*/
	scan(layers, opacityOf, isMain) {
		this.active = false;
		this.mainCastsAlone = false;
		let lastDrawn = -1;
		for (let i = 0; i < layers.length; i++) {
			const opacity = opacityOf(layers[i]);
			if (!isDrawn(opacity)) continue;
			lastDrawn = i;
			if (!drivesFringeEffects(opacity)) continue;
			this.active = true;
			if (isMain(layers[i])) this.mainCastsAlone = true;
		}
		this.overPassAfter = this.active ? lastDrawn : -1;
		return this;
	}
};
// src/engine/tongue.ts
/**
* Sticking the tongue out (ParamMouthTongueOut, 0..1), as the renderer needs it for one frame.
*
* A character shows it in one of two ways. With a tongue-out layer (role mouth_tongue_out) the
* layer slides down out of the mouth from a line just under the upper teeth; what is still above
* that line is cut away in texture space, and the tongue inside the mouth hands over to it.
* Without one, the tongue inside the mouth is stretched: its tip droops and narrows, and a second
* pass redraws it over the lower lip.
*
* `TongueFrame.set` is called once per frame; everything else reads from it.
*/
/** Below this the tongue stays in: tracking jitter does not flick it out. */
const TONGUE_STARTS = .08;
/** The lips part at least this far once the tongue is out. */
const TONGUE_OPENS_MOUTH = .3;
/** Tongue-out layer: where its root sits and how far up it rests, in box heights. */
const TONGUE_LAYER_ROOT = .12;
const TONGUE_LAYER_TUCK = .75;
/** Soft edge of the cut at the root line, in rig pixels. */
const TONGUE_LAYER_CUT_FEATHER = 1.2;
const LAYER_LENGTH_IN = .9;
const LAYER_LENGTH_GROWTH = .14;
const LAYER_TIP_SAG = 3;
const LAYER_WHOLE_AT = .12;
/** Stretched inner tongue: full reach by this value. */
const STRETCH_FULL_AT = .28;
const TIP_POWER = 1.35;
const TIP_SWAY = 4.5;
const unit = (v) => Number.isFinite(v) ? v <= 0 ? 0 : v >= 1 ? 1 : v : 0;
const eased = (v, from, to) => {
	const t = unit((v - from) / (to - from));
	return t * t * (3 - 2 * t);
};
function anyShown(layers, opacityOf, scale = 1) {
	for (let i = 0; i < layers.length; i++) if (isDrawn(opacityOf(layers[i]) * scale)) return true;
	return false;
}
var TongueFrame = class {
	/** ParamMouthTongueOut, cleaned to [0, 1]. */
	out = 0;
	/** How far the tongue-out layer has slid out, 0..1. Eases out: it moves at once and settles. */
	slide = 0;
	/** The mouth is drawn at least this open, so the tongue never pokes through a closed line. */
	mouthOpenFloor = 0;
	/** Multiplier on the pout blend: the pout layer is gone by the time the tongue shows. */
	poutKeep = 1;
	/** The rig has a tongue-out layer that is shown. */
	hasOutLayer = false;
	/** The stretched inner tongue is redrawn over the lower lip this frame. */
	overLipPass = false;
	/** Index (in the cavity list given to `plan`) of the layer that pass follows, or -1. */
	overLipAfter = -1;
	narrow = 1;
	swayX = 0;
	rootDrop = 0;
	tipDroop = 0;
	set(tongueOut, allowClosedBlep = false) {
		const t = unit(tongueOut);
		this.out = t;
		const x = unit((t - TONGUE_STARTS) / .92);
		this.slide = 1 - (1 - x) * (1 - x);
		const moving = t > .001;
		this.mouthOpenFloor = allowClosedBlep || !moving ? 0 : eased(t, .02, .2) * TONGUE_OPENS_MOUTH;
		this.poutKeep = moving ? 1 - eased(t, .06, .32) : 1;
		return this;
	}
	/**
	* Looks at the mouth layers and decides how the tongue is shown this frame. Call after `set`.
	* @param cavity   the mouth cavity layers, in draw order
	* @param inner    the tongue layers inside the mouth
	* @param outward  the tongue-out layers
	* @param ownOpacity  the layer's own opacity, 0 when it is hidden
	* @param liveOpacity the opacity it is drawn with this frame, 0 when it is hidden
	*/
	plan(cavity, inner, outward, ownOpacity, liveOpacity) {
		this.hasOutLayer = anyShown(outward, ownOpacity);
		let lastCavity = -1;
		for (let i = 0; i < cavity.length; i++) if (isDrawn(liveOpacity(cavity[i]))) lastCavity = i;
		this.overLipPass = !this.hasOutLayer && this.out > .08 && lastCavity >= 0 && anyShown(inner, ownOpacity);
		this.overLipAfter = this.overLipPass ? lastCavity : -1;
		return this;
	}
	/** Tongue-out layer alpha. 0 until the tongue starts (and while the mouth is shut unless closed blep is enabled). */
	outLayerAlpha(layerOpacity, mouthOpenAlpha, allowClosedBlep = false) {
		const base = unit(layerOpacity);
		if (base <= 0 || this.out <= .08) return 0;
		if (allowClosedBlep) return base * eased(this.out, TONGUE_STARTS, LAYER_WHOLE_AT);
		const open = unit(mouthOpenAlpha);
		if (open <= 0) return 0;
		return base * eased(this.out, TONGUE_STARTS, LAYER_WHOLE_AT) * open;
	}
	/**
	* Alpha of a tongue inside the mouth.
	* @param clipped        the layer is clipped to the mouth cavity
	* @param overLipDrawn   a cavity layer is drawn this frame, so the over-lip pass can run
	*/
	innerAlpha(layerOpacity, mouthOpenAlpha, poutBlend, clipped = true, overLipDrawn = true) {
		const shown = unit(layerOpacity) * unit(mouthOpenAlpha);
		const noPout = 1 - unit(poutBlend);
		if (this.out <= .001) return shown * noPout;
		if (this.hasOutLayer) return shown * noPout * (1 - eased(this.slide, .25, .55));
		const stretched = eased(this.out, TONGUE_STARTS, STRETCH_FULL_AT);
		if (!clipped && overLipDrawn) return shown * noPout * (1 - stretched);
		return shown * Math.max(noPout, stretched);
	}
	/** Alpha of the stretched tongue in the over-lip pass. 0 while the mouth is shut. */
	overLipAlpha(layerOpacity, mouthOpenAlpha) {
		const base = unit(layerOpacity);
		const open = unit(mouthOpenAlpha);
		if (base <= 0 || open <= 0 || this.out <= .08) return 0;
		return base * eased(this.out, TONGUE_STARTS, STRETCH_FULL_AT) * open;
	}
	/** Length of the tongue-out layer relative to its artwork. */
	get layerLength() {
		return LAYER_LENGTH_IN + this.slide * LAYER_LENGTH_GROWTH;
	}
	/**
	* The texture-space cut for the tongue-out layer: texels with v below out[0] are still inside
	* the mouth and are not drawn; out[1] is the half-width of the soft edge, in v.
	*/
	outLayerCutInto(boxHeight, out) {
		const h = Number.isFinite(boxHeight) && boxHeight > 0 ? boxHeight : 1;
		const length = this.layerLength;
		const tucked = (1 - this.slide) * h * TONGUE_LAYER_TUCK;
		out[0] = (TONGUE_LAYER_ROOT * h * length + tucked) / (h * length + this.slide * LAYER_TIP_SAG);
		out[1] = TONGUE_LAYER_CUT_FEATHER / (h * length);
	}
	/** A vertex of the tongue-out layer: (x, y) in rig pixels, (u, v) across and down its box. */
	deformOutLayerInto(x, y, u, v, box, mouthWidthScale, mouthShiftX, mouthX, out) {
		const centreX = box.x + box.w * .5;
		const rootY = box.y + box.h * TONGUE_LAYER_ROOT;
		const down = unit(v);
		const width = Math.max(.55, mouthWidthScale * .96) * (.94 + this.slide * .06);
		const tucked = -(1 - this.slide) * box.h * TONGUE_LAYER_TUCK;
		out[0] = centreX + (x - centreX) * width + mouthShiftX * .96 + mouthX * TIP_SWAY * this.slide * down * down;
		out[1] = rootY + (y - rootY) * this.layerLength + tucked + this.slide * LAYER_TIP_SAG * down - mouthX * (u - .5) * 2.4;
	}
	/** The stretch at height v of a box h tall: how much narrower, how far sideways, how far down. */
	/**
	* How far the inner tongue itself stretches out: not at all when the rig has a tongue-out
	* layer, which slides out in its place.
	*/
	get stretch() {
		return this.hasOutLayer ? 0 : this.out;
	}
	reach(v, h, mouthX) {
		const far = this.stretch;
		const down = unit(v);
		const tip = Math.pow(down, TIP_POWER);
		this.narrow = 1 - far * (.14 + .16 * tip);
		this.swayX = mouthX * TIP_SWAY * far * tip;
		this.rootDrop = far * h * .12 * (1 - down);
		this.tipDroop = far * (h * .52 + 8) * tip;
	}
	/** A vertex of a tongue inside the mouth. With the tongue in, it only follows the mouth shape. */
	deformInnerInto(x, y, u, v, box, mouthWidthScale, mouthShiftX, mouthOpen, mouthPucker, mouthX, out) {
		const centreX = box.x + box.w * .5;
		const rootY = box.y + box.h * .15;
		const width = Math.max(.5, mouthWidthScale * .95);
		const followY = rootY + (y - rootY) * (.38 + mouthOpen * .8) + mouthOpen * 3.2 + mouthPucker * 2.2 - mouthX * (u - .5) * 3.6;
		if (this.stretch <= 0) {
			out[0] = centreX + (x - centreX) * width + mouthShiftX * .96;
			out[1] = followY;
			return;
		}
		this.reach(v, box.h, mouthX);
		out[0] = centreX + (x - centreX) * (width * this.narrow) + mouthShiftX * .96 + this.swayX;
		out[1] = followY + this.rootDrop + this.tipDroop;
	}
	/**
	* The same stretch for a point the mouth shape has already moved (a tongue painted as part of
	* the cavity). With the tongue in, the point is returned untouched.
	*/
	stretchInto(x, y, v, box, mouthShiftX, mouthX, out) {
		if (this.stretch <= 0) {
			out[0] = x;
			out[1] = y;
			return;
		}
		const centreX = box.x + box.w * .5 + mouthShiftX;
		this.reach(v, box.h, mouthX);
		out[0] = centreX + (x - centreX) * this.narrow + this.swayX;
		out[1] = y + this.rootDrop + this.tipDroop;
	}
};
/**
* Some mouth cavity layer will be drawn this frame (so the over-lip pass has something to follow).
* @param ownOpacity the layer's own opacity, 0 when it is hidden
*/
function mouthCavityDrawn(cavity, ownOpacity, mouthOpenAlpha, poutBlend) {
	const scale = unit(mouthOpenAlpha) * (1 - unit(poutBlend));
	return scale > 0 && anyShown(cavity, ownOpacity, scale);
}
export { FringeFrame as a, isDrawn as c, evalBezierPath1D as d, evalCubicWarpDeltaInto as f, mouthCavityDrawn as i, MultiPendulumChain as l, TONGUE_STARTS as n, drivesFringeEffects as o, TongueFrame as r, fringeShadowAlpha as s, TONGUE_OPENS_MOUTH as t, OneEuroFilter as u };

//# sourceMappingURL=tongue-C2pQI_N3.js.map