import test from "node:test";
import assert from "node:assert/strict";
import { GameBridge } from "../src/runtime.js";

let currentRuntime;
globalThis.C3 = { Plugins: {} };
globalThis.ISDKPluginBase = class {};
globalThis.ISDKObjectTypeBase = class {};
globalThis.ISDKInstanceBase = class {
    constructor() { this.runtime = currentRuntime; this.events = []; this.handlers = {}; }
    _trigger(condition) {
        assert.equal(condition.call(this), true);
        const name = Object.keys(C3.Plugins.Ezoic_GameSDK.Cnds).find(key => C3.Plugins.Ezoic_GameSDK.Cnds[key] === condition);
        this.events.push(name);
        this.handlers[name]?.();
    }
    _release() { this.released = true; }
};
await import("../addon/c3runtime/main.js");
const { Acts, Cnds, Exps, Instance } = C3.Plugins.Ezoic_GameSDK;
function core() {
    const pending = Promise.withResolvers();
    const called = Promise.withResolvers();
    const sdk = {
        version: 1,
        ready: true,
        destroy() {},
        mode: "live",
        async init({ mode }) { sdk.mode = mode; return { mode, simulated: mode === "test", environment: mode === "test" ? "local" : "ezoic" }; },
        commercialBreak(options) { called.resolve(options); return pending.promise; },
        rewardedBreak(options) { called.resolve(options); return pending.promise; }
    };
    return { sdk, pending, called };
}
async function fixture({ scale = 1, muted = false } = {}) {
    const state = { scale, muted, writes: [] };
    const layout = new EventTarget();
    currentRuntime = { layout };
    const c = core();
    globalThis.window = { EzGameSDK: c.sdk };
    const instance = new Instance();
    instance.bindGameState({
        getScale: () => state.scale,
        setScale: value => { state.scale = value; state.writes.push(["scale", value]); },
        getMuted: () => state.muted,
        setMuted: value => { state.muted = value; state.writes.push(["muted", value]); }
    });
    assert.equal((await Acts.Initialize.call(instance, 1)).success, true);
    assert.equal(Cnds.IsReady.call(instance), true);
    assert.equal(Exps.Mode.call(instance), "test");
    return { ...c, instance, state, layout };
}
const request = f => Acts.RewardedBreak.call(f.instance, "coin");

test("full ACE path pauses once, restores exact state, grants one confirmed reward", async () => {
    const f = await fixture({ scale: 0.5 });
    const promise = request(f);
    assert.equal(Cnds.IsBusy.call(f.instance), true);
    assert.equal(f.state.scale, 0.5);
    const { onStart } = await f.called.promise;
    onStart(); onStart();
    assert.equal(f.state.scale, 0);
    assert.equal(f.state.muted, true);
    assert.equal(Cnds.IsAdActive.call(f.instance), true);
    f.pending.resolve({ success: true, rewarded: true });
    assert.deepEqual(await promise, { success: true, rewarded: true });
    onStart();
    assert.deepEqual(f.instance.events, ["OnReady", "OnAdStarted", "OnRewardConfirmed", "OnAdFinished"]);
    assert.equal(f.state.scale, 0.5);
    assert.equal(f.state.muted, false);
    assert.equal(Cnds.IsBusy.call(f.instance), false);
    assert.equal(Exps.Success.call(f.instance), 1);
    assert.equal(Exps.Rewarded.call(f.instance), 1);
    assert.deepEqual(JSON.parse(Exps.ResultJSON.call(f.instance)), { success: true, rewarded: true });
});

for (const [name, result, starts] of [
    ["no fill", { success: false, rewarded: false, error: "unfilled" }, false],
    ["early close", { success: true, rewarded: false }, true],
    ["failure with a false reward claim", { success: false, rewarded: true, error: "internal" }, true],
    ["malformed reward", { success: true, rewarded: 1 }, true],
    ["missing result", null, false]
]) test(name + " never grants rewards and restores play", async () => {
    const f = await fixture();
    const promise = request(f);
    const { onStart } = await f.called.promise;
    if (starts) onStart();
    f.pending.resolve(result);
    await promise;
    assert.equal(f.instance.events.includes("OnRewardConfirmed"), false);
    assert.equal(f.instance.events.filter(e => e === "OnAdFinished").length, 1);
    assert.equal(f.state.scale, 1);
    assert.equal(f.state.muted, false);
    if (!starts) assert.deepEqual(f.state.writes, []);
    onStart();
    assert.equal(f.state.scale, 1);
});

