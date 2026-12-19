globalThis.C3.Plugins.Ezoic_GameSDK.Cnds = {
    OnReady() { return true; },
    OnAdStarted() { return true; },
    OnAdFinished() { return true; },
    OnRewardConfirmed() { return true; },
    OnError() { return true; },
    OnActionFinished() { return true; },
    IsReady() { return this._bridge.ready; },
    IsBusy() { return this._bridge.busy; },
    IsAdActive() { return this._bridge.active; },
    WasSuccessful() { return this._bridge.result.success === true; },
    WasRewarded() { return this._bridge.result.success === true && this._bridge.result.rewarded === true; }
};
