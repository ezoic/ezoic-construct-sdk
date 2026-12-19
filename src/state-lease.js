// The game supplies public APIs; the plugin never reaches into audio internals.
export function createStateLease({ getScale, setScale, getMuted, setMuted }) {
    if (![getScale, setScale, getMuted, setMuted].every(fn => typeof fn === "function")) {
        throw new TypeError("Game state needs getScale, setScale, getMuted, and setMuted functions.");
    }
    let snapshot = null;
    return {
        start() {
            if (snapshot) return;
            const scale = getScale();
            const muted = getMuted();
            if (!Number.isFinite(scale) || scale < 0 || typeof muted !== "boolean") {
                throw new TypeError("Game state must provide a finite nonnegative scale and a boolean mute.");
            }
            snapshot = { scale, muted, changedScale: scale !== 0, changedMute: muted !== true };
            if (snapshot.changedScale) setScale(0);
            if (snapshot.changedMute) setMuted(true);
        },
        finish() {
            if (!snapshot) return;
            const previous = snapshot;
            snapshot = null;
            // Another owner may have changed state while the ad was open.
            try {
                if (previous.changedScale && getScale() === 0) setScale(previous.scale);
            } finally {
                if (previous.changedMute && getMuted() === true) setMuted(previous.muted);
            }
        }
    };
}