test("commercial actions forward options but cannot grant a reward", async () => {
    const f = await fixture();
    const p = Acts.CommercialBreak.call(f.instance, 1, 2);
    const options = await f.called.promise;
    assert.equal(options.position, "preroll");
    assert.equal(options.format, "video");
    options.onStart();
    f.pending.resolve({ success: true, rewarded: true, watched: true });
    assert.equal((await p).rewarded, false);
    assert.equal(f.instance.events.includes("OnRewardConfirmed"), false);
});

test("overlap rejects without finishing or replacing the active ad", async () => {
    const f = await fixture();
    const p = request(f);
    const options = await f.called.promise;
    options.onStart();
    const overlapping = await Acts.CommercialBreak.call(f.instance, 0, 0);
    assert.equal(overlapping.error, "busy");
    assert.equal(f.instance.isBusy, true);
    assert.equal(f.state.scale, 0);
    assert.equal(f.instance.events.includes("OnAdFinished"), false);
    f.pending.resolve({ success: true, rewarded: true });
    await p;
    assert.equal(f.instance.events.filter(e => e === "OnRewardConfirmed").length, 1);
});

for (const [scale, muted] of [[0, true], [0, false], [0.25, true]]) {
    test("preserve prior scale " + scale + " and mute " + muted, async () => {
        const f = await fixture({ scale, muted });
        const p = request(f);
        (await f.called.promise).onStart();
        f.pending.resolve({ success: true, rewarded: false });
        await p;
        assert.equal(f.state.scale, scale);
        assert.equal(f.state.muted, muted);
        if (scale === 0) assert.equal(f.state.writes.some(([key]) => key === "scale"), false);
        if (muted) assert.equal(f.state.writes.some(([key]) => key === "muted"), false);
    });
}

for (const release of [false, true]) for (const started of [false, true]) {
    test((release ? "release" : "layout end") + " suppresses late start/reward; started=" + started, async () => {
        const f = await fixture({ scale: 0.5 });
        const p = request(f);
        const options = await f.called.promise;
        if (started) options.onStart();
        if (release) f.instance._release();
        else f.layout.dispatchEvent(new Event("beforelayoutend"));
        assert.equal(f.state.scale, 0.5);
        assert.equal(f.state.muted, false);
        const count = f.instance.events.length;
        options.onStart();
        f.pending.resolve({ success: true, rewarded: true });
        assert.equal((await p).success, false);
        assert.equal(f.instance.events.length, count);
        assert.equal(f.instance.events.includes("OnRewardConfirmed"), false);
        if (release) assert.equal(f.instance.released, true);
    });
}

test("SDK rejection restores play and surfaces the error", async () => {
    const f = await fixture();
    const p = request(f);
    (await f.called.promise).onStart();
    f.pending.reject(new Error("network failed"));
    assert.equal((await p).success, false);
    assert.match(Exps.Error.call(f.instance), /network failed/);
    assert.equal(f.state.scale, 1);
});

test("game restore runs even if a pause hook throws", async () => {
    const f = await fixture();
    let restored = 0;
    f.instance.setGameHooks({ start() { throw new Error("pause failed"); }, finish() { restored++; } });
    const p = request(f);
    (await f.called.promise).onStart();
    f.pending.resolve({ success: true, rewarded: true });
    assert.equal((await p).error, "gameHook");
    assert.equal(restored, 1);
    assert.equal(f.instance.events.includes("OnRewardConfirmed"), false);
});

test("restore does not overwrite a later owner's changed state", async () => {
    const f = await fixture({ scale: 0.5 });
    const p = request(f);
    (await f.called.promise).onStart();
    f.state.scale = 0.25;
    f.state.muted = false;
    f.pending.resolve({ success: true, rewarded: false });
    await p;
    assert.equal(f.state.scale, 0.25);
    assert.equal(f.state.muted, false);
});

test("missing, legacy, and invalid mode capability fail before init", async () => {
    for (const mode of [undefined, null, 1, "oops", NaN]) {
        let called = false;
        const sdk = { version: 1, mode, init() { called = true; }, commercialBreak() {}, rewardedBreak() {} };
        const b = new GameBridge(() => sdk, () => {});
        assert.equal((await b.initialize("live")).success, false);
        assert.equal(called, false);
        b.dispose();
    }
});

