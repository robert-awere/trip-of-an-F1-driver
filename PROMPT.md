# Original build brief

Create `trip-of-an-F1-driver`: a browser repository that generates a five-minute, high-speed POV drive in a modern Formula-style racing car.

Use Three.js on WebGPU. Make everything in code: car, cockpit, circuit, terrain, vegetation, structures, materials, effects, interface and sound. Do not use downloaded image files, 3D models or audio recordings in the runtime.

Take strong architectural inspiration from `StarKnightt/golden-line`, but make a separate experience rather than a fork. Replace the peaceful railway with the intensity of an onboard qualifying run. The driver-eye camera and sensation of speed are the priorities.

The ride must last exactly 300 seconds and remain deterministic under seeking. Derive speed from track curvature, then apply braking and acceleration constraints. Use a single timeline for car state, steering, gears, camera, HUD and audio. Start fast and finish at full speed.

Provide a polished loading and start experience, a minimal HUD, pause, restart, sound and HUD controls, drag-to-look, WebGPU compatibility messaging, deterministic capture hooks, production screenshot checks, documentation and static-hosting support.

Build by Claude Fable.
