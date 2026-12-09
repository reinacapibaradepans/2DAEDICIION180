import { db, signedFiles, unwrap } from './api.js';
import { setGalaEffects } from './gala-effects.js';

export const BACKGROUND_BUCKET = 'award-backgrounds';
export const ORIGINAL_BACKGROUND = Object.freeze({ background_path: null, overlay_percent: 82, particles_enabled: true, effects_intensity: 60, revision: 0 });
let request = 0;

export async function loadBackground() {
  if (!db) return ORIGINAL_BACKGROUND;
  return unwrap(await db.from('award_visual_settings')
    .select('background_path,overlay_percent,particles_enabled,effects_intensity,revision').eq('id', true).single());
}

export async function backgroundUrl(path) {
  if (!path) return '';
  return (await signedFiles(BACKGROUND_BUCKET, [path])).get(path) ?? '';
}

export async function refreshBackground(config) {
  if (!db) return;
  const token = ++request;
  const settings = config ?? await loadBackground();
  const image = new Image();
  image.alt = '';
  const url = await backgroundUrl(settings.background_path);
  if (url) {
    image.src = url;
    try { await image.decode(); }
    catch { image.removeAttribute('src'); }
  }
  if (token !== request) return true;
  setGalaEffects(settings);
  const current = document.querySelector('.event-background');
  if (!image.hasAttribute('src')) {
    current?.remove();
    return !settings.background_path;
  }

  const layer = document.createElement('div');
  layer.className = 'event-background';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--visual-overlay', String(settings.overlay_percent / 100));
  layer.append(image);
  if (current) current.replaceWith(layer);
  else document.body.prepend(layer);
  return true;
}