test("mode is explicit and cannot be changed after initialization", async () => {
    const f = await fixture();
    assert.equal((await Acts.Initialize.call(f.instance, 0)).error, "modeLocked");
    const sdk = core().sdk;
    sdk.init = async () => ({ environment: "local" });
    const b = new GameBridge(() => sdk, () => {});
    assert.equal((await b.initialize("live")).success, false);
    assert.equal((await b.initialize("implicit")).success, false);
});

test("visible ad outlives start deadline and stays paused until terminal result", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const f = await fixture();
    const p = request(f);
    (await f.called.promise).onStart();
    t.mock.timers.tick(999999);
    await Promise.resolve();
    assert.equal(f.instance.isBusy, true);
    assert.equal(f.state.scale, 0);
    assert.equal(f.instance.events.includes("OnAdFinished"), false);
    f.pending.resolve({ success: true, rewarded: false });
    await p;
    assert.equal(f.state.scale, 1);
});

test("ad that never starts times out without touching game state", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const f = await fixture();
    const p = request(f);
    const options = await f.called.promise;
    t.mock.timers.tick(190001);
    assert.equal((await p).success, false);
    options.onStart();
    assert.deepEqual(f.state.writes, []);
});

test("live initialization cannot accept simulation or missing mode confirmation", async () => {
    for (const info of [
        { mode: "live", environment: "local" },
        { mode: "live", environment: "ezoic", simulated: true },
        { mode: "live", environment: "ezoic" },
        { environment: "ezoic" },
        { mode: "test", environment: "local" }
    ]) {
        const sdk = core().sdk;
        sdk.init = async () => info;
        const b = new GameBridge(() => sdk, () => {});
        assert.equal((await b.initialize("live")).success, false);
        assert.equal(b.ready, false);
        b.dispose();
    }
});

test("pre-initialization requests fail without calling core", async () => {
    let calls = 0;
    const b = new GameBridge(() => { calls++; return core().sdk; }, () => {});
    assert.equal((await b.request("rewarded")).error, "notReady");
    assert.equal(calls, 0);
});

test("scene disposal before init settles cannot emit readiness", async () => {
    const wait = Promise.withResolvers();
    const started = Promise.withResolvers();
    const sdk = core().sdk;
    sdk.init = () => { started.resolve(); return wait.promise; };
    const events = [];
    const b = new GameBridge(() => sdk, name => events.push(name));
    const promise = b.initialize("live");
    await started.promise;
    b.dispose();
    wait.resolve({ mode: "live", environment: "ezoic" });
    assert.equal((await promise).success, false);
    assert.deepEqual(events, []);
});

test("generated plugin accepts host init after 15 seconds and before 20 seconds", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sdk = core().sdk;
    const started = Promise.withResolvers();
    sdk.init = () => {
        started.resolve();
        return new Promise(resolve => setTimeout(() => resolve({
            mode: "live", environment: "ezoic", simulated: false
        }), 19000));
    };
    globalThis.window = { EzGameSDK: sdk };
    currentRuntime = { layout: new EventTarget() };
    const instance = new Instance();
    t.after(() => instance._release());
    const pending = Acts.Initialize.call(instance, 0);
    await started.promise;
    t.mock.timers.tick(19000);
    assert.deepEqual(await pending, { success: true, mode: "live" });
    assert.equal(instance.isReady, true);
    assert.deepEqual(instance.events, ["OnReady"]);
});

test("resolved missing-host failure at 20 seconds blocks readiness and ad requests", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sdk = core().sdk;
    const started = Promise.withResolvers();
    sdk.init = () => {
        started.resolve();
        sdk.ready = false;
        return new Promise(resolve => setTimeout(() => resolve({
            environment: "unavailable", mode: "live", simulated: false,
            error: "noParent", message: "No game host responded"
        }), 20000));
    };
    const events = [];
    const bridge = new GameBridge(() => sdk, name => events.push(name));
    t.after(() => bridge.dispose());
    const pending = bridge.initialize("live");
    await started.promise;
    t.mock.timers.tick(20000);
    assert.deepEqual(await pending, {
        success: false, rewarded: false, error: "noParent", message: "No game host responded"
    });
    assert.equal(bridge.ready, false);
    assert.deepEqual(events, ["OnError"]);
    assert.equal((await bridge.request("rewarded")).error, "notReady");
});

