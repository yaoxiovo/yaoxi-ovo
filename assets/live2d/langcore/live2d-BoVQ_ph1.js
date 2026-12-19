// src/types/live2d.ts
const PART_GROUPS = [
	"hair",
	"head",
	"face",
	"accessory",
	"body"
];
/** The tracking settings a new session starts with: follow the cursor, and keep the camera picture to itself. */
const DEFAULT_FACE_TRACKING_CONFIG = Object.freeze({
	mode: "cursor",
	mirror: true,
	privacyMode: true,
	smoothing: .35,
	headSensitivity: 1.15,
	eyeSensitivity: 1.15,
	mouthSensitivity: 1.15,
	showLandmarks: true,
	audioLipSync: false,
	webcamFpsLimit: 0
});
const TRACKING_MODES = [
	"cursor",
	"demo",
	"webcam",
	"manual",
	"gyro"
];
/** What kind of value each tracking setting takes. */
const TRACKING_SETTING_KINDS = {
	mode: "mode",
	mirror: "switch",
	privacyMode: "switch",
	smoothing: "amount",
	headSensitivity: "amount",
	eyeSensitivity: "amount",
	mouthSensitivity: "amount",
	showLandmarks: "switch",
	audioLipSync: "switch",
	webcamFpsLimit: "fpsLimit"
};
/**
* `base` with the usable settings of `patch` laid over it. A patch comes from other windows and
* from saved state, so a setting that is missing, null or of the wrong kind leaves the base value
* as it was. That keeps privacyMode on unless something really turns it off.
*/
function mergeTrackingConfig(base, patch) {
	const merged = { ...base };
	if (patch === null || typeof patch !== "object") return merged;
	const incoming = patch;
	const settings = merged;
	for (const [name, kind] of Object.entries(TRACKING_SETTING_KINDS)) {
		const value = incoming[name];
		if (kind === "switch" ? typeof value === "boolean" : kind === "amount" ? typeof value === "number" && Number.isFinite(value) : kind === "fpsLimit" ? value === 0 || value === 30 || value === 60 : TRACKING_MODES.includes(value)) settings[name] = value;
	}
	return merged;
}
/** The starting settings, with `overrides` laid over them. */
const createDefaultTrackingConfig = (overrides) => mergeTrackingConfig(DEFAULT_FACE_TRACKING_CONFIG, overrides);
const PARAM_DEFINITIONS = [
	{
		id: "ParamAngleX",
		label: "Angle X",
		labelZh: "左右转 (X)",
		group: "head",
		min: -30,
		max: 30,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamAngleY",
		label: "Angle Y",
		labelZh: "上下抬 (Y)",
		group: "head",
		min: -30,
		max: 30,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamAngleZ",
		label: "Angle Z",
		labelZh: "倾斜 (Z)",
		group: "head",
		min: -30,
		max: 30,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamEyeLOpen",
		label: "Left Eye Open",
		labelZh: "左眼开合",
		group: "eyes",
		min: 0,
		max: 1.25,
		defaultValue: 1,
		step: .01
	},
	{
		id: "ParamEyeROpen",
		label: "Right Eye Open",
		labelZh: "右眼开合",
		group: "eyes",
		min: 0,
		max: 1.25,
		defaultValue: 1,
		step: .01
	},
	{
		id: "ParamEyeLSmile",
		label: "Left Eye Smile",
		labelZh: "左眼微笑",
		group: "eyes",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeRSmile",
		label: "Right Eye Smile",
		labelZh: "右眼微笑",
		group: "eyes",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeBallX",
		label: "Gaze X",
		labelZh: "视线水平",
		group: "eyes",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeBallY",
		label: "Gaze Y",
		labelZh: "视线垂直",
		group: "eyes",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeBallDiffX",
		label: "Eyes Apart X",
		labelZh: "双眼视线差 (X)",
		group: "eyes",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeBallDiffY",
		label: "Eyes Apart Y",
		labelZh: "双眼视线差 (Y)",
		group: "eyes",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamEyeStarry",
		label: "Starry Eyes",
		labelZh: "星星眼",
		group: "eyes",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowLY",
		label: "Left Brow Y",
		labelZh: "左眉高低",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowRY",
		label: "Right Brow Y",
		labelZh: "右眉高低",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowLAngle",
		label: "Left Brow Angle",
		labelZh: "左眉倾角",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowRAngle",
		label: "Right Brow Angle",
		labelZh: "右眉倾角",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowLForm",
		label: "Left Brow Arch",
		labelZh: "左眉弯曲",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamBrowRForm",
		label: "Right Brow Arch",
		labelZh: "右眉弯曲",
		group: "brows",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthOpenY",
		label: "Mouth Open",
		labelZh: "张口幅度",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthForm",
		label: "Mouth Form",
		labelZh: "嘴角弧度",
		group: "mouth",
		min: -1,
		max: 1,
		defaultValue: .25,
		step: .01
	},
	{
		id: "ParamMouthFunnel",
		label: "Mouth Funnel",
		labelZh: "圆唇 (O)",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthPucker",
		label: "Mouth Pucker",
		labelZh: "嘟嘴 (U)",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthX",
		label: "Mouth X",
		labelZh: "嘴角偏移",
		group: "mouth",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthTongueOut",
		label: "Tongue",
		labelZh: "伸舌",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthPress",
		label: "Lips Pressed",
		labelZh: "抿嘴",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthShrug",
		label: "Lip Shrug",
		labelZh: "撇嘴",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthUpperUp",
		label: "Upper Lip Raised",
		labelZh: "上唇上提",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamMouthLowerDown",
		label: "Lower Lip Dropped",
		labelZh: "下唇下压",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamNoseSneer",
		label: "Nose Wrinkle",
		labelZh: "皱鼻子",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamCheekPuff",
		label: "Cheek Puff",
		labelZh: "鼓腮",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: 0,
		step: .01
	},
	{
		id: "ParamCheek",
		label: "Cheek Blush",
		labelZh: "脸颊红晕",
		group: "mouth",
		min: 0,
		max: 1,
		defaultValue: .22,
		step: .01
	},
	{
		id: "ParamBodyAngleX",
		label: "Body X",
		labelZh: "身体左右转",
		group: "body",
		min: -15,
		max: 15,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamBodyAngleY",
		label: "Body Y",
		labelZh: "身体前后仰",
		group: "body",
		min: -10,
		max: 10,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamBodyAngleZ",
		label: "Body Z",
		labelZh: "身体倾斜",
		group: "body",
		min: -12,
		max: 12,
		defaultValue: 0,
		step: .5,
		unit: "°"
	},
	{
		id: "ParamBodyPosX",
		label: "Body Shift X",
		labelZh: "身体横移",
		group: "body",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .02
	},
	{
		id: "ParamBodyPosY",
		label: "Body Shift Y",
		labelZh: "身体纵移",
		group: "body",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .02
	},
	{
		id: "ParamBodyPosZ",
		label: "Body Lean In",
		labelZh: "身体前探",
		group: "body",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .02
	},
	{
		id: "ParamArmL",
		label: "Left Arm",
		labelZh: "左臂摆动",
		group: "body",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .02
	},
	{
		id: "ParamArmR",
		label: "Right Arm",
		labelZh: "右臂摆动",
		group: "body",
		min: -1,
		max: 1,
		defaultValue: 0,
		step: .02
	},
	{
		id: "ParamBreath",
		label: "Breath",
		labelZh: "呼吸",
		group: "body",
		min: 0,
		max: 1,
		defaultValue: .5,
		step: .01
	},
	{
		id: "ParamCatEarGlow",
		label: "Cat Ear LED",
		labelZh: "猫耳灯效",
		group: "body",
		min: 0,
		max: 1.5,
		defaultValue: .9,
		step: .01
	},
	{
		id: "ParamHairFront",
		label: "Bangs",
		labelZh: "前刘海",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairSide1",
		label: "Side Hair Mid",
		labelZh: "侧发中段",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairSide2",
		label: "Side Hair Tip",
		labelZh: "侧发发梢",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairBack1",
		label: "Back Hair Mid",
		labelZh: "后发中段",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairBack2",
		label: "Back Hair Tip",
		labelZh: "后发发尾",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairBackOut1",
		label: "Outer Back Hair Mid",
		labelZh: "外层后发中段",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHairBackOut2",
		label: "Outer Back Hair Tip",
		labelZh: "外层后发发尾",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamAhoge",
		label: "Ahoge",
		labelZh: "呆毛",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamCatEarBounce",
		label: "Cat Ear",
		labelZh: "猫耳弹性",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamEyeJellyX",
		label: "Eye Jelly X",
		labelZh: "眼部高光 X",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamEyeJellyY",
		label: "Eye Jelly Y",
		labelZh: "眼部高光 Y",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamLashWiggle",
		label: "Lash Wiggle",
		labelZh: "睫毛微颤",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamSkirtSway",
		label: "Skirt",
		labelZh: "裙摆",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamRibbonSway",
		label: "Ribbon",
		labelZh: "飘带与腰包",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamTailSway",
		label: "Whale Tail",
		labelZh: "鲸鱼尾摆",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamBustX",
		label: "Bust Sway",
		labelZh: "胸部左右摇",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamBustY",
		label: "Bust Bounce",
		labelZh: "胸部上下摇",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHeadRibbon1",
		label: "Head ribbon bend",
		labelZh: "头饰飘带中段",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHeadRibbon2",
		label: "Head ribbon ends",
		labelZh: "头饰飘带末端",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	},
	{
		id: "ParamHeadPendant",
		label: "Head pendant",
		labelZh: "头饰垂坠",
		group: "physics",
		min: -1.2,
		max: 1.2,
		defaultValue: 0,
		step: .01,
		readOnlyPhysics: true
	}
];
function createDefaultParams() {
	const out = {};
	for (const def of PARAM_DEFINITIONS) out[def.id] = def.defaultValue;
	return out;
}
const VOWEL_PRESETS = [
	{
		id: "REST",
		label: "闭",
		kana: "–",
		params: {
			ParamMouthOpenY: 0,
			ParamMouthForm: .25,
			ParamMouthFunnel: 0,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	},
	{
		id: "A",
		label: "A",
		kana: "あ",
		params: {
			ParamMouthOpenY: .95,
			ParamMouthForm: .45,
			ParamMouthFunnel: .15,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	},
	{
		id: "I",
		label: "I",
		kana: "い",
		params: {
			ParamMouthOpenY: .34,
			ParamMouthForm: 1,
			ParamMouthFunnel: 0,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	},
	{
		id: "U",
		label: "U",
		kana: "う",
		params: {
			ParamMouthOpenY: .42,
			ParamMouthForm: -.45,
			ParamMouthFunnel: .55,
			ParamMouthPucker: .92,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	},
	{
		id: "E",
		label: "E",
		kana: "え",
		params: {
			ParamMouthOpenY: .62,
			ParamMouthForm: .65,
			ParamMouthFunnel: .05,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	},
	{
		id: "O",
		label: "O",
		kana: "お",
		params: {
			ParamMouthOpenY: .82,
			ParamMouthForm: -.35,
			ParamMouthFunnel: .95,
			ParamMouthPucker: .48,
			ParamMouthX: 0,
			ParamMouthTongueOut: 0,
			ParamMouthPress: 0,
			ParamMouthShrug: 0,
			ParamMouthUpperUp: 0,
			ParamMouthLowerDown: 0
		}
	}
];
/** No shared expression poses the finer mouth shapes: each one leaves them at rest. */
const FINE_MOUTH_AT_REST = {
	ParamMouthTongueOut: 0,
	ParamMouthPress: 0,
	ParamMouthShrug: 0,
	ParamMouthUpperUp: 0,
	ParamMouthLowerDown: 0,
	ParamNoseSneer: 0
};
const EXPRESSION_PRESETS = [
	{
		id: "default",
		name: "Neutral",
		nameZh: "默认",
		accent: "#2E66E5",
		description: "标准 Live2D 中性待机表情",
		params: {
			ParamEyeLOpen: 1,
			ParamEyeROpen: 1,
			ParamEyeLSmile: 0,
			ParamEyeRSmile: 0,
			ParamEyeStarry: 0,
			ParamBrowLY: 0,
			ParamBrowRY: 0,
			ParamBrowLAngle: 0,
			ParamBrowRAngle: 0,
			ParamBrowLForm: 0,
			ParamBrowRForm: 0,
			ParamMouthOpenY: 0,
			ParamMouthForm: .25,
			ParamMouthFunnel: 0,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .22,
			ParamCatEarGlow: .9
		}
	},
	{
		id: "happy",
		name: "Happy",
		nameZh: "开心",
		accent: "#3BA0F2",
		description: "元气开口笑 · 设定集 HAPPY",
		params: {
			ParamEyeLOpen: .94,
			ParamEyeROpen: .94,
			ParamEyeLSmile: .72,
			ParamEyeRSmile: .72,
			ParamEyeStarry: .35,
			ParamBrowLY: .45,
			ParamBrowRY: .45,
			ParamBrowLAngle: .22,
			ParamBrowRAngle: .22,
			ParamBrowLForm: .35,
			ParamBrowRForm: .35,
			ParamMouthOpenY: .86,
			ParamMouthForm: 1,
			ParamMouthFunnel: .1,
			ParamMouthPucker: 0,
			ParamMouthX: 0,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .85,
			ParamCatEarGlow: 1.38
		}
	},
	{
		id: "focused",
		name: "Focused",
		nameZh: "专注",
		accent: "#1D2C59",
		description: "冷静思索 · 设定集 FOCUSED",
		params: {
			ParamEyeLOpen: .82,
			ParamEyeROpen: .82,
			ParamEyeLSmile: 0,
			ParamEyeRSmile: 0,
			ParamEyeStarry: 0,
			ParamBrowLY: -.35,
			ParamBrowRY: -.35,
			ParamBrowLAngle: -.45,
			ParamBrowRAngle: -.45,
			ParamBrowLForm: -.35,
			ParamBrowRForm: -.35,
			ParamMouthOpenY: 0,
			ParamMouthForm: -.38,
			ParamMouthFunnel: 0,
			ParamMouthPucker: .18,
			ParamMouthX: 0,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .1,
			ParamCatEarGlow: 1.05
		}
	},
	{
		id: "amused",
		name: "Amused",
		nameZh: "俏皮眨眼",
		accent: "#6EF24C",
		description: "单眼 Wink + 歪嘴俏皮笑 · AMUSED",
		params: {
			ParamEyeLOpen: 0,
			ParamEyeROpen: 1.02,
			ParamEyeLSmile: 1,
			ParamEyeRSmile: .4,
			ParamEyeStarry: .25,
			ParamBrowLY: .22,
			ParamBrowRY: .45,
			ParamBrowLAngle: .32,
			ParamBrowRAngle: .15,
			ParamBrowLForm: .25,
			ParamBrowRForm: .35,
			ParamMouthOpenY: .52,
			ParamMouthForm: .92,
			ParamMouthFunnel: 0,
			ParamMouthPucker: 0,
			ParamMouthX: .45,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .72,
			ParamCatEarGlow: 1.28
		}
	},
	{
		id: "sleepy",
		name: "Sleepy",
		nameZh: "困倦",
		accent: "#7E93BE",
		description: "轻闭双眼微张嘴 · SLEEPY",
		params: {
			ParamEyeLOpen: 0,
			ParamEyeROpen: 0,
			ParamEyeLSmile: .12,
			ParamEyeRSmile: .12,
			ParamEyeStarry: 0,
			ParamBrowLY: -.28,
			ParamBrowRY: -.28,
			ParamBrowLAngle: .45,
			ParamBrowRAngle: .45,
			ParamBrowLForm: -.15,
			ParamBrowRForm: -.15,
			ParamMouthOpenY: .24,
			ParamMouthForm: -.22,
			ParamMouthFunnel: .55,
			ParamMouthPucker: .35,
			ParamMouthX: 0,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .52,
			ParamCatEarGlow: .32
		}
	},
	{
		id: "shy",
		name: "Pout / Shy",
		nameZh: "鼓腮害羞",
		accent: "#F472B6",
		description: "脸颊鼓起 + 泛红害羞嘟嘴",
		params: {
			ParamEyeLOpen: .92,
			ParamEyeROpen: .92,
			ParamEyeLSmile: .25,
			ParamEyeRSmile: .25,
			ParamEyeStarry: 0,
			ParamBrowLY: .2,
			ParamBrowRY: .2,
			ParamBrowLAngle: .55,
			ParamBrowRAngle: .55,
			ParamBrowLForm: .4,
			ParamBrowRForm: .4,
			ParamMouthOpenY: .18,
			ParamMouthForm: -.5,
			ParamMouthFunnel: .4,
			ParamMouthPucker: .95,
			ParamMouthX: -.25,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: .92,
			ParamCheek: 1,
			ParamCatEarGlow: .72
		}
	},
	{
		id: "surprised",
		name: "Starry / Wow",
		nameZh: "星芒惊喜",
		accent: "#5FD3F3",
		description: "语核四芒星亮眼 + 圆唇 O 型 + 猫耳高亮",
		params: {
			ParamEyeLOpen: 1.22,
			ParamEyeROpen: 1.22,
			ParamEyeLSmile: .15,
			ParamEyeRSmile: .15,
			ParamEyeStarry: 1,
			ParamBrowLY: .9,
			ParamBrowRY: .9,
			ParamBrowLAngle: .35,
			ParamBrowRAngle: .35,
			ParamBrowLForm: .65,
			ParamBrowRForm: .65,
			ParamMouthOpenY: .82,
			ParamMouthForm: -.25,
			ParamMouthFunnel: .92,
			ParamMouthPucker: .45,
			ParamMouthX: 0,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .58,
			ParamCatEarGlow: 1.5
		}
	},
	{
		id: "smug",
		name: "Smug",
		nameZh: "得意坏笑",
		accent: "#A78BFA",
		description: "半眯眼 + 歪嘴自信笑",
		params: {
			ParamEyeLOpen: .72,
			ParamEyeROpen: .66,
			ParamEyeLSmile: .45,
			ParamEyeRSmile: .45,
			ParamEyeStarry: 0,
			ParamBrowLY: .32,
			ParamBrowRY: -.22,
			ParamBrowLAngle: -.35,
			ParamBrowRAngle: -.15,
			ParamBrowLForm: .25,
			ParamBrowRForm: -.25,
			ParamMouthOpenY: 0,
			ParamMouthForm: .85,
			ParamMouthFunnel: 0,
			ParamMouthPucker: 0,
			ParamMouthX: .72,
			...FINE_MOUTH_AT_REST,
			ParamCheekPuff: 0,
			ParamCheek: .32,
			ParamCatEarGlow: 1.2
		}
	}
];
/** Returns true when any parameter channel differs by more than `eps`. */
function haveParamsChanged(prev, next, eps = .001) {
	if (!prev) return true;
	for (const def of PARAM_DEFINITIONS) {
		const id = def.id;
		if (Math.abs(prev[id] - next[id]) > eps) return true;
	}
	return false;
}
export { VOWEL_PRESETS as a, haveParamsChanged as c, PART_GROUPS as i, mergeTrackingConfig as l, EXPRESSION_PRESETS as n, createDefaultParams as o, PARAM_DEFINITIONS as r, createDefaultTrackingConfig as s, DEFAULT_FACE_TRACKING_CONFIG as t };

//# sourceMappingURL=live2d-BoVQ_ph1.js.map