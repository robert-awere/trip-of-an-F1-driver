import { clamp, lerp, mulberry32 } from './core.js';

export const DURATION = 300;
export const TRACK_LENGTH = 21000;
export const TRACK_WIDTH = 13.5;
const STEP = 5;

export const SECTORS = [
  { at: 0, name: 'GRANDSTAND STRAIGHT', short: 'STRAIGHT' },
  { at: 35, name: 'TECHNICAL PARKLAND', short: 'PARKLAND' },
  { at: 85, name: 'FOREST ESSES', short: 'FOREST' },
  { at: 140, name: 'LAKESIDE & TUNNEL', short: 'LAKESIDE' },
  { at: 205, name: 'RIDGE & VALLEY', short: 'RIDGE' },
  { at: 265, name: 'FINAL STADIUM', short: 'FINALE' },
];

export function sectorAtTime(t) {
  let sector = SECTORS[0];
  for (const candidate of SECTORS) if (t >= candidate.at) sector = candidate;
  return sector;
}

export function createRide(seed = 417) {
  const rand = mulberry32(seed);
  const count = Math.floor(TRACK_LENGTH / STEP) + 1;
  const curvature = new Float64Array(count);
  const corners = [];
  let s = 650;
  let direction = 1;
  while (s < TRACK_LENGTH - 700) {
    const length = 130 + rand() * 210;
    let amount = 0.0055 + rand() * 0.015;
    if (rand() < 0.16) amount *= 1.3;
    direction = rand() < 0.76 ? -direction : direction;
    const corner = { s, length, amount: amount * direction };
    corners.push(corner);
    const from = Math.max(0, Math.floor(s / STEP));
    const to = Math.min(count - 1, Math.ceil((s + length) / STEP));
    for (let i = from; i <= to; i++) {
      const u = clamp((i * STEP - s) / length, 0, 1);
      curvature[i] += corner.amount * Math.sin(Math.PI * u) ** 2;
    }
    s += length + 180 + rand() * 270;
  }

  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const z = new Float64Array(count);
  const heading = new Float64Array(count);
  for (let i = 1; i < count; i++) {
    heading[i] = heading[i - 1] + (curvature[i - 1] + curvature[i]) * 0.5 * STEP;
    const h = (heading[i - 1] + heading[i]) * 0.5;
    x[i] = x[i - 1] + Math.sin(h) * STEP;
    z[i] = z[i - 1] - Math.cos(h) * STEP;
  }
  for (let i = 0; i < count; i++) {
    const at = i * STEP;
    y[i] = 7 * Math.sin(at / 610) + 11 * Math.sin(at / 1730 + 0.7)
      + 24 * Math.exp(-(((at - TRACK_LENGTH * 0.73) / 1800) ** 2))
      + 8 * Math.sin(at / 2600 + 2.1);
  }

  const speeds = new Float64Array(count);
  const times = new Float64Array(count);
  const topSpeed = 92;
  for (let i = 0; i < count; i++) {
    speeds[i] = clamp(Math.sqrt(34 / Math.max(Math.abs(curvature[i]), 0.000025)), 31, topSpeed);
  }
  for (let i = count - 2; i >= 0; i--) {
    speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * 38 * STEP));
  }
  for (let i = 1; i < count; i++) {
    const previous = speeds[i - 1];
    const acceleration = 3.2 + 12.5 * (1 - previous / topSpeed);
    speeds[i] = Math.min(speeds[i], Math.sqrt(previous ** 2 + 2 * acceleration * STEP));
  }
  speeds[0] = Math.max(speeds[0], 76);
  for (let i = 1; i < count; i++) times[i] = times[i - 1] + 2 * STEP / (speeds[i - 1] + speeds[i]);
  const speedScale = times[count - 1] / DURATION;
  for (let i = 0; i < count; i++) {
    speeds[i] *= speedScale;
    times[i] /= speedScale;
  }
  times[count - 1] = DURATION;

  function sampleTrack(distance) {
    const at = clamp(distance, 0, TRACK_LENGTH);
    const f = at / STEP;
    const i = Math.min(count - 2, Math.floor(f));
    const u = f - i;
    const h = lerp(heading[i], heading[i + 1], u);
    const px = lerp(x[i], x[i + 1], u);
    const py = lerp(y[i], y[i + 1], u);
    const pz = lerp(z[i], z[i + 1], u);
    const grade = (y[i + 1] - y[i]) / STEP;
    return {
      s: at,
      position: { x: px, y: py, z: pz },
      tangent: { x: Math.sin(h), y: grade, z: -Math.cos(h) },
      right: { x: Math.cos(h), y: 0, z: Math.sin(h) },
      curvature: lerp(curvature[i], curvature[i + 1], u),
      heading: h,
    };
  }

  function sampleTime(time) {
    const t = clamp(time, 0, DURATION);
    let lo = 0, hi = count - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= t) lo = mid; else hi = mid;
    }
    const u = clamp((t - times[lo]) / Math.max(0.00001, times[hi] - times[lo]), 0, 1);
    const distance = lerp(lo * STEP, hi * STEP, u);
    const speed = lerp(speeds[lo], speeds[hi], u);
    const track = sampleTrack(distance);
    const before = speeds[Math.max(0, lo - 2)];
    const after = speeds[Math.min(count - 1, hi + 2)];
    const acceleration = (after - before) * speedScale / Math.max(0.1, times[Math.min(count - 1, hi + 2)] - times[Math.max(0, lo - 2)]);
    const kmh = speed * 3.6;
    const thresholds = [0, 78, 112, 148, 184, 220, 256, 292, 380];
    let gear = 1;
    while (gear < 8 && kmh > thresholds[gear]) gear++;
    const gearLow = thresholds[gear - 1];
    const gearHigh = thresholds[gear];
    const rpm = 7900 + clamp((kmh - gearLow) / (gearHigh - gearLow), 0, 1) * 4700;
    const line = -Math.tanh(track.curvature * 240) * 2.05;
    const steering = clamp(track.curvature * speed * speed / 38, -1, 1);
    const drs = Math.abs(track.curvature) < 0.00032 && kmh > 245 && (distance % 4200) < 1500;
    return {
      t, s: distance, speed, kmh, acceleration, gear, rpm, steering, line, drs,
      throttle: clamp(0.68 + acceleration / 10, 0, 1),
      brake: clamp(-acceleration / 28, 0, 1),
      lateralG: track.curvature * speed * speed / 9.81,
      track,
    };
  }

  return {
    seed, count, step: STEP, length: TRACK_LENGTH, corners, times, speeds,
    sampleTrack, sampleTime,
    zoneAt(distance) {
      const f = distance / TRACK_LENGTH;
      if (f < 0.12) return 'stadium';
      if (f < 0.29) return 'park';
      if (f < 0.46) return 'forest';
      if (f < 0.64) return 'lake';
      if (f < 0.84) return 'ridge';
      return 'finale';
    },
    stats: { rawDuration: times[count - 1] * speedScale, speedScale, maxKmh: Math.max(...speeds) * 3.6 },
  };
}