for (const ready of [false, undefined]) test("init without core readiness fails; ready=" + ready, async () => {
    const sdk = core().sdk;
    sdk.ready = ready;
    const events = [];
    const bridge = new GameBridge(() => sdk, name => events.push(name));
    assert.equal((await bridge.initialize("live")).error, "initFailed");
    assert.equal(bridge.ready, false);
    assert.deepEqual(events, ["OnError"]);
    assert.equal((await bridge.request("rewarded")).error, "notReady");
    bridge.dispose();
});

test("init deadline rejects a stuck core and suppresses late readiness", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sdk = core().sdk;
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    sdk.init = () => { started.resolve(); return reply.promise; };
    const events = [];
    const bridge = new GameBridge(() => sdk, name => events.push(name));
    t.after(() => bridge.dispose());
    const pending = bridge.initialize("live");
    await started.promise;
    t.mock.timers.tick(25000);
    const result = await pending;
    assert.equal(result.error, "initFailed");
    assert.equal(result.message, "SDK operation timed out.");
    reply.resolve({ mode: "live", environment: "ezoic", simulated: false });
    await reply.promise;
    assert.equal(bridge.ready, false);
    assert.deepEqual(events, ["OnError"]);
});

test("explicit short init deadline still bounds a stuck core", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sdk = core().sdk;
    const started = Promise.withResolvers();
    sdk.init = () => { started.resolve(); return new Promise(() => {}); };
    const bridge = new GameBridge(() => sdk, () => {}, { initTimeout: 10 });
    t.after(() => bridge.dispose());
    const pending = bridge.initialize("live");
    await started.promise;
    t.mock.timers.tick(10);
    assert.equal((await pending).error, "initFailed");
    assert.equal(bridge.ready, false);
});

test("banner actions retain their 15 second deadline", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const f = await fixture();
    t.after(() => f.instance._release());
    const started = Promise.withResolvers();
    f.sdk.showBanner = () => { started.resolve(); return new Promise(() => {}); };
    const pending = f.instance.showBanner();
    await started.promise;
    t.mock.timers.tick(15000);
    const result = await pending;
    assert.equal(result.success, false);
    assert.equal(result.message, "SDK operation timed out.");
    assert.deepEqual(f.instance.events, ["OnReady", "OnError", "OnActionFinished"]);
});

test("scene cleanup drops hooks before a new scene binds", async () => {
    const f = await fixture();
    f.layout.dispatchEvent(new Event("beforelayoutend"));
    let started = 0, finished = 0;
    f.instance.setGameHooks({ start() { started++; }, finish() { finished++; } });
    const p = request(f);
    (await f.called.promise).onStart();
    f.pending.resolve({ success: true, rewarded: false });
    await p;
    assert.equal(started, 1);
    assert.equal(finished, 1);
    assert.deepEqual(f.state.writes, []);
});

test("dispose inside restore hook cannot publish a successful reward", async () => {
    const f = await fixture();
    f.instance.setGameHooks({ start() {}, finish() { f.instance._release(); } });
    const p = request(f);
    (await f.called.promise).onStart();
    f.pending.resolve({ success: true, rewarded: true });
    assert.equal((await p).success, false);
    assert.equal(f.instance.events.includes("OnRewardConfirmed"), false);
});

test("synchronous SDK throw finishes once and leaves no busy state", async () => {
    const f = await fixture();
    f.sdk.rewardedBreak = () => { throw new Error("sync failure"); };
    assert.equal((await request(f)).success, false);
    assert.equal(f.instance.isBusy, false);
    assert.equal(f.instance.events.filter(e => e === "OnAdFinished").length, 1);
    assert.match(f.instance.error, /sync failure/);
});

test("invalid state accessors are rejected before requesting ads", async () => {
    const f = await fixture();
    assert.throws(() => f.instance.bindGameState({ getScale() {} }), /Game state needs/);
});

test("scene finish trigger cannot start an overlapping request", async () => {
    const f = await fixture();
    const p = request(f);
    (await f.called.promise).onStart();
    let next;
    f.instance.handlers.OnAdFinished = () => { next = request(f); };
    f.layout.dispatchEvent(new Event("beforelayoutend"));
    assert.equal((await next).error, "busy");
    assert.equal((await p).success, false);
    assert.equal(f.instance.isBusy, false);
});

