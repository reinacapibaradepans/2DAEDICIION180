import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/playfair-display/latin-500.css';
import '@fontsource/playfair-display/latin-500-italic.css';
import './style.css';
import './gala.css';
import { refreshBackground } from './event-background.js';
import { installAtmosphere, motionAllowed, observeGalaEntries } from './gala-effects.js';
import { db, initialAwardCallback, simulation, demoMedia, demoCatalog, initialTracks, selectAreas, ballot, memories, musicCatalog, unwrap, rpc, clearSignedMedia } from './api.js';
import { $, $$, on, esc, kindLabels, number, safeUrl, portrait, modal, busy, outputError } from './ui.js';
import { beginMusic, replaceTracks } from './music.js';
import { awardLinkRedirect, magicLinkProblem, sessionFromAwardLink, RESEND_DELAY_MS } from './magic-link.js';

const app = $('#app');
const state = {
  ready: false, failure: '', user: null, profile: null, admin: false, member: false,
  open: false, categories: simulation ? demoCatalog() : [], areas: [], votes: new Map(), selected: null,
  saved: null, saving: false, gallery: [], published: [], recovery: false
};

const names = {
  inicio: 'Inicio', nominaciones: 'Nominaciones', votaciones: 'Votaciones', recuerdos: 'Recuerdos 2026', perfil: 'Mi perfil',
  acceso: 'Ingresar', registro: 'Ingresar', 'acceso-admin': 'Acceso administrativo', recuperar: 'Recuperar acceso', resultados: 'Ganadores', administracion: 'Administración'
};
const defaultRoute = 'inicio';
let current = '';
let requestId = 0;
let adminModule;
let authGeneration = 0;
let checkingAdminPassword = false;
let magicBusy = false;
let resendTimer;
const resendAfter = new Map();
let magicForm = { email: '', area: '', needsNames: false, sent: false, notice: '' };

function route() {
  const [section, id] = location.hash.slice(1).split('/');
  const allowed = [...Object.keys(names), 'gracias', 'contrasena', 'ceremonia'];
  return { section: allowed.includes(section) ? section : defaultRoute, id: Number(id) };
}

function go(path, { replace = false } = {}) {
  if (location.hash === '#' + path) return void prepare();
  if (replace) {
    history.replaceState(null, '', '#' + path);
    void prepare();
  } else location.hash = path;
}
const activeCats = () => state.categories.filter(category => category.active);
const activeNominees = category => category.nominees.filter(n => n.active !== false);
const completedCount = () => activeCats().filter(category => state.votes.has(category.id)).length;
const entryPath = () => state.user || simulation ? 'votaciones' : 'acceso';

function header(section) {
  const items = ['inicio', 'nominaciones', 'votaciones', 'recuerdos', 'perfil'];
  if (state.published.length) items.push('resultados');
  if (state.admin || simulation) items.push('administracion');
  return `<header class="site-header"><div class="header-inner">
    <a class="brand" href="#inicio" aria-label="180 Degrees Consulting Arequipa, inicio">
      <img src="/assets/180dc-horizontal-blanco.svg" alt="180 Degrees Consulting"><span>AREQUIPA</span>
    </a>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menú <span aria-hidden="true">☰</span></button>
    <nav id="site-nav" class="site-nav" aria-label="Navegación principal">${items.map(page =>
      `<a href="#${page}" ${page === section ? 'aria-current="page"' : ''}>${names[page]}</a>`).join('')}</nav>
    ${state.user ? '<button class="button secondary header-auth" id="logout">Cerrar sesión</button>' :
      '<a class="button secondary header-auth" href="#acceso">Ingresar <span aria-hidden="true">→</span></a>'}
    </div></header>`;
}

function footer() {
  return `<footer class="site-footer"><div>
    <a href="#inicio"><img src="/assets/180dc-simbolo-verde.svg" alt=""> <span>180 Degrees Consulting <small>Arequipa · Talent &amp; Culture</small></span></a>
    <button class="text-button" data-privacy>Aviso de privacidad</button></div></footer>`;
}

