import { createClient } from '@supabase/supabase-js';
import catalog from './data/catalog.json';
import { safeUrl } from './ui.js';
import { readAwardCallback } from './magic-link.js';

const env = import.meta.env;
export const demo = env.DEV || env.MODE === 'demo';
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_ANON_KEY;
export const initialAwardCallback = readAwardCallback(location.href);
export const db = /^https?:\/\//i.test(url ?? '') && key ? createClient(url, key) : null;
export const simulation = demo && !db;
export const rememberedAreas = ['Marketing', 'Talent & Culture', 'Finance', 'Legal', 'Partnerships', 'TICS', 'Strategy', 'Directiva'];
export const initialTracks = [
  { id: 1, title: 'Horizonte', url: '/assets/music-1.mp3', kind: 'audio', position: 1, initial: true, enabled: true },
  { id: 2, title: 'Legado', url: '/assets/music-2.mp3', kind: 'audio', position: 2, initial: false, enabled: true }
];
export const demoMedia = simulation && ['1', 'gallery'].includes(env.VITE_DEMO_MEDIA);
const demoPortraits = simulation && env.VITE_DEMO_MEDIA === '1';
export const demoCatalog = () => catalog.map(category => ({
  ...category,
  nominees: category.nominees.map(nominee => ({
    ...nominee,
    image: demoPortraits && nominee.photo ? '/demo-media/portraits/' + nominee.photo : ''
  }))
}));

export function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}
export const rpc = async (name, args) => unwrap(await db.rpc(name, args));
export const fetchRows = async (table, column = 'id') => unwrap(await db.from(table).select('*').order(column).order('id'));
export const selectAreas = async () => {
  if (!db) return rememberedAreas.map((name, index) => ({ id: index + 1, name, active: true }));
  return unwrap(await db.from('areas').select('*').order('name'));
};

const signedCache = new Map();
export function clearSignedMedia() {
  signedCache.clear();
}

export async function signedFiles(bucket, keys) {
  const paths = [...new Set(keys.filter(Boolean))];
  if (!paths.length) return new Map();
  const missing = paths.filter(path => (signedCache.get(bucket + '/' + path)?.until ?? 0) < Date.now());
  if (missing.length) {
    const { data } = await db.storage.from(bucket).createSignedUrls(missing, 600);
    for (const [index, entry] of (data ?? []).entries()) {
      const path = entry.path ?? missing[index];
      if (entry.signedUrl) signedCache.set(bucket + '/' + path, { url: safeUrl(entry.signedUrl), until: Date.now() + 540000 });
    }
  }
  return new Map(paths.map(path => {
    const cached = signedCache.get(bucket + '/' + path);
    return [path, cached?.until >= Date.now() ? cached.url : ''];
  }));
}

export async function ballot(authenticated = false) {
  if (!db) return simulation ? demoCatalog() : [];
  const selection = authenticated ? '*,nominees(*)' : '*';
  const rows = unwrap(await db.from('categories').select(selection).order('position').order('id'));
  if (!authenticated) return rows.map(category => ({ ...category, nominees: [] }));
  const images = await signedFiles('nominee-photos', rows.flatMap(c => c.nominees.map(n => n.photo)));
  return rows.map(category => ({
    ...category,
    nominees: category.nominees
      .sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true }))
      .map(n => ({ ...n, image: images.get(n.photo) }))
  }));
}

export async function memories(authenticated = false) {
  if (simulation) return demoMedia
    ? Array.from({ length: 8 }, (_, i) => ({ caption: '', image: '/demo-media/memories/recuerdo-' + (i + 1) + '.webp' }))
    : [];
  if (!db || !authenticated) return [];
  const rows = unwrap(await db.from('memories').select('*').eq('approved', true).order('position').order('id'));
  const images = await signedFiles('award-memories', rows.map(entry => entry.path));
  return rows.map(entry => ({ ...entry, image: images.get(entry.path) })).filter(entry => entry.image);
}

export async function musicCatalog() {
  if (!db) return simulation ? initialTracks : [];
  const [settings, rows] = await Promise.all([
    db.from('event_settings').select('music_enabled').single().then(unwrap),
    db.from('award_music').select('*').eq('enabled', true).order('position').order('id').then(unwrap)
  ]);
  if (!settings.music_enabled) return [];
  return rows.map(row => ({ ...row, url: row.path ? null : safeUrl(row.url) }));
}
