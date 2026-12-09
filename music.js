import { $, esc, safeUrl } from './ui.js';
import { signedFiles } from './api.js';
import { youtubeVideoId } from './youtube.mjs';

const root = $('#player');
const audio = new Audio();
audio.preload = 'none';

function preference(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; }
  catch { return fallback; }
}
function savePreference(key, value) {
  try { localStorage.setItem(key, value); }
  catch { /* Browser storage is optional. */ }
}

audio.volume = Math.min(1, Math.max(0, Number(preference('awards-volume', '0.35')) || 0));
audio.muted = preference('awards-muted', '0') === '1';
let tracks = [];
let idx = 0;
let activated = false;
let playing = false;
let generation = 0;
let player;
let youtubeReady;
let lastError = '';

root.innerHTML = `<div id="youtube-slot"></div><div id="music-controls" class="musicbar" hidden>
  <div class="track-meta"><span aria-hidden="true">♫</span><div><small>Música de la gala</small><strong id="track-name"></strong></div></div>
  <div class="transport">
    <button id="music-prev" type="button" aria-label="Pista anterior" title="Pista anterior">‹</button>
    <button id="music-play" type="button" aria-label="Reproducir música" title="Reproducir música"></button>
    <button id="music-next" type="button" aria-label="Siguiente pista" title="Siguiente pista">›</button>
  </div>
  <div class="volume"><button id="music-mute" type="button" aria-label="Silenciar" title="Silenciar">◖))</button>
    <input id="music-volume" aria-label="Volumen" type="range" min="0" max="1" step=".05" value="${audio.volume}">
  </div></div><span class="sr-only" id="music-error" aria-live="polite"></span>`;

function draw() {
  $('#music-controls').hidden = tracks.length === 0;
  $('#track-name').textContent = tracks[idx]?.title ?? '';
  const button = $('#music-play');
  const label = playing ? 'Pausar música' : 'Reproducir música';
  button.dataset.playing = String(playing);
  button.setAttribute('aria-label', label);
  button.title = label;
  const mute = $('#music-mute');
  mute.setAttribute('aria-label', audio.muted ? 'Activar sonido' : 'Silenciar');
  mute.setAttribute('aria-pressed', String(audio.muted));
  mute.textContent = audio.muted ? '◖×' : '◖))';
  $('#music-error').textContent = lastError;
  button.title = lastError || label;
  $('#music-prev').disabled = $('#music-next').disabled = tracks.length < 2;
}

function disposeVideo() {
  player?.destroy();
  player = undefined;
  $('#youtube-slot').replaceChildren();
}

function stopped() {
  generation++;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  disposeVideo();
  playing = false;
}

function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeReady) {
    youtubeReady = new Promise((resolve, reject) => {
      const script = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' });
      const fail = () => {
        youtubeReady = undefined;
        script.remove();
        reject(new Error('No se pudo conectar con YouTube.'));
      };
      const timeout = setTimeout(fail, 8000);
      script.onerror = () => { clearTimeout(timeout); fail(); };
      window.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); resolve(window.YT); };
      document.head.append(script);
    });
  }
  return youtubeReady;
}

async function video(track, loadId) {
  const id = youtubeVideoId(track.url);
  if (!id) throw new Error('Enlace de YouTube no compatible.');
  const YT = await loadYouTube();
  if (generation !== loadId) return;
  $('#youtube-slot').innerHTML = `<div class="youtube-frame" role="region" aria-label="${esc(track.title)}"><div id="youtube-target"></div></div>`;
  player = new YT.Player('youtube-target', {
    videoId: id,
    host: 'https://www.youtube-nocookie.com',
    width: 220,
    height: 205,
    playerVars: { playsinline: 1, origin: location.origin },
    events: {
      onReady: ({ target }) => {
        target.setVolume(audio.volume * 100);
        if (audio.muted) target.mute();
        target.playVideo();
      },
      onStateChange: ({ data }) => {
        playing = data === YT.PlayerState.PLAYING;
        draw();
        if (data === YT.PlayerState.ENDED) change(1);
      },
      onError: () => {
        lastError = 'Este video no admite reproducción incrustada.';
        draw();
      }
    }
  });
}

async function play() {
  const track = tracks[idx];
  if (!track) return;
  activated = true;
  lastError = '';
  const loadId = ++generation;
  try {
    if (track.kind === 'youtube') {
      if (player) player.playVideo?.();
      else await video(track, loadId);
      return;
    }
    if (!audio.getAttribute('src')) {
      const url = track.path ? (await signedFiles('award-audio', [track.path])).get(track.path) : safeUrl(track.url);
      if (generation !== loadId) return;
      if (!url) throw new Error('La pista no está disponible.');
      audio.src = url;
    }
    await audio.play();
  } catch (error) {
    if (generation === loadId) lastError = error.name === 'NotAllowedError' ? 'Pulsa reproducir para iniciar la música.' : error.message;
  } finally {
    draw();
  }
}

function change(delta) {
  if (!tracks.length) return;
  stopped();
  idx = (idx + delta + tracks.length) % tracks.length;
  draw();
  void play();
}

export function replaceTracks(entries) {
  const previous = tracks[idx];
  tracks = entries;
  const current = tracks.findIndex(t => t.id === previous?.id && t.url === previous?.url && t.path === previous?.path && t.kind === previous?.kind);
  if (current >= 0 && activated) idx = current;
  else {
    stopped();
    idx = Math.max(0, tracks.findIndex(t => t.initial));
  }
  draw();
}

export function beginMusic() {
  if (!activated && tracks.length) void play();
}

$('#music-play').onclick = () => {
  if (!playing) return void play();
  if (player) player.pauseVideo?.();
  else audio.pause();
};
$('#music-prev').onclick = () => change(-1);
$('#music-next').onclick = () => change(1);
$('#music-mute').onclick = () => {
  audio.muted = !audio.muted;
  savePreference('awards-muted', audio.muted ? '1' : '0');
  if (audio.muted) player?.mute?.();
  else player?.unMute?.();
  draw();
};
$('#music-volume').oninput = event => {
  audio.volume = Number(event.target.value);
  savePreference('awards-volume', audio.volume);
  player?.setVolume?.(audio.volume * 100);
};
audio.onplay = () => { playing = true; draw(); };
audio.onpause = () => { playing = false; draw(); };
audio.onended = () => change(1);
