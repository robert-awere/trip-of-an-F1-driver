import * as THREE from 'three/webgpu';
import { clamp, noise1 } from './core.js';
import { createRide, DURATION, TRACK_LENGTH } from './track.js';
import { createWorld } from './world.js';
import { createCar } from './car.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 417;
const captureMode = params.get('capture') === '1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const audio = createAudio();
let renderer, scene, camera, ride, world, car, sun, sky;
let simT = 0, playing = false, started = false, lastFrame = 0;
let lookYaw = 0, lookPitch = 0, dragging = false, dragX = 0, dragY = 0;
let currentState = null;
let readyResolve, readyReject;
const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
window.__SCENE_READY__ = false;
window.__ride = { ready };

const ui = createUI({
  start: () => startRide(),
  restart: () => restartRide(),
  pause: () => togglePause(),
  sound: () => toggleSound(),
  seed: () => seed,
});

function pixelRatio() {
  const wanted = Math.min(devicePixelRatio || 1, 1.6);
  const budget = Math.sqrt((2560 * 1440) / Math.max(1, innerWidth * innerHeight));
  return Math.max(1, Math.min(wanted, budget));
}

function createSky() {
  const geometry = new THREE.SphereGeometry(7200, 32, 18);
  const colors = [];
  const position = geometry.getAttribute('position');
  const horizon = new THREE.Color(0xc7d3cc);
  const zenith = new THREE.Color(0x4f88ae);
  const below = new THREE.Color(0x8b9a87);
  for (let i = 0; i < position.count; i++) {
    const h = position.getY(i) / 7200;
    const color = h >= 0 ? horizon.clone().lerp(zenith, Math.pow(h, 0.55)) : horizon.clone().lerp(below, -h);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  dome.frustumCulled = false;
  return dome;
}

function positionRide(state) {
  const { track } = state;
  car.group.position.set(
    track.position.x + track.right.x * state.line,
    track.position.y + 0.06,
    track.position.z + track.right.z * state.line,
  );
  const forward = new THREE.Vector3(track.tangent.x, track.tangent.y, track.tangent.z).normalize();
  const back = forward.clone().negate();
  let right = new THREE.Vector3(track.right.x, 0, track.right.z).normalize();
  const up = new THREE.Vector3().crossVectors(back, right).normalize();
  right = new THREE.Vector3().crossVectors(up, back).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, back);
  car.group.quaternion.setFromRotationMatrix(basis);

  const vibration = reducedMotion ? 0 : noise1(state.s * 0.41) * 0.0015 * clamp(state.speed / 70, 0, 1.3);
  camera.rotation.set(
    lookPitch + vibration - state.brake * 0.004,
    lookYaw - state.steering * 0.042 + (reducedMotion ? 0 : noise1(state.t * 3.7) * 0.0015),
    -state.lateralG * 0.0012,
  );
  const targetFov = reducedMotion ? 72 : 68 + clamp(state.speed / 92, 0, 1) * 8;
  if (Math.abs(camera.fov - targetFov) > 0.02) { camera.fov = targetFov; camera.updateProjectionMatrix(); }
  car.update(state, reducedMotion);
  world.update(state);

  sky.position.copy(car.group.position);
  sun.position.copy(car.group.position).add(new THREE.Vector3(-95, 155, 70));
  sun.target.position.copy(car.group.position);
  sun.target.updateMatrixWorld();
}

function sample(time) {
  simT = clamp(Number(time) || 0, 0, DURATION);
  currentState = ride.sampleTime(simT);
  positionRide(currentState);
  ui.update(currentState, playing);
  audio.update(currentState, playing);
  return currentState;
}

function render() {
  if (renderer && scene && camera) renderer.render(scene, camera);
}

async function renderCapture() {
  if (!renderer || !scene || !camera) return;
  await renderer.renderAsync(scene, camera);
  if (renderer.backend.device?.queue?.onSubmittedWorkDone) await renderer.backend.device.queue.onSubmittedWorkDone();
}

async function startRide() {
  if (!ride) return;
  if (simT >= DURATION) simT = 0;
  started = true; playing = true;
  ui.start(); ui.hideEnd();
  await audio.start();
  lastFrame = performance.now();
  sample(simT);
}

async function restartRide() {
  simT = 0; started = true; playing = true;
  lookYaw = lookPitch = 0;
  ui.start(); ui.hideEnd();
  await audio.start();
  sample(0); lastFrame = performance.now();
}

function togglePause() {
  if (!started) return;
  playing = !playing;
  lastFrame = performance.now();
  ui.update(currentState, playing);
  audio.update(currentState, playing);
}

async function toggleSound() {
  await audio.start();
  ui.sound(audio.toggle());
}

function finishRide() {
  playing = false;
  sample(DURATION);
  ui.finish(currentState);
}

