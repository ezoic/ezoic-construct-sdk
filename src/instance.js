import { GameBridge } from "./runtime.js";
import { createStateLease } from "./state-lease.js";

globalThis.C3.Plugins.Ezoic_GameSDK.Instance = class extends globalThis.ISDKInstanceBase {
    constructor() {
        super();
        this._bridge = new GameBridge(
            () => globalThis.window?.EzGameSDK,
            name => this._trigger(globalThis.C3.Plugins.Ezoic_GameSDK.Cnds[name])
        );
        this._sceneListener = () => this.cancelScene();
        this._boundLayout = null;
    }

    initialize(mode) { return this._bridge.initialize(mode); }

    commercialBreak(position = "midgame", format = "auto") {
        if (!["midgame", "preroll"].includes(position) || !["auto", "display", "video"].includes(format)) {
            return Promise.resolve(this._bridge.reject("invalid", "Invalid commercial break options."));
        }
        this._bindLayout();
        return this._bridge.request("commercial", { position, format });
    }

    rewardedBreak(rewardName = "") {
        this._bindLayout();
        return this._bridge.request("rewarded", { rewardName: String(rewardName) });
    }

    showBanner(width = 320, height = 50, anchor = "bottom") {
        if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 ||
            !["top", "bottom"].includes(anchor)) {
            return Promise.resolve(this._bridge.reject("invalid", "Invalid banner options."));
        }
        this._bindLayout();
        return this._bridge.action("showBanner", { width, height, anchor });
    }

    hideBanner() { this._bindLayout(); return this._bridge.action("hideBanner"); }
    gameplayStart() { this._bindLayout(); return this._bridge.action("gameplayStart"); }
    gameplayStop() { this._bindLayout(); return this._bridge.action("gameplayStop"); }

    bindGameState(accessors) {
        this._bridge.setHooks(createStateLease(accessors));
        this._bindLayout();
    }

    setGameHooks(hooks) {
        this._bridge.setHooks(hooks);
        this._bindLayout();
    }

    _bindLayout() {
        const layout = this.runtime.layout;
        if (this._boundLayout === layout) return;
        this._boundLayout?.removeEventListener("beforelayoutend", this._sceneListener);
        this._boundLayout = layout;
        layout?.addEventListener("beforelayoutend", this._sceneListener);
    }

    cancelScene() { this._bridge.cancelScene(); }
    get isReady() { return this._bridge.ready; }
    get isBusy() { return this._bridge.busy; }
    get isAdActive() { return this._bridge.active; }
    get result() { return { ...this._bridge.result }; }
    get error() { return this._bridge.error; }
    get mode() { return this._bridge.mode; }
    get requestId() { return this._bridge.requestId; }

    _release() {
        this._boundLayout?.removeEventListener("beforelayoutend", this._sceneListener);
        this._bridge.dispose();
        super._release();
    }
};
