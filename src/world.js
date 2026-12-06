import * as THREE from 'three/webgpu';
import { clamp, hash1, mulberry32, noise1 } from './core.js';
import { TRACK_LENGTH, TRACK_WIDTH } from './track.js';

const ZONE_COLORS = {
  stadium: 0x596847, park: 0x536b45, forest: 0x2f4b35,
  lake: 0x526b49, ridge: 0x6d6d50, finale: 0x4e633f,
};

function asphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(256, 256);
  const rand = mulberry32(8128);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = 64 + Math.floor(rand() * 35 + (rand() < 0.025 ? 45 : 0));
    image.data[i] = grain;
    image.data[i + 1] = grain + 2;
    image.data[i + 2] = grain + 3;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = 'rgba(20,22,23,.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 15; i++) {
    ctx.beginPath();
    const x = rand() * 256, y = rand() * 256;
    ctx.moveTo(x, y);
    ctx.lineTo(x + rand() * 45 - 20, y + rand() * 80 - 40);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function boardTexture(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f0df'; ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#171c19'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, 242, 178);
  ctx.fillStyle = '#d8392e'; ctx.font = '700 104px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 100);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function ribbon(ride, from, to, offsets, height = 0, step = 5, colorFn = null) {
  const rows = Math.ceil((to - from) / step) + 1;
  const cols = offsets.length;
  const positions = [], uvs = [], colors = [], indices = [];
  for (let row = 0; row < rows; row++) {
    const s = Math.min(to, from + row * step);
    const p = ride.sampleTrack(s);
    for (let col = 0; col < cols; col++) {
      const offset = offsets[col];
      const lift = typeof height === 'function' ? height(s, offset) : height;
      positions.push(p.position.x + p.right.x * offset, p.position.y + lift, p.position.z + p.right.z * offset);
      uvs.push(col / (cols - 1), s / 8);
      if (colorFn) {
        const color = colorFn(s, offset, col);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col, b = a + cols;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colors.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function mesh(geometry, material, shadows = true) {
  const object = new THREE.Mesh(geometry, material);
  object.receiveShadow = shadows;
  return object;
}

function setTrackMatrix(object, index, track, offset, lift, scale = null) {
  const position = new THREE.Vector3(
    track.position.x + track.right.x * offset,
    track.position.y + lift,
    track.position.z + track.right.z * offset,
  );
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -track.heading);
  const matrix = new THREE.Matrix4().compose(position, quaternion, scale || new THREE.Vector3(1, 1, 1));
  object.setMatrixAt(index, matrix);
}

function createGrandstand(track, side, materials) {
  const group = new THREE.Group();
  group.position.set(
    track.position.x + track.right.x * side * 29,
    track.position.y,
    track.position.z + track.right.z * side * 29,
  );
  group.rotation.y = -track.heading;
  const base = new THREE.Mesh(new THREE.BoxGeometry(15, 1, 52), materials.concrete);
  base.position.y = 0.5;
  group.add(base);
  for (let row = 0; row < 7; row++) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65 + row * 0.48, 49), row % 2 ? materials.seatDark : materials.seatLight);
    seat.position.set(-5.4 + row * 1.55, 1 + row * 0.25, 0);
    group.add(seat);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.28, 55), materials.carbon);
  roof.position.set(0, 9, 0);
  roof.rotation.z = side * -0.08;
  group.add(roof);
  for (const z of [-23, 0, 23]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9, 0.25), materials.metal);
    support.position.set(side * 5.8, 4.5, z);
    group.add(support);
  }
  group.traverse((child) => { if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; } });
  return group;
}

function createGantry(ride, at, label, materials) {
  const p = ride.sampleTrack(at);
  const group = new THREE.Group();
  group.position.set(p.position.x, p.position.y, p.position.z);
  group.rotation.y = -p.heading;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.8, 0.32), materials.carbon);
    post.position.set(side * 8.2, 3.9, 0);
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(17, 1.25, 0.65), materials.carbon);
  beam.position.y = 7.2;
  group.add(beam);
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111512'; ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#dfff39'; ctx.font = '700 64px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 512, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.25), new THREE.MeshBasicMaterial({ map: texture }));
  sign.position.set(0, 7.2, 0.34);
  group.add(sign);
  return group;
}