function home() {
  return `<section class="hero">
    <div class="hero-copy">
      <p class="eyebrow"><i></i> Talent &amp; Culture <span>·</span> Arequipa</p>
      <h1 aria-label="180DC Awards 2026"><span class="hero-title-brand">180DC</span><span class="hero-title-edition"><em>Awards</em> <small>2026</small></span></h1>
      <p class="hero-tagline">Celebramos el talento.<br>Reconocemos el impacto.</p>
      <p class="hero-description">Un año de desafíos, aprendizajes, crecimiento y grandes personas que hicieron posible nuestro impacto.</p>
      <div class="actions"><a class="button primary" id="begin" href="#${entryPath()}">Comenzar experiencia <span aria-hidden="true">→</span></a>
      <a class="button secondary" href="#recuerdos">Revive nuestros recuerdos <span aria-hidden="true">→</span></a></div>
    </div>
    <div class="hero-emblem" aria-hidden="true">
      <div class="emblem-orbit"></div><div class="emblem-light"></div><div class="emblem-star">✦</div><i class="emblem-spark spark-left"></i><i class="emblem-spark spark-right"></i>
      <img class="hero-laurel" src="/assets/laurel-1.webp" alt="" fetchpriority="high">
      <div class="hero-seal"><img src="/assets/180dc-simbolo-verde.svg" alt=""><span>GALA DE RECONOCIMIENTO</span></div>
      <div class="emblem-caption"><i></i><span>180 DEGREES CONSULTING AREQUIPA</span><i></i></div>
    </div>
  </section>
  <section class="home-index" aria-label="Explora la gala">
    <a href="#nominaciones"><div><strong>Nominaciones</strong><small>Conoce a quienes marcaron el año</small></div><b aria-hidden="true">→</b></a>
    <a href="#votaciones"><div><strong>Votaciones</strong><small>Participa en los reconocimientos</small></div><b aria-hidden="true">→</b></a>
    <a href="#recuerdos"><div><strong>Recuerdos 2026</strong><small>Revive los momentos del equipo</small></div><b aria-hidden="true">→</b></a>
  </section>`;
}

function statusActions() {
  if (!db && !simulation) return '<div class="panel"><p>La plataforma necesita la configuración de Supabase para habilitar el registro y la votación.</p><a href="#inicio">Volver al inicio</a></div>';
  if (!state.user) return '<div class="actions"><a class="button primary" href="#acceso">Ingresar con correo</a></div>';
  return '<p class="notice">Tu correo debe estar confirmado y tu autorización en el padrón debe estar vigente. Comunícate con Talent &amp; Culture si necesitas corregir tus datos.</p>';
}

function nominationTabs(categories, selected) {
  return `<nav class="category-list" aria-label="Categorías">${categories.map((c, i) =>
    `<a href="#nominaciones/${c.id}" ${c.id === selected.id ? 'aria-current="page"' : ''}>
    <span>${number(i + 1)}</span><strong>${esc(c.title)}</strong><b aria-hidden="true">→</b></a>`).join('')}</nav>`;
}

function nomineeCard(n, category, { selectable = false, selected = false, disabled = false } = {}) {
  const content = `${portrait(n, category.kind)}<div class="nominee-copy"><h3>${esc(n.name)}</h3>
    ${n.area_label ? `<span class="area-tag">${esc(n.area_label)}</span>` : ''}${n.description ? `<p>${esc(n.description)}</p>` : ''}</div>`;
  return selectable
    ? `<label class="nominee choice ${selected ? 'chosen' : ''}">
      <input type="radio" name="nominee" value="${esc(n.id)}" ${selected ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      <span class="radio-dot" aria-hidden="true"></span>${content}</label>`
    : `<article class="nominee">${content}</article>`;
}

function nominations(id) {
  const categories = activeCats();
  const category = categories.find(c => c.id === id) ?? categories[0];
  return `<section class="inner-page">
    <div class="page-title"><p class="eyebrow"><i></i> Reconocimientos 2026</p><h1>Nominaciones</h1></div>
    ${category ? `<div class="nominations-layout">${nominationTabs(categories, category)}<div>
    <p class="eyebrow">${kindLabels[category.kind]}</p><h2>${esc(category.title)}</h2><p class="lead">${esc(category.description)}</p>
    ${activeNominees(category).length ? `<div class="nominee-grid">${activeNominees(category).map(n => nomineeCard(n, category)).join('')}</div>`
      : `<p>El listado de candidaturas está disponible para integrantes autorizados.</p>${statusActions()}`}
    </div></div>` : '<p>El catálogo está pendiente de configuración.</p>'}
    </section>`;
}

function progress(value, total, label) {
  return `<div class="progress-summary"><span>${esc(label)}</span><strong>${value} / ${total}</strong></div>
    <progress aria-label="${esc(label)}" value="${value}" max="${Math.max(total, 1)}"></progress>`;
}

