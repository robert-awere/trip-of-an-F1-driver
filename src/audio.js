import { mulberry32, clamp } from './core.js';

export function createAudio() {
  let context = null, master = null, filter = null, windGain = null, scrubGain = null;
  let oscillators = [], engineGain = null, turbo = null, turboGain = null, muted = false, lastGear = 0;

  function noiseBuffer(ctx, seconds = 3) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const rand = mulberry32(90210);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = rand() * 2 - 1;
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = white * 0.72 + brown * 2.2;
    }
    return buffer;
  }

  function noiseSource(ctx, destination, frequency, type = 'bandpass') {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx); source.loop = true;
    const band = ctx.createBiquadFilter(); band.type = type; band.frequency.value = frequency; band.Q.value = 0.7;
    source.connect(band).connect(destination); source.start();
    return { source, band };
  }

  async function start() {
    if (context) { await context.resume(); return; }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain(); master.gain.value = muted ? 0 : 0.7;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -12; compressor.knee.value = 14; compressor.ratio.value = 5;
    master.connect(compressor).connect(context.destination);
    engineGain = context.createGain(); engineGain.gain.value = 0.12;
    filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 2400; filter.Q.value = 1.2;
    engineGain.connect(filter).connect(master);
    const types = ['sawtooth', 'square', 'sine', 'triangle'];
    const levels = [0.38, 0.11, 0.34, 0.16];
    const ratios = [1, 2, 0.5, 3.01];
    for (let i = 0; i < 4; i++) {
      const oscillator = context.createOscillator();
      const gain = context.createGain(); gain.gain.value = levels[i];
      oscillator.type = types[i]; oscillator.frequency.value = 420 * ratios[i];
      oscillator.connect(gain).connect(engineGain); oscillator.start();
      oscillators.push({ oscillator, ratio: ratios[i] });
    }
    turbo = context.createOscillator(); turbo.type = 'sine';
    turboGain = context.createGain(); turboGain.gain.value = 0.018;
    turbo.connect(turboGain).connect(master); turbo.start();
    windGain = context.createGain(); windGain.gain.value = 0.04;
    noiseSource(context, windGain, 1700, 'highpass'); windGain.connect(master);
    scrubGain = context.createGain(); scrubGain.gain.value = 0;
    noiseSource(context, scrubGain, 820, 'bandpass'); scrubGain.connect(master);
    await context.resume();
  }

  function update(state, playing) {
    if (!context) return;
    const now = context.currentTime;
    const firing = state.rpm / 60 * 3;
    for (const { oscillator, ratio } of oscillators) oscillator.frequency.setTargetAtTime(firing * ratio, now, 0.018);
    turbo.frequency.setTargetAtTime(1200 + state.rpm * 0.25 + state.throttle * 900, now, 0.025);
    filter.frequency.setTargetAtTime(900 + state.throttle * 2800 + state.rpm * 0.09, now, 0.035);
    const shift = state.gear !== lastGear;
    engineGain.gain.setTargetAtTime(playing ? (shift ? 0.035 : 0.09 + state.throttle * 0.095) : 0.025, now, shift ? 0.004 : 0.025);
    turboGain.gain.setTargetAtTime(playing ? 0.006 + state.throttle * 0.022 : 0.003, now, 0.05);
    windGain.gain.setTargetAtTime(playing ? clamp((state.speed - 15) / 80, 0, 1) * 0.16 : 0.015, now, 0.06);
    scrubGain.gain.setTargetAtTime(playing ? clamp(Math.abs(state.lateralG) - 1.4, 0, 3) * 0.026 + state.brake * 0.015 : 0, now, 0.025);
    lastGear = state.gear;
  }

  return {
    start, update,
    toggle() {
      muted = !muted;
      if (master && context) master.gain.setTargetAtTime(muted ? 0 : 0.7, context.currentTime, 0.03);
      return muted;
    },
    get muted() { return muted; },
  };
}
