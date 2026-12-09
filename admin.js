import { db, simulation, fetchRows, initialTracks, rpc, signedFiles, unwrap } from './api.js';
import { $, $$, on, esc, kindLabels, modal, busy, outputError, csvDownload, portrait, number } from './ui.js';
import { loadBackground } from './event-background.js';
import { mountVisualSettings } from './visual-settings.js';
import { dustMarkup, motionAllowed } from './gala-effects.js';
import { readRoster } from './roster.js';
import { youtubeVideoId, isYouTubeLink } from './youtube.mjs';

const sections = {
  resumen: 'Resumen', participantes: 'Participantes', padron: 'Padrón', categorias: 'Nominaciones',
  recuerdos: 'Recuerdos', musica: 'Música', visual: 'Personalización visual', resultados: 'Resultados', auditoria: 'Auditoría'
};
const localTime = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short'
});
const fmtDate = value => value ? localTime.format(new Date(value)) : '—';
const localInput = value => value ? new Date(new Date(value).getTime() - 5 * 3600000).toISOString().slice(0, 16) : '';
const toIso = value => value ? new Date(value + ':00-05:00').toISOString() : null;
const check = value => value ? 'checked' : '';
const yesNo = value => value ? 'Sí' : 'No';
const button = (title, kind = 'primary') => `<button class="button ${kind}">${title}</button>`;
const read = form => Object.fromEntries(new FormData(form));
const checkbox = (name, title, value) => `<label class="check"><input type="checkbox" name="${name}" ${check(value)}> ${title}</label>`;
const field = (name, label, value = '', extra = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${extra}></label>`;
const textarea = (name, label, value = '', max = 650) => `<label>${label}<textarea name="${name}" maxlength="${max}" rows="3">${esc(value)}</textarea></label>`;
const imageField = '<label>Subir imagen · WebP, JPEG o PNG<input name="image" type="file" accept="image/webp,image/jpeg,image/png"></label>';
const actions = content => `<div class="actions">${content}</div>`;
let adminTab = 'resumen';

function table(headers, rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(title => `<th scope="col">${esc(title)}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${headers.length}">Sin registros.</td></tr>`}</tbody></table></div>`;
}

function areaOptions(areas, value, empty = 'Selecciona un área') {
  return `<option value="">${empty}</option>${areas.map(area => `<option value="${area.id}" ${area.id === value ? 'selected' : ''}>${esc(area.name)}${area.active ? '' : ' (inactiva)'}</option>`).join('')}`;
}

function openPreview(state) {
  const fictional = [
    { email: 'ines@example.com', name: 'Inés Demo', area: 'Talent & Culture', area_id: 2, authorized: true, verified: true, registered_at: '2026-12-08T15:00:00Z', completed: 9, category_ids: [1,2,3,4,5,6,7,8,9] },
    { email: 'alex@example.com', name: 'Alex Demo', area: 'TICS', area_id: 6, authorized: true, verified: true, registered_at: '2026-12-08T15:00:00Z', completed: 4, category_ids: [1,2,3,4] },
    { email: 'sam@example.com', name: 'Sam Demo', area: 'Strategy', area_id: 7, authorized: true, verified: false, completed: 0, category_ids: [] }
  ];
  return {
    people: fictional,
    settings: { voting_open: true, opens_at: null, closes_at: null, music_enabled: true },
    tracks: initialTracks, records: [], photos: [], roster: [],
    results: state.categories.flatMap((c, index) => c.nominees.map((n, i) => ({
      category_id: c.id, nominee_id: n.id, votes: i === 0 ? 14 - index : Math.max(0, 7 - i)
    })))
  };
}

async function load(tab, state) {
  if (tab === 'visual') return { visual: await loadBackground() };
  if (simulation) return openPreview(state);
  switch (tab) {
    case 'resumen': return {
      people: await rpc('admin_participation'),
      settings: unwrap(await db.from('event_settings').select('*').single())
    };
    case 'participantes': return { people: await rpc('admin_participation') };
    case 'padron': return { roster: unwrap(await db.from('roster').select('*').order('email').limit(5000)) };
    case 'recuerdos': {
      const photos = await fetchRows('memories', 'position');
      const links = await signedFiles('award-memories', photos.map(item => item.path));
      return { photos: photos.map(item => ({ ...item, image: links.get(item.path) })) };
    }
    case 'musica': return { tracks: await fetchRows('award_music', 'position'), settings: unwrap(await db.from('event_settings').select('*').single()) };
    case 'resultados': return { results: await rpc('admin_results') };
    case 'auditoria': return { records: unwrap(await db.from('admin_audit').select('*').order('id', { ascending: false }).limit(100)) };
    default: return {};
  }
}

