import * as THREE from 'three/webgpu';
import { clamp, cylinderBetween, noise1 } from './core.js';

function loftGeometry(sections) {
  const positions = [], indices = [];
  for (const section of sections) {
    const { z, width, bottom, top } = section;
    positions.push(-width, bottom, z, width, bottom, z, width, top, z, -width, top, z);
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const a = i * 4 + j, b = i * 4 + (j + 1) % 4, c = a + 4, d = b + 4;
      indices.push(a, c, b, b, c, d);
    }
  }
  indices.push(0, 1, 2, 0, 2, 3);
  const end = (sections.length - 1) * 4;
  indices.push(end, end + 2, end + 1, end, end + 3, end + 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function box(parent, size, position, material, rotation = null) {
  const object = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  object.position.set(...position);
  if (rotation) object.rotation.set(...rotation);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function createDisplay() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = '';
  function update(state) {
    const key = `${state.gear}/${Math.round(state.kmh)}/${state.drs}`;
    if (key === lastKey) return;
    lastKey = key;
    ctx.fillStyle = '#07110e'; ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#26352e'; ctx.lineWidth = 5; ctx.strokeRect(6, 6, 500, 244);
    ctx.fillStyle = '#dfff39'; ctx.font = '700 142px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(state.gear), 178, 132);
    ctx.fillStyle = '#ecf2e9'; ctx.font = '700 54px monospace'; ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(state.kmh)), 458, 105);
    ctx.fillStyle = '#8b9a90'; ctx.font = '24px monospace'; ctx.fillText('KM/H', 458, 151);
    ctx.fillStyle = state.drs ? '#dfff39' : '#33433b'; ctx.font = '700 28px monospace'; ctx.fillText(state.drs ? 'DRS OPEN' : 'DRS —', 458, 205);
    texture.needsUpdate = true;
  }
  update({ gear: 8, kmh: 284, drs: true });
  return { texture, update };
}

