import { db, rpc, simulation } from './api.js';
import { BACKGROUND_BUCKET, ORIGINAL_BACKGROUND, backgroundUrl, refreshBackground } from './event-background.js';
import { $, $$ } from './ui.js';
import { dustMarkup } from './gala-effects.js';

const MAX_MB = 5;

function preview(label, size) {
  return `<figure><figcaption>${label}</figcaption><div class="visual-preview ${size}">
    <img alt="" hidden><div class="preview-dust" aria-hidden="true">${dustMarkup(8)}</div><div class="visual-preview-copy"><span class="eyebrow">180DC Awards 2026</span>
    <h3>Tu voto cuenta</h3><p>Ingresa con tu correo autorizado para participar</p></div>
  </div></figure>`;
}

async function localImage(file) {
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(file.type) || file.size > MAX_MB * 1024 * 1024) {
    throw new Error(`Usa una imagen WebP, JPEG o PNG de hasta ${MAX_MB} MB.`);
  }
  const bitmap = await createImageBitmap(file);
  bitmap.close();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

export async function mountVisualSettings(root, settings, uploadImage) {
  root.innerHTML = `<section class="panel"><h2>Personalización visual</h2>
    <p>Elige el fondo general de la página y revisa cómo se verá antes de guardar.</p>
    <div class="visual-layout">
      <form id="visual-form">
        <fieldset>
          <label>Imagen de fondo<input type="file" name="image" accept="image/webp,image/jpeg,image/png"></label>
          <p class="form-help">WebP, JPEG o PNG · Hasta ${MAX_MB} MB</p>
          <label><span id="visual-overlay-label">Intensidad de la capa verde oscura</span> <output name="percent" aria-hidden="true"></output>
            <input type="range" name="overlay" aria-labelledby="visual-overlay-label" min="75" max="100" step="1" value="${settings.overlay_percent}">
          </label>
          <label class="check"><input type="checkbox" name="particles" ${settings.particles_enabled ? 'checked' : ''}> Partículas doradas</label>
          <label><span id="visual-effects-label">Intensidad de los efectos</span> <output name="effectPercent" aria-hidden="true"></output>
            <input type="range" name="effects" aria-labelledby="visual-effects-label" min="0" max="100" step="1" value="${settings.effects_intensity}">
          </label>
          <div class="actions">
            <button type="submit" class="button primary">Guardar apariencia</button>
            <button type="button" class="button secondary" data-remove-background>Quitar imagen</button>
            <button type="button" class="button secondary" data-reset-background>Restaurar apariencia original</button>
          </div>
        </fieldset>
        <p class="notice" role="status" hidden></p>
      </form>
      <div class="visual-previews" aria-label="Vista previa del fondo">
        ${preview('Computadora', 'visual-preview-wide')}${preview('Celular', 'visual-preview-mobile')}
      </div>
    </div></section>`;
  const form = $('#visual-form', root);
  const fieldset = $('fieldset', form);
  fieldset.disabled = true;
  let saved = { ...settings };
  const draft = { path: saved.background_path, file: null, url: '' };
  let pending = false;
  let selection = 0;

  const notice = $('p[role=status]', form);
  const show = (message, success = false) => {
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle('success', success);
  };

  const images = $$('.visual-preview img', root);
  function paintImage() {
    for (const image of images) {
      if (draft.url) image.src = draft.url;
      else image.removeAttribute('src');
      image.hidden = !draft.url;
      image.parentElement.classList.toggle('has-image', Boolean(draft.url));
    }
  }

  function updateControls() {
    const percent = Number(form.elements.overlay.value);
    const effects = Number(form.elements.effects.value);
    const particles = form.elements.particles.checked;
    form.elements.overlay.setAttribute('aria-valuetext', percent + '%');
    form.elements.effects.setAttribute('aria-valuetext', effects + '%');
    form.elements.percent.textContent = percent + '%';
    form.elements.effectPercent.textContent = effects + '%';
    for (const image of images) {
      const preview = image.parentElement;
      preview.style.setProperty('--visual-overlay', String(percent / 100));
      preview.style.setProperty('--gala-fx', String(effects / 100));
      $('.preview-dust', preview).hidden = !particles || effects === 0;
    }
    $('button[type=submit]', form).disabled = simulation || pending ||
      (!draft.file && draft.path === saved.background_path && percent === saved.overlay_percent &&
        effects === saved.effects_intensity && particles === saved.particles_enabled);
    $('[data-remove-background]', form).disabled = !draft.file && !draft.path;
  }

  draft.url = await backgroundUrl(saved.background_path);
  if (!root.isConnected) return;
  fieldset.disabled = false;
  paintImage();
  updateControls();

  form.elements.overlay.oninput = updateControls;
  form.elements.effects.oninput = updateControls;
  form.elements.particles.onchange = updateControls;
  form.elements.image.onchange = async () => {
    const file = form.elements.image.files[0];
    const token = ++selection;
    if (!file) return;
    pending = true;
    updateControls();
    try {
      const url = await localImage(file);
      if (token !== selection) return;
      Object.assign(draft, { file, url });
      paintImage();
      show('');
    } catch (error) {
      if (token !== selection) return;
      form.elements.image.value = '';
      show(error.message);
    } finally {
      if (token === selection) {
        pending = false;
        updateControls();
      }
    }
  };

  function removeDraft(reset) {
    ++selection;
    pending = false;
    Object.assign(draft, { file: null, path: null, url: '' });
    form.elements.image.value = '';
    if (reset) {
      form.elements.overlay.value = ORIGINAL_BACKGROUND.overlay_percent;
      form.elements.effects.value = ORIGINAL_BACKGROUND.effects_intensity;
      form.elements.particles.checked = ORIGINAL_BACKGROUND.particles_enabled;
    }
    paintImage();
    updateControls();
    show(reset ? 'Vista previa de la apariencia original.' : 'La imagen se quitará al guardar.');
  }
  $('[data-remove-background]', form).onclick = () => removeDraft(false);
  $('[data-reset-background]', form).onclick = () => removeDraft(true);

  async function removeUnused(path) {
    try {
      const { data, error } = await db.storage.from(BACKGROUND_BUCKET).remove([path]);
      return !error && data?.length === 1;
    } catch {
      return false;
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (simulation || pending || fieldset.disabled || $('button[type=submit]', form).disabled) return;
    const intensity = Number(form.elements.overlay.value);
    const oldPath = saved.background_path;
    const effects = Number(form.elements.effects.value);
    const particles = form.elements.particles.checked;
    let upload = '';
    fieldset.disabled = true;
    show('Guardando la apariencia…');
    try {
      if (draft.file) upload = await uploadImage(draft.file, BACKGROUND_BUCKET, MAX_MB);
      const path = upload || draft.path;
      const [config] = await rpc('set_award_background', {
        p_path: path, p_overlay: intensity, p_particles: particles, p_effects: effects, p_revision: saved.revision
      });
      saved = config;
      Object.assign(draft, { path: config.background_path, file: null });
      form.elements.image.value = '';
      let message = 'Apariencia guardada.';
      if (!await refreshBackground(config).catch(() => false)) {
        message = 'Apariencia guardada. Recarga la página para actualizar la vista.';
      }
      if (oldPath && oldPath !== path && !await removeUnused(oldPath)) {
        message = 'Apariencia guardada. El archivo anterior quedó pendiente de retirar del bucket.';
      }
      show(message, true);
    } catch (error) {
      // Solo limpiar un archivo subido si el servidor rechazó la escritura explícitamente.
      // Un corte de conexión puede ocurrir después de guardar la referencia.
      if (upload && ['40001', '22023', '42501'].includes(error.code)) {
        await removeUnused(upload);
      }
      show(error.message || 'No se pudo confirmar el cambio. Recarga antes de volver a guardar.');
    } finally {
      fieldset.disabled = false;
      updateControls();
    }
  };
}
