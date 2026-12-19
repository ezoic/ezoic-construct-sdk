import { mkdir, writeFile, readFile, copyFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const id = "Ezoic_GameSDK";
const base = "https://github.com/Ezoic/ezoic-construct-sdk";
const put = async (name, data) => { await mkdir(name.slice(0, name.lastIndexOf("/")), { recursive: true }); await writeFile(name, typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n"); };
const conditions = [
    ["on-ready", "OnReady", "On ready", true],
    ["on-ad-started", "OnAdStarted", "On ad started", true],
    ["on-ad-finished", "OnAdFinished", "On ad finished", true],
    ["on-reward-confirmed", "OnRewardConfirmed", "On reward confirmed", true],
    ["on-error", "OnError", "On error", true],
    ["on-action-finished", "OnActionFinished", "On banner or gameplay action finished", true],
    ["is-ready", "IsReady", "Is ready"],
    ["is-busy", "IsBusy", "Is busy"],
    ["is-ad-active", "IsAdActive", "Is ad active"],
    ["was-successful", "WasSuccessful", "Last ad succeeded"],
    ["was-rewarded", "WasRewarded", "Last reward confirmed"]
];
const actions = [
    ["initialize", "Initialize", "Initialize in {0} mode", [{ id: "mode", type: "combo", items: ["live", "test"], initialValue: "live" }], true],
    ["commercial-break", "CommercialBreak", "Request commercial break ({0}, {1})", [
        { id: "position", type: "combo", items: ["midgame", "preroll"], initialValue: "midgame" },
        { id: "format", type: "combo", items: ["auto", "display", "video"], initialValue: "auto" }
    ], true],
    ["rewarded-break", "RewardedBreak", "Request rewarded break {0}", [{ id: "reward-name", type: "string", initialValue: '"extra-life"' }], true],
    ["show-banner", "ShowBanner", "Show banner {0} × {1} at {2}", [
        { id: "width", type: "number", initialValue: "320" },
        { id: "height", type: "number", initialValue: "50" },
        { id: "anchor", type: "combo", items: ["bottom", "top"], initialValue: "bottom" }
    ], true],
    ["hide-banner", "HideBanner", "Hide banner", [], true],
    ["gameplay-start", "GameplayStart", "Signal gameplay start", [], true],
    ["gameplay-stop", "GameplayStop", "Signal gameplay stop", [], true],
    ["cancel-scene", "CancelScene", "End scene ad hooks", []]
];
const expressions = [
    ["result-json", "ResultJSON", "string", "JSON for the last completed ad."],
    ["error", "Error", "string", "The last error message."],
    ["mode", "Mode", "string", "The confirmed SDK mode."],
    ["request-id", "RequestID", "number", "The current or last ad request number."],
    ["success", "Success", "number", "1 only when the last ad returned success true."],
    ["rewarded", "Rewarded", "number", "1 only when success and rewarded were both true."]
];
await put("addon/aces.json", { game: {
    conditions: conditions.map(([id, scriptName, , trigger]) => ({ id, scriptName, ...(trigger ? { isTrigger: true } : {}) })),
    actions: actions.map(([id, scriptName, , params, async]) => ({ id, scriptName, params, ...(async ? { isAsync: true } : {}) })),
    expressions: expressions.map(([id, expressionName, returnType]) => ({ id, expressionName, returnType }))
}});
const strings = { name: "Ezoic Game SDK", description: "Thin game ad hooks for the shared Ezoic Game SDK.", "help-url": base, properties: {}, aceCategories: { game: "Game ads" }, conditions: {}, actions: {}, expressions: {} };
for (const [id, , title] of conditions) strings.conditions[id] = { "list-name": title, "display-text": title, description: title + "." };
for (const [id, name, title, params] of actions) strings.actions[id] = {
    "list-name": name.replace(/([a-z])([A-Z])/g, "$1 $2"), "display-text": title, description: title.replace(/\{\d+\}/g, "selected") + ".",
    params: Object.fromEntries(params.map(p => [p.id, { name: p.id, desc: "The " + p.id + " for this request.", ...(p.items ? { items: Object.fromEntries(p.items.map(i => [i, i])) } : {}) }]))
};
for (const [id, name, , description] of expressions) strings.expressions[id] = { "translated-name": name, description };
await put("addon/lang/en-US.json", { languageTag: "en-US", text: { plugins: { ezoic_gamesdk: strings } } });
await put("addon/plugin.js", `const SDK = globalThis.SDK;
const PLUGIN_ID = "Ezoic_GameSDK"; // Never change this ID.
const PLUGIN_CLASS = SDK.Plugins.Ezoic_GameSDK = class extends SDK.IPluginBase {
    constructor() {
        super(PLUGIN_ID);
        SDK.Lang.PushContext("plugins.ezoic_gamesdk");
        this._info.SetName(globalThis.lang(".name"));
        this._info.SetDescription(globalThis.lang(".description"));
        this._info.SetCategory("general");
        this._info.SetAuthor("Ezoic");
        this._info.SetHelpUrl(globalThis.lang(".help-url"));
        this._info.SetIsSingleGlobal(true);
        this._info.SetRuntimeModuleMainScript("c3runtime/main.js");
        this._info.SetProperties([]);
        SDK.Lang.PopContext();
    }
};
PLUGIN_CLASS.Register(PLUGIN_ID, PLUGIN_CLASS);
`);
await put("addon/type.js", `const SDK = globalThis.SDK;
SDK.Plugins.Ezoic_GameSDK.Type = class extends SDK.ITypeBase {
    constructor(plugin, objectType) { super(plugin, objectType); }
};
`);
await put("addon/instance.js", `const SDK = globalThis.SDK;
SDK.Plugins.Ezoic_GameSDK.Instance = class extends SDK.IInstanceBase {
    constructor(type, instance) { super(type, instance); }
    Release() {}
    OnCreate() {}
    OnPropertyChanged() {}
    LoadC2Property() { return false; }
};
`);
await put("addon/c3runtime/main.js", ["plugin", "type", "instance", "conditions", "actions", "expressions"].map(n => 'import "./' + n + '.js";').join("\n") + "\n");
await put("addon/c3runtime/plugin.js", "globalThis.C3.Plugins.Ezoic_GameSDK = class extends globalThis.ISDKPluginBase {};\n");
await put("addon/c3runtime/type.js", "globalThis.C3.Plugins.Ezoic_GameSDK.Type = class extends globalThis.ISDKObjectTypeBase {};\n");
// Construct serves its standard runtime modules; keep all helper code inside instance.js.
const sources = await Promise.all(["core-contract", "runtime", "state-lease", "instance"].map(name => readFile("src/" + name + ".js", "utf8")));
const bundled = sources.map(source => source.replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "")).join("\n");
await put("addon/c3runtime/instance.js", bundled);
for (const name of ["runtime", "core-contract", "state-lease"]) await rm("addon/c3runtime/" + name + ".js", { force: true });
await put("addon/c3runtime/conditions.js", `globalThis.C3.Plugins.Ezoic_GameSDK.Cnds = {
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
`);
await put("addon/c3runtime/actions.js", `globalThis.C3.Plugins.Ezoic_GameSDK.Acts = {
    async Initialize(mode) { return this.initialize(["live", "test"][mode]); },
    async CommercialBreak(position, format) { return this.commercialBreak(["midgame", "preroll"][position], ["auto", "display", "video"][format]); },
    async RewardedBreak(rewardName) { return this.rewardedBreak(rewardName); },
    async ShowBanner(width, height, anchor) { return this.showBanner(width, height, ["bottom", "top"][anchor]); },
    async HideBanner() { return this.hideBanner(); },
    async GameplayStart() { return this.gameplayStart(); },
    async GameplayStop() { return this.gameplayStop(); },
    CancelScene() { this.cancelScene(); }
};
`);
await put("addon/c3runtime/expressions.js", `globalThis.C3.Plugins.Ezoic_GameSDK.Exps = {
    ResultJSON() { return JSON.stringify(this._bridge.result); },
    Error() { return this._bridge.error; },
    Mode() { return this._bridge.mode; },
    RequestID() { return this._bridge.requestId; },
    Success() { return this._bridge.result.success === true ? 1 : 0; },
    Rewarded() { return this._bridge.result.success === true && this._bridge.result.rewarded === true ? 1 : 0; }
};
`);
await put("addon/icon.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#254d32"/><path d="M18 17h30v7H26v5h18v7H26v5h22v7H18z" fill="white"/></svg>\n');
await copyFile("LICENSE", "addon/LICENSE");
const files = ["LICENSE", "addon.json", "aces.json", "plugin.js", "type.js", "instance.js", "icon.svg", "lang/en-US.json", ...["main", "plugin", "type", "instance", "conditions", "actions", "expressions"].map(n => "c3runtime/" + n + ".js")];
await put("addon/addon.json", {
    "is-c3-addon": true, "sdk-version": 2, "min-construct-version": "r401",
    "supports-worker-mode": false, type: "plugin", name: "Ezoic Game SDK", id,
    version: "1.0.0.0", author: "Ezoic", website: base, documentation: base + "#readme",
    description: "Explicit live/test game ads using the shared Ezoic Game SDK.",
    "editor-scripts": ["plugin.js", "type.js", "instance.js"], "file-list": files
});
await mkdir("dist", { recursive: true });
execFileSync("python3", ["scripts/package.py"], { stdio: "inherit" });
console.log("Built dist/ezoic-gamesdk-1.0.0.0.c3addon and native sample.");
