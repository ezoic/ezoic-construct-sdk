import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, copyFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("standard preview module set runs without separate helper resources", async () => {
    const folder = await mkdtemp(join(tmpdir(), "ezoic-construct-preview-"));
    try {
        await writeFile(join(folder, "package.json"), '{"type":"module"}');
        for (const name of ["main", "plugin", "type", "instance", "conditions", "actions", "expressions"]) {
            await copyFile(new URL("../addon/c3runtime/" + name + ".js", import.meta.url), join(folder, name + ".js"));
        }
        globalThis.C3 = { Plugins: {} };
        globalThis.ISDKPluginBase = class {};
        globalThis.ISDKObjectTypeBase = class {};
        globalThis.ISDKInstanceBase = class {
            constructor() { this.runtime = { layout: new EventTarget() }; this.events = []; }
            _trigger(condition) { this.events.push(condition); }
            _release() {}
        };
        globalThis.window = { EzGameSDK: {
            mode: "live", ready: true, destroy() {},
            async init({ mode }) { this.mode = mode; return { mode, environment: "local", simulated: true }; },
            async commercialBreak({ onStart }) { onStart(); return { success: true }; },
            async rewardedBreak({ onStart }) { onStart(); return { success: true, rewarded: true }; }
        } };
        await import(pathToFileURL(join(folder, "main.js")));
        const { Instance, Acts, Cnds } = C3.Plugins.Ezoic_GameSDK;
        const plugin = new Instance();
        assert.equal((await Acts.Initialize.call(plugin, 1)).success, true);
        assert.equal((await Acts.RewardedBreak.call(plugin, "coin")).rewarded, true);
        assert.equal(plugin.events.filter(event => event === Cnds.OnRewardConfirmed).length, 1);
        plugin._release();
    } finally {
        await rm(folder, { recursive: true, force: true });
    }
});