function summary(data, state) {
  const { people, settings } = data;
  const authorized = people.filter(p => p.authorized);
  const voted = authorized.filter(p => p.completed > 0);
  const metrics = [
    ['Autorizados', authorized.length], ['Registrados', people.filter(p => p.registered_at).length],
    ['Verificados', people.filter(p => p.verified).length], ['Participaron', voted.length],
    ['Pendientes', authorized.length - voted.length], ['Votos registrados', people.reduce((sum, p) => sum + p.completed, 0)],
    ['Participación', Math.round(100 * voted.length / Math.max(1, authorized.length)) + '%']
  ];
  const areaRows = state.areas.map(area => {
    const members = authorized.filter(p => p.area_id === area.id);
    return [esc(area.name), members.length, members.filter(p => p.completed > 0).length];
  });
  return `<section class="admin-stack"><div class="metrics">${metrics.map(([label, value]) =>
    `<div><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>
    <div class="admin-columns"><section class="panel"><h2>Horario de votación</h2>
    <p class="form-help">Zona horaria America/Lima (UTC−05:00). Deja una fecha vacía para manejar ese límite de forma manual.</p>
    <p class="notice">${state.open ? 'Votación abierta' : 'Votación cerrada'} · ${settings.voting_open ? 'Habilitada según horario' : 'Pausada manualmente'}</p>
    <form id="settings-form"><fieldset ${simulation ? 'disabled' : ''}>
      ${field('opens_at', 'Apertura', localInput(settings.opens_at), 'type="datetime-local"')}
      ${field('closes_at', 'Cierre', localInput(settings.closes_at), 'type="datetime-local"')}
      ${checkbox('voting_open', 'Habilitar votación', settings.voting_open)}
      ${button('Guardar horario')}
    </fieldset></form></section><section class="panel"><h2>Participación por área</h2>${table(['Área', 'Autorizados', 'Participaron'], areaRows)}</section></div></section>`;
}

function participantsView(state) {
  return `<section class="panel"><h2>Participantes</h2><form class="filters" id="participants-filter">
    ${field('search', 'Nombre o correo', '', 'type="search"')}
    <label>Área<select name="area">${areaOptions(state.areas, null, 'Todas')}</select></label>
    <label>Estado<select name="status"><option value="">Todos</option><option value="pending">Pendiente</option>
      <option value="participated">Participó</option><option value="verified">Verificado</option><option value="unauthorized">Sin autorización</option></select></label>
    <button type="button" class="button secondary" id="export-participants">Exportar participantes en CSV</button></form>
    <div id="participant-table"></div></section>`;
}

const participantHeaders = ['Nombre', 'Correo', 'Área', 'Verificado', 'Autorizado', 'Registro', 'Categorías completadas', 'Participación'];
const personRow = (p, state) => [
  p.name, p.email, p.area, yesNo(p.verified), yesNo(p.authorized), fmtDate(p.registered_at),
  p.category_ids.map(id => state.categories.find(c => c.id === id)?.title ?? String(id)).join(' · ') || '—',
  p.completed > 0 ? 'Participó' : 'Pendiente'
];

function rosterView(data, state) {
  return `<div class="admin-stack"><section class="panel"><h2>Importar padrón</h2>
    <p>Columnas: Correo, Área y Nombre completo (opcional). La importación agrega correos nuevos y conserva los registros existentes.</p>
    <form id="roster-import"><fieldset ${simulation ? 'disabled' : ''}><label>Archivo CSV o XLSX<input type="file" name="roster" accept=".csv,.xlsx" required></label>
    ${button('Previsualizar importación')}</fieldset></form><div id="roster-preview"></div></section>
    <div class="admin-columns"><section class="panel"><h2>Áreas</h2>
    ${state.areas.map(area => `<details><summary>${esc(area.name)}${area.active ? '' : ' · Inactiva'}</summary>
      ${areaForm(area)}</details>`).join('')}
      <details><summary>Nueva área</summary>${areaForm({ active: true })}</details></section>
    <section class="panel"><h2>Autorizaciones</h2>
      <details><summary>Agregar un correo</summary>${rosterForm({}, state.areas)}</details>
      ${field('roster-filter', 'Buscar por correo o nombre', '', 'type="search" id="roster-filter"')}<div id="roster-list"></div></section></div>
    </div>`;
}

function areaForm(area) {
  return `<form data-area="${area.id ?? ''}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('name', 'Nombre', area.name, 'maxlength="80" required')}${checkbox('active', 'Activa para registro', area.active)}
    ${button('Guardar área')}</fieldset></form>`;
}

function rosterForm(row, areas) {
  const email = row.email ?? '';
  return `<form data-roster="${esc(email)}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('email', 'Correo', email, `type="email" maxlength="254" required ${email ? 'readonly' : ''}`)}
    ${field('full_name', 'Nombre completo', row.full_name, 'maxlength="160"')}
    <label>Área<select name="area_id" required>${areaOptions(areas, row.area_id)}</select></label>
    ${checkbox('active', 'Autorización vigente', row.active ?? true)}${button('Guardar autorización')}</fieldset></form>`;
}

function categoryForm(category) {
  return `<form data-category-edit="${category.id ?? ''}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('title', 'Título', category.title, 'maxlength="150" required')}
    ${textarea('description', 'Descripción', category.description)}
    <div class="form-split"><label>Tipo<select name="kind">${Object.entries(kindLabels).map(([kind, label]) =>
      `<option value="${kind}" ${kind === category.kind ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    ${field('position', 'Orden', category.position ?? 99, 'type="number" min="1" max="9999" required')}</div>
    ${checkbox('active', 'Categoría activa', category.active ?? true)}${button('Guardar categoría')}</fieldset></form>`;
}

function nomineeForm(n, category) {
  return `<form data-nominee-edit="${esc(n.id)}" data-category-id="${category.id}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('name', 'Nombre o título', n.name, 'maxlength="180" required')}
    ${textarea('description', 'Descripción', n.description, 750)}
    ${field('area_label', 'Área visible (opcional)', n.area_label, 'maxlength="80"')}
    ${n.image ? `<div class="crop-preview">${portrait(n, category.kind)}</div>` : ''}
    ${field('photo', 'Archivo existente en el bucket', n.photo, 'pattern="[A-Za-z0-9_\\-]+[.](webp|jpg|jpeg|png)"')}
    ${imageField}
    ${checkbox('cover', 'Rellenar el marco con recorte', n.fit === 'cover')}
    ${field('crop', 'Encuadre vertical (0 arriba, 100 abajo)', n.crop ?? 35, 'type="range" min="0" max="100"')}
    ${checkbox('active', 'Candidatura activa', n.active ?? true)}${button('Guardar candidatura')}</fieldset></form>`;
}

function catalogView(state) {
  return `<section class="panel"><h2>Categorías y candidaturas</h2>
    <p>El catálogo solo puede editarse con la votación pausada o cerrada. Cuando una categoría recibe su primer voto, quedan protegidos sus títulos y candidaturas.</p>
    <details><summary>Nueva categoría</summary>${categoryForm({})}</details>
    ${state.categories.map(c => `<details><summary>${esc(c.title)} <span>${c.active ? 'Activa' : 'Inactiva'}</span></summary>
      <div class="admin-columns">${categoryForm(c)}<div><h3>Candidaturas</h3>
        <details><summary>Nueva candidatura</summary>${nomineeForm({}, c)}</details>
        ${c.nominees.map(n => `<details><summary>${esc(n.name)} ${n.active === false ? '· Inactiva' : ''}</summary>${nomineeForm(n, c)}</details>`).join('')}
      </div></div></details>`).join('')}</section>`;
}

function memoryForm(photo) {
  return `<form data-memory="${photo.id ?? ''}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('path', 'Nombre de archivo en el bucket', photo.path, 'pattern="[A-Za-z0-9_\\-]+[.](webp|jpg|jpeg|png)"')}
    ${imageField}
    ${textarea('caption', 'Leyenda confirmada (opcional)', photo.caption, 240)}
    ${field('position', 'Orden', photo.position ?? 99, 'type="number" min="1" required')}
    ${checkbox('approved', 'Fotografía autorizada y visible para integrantes', photo.approved)}
    ${actions(button('Guardar recuerdo') + (photo.id ? `<button class="button secondary" type="button" data-delete-memory="${photo.id}">Retirar recuerdo</button>` : ''))}
  </fieldset></form>`;
}

function musicForm(track) {
  return `<form data-track="${track.id ?? ''}"><fieldset ${simulation ? 'disabled' : ''}>
    ${field('title', 'Nombre de pista', track.title, 'maxlength="100" required')}
    ${field('url', 'URL HTTPS de audio o YouTube', track.path ? '' : track.url, 'maxlength="1000"')}
    <label>Subir un MP3 autorizado<input name="audio" type="file" accept="audio/mpeg,.mp3"></label>
    ${field('position', 'Orden', track.position ?? 99, 'type="number" min="1" required')}
    ${checkbox('enabled', 'Pista activa', track.enabled ?? true)}
    ${actions(button('Guardar pista') + (track.id && !track.initial ? `<button type="button" class="button secondary" data-initial="${track.id}">Usar como pista inicial</button>` : '') +
       (track.id ? `<button type="button" class="button secondary" data-delete-track="${track.id}">Eliminar pista</button>` : ''))}
    </fieldset></form>`;
}

function resultsFor(data, category) {
  const counts = new Map(data.results.filter(result => result.category_id === category.id).map(result => [result.nominee_id, Number(result.votes)]));
  const ordered = category.nominees.filter(n => n.active !== false).map(n => ({ ...n, votes: counts.get(n.id) ?? 0 })).sort((a, b) => b.votes - a.votes);
  const total = ordered.reduce((sum, r) => sum + r.votes, 0);
  const first = ordered[0]?.votes ?? 0;
  return {
    total,
    winners: first ? ordered.filter(r => r.votes === first) : [],
    rows: ordered.map((r, index) => ({
      ...r, rank: ordered.findIndex(other => other.votes === r.votes) + 1,
      tie: ordered.some((other, i) => i !== index && other.votes === r.votes),
      percent: total ? Math.round(r.votes * 1000 / total) / 10 : 0
    }))
  };
}

function resultsView(data, state) {
  return `<section class="panel"><div class="admin-section-head"><h2>Resultados por categoría</h2>
    ${actions('<button id="results-export" class="button secondary">Exportar resultados en CSV</button><a href="#ceremonia" class="button primary">Modo ceremonia →</a>')}</div>
    ${simulation ? '<p class="notice">Cifras ilustrativas. Usa una base de pruebas para ensayar con resultados reales de prueba.</p>' : ''}
    ${state.categories.filter(c => c.active).map(category => {
      const result = resultsFor(data, category);
      const published = state.published.some(p => p.category_id === category.id);
      return `<details class="results-details"><summary>${esc(category.title)} <span>${result.total} votos${published ? ' · Publicado' : ''}</span></summary>
        <div class="result-rows">${result.rows.map(row => `<div class="result-row">
          ${portrait(row, category.kind)}<div><strong>${esc(row.name)}</strong><small>Puesto ${row.rank}${row.tie ? ' · empate' : ''}</small>
          <progress aria-label="Porcentaje de votos" value="${row.percent}" max="100"></progress></div>
          <span>${row.votes} · ${row.percent}%</span></div>`).join('')}</div>
        <button type="button" class="button secondary" data-publish="${category.id}" ${published || !result.total || state.open || simulation ? 'disabled' : ''}>Publicar ganador o empate</button>
      </details>`;
    }).join('')}</section>`;
}

function content(tab, data, state) {
  switch (tab) {
    case 'resumen': return summary(data, state);
    case 'participantes': return participantsView(state);
    case 'padron': return rosterView(data, state);
    case 'categorias': return catalogView(state);
    case 'recuerdos': return `<section class="panel"><h2>Recuerdos de la galería</h2><details><summary>Agregar fotografía</summary>${memoryForm({})}</details>
      ${data.photos.map(photo => `<details><summary>${esc(photo.caption || photo.path)} <span>${photo.approved ? 'Aprobada' : 'Pendiente'}</span></summary>
        ${photo.image ? `<img class="admin-memory" src="${esc(photo.image)}" alt="Vista previa del recuerdo">` : ''}${memoryForm(photo)}</details>`).join('')}</section>`;
    case 'musica': return `<section class="panel"><h2>Música ambiental</h2><p>Agrega música propia o autorizada. YouTube se reproduce mediante su reproductor oficial cuando el video admite inserción.</p>
      <form id="music-setting"><fieldset ${simulation ? 'disabled' : ''}>${checkbox('music_enabled', 'Activar música ambiental', data.settings.music_enabled)}
      ${button('Guardar configuración')}</fieldset></form>
      <details><summary>Agregar pista</summary>${musicForm({})}</details>
      ${data.tracks.map(track => `<details><summary>${esc(track.title)} <span>${track.initial ? 'Inicial · ' : ''}${track.enabled ? 'Activa' : 'Inactiva'}</span></summary>${musicForm(track)}</details>`).join('')}</section>`;
    case 'resultados': return resultsView(data, state);
    case 'auditoria': return `<section class="panel"><h2>Actividad administrativa reciente</h2>
      ${table(['Fecha (Lima)', 'Cuenta', 'Recurso', 'Operación'], data.records.map(record =>
        [fmtDate(record.recorded_at), record.actor, record.entity, record.operation].map(esc)))}</section>`;
    default: return '';
  }
}

async function uploadImage(file, bucket, max) {
  if (!file?.size) return '';
  const format = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }[file.type];
  if (!format || file.size > max * 1024 * 1024) throw new Error(`Usa WebP, JPEG o PNG de hasta ${max} MB.`);
  const bitmap = await createImageBitmap(file);
  bitmap.close();
  const path = crypto.randomUUID() + '.' + format;
  unwrap(await db.storage.from(bucket).upload(path, file, { contentType: file.type }));
  return path;
}

async function withUpload(bucket, upload, save) {
  const path = await upload();
  try {
    await save(path);
  } catch (error) {
    if (path) {
      try { await db.storage.from(bucket).remove([path]); } catch { /* The upload can be removed from Storage later. */ }
    }
    throw error;
  }
}

async function saveRow(tableName, id, values, key = 'id') {
  unwrap(await (id ? db.from(tableName).update(values).eq(key, id) : db.from(tableName).insert(values)).select().single());
}

function editForm(root, selector, task, refresh, confirm = '') {
  $$(selector, root).forEach(form => {
    form.onsubmit = event => {
      event.preventDefault();
      const values = read(form);
      const save = () => void busy(form, async () => {
        await task(form, values);
        await refresh();
      });
      if (confirm) modal('Confirmar cambio', `<p>${esc(confirm)}</p>`, save, 'Guardar cambio');
      else save();
    };
  });
}

function guarded(button, prompt, action, refresh) {
  button.onclick = () => modal('Confirmar acción', `<p>${esc(prompt)}</p>`, () => {
    void busy(button.parentElement, async () => {
      await action();
      await refresh();
    });
  });
}

function bindParticipants(root, data, state, refresh) {
  const filter = $('#participants-filter', root);
  let visible = data.people;
  function draw() {
    const input = read(filter);
    const search = String(input.search).trim().toLowerCase();
    visible = data.people.filter(p => {
      if (input.area && p.area_id !== Number(input.area)) return false;
      if (search && !`${p.name ?? ''} ${p.email ?? ''}`.toLowerCase().includes(search)) return false;
      if (input.status === 'verified') return p.verified;
      if (input.status === 'unauthorized') return !p.authorized;
      if (input.status === 'participated') return p.completed > 0;
      return input.status !== 'pending' || p.completed === 0;
    });
    const holder = $('#participant-table', root);
    holder.innerHTML = table([...participantHeaders, 'Perfil'], visible.map(p => [
      ...personRow(p, state).map(esc),
      p.profile_id ? `<details><summary>Corregir</summary><form data-profile="${esc(p.profile_id)}">
        ${field('first_name', 'Nombres', p.first_name, 'required maxlength="80"')}
        ${field('last_name', 'Apellidos', p.last_name, 'required maxlength="80"')}
        <label>Área<select name="area_id" required>${areaOptions(state.areas, p.area_id)}</select></label>
        ${button('Guardar perfil')}</form></details>` : '—'
    ]));
    editForm(holder, '[data-profile]', async (form, f) => {
      await saveRow('profiles', form.dataset.profile, {
        first_name: f.first_name.trim(), last_name: f.last_name.trim(), area_id: Number(f.area_id)
      });
    }, refresh, 'Si corriges el área, actualiza también la autorización correspondiente en el padrón.');
  }
  filter.oninput = draw;
  on('#export-participants', () => csvDownload('participacion-180dc.csv', participantHeaders, visible.map(p => personRow(p, state))), root);
  draw();
}

function bindRoster(root, data, state, refresh) {
  const filter = $('#roster-filter', root);
  function draw() {
    const query = filter.value.trim().toLowerCase();
    const list = $('#roster-list', root);
    const rows = data.roster.filter(r => `${r.email} ${r.full_name ?? ''}`.toLowerCase().includes(query));
    list.innerHTML = rows.length ? rows.slice(0, 100).map(row => `<details><summary>${esc(row.email)}${row.active ? '' : ' · Revocada'}</summary>
      ${rosterForm(row, state.areas)}</details>`).join('') : '<p>Sin coincidencias en el padrón.</p>';
    if (rows.length > 100) list.insertAdjacentHTML('beforeend', '<p>Filtra por nombre o correo para acotar los primeros 100 registros.</p>');
    editForm(list, '[data-roster]', saveRoster, refresh, 'Los cambios se aplican al acceso y a las futuras votaciones de este correo.');
  }
  async function saveRoster(form, values) {
    await saveRow('roster', form.dataset.roster, {
      email: values.email.trim().toLowerCase(), full_name: values.full_name.trim() || null,
      area_id: Number(values.area_id), active: values.active === 'on'
    }, 'email');
  }
  const add = $('[data-roster=""]', root);
  editForm(add.parentElement, '[data-roster]', saveRoster, refresh);
  filter.oninput = draw;
  draw();
  editForm(root, '[data-area]', async (form, f) => {
    await saveRow('areas', Number(form.dataset.area), { name: f.name.trim(), active: f.active === 'on' });
  }, refresh);
  editForm(root, '#roster-import', async (form, values) => {
    const result = await readRoster(values.roster, state.areas, data.roster);
    const target = $('#roster-preview', root);
    target.innerHTML = `<h3>Previsualización</h3><p>${result.valid.length} filas listas, ${result.ignored.length} existentes y ${result.errors.length} errores.</p>
      ${[...result.errors, ...result.ignored].length ? `<ul class="import-errors">${[...result.errors, ...result.ignored].map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      ${table(['Correo', 'Área', 'Nombre'], result.valid.map(row => [row.email, state.areas.find(a => a.id === row.area_id)?.name, row.full_name].map(esc)))}
      <button id="roster-commit" class="button primary" ${result.valid.length && !result.errors.length ? '' : 'disabled'}>Importar integrantes</button>`;
    guarded($('#roster-commit', target), 'Agrega los correos nuevos que figuran en la previsualización.', async () => {
      const count = await rpc('import_roster', { p_rows: result.valid });
      target.textContent = `${count} autorizaciones agregadas.`;
    }, refresh);
  }, async () => {});
}

function bindCatalog(root, refresh) {
  editForm(root, '[data-category-edit]', async (form, f) => {
    await saveRow('categories', Number(form.dataset.categoryEdit), {
      title: f.title.trim(), description: f.description.trim(), kind: f.kind, position: Number(f.position), active: f.active === 'on'
    });
  }, refresh, 'Confirma la edición del catálogo. La base verificará el estado de la votación y protegerá los votos existentes.');
  $$('[data-nominee-edit]', root).forEach(form => {
    form.elements.cover.onchange = event => {
      const preview = $('.crop-preview img', form);
      if (preview) preview.style.objectFit = event.target.checked ? 'cover' : 'contain';
    };
    form.elements.crop.oninput = event => {
      const preview = $('.crop-preview img', form);
      if (preview) preview.style.objectPosition = '50% ' + Number(event.target.value) + '%';
    };
  });
  editForm(root, '[data-nominee-edit]', async (form, f) => withUpload('nominee-photos', () => uploadImage(f.image, 'nominee-photos', 4), async path => {
    await saveRow('nominees', form.dataset.nomineeEdit, {
      category_id: Number(form.dataset.categoryId), name: f.name.trim(), description: f.description.trim(),
      area_label: f.area_label.trim() || null, photo: path || f.photo.trim() || null, crop: Number(f.crop), fit: f.cover === 'on' ? 'cover' : 'contain', active: f.active === 'on'
    });
  }), refresh, 'Guarda solo fotografías autorizadas. Las candidaturas con historial de votación tienen campos protegidos.');
}

function bindMedia(root, data, refresh, refreshMusic) {
  editForm(root, '[data-memory]', async (form, f) => withUpload('award-memories', () => uploadImage(f.image, 'award-memories', 6), async path => {
    const key = path || f.path.trim();
    if (!key) throw new Error('Indica un archivo o sube una fotografía.');
    if (f.approved === 'on' && !(await signedFiles('award-memories', [key])).get(key)) {
      throw new Error('Sube el archivo al bucket antes de aprobarlo.');
    }
    await saveRow('memories', Number(form.dataset.memory), {
      path: key, caption: f.caption.trim(), position: Number(f.position), approved: f.approved === 'on'
    });
  }), refresh, 'Si marcas la fotografía como autorizada, quedará visible para integrantes con acceso vigente.');
  $$('[data-delete-memory]', root).forEach(button => guarded(button, 'Retira el recuerdo de la galería.', async () => {
    unwrap(await db.from('memories').delete().eq('id', button.dataset.deleteMemory));
  }, refresh));
  editForm(root, '#music-setting', async (form, f) => {
    await saveRow('event_settings', 1, { music_enabled: f.music_enabled === 'on' });
    await refreshMusic();
  }, refresh);
  editForm(root, '[data-track]', async (form, f) => {
    const existing = data.tracks.find(t => t.id === Number(form.dataset.track));
    const upload = async () => {
      if (!f.audio?.size) return '';
      if (f.audio.type !== 'audio/mpeg' || f.audio.size > 15 * 1024 * 1024) throw new Error('El archivo debe ser MP3 y pesar hasta 15 MB.');
      const path = crypto.randomUUID() + '.mp3';
      unwrap(await db.storage.from('award-audio').upload(path, f.audio, { contentType: 'audio/mpeg' }));
      return path;
    };
    await withUpload('award-audio', upload, async path => {
      const direct = f.url.trim();
      const activePath = path || (!direct ? existing?.path : null) || null;
      const url = activePath ? `https://storage.invalid/${activePath}` : direct;
      if (!activePath && !/^https:\/\//i.test(url) && !(existing?.url === url && /^\/assets\/music-[12]\.mp3$/.test(url))) {
        throw new Error('Ingresa una URL HTTPS o selecciona un MP3.');
      }
      if (isYouTubeLink(url) && !youtubeVideoId(url)) throw new Error('Enlace de YouTube no compatible.');
      await saveRow('award_music', Number(form.dataset.track), {
        title: f.title.trim(), url, kind: youtubeVideoId(url) ? 'youtube' : 'audio', path: activePath,
        position: Number(f.position), enabled: f.enabled === 'on', initial: Boolean(existing?.initial && f.enabled === 'on')
      });
    });
    await refreshMusic();
  }, refresh);
  $$('[data-initial]', root).forEach(button => guarded(button, 'Selecciona esta pista como inicial para la gala.', async () => {
    await rpc('set_initial_track', { p_id: Number(button.dataset.initial) });
    await refreshMusic();
  }, refresh));
  $$('[data-delete-track]', root).forEach(button => guarded(button, 'Elimina la pista del catálogo compartido.', async () => {
    unwrap(await db.from('award_music').delete().eq('id', button.dataset.deleteTrack));
    await refreshMusic();
  }, refresh));
}

