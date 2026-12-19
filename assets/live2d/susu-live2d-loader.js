/**
 * 涂山苏苏 Live2D Cubism Web SDK 预留接入桥接器
 * 说明：仅在配置 enabled === true 且部署真实 .moc3 / model3.json 后加载 Cubism 运行时，
 *      不会启用任何仿 Live2D（CSS/Canvas 网格变形）替代方案。
 */
(() => {
    "use strict";

    const DEFAULT_CONFIG = {
        enabled: true,
        modelJsonUrl: "/assets/live2d/susu/susu.model3.json",
        // 自托管静态文件
        cubismCoreUrl: "/assets/live2d/sdk/live2dcubismcore.min.js",
        pixiUrl: "https://cdn.jsdelivr.net/npm/pixi.js@7.4.2/dist/pixi.min.js",
        pixiLive2dUrl: "https://cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/cubism4.min.js"
    };

    const loadedScripts = new Map();

    function loadScriptOnce(src) {
        if (loadedScripts.has(src)) return loadedScripts.get(src);
        const promise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = src;
            script.async = true;
            script.crossOrigin = "anonymous";
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Failed to load Live2D SDK script: ${src}`));
            document.head.appendChild(script);
        });
        loadedScripts.set(src, promise);
        return promise;
    }

    function getConfig() {
        return { ...DEFAULT_CONFIG, ...(window.SUSU_LIVE2D_CONFIG || {}) };
    }

    const SusuLive2DBridge = {
        app: null,
        model: null,
        mounted: false,
        pointerBound: false,

        isEnabled() {
            return Boolean(getConfig().enabled);
        },

        async mount({ mascot, stage, canvas, onReady, onFallback } = {}) {
            const cfg = getConfig();
            if (!cfg.enabled || !mascot || !stage || !canvas) {
                return false;
            }

            try {
                // 1. 校验 model3.json 是否已就绪
                const probe = await fetch(cfg.modelJsonUrl, { method: "HEAD", cache: "no-cache" });
                if (!probe.ok) {
                    throw new Error(`Live2D model manifest not found (${probe.status}): ${cfg.modelJsonUrl}`);
                }

                // 2. 按顺序加载 Cubism Core + Pixi + pixi-live2d-display/cubism4
                if (!window.Live2DCubismCore) {
                    await loadScriptOnce(cfg.cubismCoreUrl);
                }
                if (!window.PIXI) {
                    await loadScriptOnce(cfg.pixiUrl);
                }
                if (!window.PIXI?.live2d?.Live2DModel) {
                    await loadScriptOnce(cfg.pixiLive2dUrl);
                }

                const { PIXI } = window;
                const Live2DModel = PIXI?.live2d?.Live2DModel;
                if (!Live2DModel) {
                    throw new Error("PIXI.live2d.Live2DModel unavailable after SDK load");
                }

                const rect = stage.getBoundingClientRect();
                const width = Math.max(180, Math.round(rect.width || 210));
                const height = Math.max(230, Math.round(rect.height || 270));

                canvas.hidden = false;
                canvas.removeAttribute("aria-hidden");

                this.app = new PIXI.Application({
                    view: canvas,
                    width,
                    height,
                    resolution: Math.min(window.devicePixelRatio || 1, 2),
                    autoDensity: true,
                    backgroundAlpha: 0,
                    antialias: true
                });

                this.model = await Live2DModel.from(cfg.modelJsonUrl, {
                    autoInteract: false
                });

                this.fitModel(width, height);
                this.app.stage.addChild(this.model);
                this.bindPointerTracking(stage);
                this.mounted = true;

                mascot.classList.add("is-live2d-ready");
                onReady?.(this.model);
                return true;
            } catch (err) {
                console.warn("[SusuLive2DBridge] Live2D SDK standby:", err?.message || err);
                canvas.hidden = true;
                canvas.setAttribute("aria-hidden", "true");
                mascot.classList.remove("is-live2d-ready");
                onFallback?.(err);
                return false;
            }
        },

        fitModel(width, height) {
            if (!this.model) return;
            const natW = this.model.internalModel?.width || 3328;
            const natH = this.model.internalModel?.height || 4992;
            // 大头上身裁切显示：聚焦呆毛/狐耳 (y≈560) 至上身衣领/袖口 (y≈2520)，水平居中于脸部中心 (x≈1725.5)
            const cropTop = 560;
            const cropBottom = 2520;
            const cropHeight = cropBottom - cropTop;
            const cropMidY = (cropTop + cropBottom) * 0.5;
            const faceCenterX = 1725.5;
            const scale = (height / cropHeight) * (natH / 4992);
            this.model.scale.set(scale);
            this.model.anchor?.set?.(0.5, 0.5);
            this.model.x = width * 0.5 - (faceCenterX - natW * 0.5) * scale;
            this.model.y = height * 0.5 + (natH * 0.5 - cropMidY) * scale;
        },

        bindPointerTracking(stage) {
            if (this.pointerBound || !this.model) return;
            this.pointerBound = true;
            window.addEventListener("pointermove", (event) => {
                if (!this.mounted || !this.model) return;
                const rect = stage.getBoundingClientRect();
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.35;
                const nx = Math.max(-1, Math.min(1, (event.clientX - cx) / (window.innerWidth * 0.45)));
                const ny = Math.max(-1, Math.min(1, (cy - event.clientY) / (window.innerHeight * 0.45)));
                this.model.focus(event.clientX, event.clientY);
                const core = this.model.internalModel?.coreModel;
                if (core?.setParameterValueById) {
                    core.setParameterValueById("ParamAngleX", nx * 24);
                    core.setParameterValueById("ParamAngleY", ny * 18);
                    core.setParameterValueById("ParamEyeBallX", nx * 0.8);
                    core.setParameterValueById("ParamEyeBallY", ny * 0.8);
                }
            }, { passive: true });
        },

        setState(state) {
            if (!this.mounted || !this.model) return;
            const expMap = { happy: "candy_joy", shy: "shy", sleepy: "happy_closed" };
            const exp = expMap[state] || "smile";
            try {
                this.model.expression?.(exp);
                const defs = this.model.internalModel?.motionManager?.definitions;
                if (state === "sleepy" && defs?.Sleepy) {
                    this.model.motion?.("Sleepy", 0);
                } else if (defs?.Idle) {
                    this.model.motion?.("Idle", 0);
                }
            } catch (_) {
                // 模型未定义对应表情或动作分组时静默跳过
            }
        },

        triggerTap(hitArea = "TapBody") {
            if (!this.mounted || !this.model) return;
            try {
                const defs = this.model.internalModel?.motionManager?.definitions;
                const group = defs?.[hitArea] ? hitArea : (defs?.TapHead ? "TapHead" : null);
                if (group) {
                    this.model.motion?.(group);
                }
            } catch (_) {
                // 动作分组未导出时保持当前待机动画
            }
        },

        destroy() {
            this.mounted = false;
            this.app?.destroy?.(false, { children: true, texture: true, baseTexture: true });
            this.app = null;
            this.model = null;
        }
    };

    window.SusuLive2DBridge = SusuLive2DBridge;
})();