function createTunnel(ride, material) {
  const from = TRACK_LENGTH * 0.535, to = TRACK_LENGTH * 0.585;
  const rows = Math.ceil((to - from) / 10) + 1, sides = 18;
  const positions = [], indices = [];
  for (let row = 0; row < rows; row++) {
    const s = Math.min(to, from + row * 10);
    const p = ride.sampleTrack(s);
    for (let j = 0; j <= sides; j++) {
      const angle = Math.PI * j / sides;
      const across = Math.cos(angle) * 9.3;
      const up = Math.sin(angle) * 8.2 + 0.15;
      positions.push(p.position.x + p.right.x * across, p.position.y + up, p.position.z + p.right.z * across);
    }
  }
  for (let row = 0; row < rows - 1; row++) {
    for (let j = 0; j < sides; j++) {
      const a = row * (sides + 1) + j, b = a + sides + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const tunnel = new THREE.Mesh(geometry, material);
  tunnel.receiveShadow = true;
  return tunnel;
}

export function createWorld(scene, ride) {
  const materials = {
    asphalt: new THREE.MeshStandardMaterial({ map: asphaltTexture(), color: 0x929796, roughness: 0.91, metalness: 0.03 }),
    terrain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    runoff: new THREE.MeshStandardMaterial({ color: 0x51564f, roughness: 0.96 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe9eadf, roughness: 0.75 }),
    kerb: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x8d8d83, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x737c7c, roughness: 0.5, metalness: 0.65 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x151a19, roughness: 0.42, metalness: 0.5 }),
    seatDark: new THREE.MeshStandardMaterial({ color: 0x272d2c, roughness: 0.8 }),
    seatLight: new THREE.MeshStandardMaterial({ color: 0xc4d52e, roughness: 0.75 }),
    barrier: new THREE.MeshStandardMaterial({ color: 0xd5d8ce, roughness: 0.68, metalness: 0.18 }),
    treeTrunk: new THREE.MeshStandardMaterial({ color: 0x4d4130, roughness: 1 }),
    treeCrown: new THREE.MeshStandardMaterial({ color: 0x294832, roughness: 1 }),
    tunnel: new THREE.MeshStandardMaterial({ color: 0x343937, roughness: 0.92, side: THREE.BackSide }),
  };

  const ground = mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3e5138, roughness: 1 }));
  ground.position.y = -32;
  scene.add(ground);

  const chunks = [];
  const chunkSize = 300;
  for (let from = 0; from < TRACK_LENGTH; from += chunkSize) {
    const to = Math.min(TRACK_LENGTH, from + chunkSize);
    const group = new THREE.Group();
    const mid = (from + to) * 0.5;
    const zone = ride.zoneAt(mid);
    const baseColor = new THREE.Color(ZONE_COLORS[zone]);
    const terrainGeometry = ribbon(ride, from, to, [-180, -90, -35, -8, 8, 35, 90, 180], (s, o) => {
      const fall = Math.max(0, Math.abs(o) - 15) * -0.028;
      return -0.22 + fall + noise1(s * 0.018 + o * 0.05) * Math.min(0.8, Math.abs(o) * 0.008);
    }, 10, (s, o) => baseColor.clone().multiplyScalar(0.86 + hash1(s * 0.13 + o) * 0.24));
    group.add(mesh(terrainGeometry, materials.terrain));
    group.add(mesh(ribbon(ride, from, to, [-TRACK_WIDTH / 2, TRACK_WIDTH / 2], 0.025), materials.asphalt));
    group.add(mesh(ribbon(ride, from, to, [-11.5, -TRACK_WIDTH / 2, TRACK_WIDTH / 2, 11.5], 0.005), materials.runoff));
    group.add(mesh(ribbon(ride, from, to, [-6.54, -6.39], 0.047), materials.white, false));
    group.add(mesh(ribbon(ride, from, to, [6.39, 6.54], 0.047), materials.white, false));

    let hasKerb = false;
    for (let s = from; s < to; s += 10) if (Math.abs(ride.sampleTrack(s).curvature) > 0.0012) { hasKerb = true; break; }
    if (hasKerb) {
      const red = new THREE.Color(0xc53b30), white = new THREE.Color(0xe8e4d8);
      group.add(mesh(ribbon(ride, from, to, [-7.55, -6.75], 0.065, 5,
        (s) => Math.floor(s / 5) % 2 ? red : white), materials.kerb));
      group.add(mesh(ribbon(ride, from, to, [6.75, 7.55], 0.065, 5,
        (s) => Math.floor(s / 5) % 2 ? red : white), materials.kerb));
    }
    scene.add(group);
    chunks.push({ from, to, group });
  }

  const barrierCount = Math.ceil(TRACK_LENGTH / 18) * 2;
  const barriers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.9, 18.4), materials.barrier, barrierCount);
  let barrierIndex = 0;
  for (let s = 0; s < TRACK_LENGTH; s += 18) {
    const p = ride.sampleTrack(s);
    for (const side of [-1, 1]) setTrackMatrix(barriers, barrierIndex++, p, side * 10.7, 0.47);
  }
  barriers.count = barrierIndex;
  barriers.receiveShadow = true;
  scene.add(barriers);

  const fenceData = [];
  for (let s = 0; s < TRACK_LENGTH; s += 24) {
    if (!['stadium', 'lake', 'finale'].includes(ride.zoneAt(s))) continue;
    for (const side of [-1, 1]) fenceData.push({ s, side });
  }
  const fencePosts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.065, 2.7, 5), materials.metal, fenceData.length);
  const fenceRails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.045, 24), materials.metal, fenceData.length);
  fenceData.forEach((item, i) => {
    const p = ride.sampleTrack(item.s);
    setTrackMatrix(fencePosts, i, p, item.side * 10.9, 1.35);
    setTrackMatrix(fenceRails, i, p, item.side * 10.9, 2.45);
  });
  scene.add(fencePosts, fenceRails);

  const boardGeometry = new THREE.PlaneGeometry(1.15, 0.82);
  const boardPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 1.25, 0.075), materials.metal, ride.corners.length * 3);
  let postIndex = 0;
  [150, 100, 50].forEach((distance) => {
    const boards = new THREE.InstancedMesh(boardGeometry, new THREE.MeshBasicMaterial({ map: boardTexture(String(distance)), side: THREE.DoubleSide }), ride.corners.length);
    ride.corners.forEach((corner, i) => {
      const p = ride.sampleTrack(Math.max(0, corner.s - distance));
      setTrackMatrix(boards, i, p, 8.35, 1.35);
      setTrackMatrix(boardPosts, postIndex++, p, 8.35, 0.62);
    });
    scene.add(boards);
  });
  scene.add(boardPosts);

  const rand = mulberry32(ride.seed * 19 + 7);
  const treeData = [];
  for (let s = 100; s < TRACK_LENGTH - 100; s += 28) {
    const zone = ride.zoneAt(s);
    const density = zone === 'forest' ? 6 : zone === 'ridge' ? 1.2 : 2;
    for (let n = 0; n < density; n++) {
      if (rand() > density / Math.ceil(density)) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const offset = side * (24 + rand() * (zone === 'forest' ? 105 : 150));
      const at = s + rand() * 28;
      treeData.push({ at, offset, height: 5 + rand() * 11, width: 2.1 + rand() * 3.2, spin: rand() * Math.PI });
    }
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.36, 1, 6), materials.treeTrunk, treeData.length);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), materials.treeCrown, treeData.length);
  const crownsTop = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 8), materials.treeCrown, treeData.length);
  const dummy = new THREE.Object3D();
  treeData.forEach((tree, i) => {
    const p = ride.sampleTrack(tree.at);
    const fall = Math.max(0, Math.abs(tree.offset) - 15) * -0.028;
    const groundY = p.position.y - 0.22 + fall + noise1(tree.at * 0.018 + tree.offset * 0.05) * Math.min(0.8, Math.abs(tree.offset) * 0.008);
    dummy.position.set(p.position.x + p.right.x * tree.offset, groundY + tree.height * 0.25, p.position.z + p.right.z * tree.offset);
    dummy.scale.set(1, tree.height * 0.5, 1); dummy.rotation.set(0, tree.spin, 0); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = groundY + tree.height * 0.58;
    dummy.scale.set(tree.width, tree.height * 0.72, tree.width); dummy.updateMatrix(); crowns.setMatrixAt(i, dummy.matrix);
    dummy.position.y = groundY + tree.height * 0.86;
    dummy.scale.set(tree.width * 0.7, tree.height * 0.52, tree.width * 0.7); dummy.updateMatrix(); crownsTop.setMatrixAt(i, dummy.matrix);
    const tint = new THREE.Color().setHSL(0.29 + rand() * 0.055, 0.25 + rand() * 0.2, 0.18 + rand() * 0.12);
    crowns.setColorAt(i, tint);
    crownsTop.setColorAt(i, tint.clone().multiplyScalar(1.12));
  });
  trunks.castShadow = crowns.castShadow = crownsTop.castShadow = true;
  scene.add(trunks, crowns, crownsTop);

  const stands = new THREE.Group();
  for (const at of [160, 320, 500, TRACK_LENGTH - 650, TRACK_LENGTH - 430, TRACK_LENGTH - 210]) {
    stands.add(createGrandstand(ride.sampleTrack(at), at % 320 ? 1 : -1, materials));
  }
  scene.add(stands);
  scene.add(createGantry(ride, 35, 'TRIP // 01', materials));
  scene.add(createGantry(ride, TRACK_LENGTH - 45, 'FIVE MINUTES // FINISH', materials));

  const water = mesh(ribbon(ride, TRACK_LENGTH * 0.46, TRACK_LENGTH * 0.535, [-155, -42], (s) => ride.sampleTrack(s).position.y * 0 - 4.2, 15),
    new THREE.MeshPhysicalMaterial({ color: 0x537e8e, roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.9 }), false);
  scene.add(water);
  const tunnel = createTunnel(ride, materials.tunnel);
  scene.add(tunnel);
  const tunnelLightCount = Math.floor((TRACK_LENGTH * 0.05) / 35);
  const tunnelLights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.65, 0.08, 2.2), new THREE.MeshBasicMaterial({ color: 0xffe3a3 }), tunnelLightCount);
  for (let i = 0; i < tunnelLightCount; i++) {
    const p = ride.sampleTrack(TRACK_LENGTH * 0.535 + i * 35);
    setTrackMatrix(tunnelLights, i, p, 0, 7.75);
  }
  scene.add(tunnelLights);

  const marbleGeometry = new THREE.IcosahedronGeometry(0.035, 0);
  const marbles = new THREE.InstancedMesh(marbleGeometry, new THREE.MeshStandardMaterial({ color: 0x161918, roughness: 1 }), 1400);
  for (let i = 0; i < 1400; i++) {
    const p = ride.sampleTrack(rand() * TRACK_LENGTH);
    const offset = (rand() < 0.5 ? -1 : 1) * (4.5 + rand() * 2);
    dummy.position.set(p.position.x + p.right.x * offset, p.position.y + 0.09, p.position.z + p.right.z * offset);
    const scale = 0.5 + rand(); dummy.scale.setScalar(scale); dummy.rotation.set(rand(), rand(), rand()); dummy.updateMatrix(); marbles.setMatrixAt(i, dummy.matrix);
  }
  scene.add(marbles);

  return {
    materials, chunks, tunnel,
    update(state) {
      for (const chunk of chunks) chunk.group.visible = chunk.to > state.s - 450 && chunk.from < state.s + 2600;
      stands.visible = state.s < 1500 || state.s > TRACK_LENGTH - 1800;
      tunnel.visible = state.s > TRACK_LENGTH * 0.50 && state.s < TRACK_LENGTH * 0.62;
      tunnelLights.visible = tunnel.visible;
      water.visible = state.s > TRACK_LENGTH * 0.42 && state.s < TRACK_LENGTH * 0.57;
    },
  };
}