function votePage(id) {
  const categories = activeCats();
  if (!simulation && !state.member) return `<section class="inner-page compact">
    <p class="eyebrow"><i></i> Votaciones</p><h1>Tu voz cuenta.</h1>
    <p class="lead">Accede con el correo y el área que figuran en el padrón de 180DC Arequipa.</p>${statusActions()}</section>`;
  const firstPending = categories.find(c => !state.votes.has(c.id));
  const category = categories.find(c => c.id === id) ?? firstPending ?? categories[0];
  if (!category) return '<section class="inner-page"><h1>Votaciones</h1><p>Las categorías estarán disponibles cuando se configure el evento.</p></section>';
  const index = categories.indexOf(category);
  const voted = state.votes.get(category.id);
  const previous = categories[index - 1];
  const next = categories[index + 1];
  return `<section class="inner-page ballot">
    ${progress(completedCount(), categories.length, 'Categorías votadas')}
    <p class="eyebrow"><i></i> Categoría ${number(index + 1)} de ${number(categories.length)} · ${kindLabels[category.kind]}</p>
    <h1>${esc(category.title)}</h1><p class="lead">${esc(category.description)}</p>
    ${voted ? `<div class="notice success ${state.saved === category.id ? 'vote-saved' : ''}" role="status"><span class="vote-seal" aria-hidden="true">✓</span> ${simulation ? 'Voto de demostración' : 'Voto registrado'} · ${esc(category.nominees.find(n => n.id === voted)?.name ?? '')}</div>`
      : !state.open ? '<div class="notice">La votación está cerrada. Puedes recorrer las categorías.</div>' : '<p class="ballot-instruction">Selecciona una candidatura para confirmar tu voto.</p>'}
    <form id="vote-form" data-category="${category.id}">
      <div class="nominee-grid">${activeNominees(category).map(n => nomineeCard(n, category, {
        selectable: true, selected: (voted ?? state.selected) === n.id, disabled: Boolean(voted) || !state.open || state.saving
      })).join('')}</div>
      <div class="ballot-actions actions">
        ${previous ? `<a class="button secondary" href="#votaciones/${previous.id}">← Anterior</a>` : '<a class="button secondary" href="#nominaciones">Nominaciones</a>'}
        <button class="button primary" type="submit" ${!state.selected || voted || !state.open || state.saving ? 'disabled' : ''}>${state.saving ? 'Registrando…' : 'Confirmar mi voto'}</button>
        <a class="button secondary" href="${next ? '#votaciones/' + next.id : '#gracias'}">${next ? (voted ? 'Siguiente' : 'Omitir') : 'Ver mi participación'} →</a>
      </div>
    </form>
    <nav class="steps" aria-label="Ir a categoría">${categories.map((item, i) => `<a href="#votaciones/${item.id}" ${i === index ? 'aria-current="step"' : ''}
      aria-label="Categoría ${i + 1}${state.votes.has(item.id) ? ', votada' : ''}" class="${state.votes.has(item.id) ? 'complete' : ''}">${state.votes.has(item.id) ? '✓' : number(i + 1)}</a>`).join('')}</nav>
    </section>`;
}

function checklist() {
  const categories = activeCats();
  return `<ul class="checklist">${categories.map(c => `<li><span>${esc(c.title)}</span><strong>${state.votes.has(c.id) ? 'Votada' : `<a href="#votaciones/${c.id}">Pendiente →</a>`}</strong></li>`).join('')}</ul>`;
}

function profile() {
  if (!state.user && !simulation) return `<section class="inner-page compact"><h1>Mi perfil</h1>${statusActions()}</section>`;
  const p = state.profile ?? (simulation ? { first_name: 'Alex', last_name: 'Demo', areas: { name: 'Talent & Culture' } } : null);
  return `<section class="inner-page compact"><p class="eyebrow"><i></i> Mi perfil</p>
    <h1>${p ? `¡Te damos la bienvenida, ${esc(p.first_name)}!` : 'Tu participación'} </h1>
    ${p ? `<dl class="profile-details">
      <div><dt>Nombre</dt><dd>${esc(p.first_name + ' ' + p.last_name)}</dd></div>
      <div><dt>Correo</dt><dd>${esc(state.user?.email ?? 'alex@example.com')}</dd></div>
      <div><dt>Área</dt><dd>${esc(p.areas?.name ?? 'Consulta con Talent & Culture')}</dd></div>
      <div><dt>Verificación</dt><dd>${simulation ? 'Perfil de ejemplo' : (state.user.email_confirmed_at ? 'Correo confirmado' : 'Correo sin confirmar')}</dd></div>
      <div><dt>Autorización</dt><dd>${state.member || simulation ? 'Habilitada' : 'Pendiente'}</dd></div>
      <div><dt>Participación</dt><dd>${completedCount() ? 'Iniciada' : 'Pendiente'}</dd></div>
    </dl>` : statusActions()}
    ${progress(completedCount(), activeCats().length, 'Progreso de votación')}
    ${checklist()}<a class="button primary" href="#votaciones">Ir a votaciones →</a></section>`;
}

function thanks() {
  const total = activeCats().length;
  const complete = completedCount();
  return `<section class="inner-page thanks">
    <img src="/assets/laurel-0.webp" alt="">
    <div><p class="eyebrow"><i></i> ${total && complete === total ? 'Participación completa' : 'Resumen de participación'}</p>
    <h1>Gracias por ser parte de nuestra historia.</h1>
    <p class="lead">Cada reconocimiento refleja el compromiso, la dedicación y las experiencias que hemos construido juntos.</p>
    ${progress(complete, total, 'Categorías votadas')}
    <p>${total - complete} categorías pendientes</p>
    ${checklist()}<div class="actions"><a class="button primary" href="#inicio">Regresar al inicio</a><a class="button secondary" href="#recuerdos">Recuerdos 2026 →</a></div></div>
  </section>`;
}

