// Native Construct script. The publisher supplies the shared SDK URL.
runOnStartup(runtime => {
    runtime.addEventListener("beforeprojectstart", () => setup(runtime));
});

function setup(runtime) {
    const ads = runtime.objects.EzoicGameSDK.getFirstInstance();
    const text = runtime.objects.Text.getFirstInstance();
    if (!ads || !text) throw new Error("Sample objects are missing.");
    const panel = document.createElement("section");
    panel.style.cssText = "position:fixed;bottom:12px;left:12px;right:12px;padding:12px;background:white;color:#123;z-index:10;font:16px sans-serif";
    const message = document.createElement("p");
    const sdkURL = document.createElement("input");
    sdkURL.placeholder = "HTTPS URL of the explicit-mode Game SDK build";
    sdkURL.setAttribute("aria-label", "Game SDK URL");
    sdkURL.style.width = "min(600px,90%)";
    const mode = document.createElement("select");
    for (const value of ["test", "live"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        mode.append(option);
    }
    mode.setAttribute("aria-label", "Explicit SDK mode");
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.loop = true;
    audio.setAttribute("aria-label", "Optional game audio");
    const audioFile = document.createElement("input");
    audioFile.type = "file";
    audioFile.accept = "audio/*";
    audioFile.setAttribute("aria-label", "Choose local game audio");
    let audioURL;
    let coins = 0;
    let lastReward = 0;
    let sceneEnded = false;
    const buttons = [];
    const show = value => { message.textContent = value; };
    const refresh = () => {
        text.text = "Coins: " + coins + "\nScale: " + runtime.timeScale + "; muted: " + audio.muted +
            "\nSDK: " + (ads.mode || "not initialized") + "; busy: " + ads.isBusy +
            "\nMove with arrow keys. Ads pause only when onStart fires.";
        for (const button of buttons) button.disabled = ads.isBusy || sceneEnded;
        audio.controls = !ads.isBusy && !sceneEnded;
        audioFile.disabled = ads.isBusy || sceneEnded;
    };
    const button = (label, action) => {
        const element = document.createElement("button");
        element.textContent = label;
        element.onclick = async () => {
            if (ads.isBusy || sceneEnded) return;
            try { await action(); }
            catch (error) { show(String(error.message || error)); }
            refresh();
        };
        panel.append(element);
        buttons.push(element);
    };
    ads.bindGameState({
        getScale: () => runtime.timeScale,
        setScale: value => { runtime.timeScale = value; },
        getMuted: () => audio.muted,
        setMuted: value => { audio.muted = value; }
    });
    panel.append(sdkURL, mode, message);
    button("Initialize", async () => {
        if (!window.EzGameSDK) {
            const url = new URL(sdkURL.value);
            if (url.protocol !== "https:") throw new Error("Use an HTTPS SDK URL.");
            await loadSDK(url.href);
        }
        show(JSON.stringify(await ads.initialize(mode.value)));
    });
    button("Commercial break", async () => show(JSON.stringify(await ads.commercialBreak())));
    button("Rewarded break", async () => {
        const result = await ads.rewardedBreak("coin");
        if (!sceneEnded && result.success === true && result.rewarded === true && ads.requestId !== lastReward) {
            lastReward = ads.requestId;
            coins++;
        }
        show(JSON.stringify(result));
    });
    button("Pause / resume", () => { runtime.timeScale = runtime.timeScale === 0 ? 1 : 0; });
    button("Half speed", () => { runtime.timeScale = 0.5; });
    button("Mute / unmute", () => { audio.muted = !audio.muted; });
    const end = document.createElement("button");
    end.textContent = "End scene (also during ad)";
    const cleanup = () => {
        if (sceneEnded) return;
        sceneEnded = true;
        ads.cancelScene();
        audio.pause();
        if (audioURL) URL.revokeObjectURL(audioURL);
        runtime.removeEventListener("keydown", move);
        runtime.removeEventListener("tick", refresh);
        show("Scene ended. Prior scale/mute restored; late rewards blocked.");
        refresh();
    };
    end.onclick = cleanup;
    panel.append(end, audioFile, audio);
    audioFile.onchange = () => {
        if (ads.isBusy || sceneEnded || !audioFile.files[0]) return;
        if (audioURL) URL.revokeObjectURL(audioURL);
        audioURL = URL.createObjectURL(audioFile.files[0]);
        audio.src = audioURL;
    };
    const move = event => {
        if (ads.isBusy || sceneEnded || runtime.timeScale === 0) return;
        if (event.key === "ArrowRight") text.x += 10;
        if (event.key === "ArrowLeft") text.x -= 10;
    };
    runtime.addEventListener("keydown", move);
    runtime.addEventListener("tick", refresh);
    runtime.layout.addEventListener("beforelayoutend", () => { cleanup(); panel.remove(); });
    document.body.append(panel);
    show("TEST mode is explicit. Load the shared SDK first. Optional local audio tests mute restoration.");
    refresh();
}

function loadSDK(url) {
    return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const timer = setTimeout(() => finish(new Error("SDK load timed out.")), 15000);
        function finish(error) {
            clearTimeout(timer);
            script.onload = script.onerror = null;
            if (error) { script.remove(); reject(error); }
            else resolve();
        }
        script.onload = () => finish();
        script.onerror = () => finish(new Error("SDK script failed to load."));
        script.src = url;
        document.head.append(script);
    });
}