test("invalid game state never gets written or rewarded", async () => {
    const f = await fixture();
    let writes = 0;
    f.instance.bindGameState({
        getScale: () => undefined, setScale: () => { writes++; },
        getMuted: () => false, setMuted: () => { writes++; }
    });
    const p = request(f);
    (await f.called.promise).onStart();
    f.pending.resolve({ success: true, rewarded: true });
    assert.equal((await p).error, "gameHook");
    assert.equal(writes, 0);
});

for (const [name, args, expected] of [
    ["ShowBanner", [728, 90, 1], { width: 728, height: 90, anchor: "top" }],
    ["HideBanner", [], undefined],
    ["GameplayStart", [], undefined],
    ["GameplayStop", [], undefined]
]) test(name + " forwards to core without changing pause or mute", async () => {
    const f = await fixture({ scale: 0.25, muted: true });
    const method = name[0].toLowerCase() + name.slice(1);
    const calls = [];
    f.sdk[method] = async options => { calls.push(options); return { success: true }; };
    assert.equal((await Acts[name].call(f.instance, ...args)).success, true);
    assert.deepEqual(calls, [expected]);
    assert.deepEqual(f.state.writes, []);
    assert.equal(f.state.scale, 0.25);
    assert.equal(f.state.muted, true);
    assert.deepEqual(f.instance.events, ["OnReady", "OnActionFinished"]);
    assert.equal(Exps.Rewarded.call(f.instance), 0);
});

for (const outcome of ["no-fill", "throw", "malformed", "missing"]) {
    test("banner " + outcome + " surfaces error without reward or pause", async () => {
        const f = await fixture();
        if (outcome !== "missing") f.sdk.showBanner = async () => {
            if (outcome === "throw") throw new Error("banner failed");
            return outcome === "malformed" ? {} : { success: false, error: "unfilled" };
        };
        assert.equal((await Acts.ShowBanner.call(f.instance, 320, 50, 0)).success, false);
        assert.ok(f.instance.error);
        assert.deepEqual(f.state.writes, []);
        assert.deepEqual(f.instance.events, ["OnReady", "OnError", "OnActionFinished"]);
    });
}

test("banner during ad cannot overwrite pending ad result", async () => {
    const f = await fixture();
    let calls = 0;
    f.sdk.showBanner = async () => { calls++; return { success: true }; };
    const ad = request(f);
    const { onStart } = await f.called.promise;
    onStart();
    assert.equal((await f.instance.showBanner()).error, "busy");
    assert.equal(calls, 0);
    assert.equal(f.state.scale, 0);
    f.pending.resolve({ success: true, rewarded: true });
    await ad;
    assert.equal(f.instance.events.filter(e => e === "OnRewardConfirmed").length, 1);
});

test("released banner suppresses late action result", async () => {
    const f = await fixture();
    const reply = Promise.withResolvers();
    const started = Promise.withResolvers();
    f.sdk.showBanner = () => { started.resolve(); return reply.promise; };
    const banner = f.instance.showBanner();
    await started.promise;
    f.instance._release();
    reply.resolve({ success: true });
    assert.equal((await banner).success, false);
    assert.deepEqual(f.instance.events, ["OnReady"]);
});

test("invalid banner bounds fail before calling core", async () => {
    const f = await fixture();
    let calls = 0;
    f.sdk.showBanner = async () => { calls++; return { success: true }; };
    for (const args of [[0, 50, "bottom"], [320, NaN, "bottom"], [320, 50, "left"]]) {
        assert.equal((await f.instance.showBanner(...args)).error, "invalid");
    }
    assert.equal(calls, 0);
});

test("banner layout cleanup suppresses replies without bound game hooks", async () => {
    const f = await fixture();
    f.instance.cancelScene();
    const nextLayout = new EventTarget();
    f.instance.runtime.layout = nextLayout;
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    f.sdk.showBanner = () => { started.resolve(); return reply.promise; };
    const banner = f.instance.showBanner();
    await started.promise;
    nextLayout.dispatchEvent(new Event("beforelayoutend"));
    reply.resolve({ success: true });
    assert.equal((await banner).success, false);
    assert.equal(f.instance.events.includes("OnActionFinished"), false);
    assert.deepEqual(f.state.writes, []);
});
