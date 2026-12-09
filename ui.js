export const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
);
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const on = (selector, callback, root = document) => {
  const element = $(selector, root);
  if (element) element.onclick = callback;
};

export const kindLabels = { person: 'Personas', phrase: 'Frases', moment: 'Momentos', team: 'Equipos' };
export const number = value => String(value).padStart(2, '0');

export function safeUrl(value) {
  if (/^\/(assets|demo-media)\/[a-z0-9/_.-]+$/i.test(value ?? '') && !value.includes('..')) return value;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function portrait(nominee, kind) {
  const initials = nominee.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  const src = safeUrl(nominee.image);
  const fallback = kind === 'person' ? esc(initials) : kind === 'phrase' ? '“' : '✦';
  return `<div class="portrait portrait--${esc(kind)}">
    <span aria-hidden="true">${fallback}</span>
    ${src ? `<img src="${esc(src)}" alt="" loading="lazy" style="object-position:50% ${Number(nominee.crop ?? 35)}%;object-fit:${nominee.fit === 'cover' ? 'cover' : 'contain'}">` : ''}
  </div>`;
}

export function modal(title, html, action, submitLabel = 'Confirmar') {
  const node = $('#dialog');
  node.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${html}
    <div class="actions dialog-actions"><button value="cancel" class="button secondary" autofocus>${action ? 'Cancelar' : 'Cerrar'}</button>
    ${action ? `<button value="confirm" class="button primary">${esc(submitLabel)}</button>` : ''}</div></form>`;
  node.returnValue = '';
  if (!node.open) node.showModal();
  node.onclose = () => {
    if (node.returnValue === 'confirm') action?.();
    node.replaceChildren();
  };
}

export function outputError(error) {
  const target = $('#status');
  if (!target) return;
  target.textContent = error?.message || String(error);
  target.hidden = false;
}

export async function busy(form, task, onError = outputError) {
  if (form.dataset.busy) return;
  const buttons = $$('button:not(:disabled)', form);
  form.dataset.busy = 'true';
  buttons.forEach(button => { button.disabled = true; });
  try {
    return await task();
  } catch (error) {
    onError(error);
  } finally {
    delete form.dataset.busy;
    buttons.forEach(button => { button.disabled = false; });
  }
}

export function csvDownload(filename, headers, rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: filename });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
