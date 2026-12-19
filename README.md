# Ezoic Game SDK for Construct 3

SDK v2 single-global plugin **Ezoic_GameSDK**. This ID is permanent.
Main-thread HTML5 games only: addon metadata sets `supports-worker-mode: false`.
The plugin delegates to `window.EzGameSDK`; it implements no ad transport,
auction, consent flow, or simulated overlay.

## Build and install

Requires Node 22+ and Python 3. Schema checks also require Python
`jsonschema>=4.17` (for example, install into your development virtualenv).

```sh
npm run build
npm test
npm run validate
```

No npm packages are needed. Install `dist/ezoic-gamesdk-1.0.0.0.c3addon`
through Construct's Addon Manager, then restart the editor as prompted.
Open `dist/ezoic-gamesdk-sample.c3p`, or the folder project at
`examples/project/project.c3proj`. Keep **Use worker = No**.
Generated `addon/` files are checked in for inspection. Edit `src/` and
`scripts/build.mjs`, then rebuild; do not patch generated copies.

The shared SDK must load before Initialize. The documented CDN URL is
`https://www.ezojs.com/ezoic/gamesdk.js`. Use a verified release with
explicit mode support; this repository does not assert the CDN already serves
the required bytes. The sample accepts an HTTPS SDK URL so a staged build can
be tested. An older build fails closed before init.

## Modes and SDK compatibility

Initialize requires **live** or **test** explicitly. Test mode runs only the
shared SDK's test implementation; test results are not live ad delivery.
Live mode never falls back to simulation. A live SDK without a host may report
`environment: "unavailable"` and return no-ad failures.

The shared core retains `version: 1`; this is not an API capability check.
The adapter requires the public `sdk.mode` field and `destroy()` capability before init
(absent in the legacy build), then checks the exact returned mode, environment and
boolean `simulated`. Test must report `local` and `simulated: true`; live accepts
`ezoic` or `unavailable` with `simulated: false`. It never destroys the shared singleton.
First initialization wins. Reload the game to switch modes.
The isolated compatibility gate is `src/core-contract.js`.

## Event sheets

- **Initialize:** explicit live/test choice. Use **On ready** to enable ad controls.
- **Commercial break:** midgame/preroll position, auto/display/video format.
- **Rewarded break:** reward name for the shared SDK.
- **Show banner / Hide banner:** forward dimensions and top/bottom anchor to the core.
- **Gameplay start / Gameplay stop:** forward gameplay signals to the core.
- **On banner or gameplay action finished:** inspect ResultJSON and Error. These
  actions never pause/mute gameplay or fire ad-break/reward triggers.
- **On ad started:** runs once on the core's actual start callback.
- **On ad finished:** terminal completion, including no-fill, close, or error.
- **On reward confirmed:** the only reward trigger. Fires only for a rewarded
  request returning strict `success === true && rewarded === true`.
- **On error:** inspect Error. An overlap produces an error without finishing
  or restoring the active ad.
- **Is busy:** gate all gameplay input throughout the request, including auction wait.
- **Is ad active:** true only after start and before terminal completion.
- **Was successful / Was rewarded:** inspect the last ad result.
- **ResultJSON / Error / Mode / RequestID / Success / Rewarded:** cached expressions.
- **End scene ad hooks:** explicit scene cancellation; automatically called on
  the layout's public `beforelayoutend` event as well.

Async actions work with Construct's **Wait for previous actions to complete**.
Triggers run while the completion is being processed; busy remains true until
all completion triggers return. Do not request another ad inside a finish trigger.

## Own game state through hooks

The plugin does not reach into Construct Audio internals. The game owns its
pause and sound state. Bind the public game APIs before making ad calls:

```js
const ads = runtime.objects.EzoicGameSDK.getFirstInstance();
ads.bindGameState({
  getScale: () => runtime.timeScale,
  setScale: value => { runtime.timeScale = value; },
  getMuted: () => gameAudio.muted,
  setMuted: value => { gameAudio.muted = value; }
});
await ads.initialize("live");
const result = await ads.rewardedBreak("extra-life");
if (result.success === true && result.rewarded === true) {
  // Grant once here OR in On reward confirmed, never both.
}
```