function gallery() {
  return `<section class="inner-page memories"><div class="page-title"><p class="eyebrow"><i></i> Recuerdos 2026</p>
    <h1>Momentos que merecen ser recordados</h1>
    <p class="lead">Porque antes de reconocer nuestros logros, recordamos a las personas y experiencias que hicieron posible este camino.</p></div>
    ${state.gallery.length ? `<section class="memory-carousel" aria-label="Carrusel de recuerdos">
      <div class="gallery-tools"><p class="gallery-position" aria-live="polite">1 / ${state.gallery.length}</p>
        <div class="actions"><button class="button secondary" type="button" data-gallery-prev aria-label="Recuerdo anterior">←</button>
        <button class="button secondary" type="button" data-gallery-next aria-label="Recuerdo siguiente">→</button></div>
      </div>
      <div class="gallery" tabindex="0" aria-label="Fotografías de Recuerdos 2026">${state.gallery.map((entry, index) =>
      `<figure><button type="button" class="gallery-photo" data-photo="${index}" aria-label="Ampliar recuerdo ${index + 1}">
        <img src="${esc(safeUrl(entry.image))}" alt="Fotografía del equipo de 180DC Arequipa" loading="lazy"><span aria-hidden="true">→</span>
      </button>${entry.caption ? `<figcaption>${esc(entry.caption)}</figcaption>` : ''}</figure>`).join('')}</div></section>`
      : `<div class="gallery-placeholder"><img src="/assets/laurel-0.webp" alt=""><div><h2>Recuerdos del equipo</h2>
        <p>${simulation || state.member ? 'La galería se encuentra pendiente de fotos aprobadas.' : 'Inicia sesión con una cuenta autorizada para ver la galería del equipo.'}</p>
        ${!simulation && !state.user && db ? '<a class="button secondary" href="#acceso">Iniciar sesión</a>' : ''}</div></div>`}
    <p class="gallery-signoff">Lo mejor de nuestra historia<br><em>aún está por escribirse.</em></p></section>`;
}

function published() {
  return `<section class="inner-page"><div class="page-title"><p class="eyebrow"><i></i> Gala 2026</p><h1>Ganadores</h1></div>
    ${state.published.length ? `<div class="winner-grid">${state.published.map(item => `<article class="panel"><h2>${esc(item.category_title)}</h2>
      ${item.winners.length > 1 ? '<p>Empate</p>' : ''}<ul>${item.winners.map(w => `<li>${esc(w.name)}</li>`).join('')}</ul></article>`).join('')}</div>`
      : '<p>Todavía no se han publicado ganadores.</p>'}</section>`;
}

