import { formatTime } from './core.js';
import { sectorAtTime } from './track.js';

export function createUI(callbacks) {
  const $ = (id) => document.getElementById(id);
  const elements = {
    loading: $('loading'), start: $('start-screen'), end: $('end-screen'), error: $('error'),
    loadDetail: $('load-detail'), speed: $('speed'), gear: $('gear'), rpm: $('rpm-fill'),
    time: $('time'), sector: $('sector'), progress: $('progress'), drs: $('drs'),
    pause: $('pause-button'), sound: $('sound-button'), hud: $('hud'), endStats: $('end-stats'),
  };
  let hudVisible = true;

  $('start-button').addEventListener('click', callbacks.start);
  $('restart-button').addEventListener('click', callbacks.restart);
  elements.pause.addEventListener('click', callbacks.pause);
  $('restart-small').addEventListener('click', callbacks.restart);
  elements.sound.addEventListener('click', callbacks.sound);
  $('hud-button').addEventListener('click', () => {
    hudVisible = !hudVisible;
    elements.hud.classList.toggle('is-hidden', !hudVisible);
    $('hud-button').textContent = hudVisible ? 'HIDE HUD' : 'SHOW HUD';
  });

  return {
    elements,
    ready(capture = false) {
      elements.loading.classList.add('is-hidden');
      if (capture) document.body.classList.add('capture-mode');
      else elements.start.classList.remove('is-hidden');
    },
    loading(text) { elements.loadDetail.textContent = text; },
    start() {
      elements.start.classList.add('is-hidden');
      elements.end.classList.add('is-hidden');
      elements.hud.classList.remove('not-started');
    },
    update(state, playing) {
      elements.speed.textContent = String(Math.round(state.kmh)).padStart(3, '0');
      elements.gear.textContent = state.gear;
      elements.rpm.style.transform = `scaleX(${Math.max(0.03, (state.rpm - 7000) / 6000)})`;
      elements.time.textContent = `${formatTime(state.t)} / 05:00`;
      elements.sector.textContent = sectorAtTime(state.t).name;
      elements.progress.style.transform = `scaleX(${state.t / 300})`;
      elements.drs.classList.toggle('active', state.drs);
      elements.pause.textContent = playing ? 'PAUSE' : state.t > 0 ? 'RESUME' : 'PAUSE';
    },
    finish(state) {
      elements.endStats.textContent = `21.0 KM · ${Math.round(state.kmh)} KM/H AT THE LINE · SEED ${callbacks.seed()}`;
      elements.end.classList.remove('is-hidden');
    },
    hideEnd() { elements.end.classList.add('is-hidden'); },
    sound(muted) { elements.sound.textContent = muted ? 'SOUND OFF' : 'SOUND ON'; },
    failure(message) {
      elements.loading.classList.add('is-hidden');
      elements.start.classList.add('is-hidden');
      elements.error.classList.remove('is-hidden');
      $('error-message').textContent = message;
    },
    toggleHud() {
      hudVisible = !hudVisible;
      elements.hud.classList.toggle('is-hidden', !hudVisible);
      $('hud-button').textContent = hudVisible ? 'HIDE HUD' : 'SHOW HUD';
    },
  };
}
