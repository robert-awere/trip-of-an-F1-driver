# Trip of an F1 Driver

A continuous, five-minute driver-eye run through a fictional Grand Prix circuit, built with Three.js on WebGPU. The car, track, landscape, materials, interface and soundtrack are generated in code. There are no downloaded images, models or audio recordings in the runtime.

**Built by Claude Fable.**

![Generated driver-eye view from the opening straight](media/onboard.svg)

## Run it

```bash
npm install
npm run dev
```

Open the local URL in a current Chrome or Edge browser with hardware acceleration enabled. Click **Start engine** to enable sound and begin the ride.

For a production build:

```bash
npm run build
npm run preview
```

`dist/index.html` is a self-contained file of roughly 720 KB, including Three.js. It can be hosted as a static page or opened directly from disk. WebGPU is required; the application displays an explicit compatibility error rather than silently falling back to WebGL.

## The ride

- Exactly **300 seconds**, from an already-fast opening straight to a flying finish.
- A seeded **21 km point-to-point circuit** with parkland, forest, lakeside, tunnel, ridge and stadium sectors.
- Curvature-based speed limits with backward braking and forward acceleration passes.
- Eight gears, RPM lighting, DRS zones, steering, visible wheels and cockpit response.
- Procedural asphalt, kerbs, runoff, barriers, fencing, distance boards, grandstands, trees, water and gantries.
- Synthesized combustion, turbo, wind, tire and drivetrain audio.
- Deterministic seeking: the same seed and timestamp produce the same ride state.

This is a cinematic autopilot experience, not a racing simulator. It has no opponents, manual steering, tire model or collision system.

## Controls

| Input | Action |
|---|---|
| Click **Start engine** / Space | Start |
| Space | Pause / resume |
| R | Restart |
| H | Show / hide HUD |
| M | Mute / unmute |
| Drag | Look around |
| Double-click | Recenter view |

## URL options

| Parameter | Effect |
|---|---|
| `?seed=417` | Select the deterministic world seed |
| `?t=165` | Render and hold a specific timestamp |
| `?hud=0` | Hide all interface elements |
| `?capture=1` | Start in static capture mode |

## Verification

Install the test browser once:

```bash
npx playwright install chromium
npm run check
npm run test:interaction
```

The check loads the real production build with WebGPU, captures six timestamps, and reports console errors, WebGPU warnings, missing requests and renderer statistics. On a headless Linux host with a virtual display:

```bash
xvfb-run -a npm run check
```

Capture one 1920×1080 frame:

```bash
npm run shot -- 165
```

Screenshots are written to `.world-check/`, which is ignored by Git.

### Capture API

```js
await window.__ride.ready;
await window.__seek(165);       // sample and present an exact frame
await window.__ride.renderFrame();
window.__ride.play();
window.__ride.pause();
window.__ride.restart();
window.__ride.info();
window.__ride.stats();
```

`window.__SCENE_READY__` becomes `true` only after initialization, shader warm-up and the first rendered frame. Initialization failures are exposed as `window.__APP_ERROR__`.

## Source layout

```text
src/
  scene.js       renderer, lighting, lifecycle and capture API
  track.js       circuit geometry, speed profile and 300-second timeline
  world.js       track ribbons, structures, terrain and instanced scenery
  car.js         procedural car, cockpit, steering display and animation
  audio.js       synthesized Web Audio engine
  ui.js          HUD and playback interface
  core.js        seeded random, noise and geometry helpers
tools/
  browser.mjs    static server and WebGPU browser launcher
  check.mjs      multi-timestamp production verification
  shot.mjs       single-frame capture
```

## Zero runtime assets

The runtime contains no `TextureLoader`, `GLTFLoader`, `RGBELoader`, `AudioLoader`, network fetch or external asset URL. Canvas textures and audio buffers are generated locally from seeded functions.

## Credits

Architecturally inspired by [Golden Line](https://github.com/StarKnightt/golden-line), especially its deterministic world, zero-asset rule and capture discipline. This is a separate implementation, not a fork.

Built with Three.js (MIT), Vite and Playwright. See `CREDITS.md` and `PROMPT.md`.

## License

MIT.