export function createCar(scene) {
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xc7e632, roughness: 0.28, metalness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.22 });
  const paintDark = new THREE.MeshStandardMaterial({ color: 0x252d27, roughness: 0.42, metalness: 0.5 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x111615, roughness: 0.38, metalness: 0.65 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111312, roughness: 0.93 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x4d5451, roughness: 0.34, metalness: 0.9 });
  const glove = new THREE.MeshStandardMaterial({ color: 0xe4e9dc, roughness: 0.82 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x313a33, roughness: 0.88 });
  const mirror = new THREE.MeshBasicMaterial({ color: 0x718a8c });
  const red = new THREE.MeshStandardMaterial({ color: 0xff372d, emissive: 0xff160c, emissiveIntensity: 2 });

  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  scene.add(group);

  const nose = new THREE.Mesh(loftGeometry([
    { z: -0.65, width: 0.29, bottom: 0.2, top: 0.53 },
    { z: -1.25, width: 0.22, bottom: 0.18, top: 0.43 },
    { z: -2.35, width: 0.105, bottom: 0.13, top: 0.28 },
    { z: -2.85, width: 0.07, bottom: 0.12, top: 0.2 },
  ]), paint);
  nose.castShadow = true; rig.add(nose);
  box(rig, [2.05, 0.055, 0.37], [0, 0.14, -2.76], carbon);
  box(rig, [2.15, 0.045, 0.12], [0, 0.21, -2.9], paint);
  for (const side of [-1, 1]) {
    box(rig, [0.055, 0.28, 0.48], [side * 1.04, 0.25, -2.72], paintDark);
    box(rig, [0.36, 0.35, 1.35], [side * 0.5, 0.38, -0.22], paint, [0, 0, side * 0.08]);
    box(rig, [0.08, 0.37, 1.6], [side * 0.33, 0.38, 0.0], carbon);
  }
  box(rig, [1.65, 0.08, 2.4], [0, 0.11, -0.05], carbon);

  const wheels = [];
  for (const side of [-1, 1]) {
    const wheel = new THREE.Group();
    wheel.position.set(side * 0.91, 0.36, -1.72);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.43, 28), rubber);
    tire.geometry.rotateZ(Math.PI / 2);
    tire.castShadow = true; wheel.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.445, 20), rim);
    hub.geometry.rotateZ(Math.PI / 2); wheel.add(hub);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.012, 5, 32), paint);
    stripe.rotation.y = Math.PI / 2; stripe.position.x = side * 0.222; wheel.add(stripe);
    rig.add(wheel); wheels.push(wheel);
    const a = new THREE.Vector3(side * 0.22, 0.35, -1.15);
    const b = new THREE.Vector3(side * 0.82, 0.36, -1.72);
    rig.add(cylinderBetween(THREE, a, b, 0.025, carbon, 8));
    rig.add(cylinderBetween(THREE, new THREE.Vector3(side * 0.24, 0.18, -2.08), b, 0.022, carbon, 8));
  }

  const cockpit = new THREE.Group();
  rig.add(cockpit);
  box(cockpit, [0.82, 0.24, 0.8], [0, 0.49, 0.12], carbon);
  for (const side of [-1, 1]) {
    box(cockpit, [0.13, 0.48, 1.12], [side * 0.43, 0.69, 0.05], paintDark, [0, 0, side * -0.12]);
    const arm = cylinderBetween(THREE, new THREE.Vector3(side * 0.34, 0.49, -0.04), new THREE.Vector3(side * 0.18, 0.82, -0.54), 0.055, suit, 10);
    cockpit.add(arm);
  }

  const steering = new THREE.Group();
  steering.position.set(0, 0.82, -0.56);
  cockpit.add(steering);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.025, 8, 36), carbon);
  wheelRim.scale.y = 0.78; steering.add(wheelRim);
  box(steering, [0.25, 0.15, 0.045], [0, -0.005, 0.006], carbon);
  const display = createDisplay();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.105), new THREE.MeshBasicMaterial({ map: display.texture }));
  screen.position.set(0, 0, 0.032); steering.add(screen);
  for (const side of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), glove);
    hand.scale.set(1.2, 0.85, 0.8); hand.position.set(side * 0.18, -0.005, 0.02); steering.add(hand);
    box(steering, [0.045, 0.11, 0.035], [side * 0.15, 0.115, 0], paintDark);
  }

  const leds = [];
  const ledOff = new THREE.MeshStandardMaterial({ color: 0x27302b, emissive: 0x000000 });
  const ledGreen = new THREE.MeshStandardMaterial({ color: 0x72ff4d, emissive: 0x42ff23, emissiveIntensity: 3 });
  const ledRed = new THREE.MeshStandardMaterial({ color: 0xff4438, emissive: 0xff2418, emissiveIntensity: 3 });
  const ledBlue = new THREE.MeshStandardMaterial({ color: 0x54b9ff, emissive: 0x268dff, emissiveIntensity: 3 });
  for (let i = 0; i < 13; i++) {
    const led = box(steering, [0.018, 0.012, 0.012], [(i - 6) * 0.025, 0.155, 0.015], ledOff);
    leds.push(led);
  }

  const haloPoints = [
    new THREE.Vector3(-0.58, 0.96, -0.05), new THREE.Vector3(-0.67, 1.29, -0.55),
    new THREE.Vector3(0, 1.39, -0.91), new THREE.Vector3(0.67, 1.29, -0.55), new THREE.Vector3(0.58, 0.96, -0.05),
  ];
  const haloCurve = new THREE.CatmullRomCurve3(haloPoints);
  const halo = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 48, 0.027, 10, false), carbon);
  halo.castShadow = true; cockpit.add(halo);
  cockpit.add(cylinderBetween(THREE, new THREE.Vector3(0, 0.76, -0.96), new THREE.Vector3(0, 1.39, -0.91), 0.029, carbon, 10));

  for (const side of [-1, 1]) {
    cockpit.add(cylinderBetween(THREE, new THREE.Vector3(side * 0.43, 0.82, -0.36), new THREE.Vector3(side * 0.66, 1.02, -0.62), 0.018, carbon, 8));
    box(cockpit, [0.24, 0.12, 0.09], [side * 0.68, 1.03, -0.64], paintDark);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.075), mirror);
    glass.position.set(side * 0.68, 1.03, -0.59); cockpit.add(glass);
  }
  box(cockpit, [0.032, 0.04, 0.025], [0, 1.35, -0.89], red);

  const cameraAnchor = new THREE.Group();
  cameraAnchor.position.set(0, 1.16, 0.05);
  rig.add(cameraAnchor);

  function update(state, reducedMotion = false) {
    steering.rotation.z = -state.steering * 0.72;
    display.update(state);
    for (const wheel of wheels) wheel.rotation.x = -state.s / 0.355;
    const active = Math.round(clamp((state.rpm - 7800) / 370, 0, 13));
    leds.forEach((led, i) => { led.material = i < active ? (i < 6 ? ledGreen : i < 10 ? ledRed : ledBlue) : ledOff; });
    const motion = reducedMotion ? 0.15 : 1;
    const road = noise1(state.s * 0.19) * 0.004 + noise1(state.s * 0.73) * 0.0015;
    rig.position.y = road * motion * clamp(state.speed / 60, 0.2, 1.4);
    rig.rotation.z = (-state.lateralG * 0.0018 + noise1(state.t * 9.3) * 0.0007) * motion;
    rig.rotation.x = clamp(-state.acceleration * 0.00035, -0.008, 0.008) * motion;
  }

  return { group, rig, cameraAnchor, update, materials: { paint, carbon } };
}
