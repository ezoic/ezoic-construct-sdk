const SDK = globalThis.SDK;
SDK.Plugins.Ezoic_GameSDK.Instance = class extends SDK.IInstanceBase {
    constructor(type, instance) { super(type, instance); }
    Release() {}
    OnCreate() {}
    OnPropertyChanged() {}
    LoadC2Property() { return false; }
};
