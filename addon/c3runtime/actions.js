globalThis.C3.Plugins.Ezoic_GameSDK.Acts = {
    async Initialize(mode) { return this.initialize(["live", "test"][mode]); },
    async CommercialBreak(position, format) { return this.commercialBreak(["midgame", "preroll"][position], ["auto", "display", "video"][format]); },
    async RewardedBreak(rewardName) { return this.rewardedBreak(rewardName); },
    async ShowBanner(width, height, anchor) { return this.showBanner(width, height, ["bottom", "top"][anchor]); },
    async HideBanner() { return this.hideBanner(); },
    async GameplayStart() { return this.gameplayStart(); },
    async GameplayStop() { return this.gameplayStop(); },
    CancelScene() { this.cancelScene(); }
};
