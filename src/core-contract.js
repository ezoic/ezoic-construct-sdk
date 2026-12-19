export function requireCore(sdk) {
    // Legacy v1 also has version=1, but lacks mode and silently simulates locally.
    if (!sdk || typeof sdk.destroy !== "function" || !["live", "test"].includes(sdk.mode) || typeof sdk.init !== "function" ||
        typeof sdk.commercialBreak !== "function" || typeof sdk.rewardedBreak !== "function") {
        throw new Error("Load the Game SDK with explicit live/test mode support.");
    }
    return sdk;
}

export function validateMode(mode) {
    if (mode !== "live" && mode !== "test") throw new Error("Mode must be live or test.");
    return mode;
}

export function verifyMode(sdk, info, mode) {
    if (info?.mode !== mode || sdk.mode !== mode || typeof info.simulated !== "boolean") {
        throw new Error("Game SDK did not confirm the requested mode.");
    }
    const allowed = mode === "test" ? ["local"] : ["ezoic", "unavailable"];
    if (!allowed.includes(info.environment) || info.simulated !== (mode === "test")) {
        throw new Error("Game SDK environment does not match the requested mode.");
    }
}