function participantAccess() {
  return `<section class="inner-page auth-layout">
    <div class="auth-intro"><p class="eyebrow"><i></i> Talent &amp; Culture</p><h1>Tu voto cuenta</h1>
      <p class="lead">Ingresa con tu correo autorizado para participar</p>
      <p>Sin contraseñas. Sin aprobación manual</p>
      <img src="/assets/laurel-2.webp" alt=""></div>
    <div class="panel auth-panel">
      ${simulation ? '<p class="notice">Formulario de muestra. La demostración no envía correos.</p>' : ''}
      ${!db && !simulation ? '<p class="notice">El acceso requiere configurar Supabase.</p>' : ''}
      <p id="magic-notice" class="notice" role="status" tabindex="-1" ${magicForm.notice ? '' : 'hidden'}>${esc(magicForm.notice)}</p>
      <form id="auth-form" data-mode="magic">
        <fieldset ${state.ready && (db || simulation) ? '' : 'disabled'}>
          <label>Correo electrónico<input name="email" type="email" maxlength="254" required autocomplete="email" value="${esc(magicForm.email)}"></label>
          <label>Área<select name="area_id" required><option value="">Selecciona tu área</option>
            ${state.areas.filter(a => a.active).map(a => `<option value="${a.id}" ${String(a.id) === magicForm.area ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          ${magicForm.needsNames ? `<div class="form-split">
            <label>Nombres<input name="first_name" required maxlength="80" autocomplete="given-name"></label>
            <label>Apellidos<input name="last_name" required maxlength="80" autocomplete="family-name"></label>
          </div>` : ''}
          <p class="form-help">Al enviar el enlace, aceptas el aviso de privacidad.</p>
          <button class="text-button privacy-inline" data-privacy type="button">Leer aviso de privacidad</button>
          <button class="button primary" type="submit" ${simulation ? 'disabled' : ''}>Enviar enlace de acceso</button>
        </fieldset>
      </form>
      <div class="auth-links"><a href="#acceso-admin">Acceso administrativo</a>
      ${simulation ? '<a href="#perfil">Abrir perfil de ejemplo</a>' : ''}</div>
    </div></section>`;
}

function authPage(section) {
  if (section === 'acceso' || section === 'registro') return participantAccess();
  const login = section === 'acceso-admin';
  const recovery = section === 'contrasena';
  const title = login ? 'Acceso administrativo' : recovery ? 'Crea una nueva contraseña' : 'Recupera el acceso administrativo';
  return `<section class="inner-page auth-layout">
    <div class="auth-intro"><p class="eyebrow"><i></i> Talent &amp; Culture</p><h1>${title}</h1>
      <p class="lead">Usa el correo asociado a tu cuenta de administración.</p>
      <img src="/assets/laurel-2.webp" alt=""></div>
    <div class="panel auth-panel">
      <form id="auth-form" data-mode="${section}">
        <fieldset ${state.ready && db ? '' : 'disabled'}>
          ${!recovery ? '<label>Correo electrónico<input name="email" type="email" maxlength="254" required autocomplete="email"></label>' : ''}
          ${login || recovery ? `<label>Contraseña<input name="password" type="password" required minlength="${login ? 1 : 12}" maxlength="72" autocomplete="${login ? 'current-password' : 'new-password'}"></label>` : ''}
          ${recovery ? '<label>Confirmar contraseña<input name="confirmation" type="password" required minlength="12" maxlength="72" autocomplete="new-password"></label>' : ''}
          <button class="button primary" type="submit">${login ? 'Iniciar sesión' : recovery ? 'Guardar contraseña' : 'Enviar enlace'}</button>
        </fieldset>
      </form>
      <div class="auth-links">${login ? '<a href="#recuperar">Olvidé mi contraseña</a>' : '<a href="#acceso-admin">Volver al acceso administrativo</a>'}
      <a href="#acceso">Acceso de participantes</a></div>
    </div></section>`;
}

function privacy() {
  modal('Aviso de privacidad · 2026-1', `<div class="privacy-copy">
    <p>180 Degrees Consulting Arequipa registra tu nombre, correo, área, aceptación del aviso y categorías completadas para validar tu acceso, evitar votos duplicados y medir la participación.</p>
    <p>Tú puedes consultar tu perfil y tus votos. Talent &amp; Culture y TICS, mediante cuentas administrativas autorizadas, consultan la participación por identidad y área y los resultados agregados. La base de datos conserva la relación necesaria para garantizar un voto por categoría.</p>
    <p>El padrón, los perfiles y los votos de este evento se conservarán hasta 90 días después de la ceremonia para resolver incidencias. A continuación, la organización debe eliminarlos junto con las exportaciones identificables. Los resultados publicados podrán conservarse como memoria institucional.</p>
    <p>Contacta a Talent &amp; Culture de 180DC Arequipa por sus canales institucionales para ejercer tus derechos o solicitar una corrección de datos.</p></div>`);
}

function showStatus(text) {
  outputError(text);
}

function markup(section, id) {
  if (state.recovery && section !== 'contrasena') return authPage('contrasena');
  switch (section) {
    case 'nominaciones': return nominations(id);
    case 'votaciones': return votePage(id);
    case 'recuerdos': return gallery();
    case 'perfil': return profile();
    case 'gracias': return simulation || state.user ? thanks() : votePage();
    case 'resultados': return published();
    case 'acceso': case 'registro': case 'acceso-admin': case 'recuperar': return authPage(section);
    case 'contrasena': return state.recovery ? authPage(section) : authPage('recuperar');
    case 'administracion': case 'ceremonia': return state.admin || simulation
      ? '<section id="admin-area" class="inner-page"><p role="status">Cargando administración…</p></section>'
      : '<section class="inner-page compact"><h1>Acceso restringido</h1><p>Esta sección requiere una cuenta administrativa autorizada.</p><a class="button secondary" href="#inicio">Volver al inicio</a></section>';
    default: return home();
  }
}

function render({ updateAdmin = true } = {}) {
  const { section, id } = route();
  const ceremony = section === 'ceremonia' && (state.admin || simulation);
  document.body.classList.toggle('ceremony-route', ceremony);
  app.innerHTML = `${ceremony ? '' : header(section)}
    ${simulation ? '<div class="demo-banner">Modo demostración <span>·</span> Los votos de esta vista son simulados.</div>' : ''}
    <main id="contenido" tabindex="-1">
      ${state.failure ? `<div class="notice global-notice" role="alert">${esc(state.failure)}</div>` : ''}
      ${!state.ready ? '<p class="notice global-notice" role="status">Cargando la gala…</p>' : ''}
      <div class="notice global-notice" id="status" role="status" hidden></div>
      ${markup(section, id)}
    </main>${ceremony ? '' : footer()}`;
  bind();
  observeGalaEntries(app);
  if (updateAdmin && (section === 'administracion' || section === 'ceremonia') && (state.admin || simulation)) {
    const root = $('#admin-area');
    void (async () => {
      adminModule ??= await import('./admin.js');
      if (!root.isConnected) return;
      await adminModule.mountAdmin(root, { ceremony, state, go, refreshCatalog: refreshContent, refreshMusic });
    })().catch(error => {
      if (root.isConnected) root.innerHTML = `<h1>Administración</h1><p role="alert">${esc(error.message)}</p>`;
    });
  }
}

function demoVotes() {
  try { return new Map(Object.entries(JSON.parse(sessionStorage.getItem('awards-demo-votes') ?? '{}')).map(([id, vote]) => [Number(id), vote])); }
  catch { return new Map(); }
}

async function confirmVote(form) {
  const categoryId = Number(form.dataset.category);
  const nominee = state.selected;
  if (!nominee || state.saving || state.votes.has(categoryId) || !state.open) return;
  state.saving = true;
  render();
  let error;
  try {
    if (!simulation) {
      await rpc('cast_vote', { p_category: categoryId, p_nominee: nominee });
    }
    state.votes.set(categoryId, nominee);
    if (simulation) {
      try { sessionStorage.setItem('awards-demo-votes', JSON.stringify(Object.fromEntries(state.votes))); }
      catch { /* A simulated ballot still works for the current page. */ }
    }
    state.saved = categoryId;
  } catch (failure) {
    error = failure;
    try { await refreshVoteState(); } catch { state.open = false; }
  } finally {
    state.selected = null;
    state.saving = false;
    render();
    if (error) showStatus(error.message);
  }
}

function updateMagicButton(form) {
  clearTimeout(resendTimer);
  if (!form?.isConnected) return;
  const button = $('button[type=submit]', form);
  const email = form.elements.email.value.trim().toLowerCase();
  const remaining = (resendAfter.get(email) ?? 0) - Date.now();
  const sentForEmail = magicForm.sent && magicForm.email === email;
  button.disabled = magicBusy || simulation || remaining > 0;
  button.textContent = magicBusy ? 'Enviando…' : remaining > 0
    ? `Reenviar en ${Math.ceil(remaining / 1000)} s`
    : sentForEmail ? 'Reenviar enlace' : 'Enviar enlace de acceso';
  if (remaining > 0) resendTimer = setTimeout(() => updateMagicButton(form), Math.min(1000, remaining));
}

async function sendAwardLink(form) {
  if (magicBusy) return;
  const fields = Object.fromEntries(new FormData(form));
  const email = String(fields.email ?? '').trim().toLowerCase();
  const area = String(fields.area_id ?? '');
  if (!state.areas.some(item => String(item.id) === area && item.active)) return;
  if ((resendAfter.get(email) ?? 0) > Date.now()) return;
  const firstName = fields.first_name?.trim();
  const lastName = fields.last_name?.trim();
  if (magicForm.needsNames && (!firstName || !lastName)) {
    showStatus('Escribe tus nombres y apellidos completos.');
    return;
  }
  magicBusy = true;
  magicForm = { ...magicForm, email, area, sent: false, notice: '' };
  updateMagicButton(form);
  try {
    unwrap(await db.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: awardLinkRedirect(location.origin),
        shouldCreateUser: true,
        data: {
          area_id: Number(area), privacy_version: '2026-1',
          ...(firstName && lastName ? { first_name: firstName, last_name: lastName } : {})
        }
      }
    }));
    resendAfter.set(email, Date.now() + RESEND_DELAY_MS);
    magicForm = { ...magicForm, needsNames: false, sent: true,
      notice: 'Solicitud enviada. Revisa tu correo y la carpeta de spam para encontrar el enlace de acceso.' };
  } catch (error) {
    const problem = magicLinkProblem(error, Boolean(firstName && lastName));
    if (problem.cooldown) resendAfter.set(email, Date.now() + RESEND_DELAY_MS);
    magicForm = { ...magicForm, needsNames: magicForm.needsNames || Boolean(problem.needsNames), notice: problem.message };
  } finally {
    magicBusy = false;
    if (['acceso', 'registro'].includes(route().section)) {
      render();
      const active = $('#auth-form');
      if (magicForm.needsNames) active?.elements.first_name?.focus();
      else $('#magic-notice')?.focus();
    }
  }
}

async function authSubmit(event) {
  event.preventDefault();
  if (!db || !state.ready) return;
  const form = event.currentTarget;
  const mode = form.dataset.mode;
  if (mode === 'magic') return sendAwardLink(form);
  await busy(form, async () => {
    const fields = Object.fromEntries(new FormData(form));
    const email = fields.email?.trim().toLowerCase();
    if (mode === 'acceso-admin') {
      checkingAdminPassword = true;
      try {
        const result = unwrap(await db.auth.signInWithPassword({ email, password: fields.password }));
        if (!await rpc('is_admin')) {
          unwrap(await db.auth.signOut({ scope: 'local' }));
          await setUser(null);
          throw new Error('Usa el enlace de acceso para participar en la votación.');
        }
        await setUser(result.user);
        go('perfil');
      } finally {
        checkingAdminPassword = false;
      }
    } else if (mode === 'recuperar') {
      unwrap(await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' }));
      showStatus('Si el correo está registrado, recibirás un enlace de recuperación.');
    } else if (state.recovery && state.admin) {
      if (fields.password !== fields.confirmation) throw new Error('Las contraseñas no coinciden.');
      if (!/\p{L}/u.test(fields.password) || !/\d/.test(fields.password)) throw new Error('Incluye letras y números en la contraseña.');
      unwrap(await db.auth.updateUser({ password: fields.password }));
      state.recovery = false;
      await db.auth.signOut();
      go('acceso-admin', { replace: true });
      render();
      showStatus('Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
    }
  });
}

function lightbox(index) {
  const entry = state.gallery[index];
  if (!entry) return;
  modal(entry.caption || 'Recuerdo del equipo', `<img class="lightbox-image" src="${esc(safeUrl(entry.image))}" alt="Fotografía del equipo de 180DC Arequipa">
    <div class="lightbox-nav"><button class="button secondary" type="button" id="photo-prev">← Anterior</button>
    <span>${index + 1} / ${state.gallery.length}</span><button class="button secondary" type="button" id="photo-next">Siguiente →</button></div>`);
  on('#photo-prev', () => lightbox((index - 1 + state.gallery.length) % state.gallery.length));
  on('#photo-next', () => lightbox((index + 1) % state.gallery.length));
  $('#photo-next').focus();
  const dialog = $('#dialog');
  dialog.onkeydown = event => {
    if (!$('.lightbox-image', dialog) || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    lightbox((index + state.gallery.length + step) % state.gallery.length);
  };
}

function bindGallery() {
  const track = $('.memory-carousel .gallery');
  if (!track) return;
  const slides = $$('figure', track);
  const previous = $('[data-gallery-prev]');
  const next = $('[data-gallery-next]');
  const position = $('.gallery-position');
  let current = 0;
  let frame = 0;

  function update() {
    frame = 0;
    const atEnd = track.scrollWidth - track.clientWidth - track.scrollLeft <= 2 && track.scrollLeft > 2;
    current = atEnd ? slides.length - 1 : slides.reduce((closest, slide, index) =>
      Math.abs(slide.offsetLeft - track.scrollLeft) < Math.abs(slides[closest].offsetLeft - track.scrollLeft) ? index : closest, 0);
    const text = `${current + 1} / ${slides.length}`;
    if (position.textContent !== text) position.textContent = text;
    previous.disabled = current === 0;
    next.disabled = current === slides.length - 1;
  }

  function move(delta) {
    const limit = Math.max(0, track.scrollWidth - track.clientWidth);
    const reachable = index => Math.min(slides[index].offsetLeft, limit);
    let target = Math.min(slides.length - 1, Math.max(0, current + delta));
    // Narrow photos at the end may share the same final scroll position.
    while (target > 0 && delta < 0 && reachable(target) >= track.scrollLeft - 2) target--;
    track.scrollTo({ left: reachable(target), behavior: motionAllowed() ? 'smooth' : 'auto' });
  }

  previous.onclick = () => move(-1);
  next.onclick = () => move(1);
  track.onscroll = () => { if (!frame) frame = requestAnimationFrame(update); };
  track.onkeydown = event => {
    if (event.target !== track || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  };
  update();
}

function bind() {
  on('.menu-toggle', event => {
    const button = event.currentTarget;
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', open);
    $('#site-nav').classList.toggle('expanded', open);
  });
  on('#begin', beginMusic);
  on('.skip-link', event => {
    event.preventDefault();
    $('#contenido')?.focus();
  });
  on('#logout', async event => {
    await busy(event.currentTarget.parentElement, async () => {
      unwrap(await db.auth.signOut());
      state.recovery = false;
      await setUser(null);
      go('inicio');
    });
  });
  $$('[data-privacy]').forEach(button => { button.onclick = privacy; });
  const form = $('#auth-form');
  if (form) form.addEventListener('submit', authSubmit);
  if (form?.dataset.mode === 'magic') {
    form.elements.email.addEventListener('input', () => updateMagicButton(form));
    updateMagicButton(form);
  }
  $$('.gallery-photo').forEach(button => { button.onclick = () => lightbox(Number(button.dataset.photo)); });
  bindGallery();
  document.querySelectorAll('.portrait img').forEach(img => {
    img.addEventListener('error', () => { img.hidden = true; });
  });
  const vote = $('#vote-form');
  if (!vote) return;
  vote.onchange = event => {
    if (event.target.name !== 'nominee') return;
    state.selected = event.target.value;
    $$('.choice', vote).forEach(item => item.classList.toggle('chosen', $('input', item).checked));
    $('button[type=submit]', vote).disabled = false;
  };
  vote.onsubmit = event => {
    event.preventDefault();
    const category = state.categories.find(c => c.id === Number(vote.dataset.category));
    const nominee = category?.nominees.find(n => n.id === state.selected);
    if (!nominee) return;
    modal('Confirma tu voto', `<p>Elegiste a <strong>${esc(nominee.name)}</strong> en ${esc(category.title)}.</p>
      <p>Tu voto será definitivo una vez registrado.</p>`, () => void confirmVote(vote), 'Confirmar voto definitivo');
  };
}

async function refreshVoteState() {
  if (!db) return;
  state.open = Boolean(await rpc('voting_status'));
  state.votes = state.user ? new Map((await rpc('my_votes')).map(v => [v.category_id, v.nominee_id])) : new Map();
}

async function refreshContent() {
  const [categories, areas, winners] = await Promise.all([ballot(Boolean(state.user)), selectAreas(), db
    ? db.from('published_results').select('*').order('published_at').then(unwrap) : []]);
  Object.assign(state, { categories, areas, published: winners });
}
async function refreshMusic() {
  replaceTracks(await musicCatalog());
}

async function setUser(user) {
  const generation = ++authGeneration;
  if (user?.id !== state.user?.id) {
    clearSignedMedia();
    Object.assign(state, { profile: null, admin: false, member: false, categories: [], gallery: [], votes: new Map() });
  }
  state.user = user;
  if (user) {
    const [admin, member, profile] = await Promise.all([
      rpc('is_admin'), rpc('is_member'),
      db.from('profiles').select('*,areas(name)').eq('id', user.id).maybeSingle().then(unwrap)
    ]);
    if (generation !== authGeneration) return;
    Object.assign(state, { admin, member, profile });
  }
  if (generation !== authGeneration) return;
  await Promise.all([refreshContent(), refreshVoteState()]);
}

async function prepare() {
  const target = location.hash;
  const request = ++requestId;
  if (current !== target) state.selected = null;
  current = target;
  const { section } = route();
  const main = $('#contenido');
  if (main && document.activeElement !== main) main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (section === 'recuerdos' && !state.gallery.length) {
    try {
      const rows = await memories(Boolean(state.user));
      if (request !== requestId) return;
      state.gallery = rows;
    } catch (error) { if (request === requestId) state.failure = error.message; }
  }
  if (request !== requestId) return;
  if (state.ready && db && ['votaciones', 'perfil', 'nominaciones', 'recuerdos', 'resultados'].includes(section)) {
    try {
      if (section === 'votaciones' || section === 'perfil') await refreshVoteState();
      if (section === 'nominaciones' || section === 'votaciones' || section === 'resultados' || !state.categories.length) await refreshContent();
      if (section === 'recuerdos' && state.gallery.length) state.gallery = await memories(Boolean(state.user));
      state.failure = '';
    } catch (error) {
      state.open = false;
      state.failure = 'No se pudo actualizar el evento. ' + error.message;
    }
  }
  if (request === requestId) {
    render();
    $('#contenido')?.focus({ preventScroll: true });
  }
}

async function bootstrap() {
  if (simulation) {
    state.open = true;
    state.votes = demoVotes();
    state.areas = await selectAreas();
    replaceTracks(initialTracks);
    state.ready = true;
  } else if (db) {
    db.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        state.recovery = true;
        history.replaceState(null, '', '#contrasena');
        if (state.ready) void prepare();
      }
      if (!state.ready || checkingAdminPassword) return;
      if (event === 'SIGNED_OUT' || event === 'USER_UPDATED' ||
        (event === 'SIGNED_IN' && session?.user?.id !== state.user?.id)) {
        setTimeout(() => {
          void setUser(session?.user ?? null).then(() => render()).catch(error => {
            state.open = false;
            showStatus(error.message);
          });
        }, 0);
      }
    });
    try {
      const { session } = unwrap(await db.auth.getSession());
      if (initialAwardCallback && !sessionFromAwardLink(initialAwardCallback, session)) {
        magicForm.notice = 'El enlace venció, ya se usó o no es válido. Solicita otro enlace para ingresar.';
        history.replaceState(null, '', location.pathname + '#acceso');
      }
      await setUser(session?.user ?? null);
      if (initialAwardCallback && sessionFromAwardLink(initialAwardCallback, session)) {
        if (state.member) {
          history.replaceState(null, '', location.pathname + '#votaciones');
        } else {
          unwrap(await db.auth.signOut({ scope: 'local' }));
          await setUser(null);
          magicForm.notice = 'Tu correo se verificó, pero no tiene autorización vigente para votar.';
          history.replaceState(null, '', location.pathname + '#acceso');
        }
      }
      if (state.recovery && !state.admin) {
        state.recovery = false;
        unwrap(await db.auth.signOut({ scope: 'local' }));
        await setUser(null);
        magicForm.notice = 'Usa el enlace de acceso para participar en la votación.';
        history.replaceState(null, '', location.pathname + '#acceso');
      }
      void refreshMusic().catch(error => { showStatus(error.message); });
    } catch (error) {
      if (initialAwardCallback) history.replaceState(null, '', location.pathname + '#acceso');
      state.failure = 'No se pudo conectar con Supabase. La votación permanece deshabilitada.';
      state.open = false;
    } finally {
      state.ready = true;
    }
  } else {
    state.failure = 'Configuración pendiente. Conecta Supabase para habilitar la participación.';
    state.ready = true;
  }
  await prepare();
  if (db) setInterval(() => { void refreshMusic().catch(() => {}); }, 60000);
}

window.addEventListener('hashchange', () => void prepare());
if (demoMedia) document.documentElement.classList.add('has-demo-media');
installAtmosphere();
render({ updateAdmin: false });
void refreshBackground().catch(() => {});
void bootstrap().catch(error => {
  state.ready = true;
  state.open = false;
  state.failure = 'No se pudo iniciar la gala. ' + error.message;
  render();
});
