/**
 * 涂山苏苏 LangCore WebGL2 Live2D + 网页动捕桥接器
 * 基于 langcore-live2d-studio / banana-live2d-player 零 SDK WebGL2 引擎与本地 MediaPipe ARKit 52 动捕
 */
(() => {
    "use strict";

    const DEFAULT_CONFIG = {
        enabled: true,
        rigUrl: "/assets/live2d/susu-upper/rig.json",
        playerUrl: "/assets/live2d/langcore/index.js",
        trackingUrl: "/assets/live2d/langcore/tracking.js",
        mediapipeWasmPath: "/assets/live2d/mediapipe/wasm",
        mediapipeModelPath: "/assets/live2d/mediapipe/face_landmarker.task",
        view: {
            showMeshWireframe: false,
            showPivots: false,
            showBounds: false,
            head9AxisEnabled: true,
            backgroundStyle: "transparent",
            zoom: 1.16,
            panX: -0.14,
            panY: 0.04
        }
    };

    const DEFAULT_PHYSICS = {
        enabled: true,
        hairStiffness: 1.0,
        hairDamping: 0.72,
        eyeJellyIntensity: 1.15,
        clothIntensity: 1.15,
        earBounce: 1.1,
        bustIntensity: 0.0,
        bustSoftness: 1.0,
        breathEnabled: true,
        breathSpeed: 1.0,
        breathAmp: 1.0,
        autoBlink: true,
        blinkInterval: 3.4,
        ledPulse: false
    };

    const STATE_EXPRESSIONS = {
        happy: {
            ParamEyeLOpen: 0.96,
            ParamEyeROpen: 0.96,
            ParamEyeLSmile: 0.55,
            ParamEyeRSmile: 0.55,
            ParamEyeStarry: 0.28,
            ParamBrowLY: 0.2,
            ParamBrowRY: 0.2,
            ParamMouthOpenY: 0.06,
            ParamMouthForm: 0.65,
            ParamCheek: 0.25
        },
        shy: {
            ParamEyeLOpen: 0.86,
            ParamEyeROpen: 0.86,
            ParamEyeLSmile: 0.82,
            ParamEyeRSmile: 0.82,
            ParamEyeStarry: 0.45,
            ParamBrowLY: -0.18,
            ParamBrowRY: -0.18,
            ParamMouthOpenY: 0.0,
            ParamMouthForm: 0.45,
            ParamCheek: 0.95
        },
        sleepy: {
            ParamEyeLOpen: 0.14,
            ParamEyeROpen: 0.14,
            ParamEyeLSmile: 0.25,
            ParamEyeRSmile: 0.25,
            ParamEyeStarry: 0.0,
            ParamBrowLY: -0.25,
            ParamBrowRY: -0.25,
            ParamMouthOpenY: 0.12,
            ParamMouthForm: 0.15,
            ParamCheek: 0.2
        }
    };

    function getConfig() {
        const userCfg = window.SUSU_LIVE2D_CONFIG || {};
        return {
            ...DEFAULT_CONFIG,
            ...userCfg,
            view: { ...DEFAULT_CONFIG.view, ...(userCfg.view || {}) }
        };
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function clamp(v, min, max) {
        return Math.max(min, Math.min(max, v));
    }

    const SusuLive2DBridge = {
        renderer: null,
        physics: null,
        manifest: null,
        playerMod: null,
        trackingMod: null,
        tracker: null,
        trackingConfig: null,
        videoEl: null,
        mocapActive: false,
        mocapBusy: false,
        mounted: false,
        disposed: false,
        rafId: 0,
        lastTimeMs: 0,
        currentState: "happy",
        tapBoostUntil: 0,
        gazeTarget: { x: 0, y: 0 },
        gazeSmooth: { x: 0, y: 0 },
        liveParams: null,
        baseParams: null,
        partStates: null,
        stageEl: null,
        canvasEl: null,
        mascotEl: null,
        resizeObserver: null,
        pointerBound: false,
        mocapListeners: new Set(),

        isEnabled() {
            return Boolean(getConfig().enabled);
        },

        isMocapActive() {
            return this.mocapActive;
        },

        onMocapChange(fn) {
            if (typeof fn === "function") this.mocapListeners.add(fn);
            return () => this.mocapListeners.delete(fn);
        },

        emitMocapChange(status, detail) {
            for (const fn of this.mocapListeners) {
                try {
                    fn(status, detail);
                } catch (_) {
                    // ignore listener error
                }
            }
        },

        async mount({ mascot, stage, canvas, video, onReady, onFallback } = {}) {
            const cfg = getConfig();
            if (!cfg.enabled || !mascot || !stage || !canvas) {
                return false;
            }

            this.disposed = false;
            this.mascotEl = mascot;
            this.stageEl = stage;
            this.canvasEl = canvas;
            this.videoEl = video || document.getElementById("susu-mocap-video");

            try {
                const player = await import(cfg.playerUrl);
                this.playerMod = player;

                const manifest = await player.loadRigFromUrl(cfg.rigUrl);
                if (this.disposed) return false;
                this.manifest = manifest;

                const syncCanvasSize = () => {
                    if (!this.stageEl || !this.canvasEl) return;
                    const rect = this.stageEl.getBoundingClientRect();
                    const dpr = Math.min(window.devicePixelRatio || 1, 2);
                    const w = Math.max(120, Math.round((rect.width || 180) * dpr));
                    const h = Math.max(150, Math.round((rect.height || 231) * dpr));
                    if (this.canvasEl.width !== w || this.canvasEl.height !== h) {
                        this.canvasEl.width = w;
                        this.canvasEl.height = h;
                    }
                };

                canvas.hidden = false;
                canvas.removeAttribute("aria-hidden");
                syncCanvasSize();

                this.renderer = new player.Live2DWebGLRenderer(canvas, {
                    onContextRestored: () => {
                        if (this.manifest && this.renderer && !this.disposed) {
                            this.renderer.loadRig(this.manifest).then(() => {
                                if (this.partStates && this.renderer) {
                                    this.renderer.updatePartState(this.partStates);
                                }
                            }).catch(() => {});
                        }
                    }
                });

                await this.renderer.loadRig(manifest);
                if (this.disposed) return false;

                const parts = {};
                for (const p of manifest.parts) {
                    parts[p.id] = { visible: p.visible !== false, opacity: p.opacity ?? 1 };
                }
                this.partStates = parts;
                this.renderer.updatePartState(parts);

                this.physics = new player.Live2DPhysicsEngine();
                this.physics.setChains(manifest.physics, manifest.physicsFps);
                this.physics.reset();

                this.baseParams = player.createDefaultParams();
                this.liveParams = player.createDefaultParams();

                if (typeof ResizeObserver !== "undefined" && !this.resizeObserver) {
                    this.resizeObserver = new ResizeObserver(() => syncCanvasSize());
                    this.resizeObserver.observe(stage);
                }

                this.bindPointerTracking();
                this.mounted = true;
                mascot.classList.add("is-live2d-ready");
                this.setState(this.currentState);
                this.startLoop();
                onReady?.(this.renderer);
                return true;
            } catch (err) {
                console.warn("[SusuLive2DBridge] LangCore WebGL2 standby:", err?.message || err);
                canvas.hidden = true;
                canvas.setAttribute("aria-hidden", "true");
                mascot.classList.remove("is-live2d-ready");
                onFallback?.(err);
                return false;
            }
        },

        bindPointerTracking() {
            if (this.pointerBound) return;
            this.pointerBound = true;
            window.addEventListener("pointermove", (event) => {
                if (!this.mounted || !this.stageEl || this.mocapActive) return;
                const rect = this.stageEl.getBoundingClientRect();
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.36;
                const nx = clamp((event.clientX - cx) / Math.max(window.innerWidth * 0.42, 240), -1, 1);
                const ny = clamp((cy - event.clientY) / Math.max(window.innerHeight * 0.42, 220), -1, 1);
                this.gazeTarget.x = nx;
                this.gazeTarget.y = ny;
            }, { passive: true });
        },

        startLoop() {
            if (this.rafId) cancelAnimationFrame(this.rafId);
            this.lastTimeMs = performance.now();
            const cfg = getConfig();

            const tick = (nowMs) => {
                if (this.disposed || !this.mounted || !this.renderer || !this.physics) return;
                this.rafId = requestAnimationFrame(tick);
                if (document.hidden) {
                    this.lastTimeMs = nowMs;
                    return;
                }

                const dt = clamp((nowMs - this.lastTimeMs) / 1000, 0.001, 0.05);
                this.lastTimeMs = nowMs;

                const params = this.liveParams;
                const expr = STATE_EXPRESSIONS[this.currentState] || STATE_EXPRESSIONS.happy;
                const smoothRate = 1 - Math.exp(-10 * dt);

                if (this.mocapActive && this.tracker && this.trackingConfig) {
                    const stepRes = this.tracker.step(nowMs, this.trackingConfig);
                    if (stepRes?.params) {
                        for (const [k, v] of Object.entries(stepRes.params)) {
                            if (typeof v === "number" && k in params) {
                                params[k] = lerp(params[k], v, smoothRate);
                            }
                        }
                    }
                    if (stepRes?.telemetry && !stepRes.telemetry.faceDetected) {
                        // 人脸短暂离开画面时柔和回到当前表情基础值
                        params.ParamCheek = lerp(params.ParamCheek, expr.ParamCheek, smoothRate * 0.5);
                    }
                } else {
                    const gazeRate = 1 - Math.exp(-7 * dt);
                    this.gazeSmooth.x = lerp(this.gazeSmooth.x, this.gazeTarget.x, gazeRate);
                    this.gazeSmooth.y = lerp(this.gazeSmooth.y, this.gazeTarget.y, gazeRate);

                    const idlePhase = nowMs * 0.0011;
                    const tapBoost = nowMs < this.tapBoostUntil ? Math.sin(((this.tapBoostUntil - nowMs) / 680) * Math.PI) : 0;

                    const targetAngleX = this.gazeSmooth.x * 20 + Math.sin(idlePhase * 0.7) * 2.2;
                    const targetAngleY = this.gazeSmooth.y * 14 + Math.cos(idlePhase * 0.9) * 1.6 + tapBoost * 8;
                    const targetAngleZ = this.gazeSmooth.x * 5 + Math.sin(idlePhase * 0.55) * 2.4 + tapBoost * 6;

                    params.ParamAngleX = lerp(params.ParamAngleX, targetAngleX, smoothRate);
                    params.ParamAngleY = lerp(params.ParamAngleY, targetAngleY, smoothRate);
                    params.ParamAngleZ = lerp(params.ParamAngleZ, targetAngleZ, smoothRate);
                    params.ParamBodyAngleX = lerp(params.ParamBodyAngleX, this.gazeSmooth.x * 6, smoothRate);
                    params.ParamBodyAngleY = lerp(params.ParamBodyAngleY, this.gazeSmooth.y * 4 + tapBoost * 4, smoothRate);
                    params.ParamBodyAngleZ = lerp(params.ParamBodyAngleZ, this.gazeSmooth.x * 3, smoothRate);
                    params.ParamEyeBallX = lerp(params.ParamEyeBallX, this.gazeSmooth.x * 0.75, smoothRate);
                    params.ParamEyeBallY = lerp(params.ParamEyeBallY, this.gazeSmooth.y * 0.65, smoothRate);

                    for (const [k, v] of Object.entries(expr)) {
                        if (k in params) {
                            let targetVal = v;
                            if (tapBoost > 0 && (k === "ParamMouthOpenY" || k === "ParamEyeStarry")) {
                                targetVal = clamp(v + tapBoost * 0.45, 0, 1);
                            }
                            params[k] = lerp(params[k], targetVal, smoothRate);
                        }
                    }
                }

                const allowAutoBlink = !this.mocapActive && this.currentState !== "sleepy";
                const finalParams = this.physics.update(dt, params, DEFAULT_PHYSICS, allowAutoBlink);
                this.renderer.render(finalParams, cfg.view);
            };

            this.rafId = requestAnimationFrame(tick);
        },

        async startMocap() {
            if (this.mocapActive || this.mocapBusy) return this.mocapActive;
            if (!this.mounted) return false;
            if (!navigator.mediaDevices?.getUserMedia) {
                this.emitMocapChange("error", "unsupported");
                return false;
            }

            this.mocapBusy = true;
            this.emitMocapChange("loading");
            const cfg = getConfig();

            try {
                if (!this.trackingMod) {
                    this.trackingMod = await import(cfg.trackingUrl);
                }
                if (!this.trackingConfig) {
                    this.trackingConfig = this.trackingMod.createDefaultTrackingConfig({
                        showLandmarks: false,
                        mirror: true
                    });
                }
                if (!this.tracker) {
                    this.tracker = new this.trackingMod.WebcamFaceTracker({
                        wasmPath: cfg.mediapipeWasmPath,
                        modelAssetPath: cfg.mediapipeModelPath
                    });
                }
                if (!this.videoEl) {
                    const v = document.createElement("video");
                    v.id = "susu-mocap-video";
                    v.className = "susu-mocap-video";
                    v.playsInline = true;
                    v.muted = true;
                    v.setAttribute("aria-hidden", "true");
                    this.mascotEl?.appendChild(v);
                    this.videoEl = v;
                }

                await this.tracker.start(
                    this.videoEl,
                    "当前浏览器不支持摄像头动捕",
                    () => {
                        this.stopMocap();
                    }
                );
                this.mocapActive = true;
                this.mascotEl?.classList.add("is-mocap-active");
                this.emitMocapChange("active");
                return true;
            } catch (err) {
                console.warn("[SusuLive2DBridge] Mocap start failed:", err?.message || err);
                this.mocapActive = false;
                this.mascotEl?.classList.remove("is-mocap-active");
                this.emitMocapChange("error", err?.message || "denied");
                return false;
            } finally {
                this.mocapBusy = false;
            }
        },

        stopMocap() {
            if (this.tracker) {
                try {
                    this.tracker.stop();
                } catch (_) {
                    // ignore
                }
            }
            const wasActive = this.mocapActive;
            this.mocapActive = false;
            this.mascotEl?.classList.remove("is-mocap-active");
            if (wasActive) {
                this.emitMocapChange("idle");
            }
        },

        async toggleMocap() {
            if (this.mocapActive) {
                this.stopMocap();
                return false;
            }
            return this.startMocap();
        },

        setState(state) {
            this.currentState = STATE_EXPRESSIONS[state] ? state : "happy";
            if (!this.mounted || !this.renderer || !this.partStates) return;
            const nextParts = { ...this.partStates };
            if ("blush" in nextParts) {
                nextParts.blush = {
                    visible: true,
                    opacity: this.currentState === "shy" ? 1 : 0.35
                };
            }
            this.partStates = nextParts;
            this.renderer.updatePartState(nextParts);
        },

        triggerTap() {
            if (!this.mounted) return;
            this.tapBoostUntil = performance.now() + 680;
        },

        destroy() {
            this.disposed = true;
            this.mounted = false;
            this.stopMocap();
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = 0;
            }
            this.resizeObserver?.disconnect();
            this.resizeObserver = null;
            this.renderer?.dispose?.();
            this.renderer = null;
        }
    };

    window.SusuLive2DBridge = SusuLive2DBridge;
})();