async function ceremonyView(root, state) {
  const data = await load('resultados', state);
  const categories = state.categories.filter(c => c.active);
  let chosen = categories[0];
  let phase = 'intro';
  let timer;
  let presentation = 0;
  function draw() {
    if (!root.isConnected) return;
    if (!chosen) {
      root.innerHTML = '<h1>Modo ceremonia</h1><p>No hay categorías activas.</p><a href="#administracion">Volver</a>';
      return;
    }
    const { winners, total } = resultsFor(data, chosen);
    const nominees = chosen.nominees.filter(n => n.active !== false);
    root.innerHTML = `<section class="ceremony">
      <div class="ceremony-dust gala-dust" aria-hidden="true">${dustMarkup(18)}</div>
      <div class="ceremony-controls"><a href="#administracion">← Administración</a>
      <label><span class="sr-only">Categoría</span><select id="ceremony-category">${categories.map((c, i) =>
        `<option value="${c.id}" ${c.id === chosen.id ? 'selected' : ''}>${number(i + 1)} · ${esc(c.title)}</option>`).join('')}</select></label>
      <button type="button" class="button secondary" id="fullscreen">Pantalla completa</button></div>
      <div class="ceremony-stage stage-${phase}">
      <div class="ceremony-spotlight" aria-hidden="true"></div>
      <p class="eyebrow"><i></i> ${simulation ? 'Ensayo con cifras ilustrativas' : '180DC Awards 2026'}</p>
      ${phase === 'winner' ? `<img class="ceremony-laurel" src="/assets/laurel-1.webp" alt=""><p class="winner-label">${winners.length > 1 ? 'Empate · Reconocimiento compartido' : 'Felicitaciones'}</p>
        <h1 tabindex="-1">${esc(chosen.title)}</h1>
        <div class="ceremony-winners">${winners.map(n => `<article>${portrait(n, chosen.kind)}<h2>${esc(n.name)}</h2></article>`).join('')}</div>
        <div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 41) % 100}%;--delay:${(i % 7) * 80}ms;--turn:${(i * 23) % 360}deg"></i>`).join('')}</div>`
        : `<img class="ceremony-laurel" src="/assets/laurel-${phase === 'nominees' ? '2' : '0'}.webp" alt=""><h1>${esc(chosen.title)}</h1>
        ${phase === 'nominees' ? `<div class="ceremony-nominees">${nominees.map((n, i) => `<article style="--reveal-step:${i}">${portrait(n, chosen.kind)}<strong>${esc(n.name)}</strong></article>`).join('')}</div>`
          : phase === 'reveal' ? `<p class="lead">Y el reconocimiento es para…</p>
            <div class="ceremony-countdown" role="status" aria-label="Cuenta regresiva">3</div>`
            : `<p class="lead">${esc(chosen.description)}</p>`}`}
      </div><div class="actions ceremony-actions">
      ${phase === 'intro' ? '<button id="show-nominees" class="button primary">Presentar nominados →</button>' : ''}
      ${phase === 'nominees' ? `<button id="reveal" class="button primary" ${total && (simulation || !state.open) ? '' : 'disabled'}>Revelar reconocimiento ✦</button>
        ${!total ? '<p>Sin votos válidos.</p>' : state.open && !simulation ? '<p>Cierra la votación antes de revelar.</p>' : ''}` : ''}
      ${phase === 'winner' ? '<button id="restart-ceremony" class="button secondary">Volver a presentar</button>' : ''}
      </div></section>`;
    $('#ceremony-category', root).onchange = event => {
      clearTimeout(timer);
      presentation++;
      chosen = categories.find(c => c.id === Number(event.target.value));
      phase = 'intro';
      draw();
    };
    on('#fullscreen', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await root.requestFullscreen();
      } catch (error) { outputError(error); }
    }, root);
    on('#show-nominees', () => { phase = 'nominees'; draw(); }, root);
    on('#reveal', async event => {
      const button = event.currentTarget;
      const token = ++presentation;
      button.disabled = true;
      try {
        if (!simulation && await rpc('voting_status')) throw new Error('Cierra la votación antes de revelar.');
        if (!root.isConnected || token !== presentation) return;
        function revealWinner() {
          phase = 'winner';
          draw();
          $('.stage-winner h1', root)?.focus({ preventScroll: true });
        }
        if (!motionAllowed()) return revealWinner();
        phase = 'reveal';
        draw();
        let seconds = 3;
        function tick() {
          if (!root.isConnected || token !== presentation) return;
          if (--seconds === 0 || !motionAllowed()) return revealWinner();
          const countdown = $('.ceremony-countdown', root);
          countdown.textContent = seconds;
          timer = setTimeout(tick, 850);
        }
        timer = setTimeout(tick, 850);
      } catch (error) {
        if (token !== presentation || !root.isConnected) return;
        outputError(error);
        button.disabled = false;
      }
    }, root);
    on('#restart-ceremony', () => { phase = 'intro'; draw(); }, root);
  }
  draw();
}

export async function mountAdmin(root, { ceremony, state, refreshCatalog, refreshMusic }) {
  if (ceremony) return ceremonyView(root, state);
  let revision = 0;
  async function draw(tab, message = '') {
    const token = ++revision;
    adminTab = tab;
    root.innerHTML = `<div class="admin-heading"><div><p class="eyebrow"><i></i> Talent &amp; Culture · TICS</p><h1>Administración</h1></div>
      <a class="button secondary" href="#ceremonia">Modo ceremonia →</a></div>
      <nav class="admin-tabs" aria-label="Administración">${Object.entries(sections).map(([id, title]) => `<button type="button" data-tab="${id}" ${tab === id ? 'aria-current="page"' : ''}>${title}</button>`).join('')}</nav>
      ${simulation ? '<p class="notice">Panel de demostración con datos ilustrativos y edición deshabilitada.</p>' : ''}
      <div id="admin-body" aria-live="polite"><p>Cargando…</p></div>`;
    $$('[data-tab]', root).forEach(button => {
      button.onclick = () => void draw(button.dataset.tab);
    });
    try {
      const data = await load(tab, state);
      if (token !== revision || !root.isConnected) return;
      const body = $('#admin-body', root);
      if (tab === 'visual') {
        await mountVisualSettings(body, data.visual, uploadImage);
        return;
      }
      body.innerHTML = `${message ? `<p class="notice success">${esc(message)}</p>` : ''}${content(tab, data, state)}`;
      const refresh = async () => {
        await refreshCatalog();
        state.open = await rpc('voting_status');
        if (root.isConnected && token === revision) await draw(tab, 'Cambios guardados.');
      };
      if (tab === 'resumen') {
        editForm(body, '#settings-form', async (form, values) => {
          await saveRow('event_settings', 1, {
            voting_open: values.voting_open === 'on', opens_at: toIso(values.opens_at), closes_at: toIso(values.closes_at)
          });
        }, refresh, 'La configuración actualizará la disponibilidad de la votación para todo el equipo.');
      }
      if (tab === 'participantes') bindParticipants(body, data, state, refresh);
      if (tab === 'padron') bindRoster(body, data, state, refresh);
      if (tab === 'categorias') bindCatalog(body, refresh);
      if (tab === 'musica' || tab === 'recuerdos') bindMedia(body, data, refresh, refreshMusic);
      if (tab === 'resultados') {
        on('#results-export', () => csvDownload('resultados-180dc.csv', ['Categoría', 'Candidatura', 'Votos', 'Porcentaje', 'Puesto', 'Empate'],
          state.categories.filter(c => c.active).flatMap(c => resultsFor(data, c).rows.map(n => [c.title, n.name, n.votes, n.percent, n.rank, yesNo(n.tie)]))), body);
        $$('[data-publish]', body).forEach(button => guarded(button, 'Esta publicación es definitiva. Mostrará la candidatura ganadora y todos los empates en primer lugar.', async () => {
          await rpc('publish_category', { p_category: Number(button.dataset.publish) });
        }, refresh));
      }
    } catch (error) {
      if (token === revision && root.isConnected) $('#admin-body', root).innerHTML = `<p class="notice" role="alert">${esc(error.message)}</p>`;
    }
  }
  await draw(adminTab);
}