function animate(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (playing) {
    simT += dt;
    if (simT >= DURATION) finishRide();
    else sample(simT);
  }
  render();
}

async function seek(time) {
  playing = false; started = true;
  ui.start(); ui.hideEnd();
  const state = sample(time);
  await renderCapture();
  return state;
}

async function boot() {
  try {
    ui.loading('Initializing WebGPU renderer');
    renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
    await renderer.init();
    if (renderer.backend.isWebGPUBackend !== true) {
      renderer.dispose();
      throw new Error('Three.js could not initialize a WebGPU backend. Use a current Chrome or Edge browser with hardware acceleration enabled.');
    }
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(innerWidth, innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.id = 'ride-canvas';
    renderer.domElement.setAttribute('aria-label', 'Driver-eye view from a generative Formula racing car');
    document.body.prepend(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xa8bbc0);
    scene.fog = new THREE.Fog(0xa8bbb3, 700, 5800);
    camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.055, 9000);
    sky = createSky(); scene.add(sky);
    const hemisphere = new THREE.HemisphereLight(0xd5edff, 0x596046, 1.45);
    scene.add(hemisphere);
    sun = new THREE.DirectionalLight(0xffebc7, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -145, right: 145, top: 145, bottom: -145, near: 10, far: 430 });
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.035;
    scene.add(sun, sun.target);
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(85, 16, 8), new THREE.MeshBasicMaterial({ color: 0xfff1c4, fog: false }));
    sunDisc.position.set(-2500, 3100, -4600); sky.add(sunDisc);

    ui.loading('Surveying 21 kilometres of circuit');
    ride = createRide(seed);
    ui.loading('Generating asphalt, forest and grandstands');
    world = createWorld(scene, ride);
    ui.loading('Assembling the car and cockpit');
    car = createCar(scene);
    car.cameraAnchor.add(camera);
    sample(0);
    ui.loading('Compiling shaders and warming the first frame');
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    render();
    if (renderer.backend.device?.queue?.onSubmittedWorkDone) await renderer.backend.device.queue.onSubmittedWorkDone();

    window.__ride = {
      ready,
      seek, play: () => { playing = true; started = true; lastFrame = performance.now(); },
      pause: () => { playing = false; },
      restart: restartRide,
      async renderFrame() { await renderCapture(); },
      info: () => ({ ...currentState, track: undefined, playing, seed, duration: DURATION }),
      stats: () => ({
        drawCalls: renderer.info.render.calls ?? renderer.info.render.drawCalls ?? 0,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        trackLength: TRACK_LENGTH,
        ...ride.stats,
      }),
      renderer, scene, camera, ride, world, car,
    };
    Object.defineProperty(window.__ride, 'time', { get: () => simT });

    renderer.domElement.addEventListener('pointerdown', (event) => {
      dragging = true; dragX = event.clientX; dragY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    });
    renderer.domElement.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      lookYaw = clamp(lookYaw - (event.clientX - dragX) * 0.0022, -0.7, 0.7);
      lookPitch = clamp(lookPitch - (event.clientY - dragY) * 0.0022, -0.32, 0.32);
      dragX = event.clientX; dragY = event.clientY;
      if (!playing) { sample(simT); render(); }
    });
    renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
    renderer.domElement.addEventListener('dblclick', () => { lookYaw = lookPitch = 0; });

    addEventListener('resize', () => {
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      renderer.setPixelRatio(pixelRatio()); renderer.setSize(innerWidth, innerHeight);
      if (!playing) { sample(simT); render(); }
    });
    addEventListener('keydown', (event) => {
      if (event.code === 'Space') { event.preventDefault(); if (!started) startRide(); else togglePause(); }
      if (event.code === 'KeyR') restartRide();
      if (event.code === 'KeyM') toggleSound();
      if (event.code === 'KeyH') ui.toggleHud();
    });

    const timeParam = params.get('t');
    const staticCapture = captureMode || timeParam !== null;
    ui.ready(captureMode);
    if (params.get('hud') === '0') document.body.classList.add('capture-mode');
    if (timeParam !== null) await seek(Number(timeParam));
    else sample(0);
    if (!staticCapture) {
      lastFrame = performance.now();
      renderer.setAnimationLoop(animate);
    } else {
      renderer.setAnimationLoop(null);
      render();
    }
    window.__SCENE_READY__ = true;
    readyResolve({ seed, duration: DURATION });
  } catch (error) {
    console.error(error);
    window.__APP_ERROR__ = String(error?.stack || error);
    ui.failure(error?.message || String(error));
    readyReject(error);
  }
}

window.__seek = (time) => seek(time);
window.__play = () => { if (ride) { playing = true; started = true; lastFrame = performance.now(); } };
boot();
