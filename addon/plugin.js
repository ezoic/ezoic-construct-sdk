const SDK = globalThis.SDK;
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
