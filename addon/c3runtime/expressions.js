globalThis.C3.Plugins.Ezoic_GameSDK.Exps = {
    ResultJSON() { return JSON.stringify(this._bridge.result); },
    Error() { return this._bridge.error; },
    Mode() { return this._bridge.mode; },
    RequestID() { return this._bridge.requestId; },
    Success() { return this._bridge.result.success === true ? 1 : 0; },
    Rewarded() { return this._bridge.result.success === true && this._bridge.result.rewarded === true ? 1 : 0; }
};
