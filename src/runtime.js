import { requireCore, validateMode, verifyMode } from "./core-contract.js";

const failure = (error, message = "") => ({ success: false, rewarded: false, error, message });

export class GameBridge {
    constructor(getSDK, emit, { initTimeout = 25000, actionTimeout = 15000, breakTimeout = 190000 } = {}) {
        this.getSDK = getSDK;
        this.emit = emit;
        this.initTimeout = initTimeout;
        this.actionTimeout = actionTimeout;
        this.breakTimeout = breakTimeout;
        this.ready = false;
        this.busy = false;
        this.active = false;
        this.mode = "";
        this.result = failure("notReady");
        this.error = "";
        this.requestId = 0;
        this.disposed = false;
        this.hooks = null;
        this.operation = null;
    }

    setHooks(hooks) {
        if (this.busy || this.disposed) throw new Error("Bind game hooks before requesting an ad.");
        if (hooks !== null && (typeof hooks?.start !== "function" || typeof hooks?.finish !== "function")) {
            throw new TypeError("Game hooks need start and finish functions.");
        }
        this.hooks = hooks;
    }

    notify(name) {
        if (!this.disposed) this.emit(name);
    }

    reject(error, message) {
        this.error = message || error;
        this.notify("OnError");
        return failure(error, message);
    }

    async initialize(mode) {
        if (this.disposed) return failure("disposed");
        if (this.operation || this.busy) return this.reject("busy", "Another operation is pending.");
        if (this.ready) {
            return mode === this.mode ? { success: true, mode } :
                this.reject("modeLocked", "Reload the game to change SDK mode.");
        }
        const op = this.begin(this.initTimeout);
        try {
            validateMode(mode);
            this.sdk = requireCore(this.getSDK());
            const info = await this.wait(op, () => this.sdk.init({ mode }));
            if (this.operation !== op) return failure("disposed");
            if (info?.success === false || info?.environment === "unavailable" || this.sdk.ready !== true) {
                this.end(op);
                return this.reject(info?.error || "initFailed", info?.message || info?.error || "SDK is not ready.");
            }
            verifyMode(this.sdk, info, mode);
            this.ready = true;
            this.mode = mode;
            this.error = "";
            this.end(op);
            this.notify("OnReady");
            return { success: true, mode };
        } catch (err) {
            if (this.operation !== op) return failure("disposed");
            this.end(op);
            return this.reject("initFailed", String(err?.message || err));
        }
    }

    async action(method, options) {
        if (this.disposed) return failure("disposed");
        if (!this.ready) return this.reject("notReady", "Initialize the Game SDK first.");
        if (this.operation || this.busy) return this.reject("busy", "Another operation is pending.");
        const op = this.begin(this.actionTimeout);
        try {
            if (!["showBanner", "hideBanner", "gameplayStart", "gameplayStop"].includes(method) ||
                typeof this.sdk[method] !== "function") throw new Error("SDK action is unavailable.");
            const reply = await this.wait(op, () => this.sdk[method](options));
            if (this.operation !== op) return failure("disposed");
            if (!reply || typeof reply.success !== "boolean") throw new Error("SDK returned an invalid action result.");
            this.result = { ...reply, rewarded: false };
            this.error = reply.success ? "" : reply.message || reply.error || "SDK action failed.";
            if (this.error) this.notify("OnError");
            if (this.operation !== op) return failure("disposed");
            this.notify("OnActionFinished");
            return this.result;
        } catch (err) {
            if (this.operation !== op) return failure("disposed");
            this.result = failure("exception", String(err?.message || err));
            this.reject(this.result.error, this.result.message);
            if (this.operation === op) this.notify("OnActionFinished");
            return this.result;
        } finally {
            this.end(op);
        }
    }

    begin(timeout) {
        const op = { started: false, finished: false, hookError: "", timer: null, cancel: null };
        op.abort = new Promise((_, reject) => { op.cancel = reject; });
        op.timer = setTimeout(() => op.cancel(new Error("SDK operation timed out.")), timeout);
        this.operation = op;
        return op;
    }

    wait(op, work) {
        return Promise.race([Promise.resolve().then(() => {
            if (this.operation !== op) throw new Error("Scene ended.");
            return work();
        }), op.abort]);
    }

    end(op) {
        clearTimeout(op.timer);
        if (this.operation === op) this.operation = null;
    }

    async request(kind, options = {}) {
        if (this.disposed) return failure("disposed");
        if (!this.ready) return this.reject("notReady", "Initialize the Game SDK first.");
        if (this.operation || this.busy) return this.reject("busy", "Another operation is pending.");
        if (kind !== "commercial" && kind !== "rewarded") return this.reject("invalid", "Unknown break type.");
        const op = this.begin(this.breakTimeout);
        this.busy = true;
        this.error = "";
        this.requestId++;
        this.result = failure("pending");
        try {
            const method = kind === "rewarded" ? "rewardedBreak" : "commercialBreak";
            const result = await this.wait(op, () => this.sdk[method]({
                ...options,
                onStart: () => {
                    if (this.operation !== op || op.started || op.finished || this.disposed) return;
                    op.started = true;
                    clearTimeout(op.timer);
                    this.active = true;
                    try {
                        this.hooks?.start();
                        if (this.operation === op) this.notify("OnAdStarted");
                    } catch (err) {
                        op.hookError = String(err?.message || err);
                    }
                }
            }));
            if (this.operation !== op) return failure("disposed");
            if (!result || typeof result.success !== "boolean" ||
                (kind === "rewarded" && typeof result.rewarded !== "boolean")) {
                return this.finish(op, failure("invalidResult", "SDK returned an invalid ad result."));
            }
            return this.finish(op, {
                ...result,
                rewarded: kind === "rewarded" && result.success === true && result.rewarded === true
            });
        } catch (err) {
            if (this.operation !== op) return failure("disposed");
            return this.finish(op, failure("exception", String(err?.message || err)));
        }
    }

    finish(op, result, silent = false) {
        if (op.finished) return this.result;
        op.finished = true;
        // Keep the lease busy through callbacks, so re-entrant actions cannot overwrite this result.
        if (op.started) {
            try { this.hooks?.finish(); }
            catch (err) { op.hookError = String(err?.message || err); }
        }
        this.active = false;
        if (op.hookError) result = failure("gameHook", op.hookError);
        if (op.cancelled || this.disposed) result = failure("disposed", "Scene ended.");
        this.result = result;
        this.error = result.success ? "" : result.message || result.error || "Ad failed.";
        try {
            if (!silent) {
                if (this.error) this.notify("OnError");
                if (!this.disposed && !op.cancelled && this.result === result && result.success === true && result.rewarded === true) {
                    this.notify("OnRewardConfirmed");
                }
                this.notify("OnAdFinished");
            }
        } finally {
            this.busy = false;
            this.end(op);
        }
        return result;
    }

    cancelScene(silent = false) {
        const op = this.operation;
        if (!op) { this.hooks = null; return; }
        // Detach before callbacks can arrive, including callbacks from restore hooks.
        this.operation = null;
        op.cancelled = true;
        op.cancel(new Error("Scene ended."));
        if (this.busy) this.finish(op, failure("disposed", "Scene ended."), silent);
        else this.end(op);
        this.hooks = null;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.cancelScene(true);
        this.ready = false;
        this.hooks = null;
    }
}