`gameAudio` above is the game's own public audio controller. In the native
sample it is an HTMLAudioElement, with an optional local audio file picked by
the player. This is real game audio, not a synthetic ad.

The lease snapshots time scale and mute at actual ad start. It restores only
fields it changed, and only if those fields still have the value the lease set.
A pre-paused game stays paused; a pre-muted game stays muted; fractional scale
is restored exactly. Gate gameplay inputs separately, since events and
instance-specific time scales can keep running at global scale zero.
Other systems must not write the same pause/mute values while the lease owns
them; use one game state owner when several pause reasons exist.

Alternatively, `setGameHooks({ start, finish })` accepts your own snapshot/
restore controller. Do not also restore through event-sheet triggers.
Restore hooks run on scene cancellation and plugin release, even when runtime
triggers can no longer safely fire. Bind fresh hooks on each new scene;
cancellation discards the old scene's hooks.

Scripts can call `initialize(mode)`, `commercialBreak(position, format)`,
`rewardedBreak(rewardName)`, `showBanner(width, height, anchor)`, `hideBanner()`,
`gameplayStart()`, `gameplayStop()`, and `cancelScene()`. Read `isReady`, `isBusy`,
`isAdActive`, `result`, `error`, `mode`, and `requestId`.
No call destroys the shared global SDK. Scene cancellation detaches callbacks
and restores owned game state; it does not claim to close an ad owned by the host.

Init is bounded to 25 seconds, allowing the core's 20-second host handshake
to finish. Banner and gameplay actions remain bounded to 15 seconds.
Requests that never start are bounded to 190 seconds. Once an ad starts, the
wrapper clears its start deadline and waits for the core's terminal result. No wrapper timer resumes a visible ad.
A release/scene change invalidates late starts and rewards.

## Native sample

The native Construct project contains a Text object, EzoicGameSDK single-global
object, and a registered main script. Its controls select explicit test/live
mode, initialize the SDK, request both breaks, toggle pause/mute, set half
speed, and end the scene while an ad is active. Arrow keys move the text only
when gameplay input is allowed. The coin counter grants once per confirmed
request. Optional audio controls are disabled during requests.

Try prior pause, prior mute, half speed, no-fill, early close, a completed
reward, and End scene during an ad. Observe exact restoration and no late coins.
Only the shared SDK supplies test ads. Use the engine's event sheets or your
own asset pipeline for production UI/audio.

## Verification and provenance

The build bundles helpers into the standard `c3runtime/instance.js` module.
Construct preview does not serve arbitrary helper files just because they appear
in the package file list. A regression test loads only the seven standard
runtime modules from an isolated folder and exercises initialization and rewards.

Node tests load the actual generated SDK v2 runtime, action, condition, and
expression modules with a small SDK base fixture. They cover successful fill,
no-fill, early close, thrown SDK errors, malformed replies, duplicate/late
start, overlap, release/layout disposal, pre-paused/pre-muted state, and
visible ads exceeding the start deadline. These are plugin behavioral tests,
not proof of live ad inventory.

The build checks ZIP integrity; validation checks all three JSON files against
official Scirra schemas (trailing whitespace normalized) and compares archive contents with source.
Real editor import and preview must be reported separately from those checks.
Publication, Construct exchange acceptance, and live ads are separate steps.

Official references:
- [Construct Addon SDK](https://github.com/Scirra/Construct-Addon-SDK), commit
  `a34e41a246fdbb03ac719597d528d7a5e5de0b02`: singleGlobalPlugin,
  wrapperExtensionPlugin native project format, and schemas in `test/schemas/`.
- [Scirra's native scripting sample](https://github.com/Scirra/Spell-Caster-TypeScript):
  main script metadata and startup/event registration.
- [Public layout lifecycle](https://www.construct.net/en/make-games/manuals/construct-3/scripting/scripting-reference/layout-interfaces/ilayout).

`scripts/create-sample.py /path/to/Construct-Addon-SDK` recreates the native
JSON scaffold from the official sample; it is not needed for normal builds
and intentionally preserves the authored main script.
