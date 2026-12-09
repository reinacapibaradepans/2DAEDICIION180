import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const mail = process.env.AWARDS_TEST_MAILPIT;
const dbContainer = process.env.AWARDS_TEST_DB_CONTAINER;
const run = promisify(execFile);
const initialPassword = 'GalaDeEnsayo2026';
const adminEmail = 'admin-test@example.com';
const voterEmail = 'votante-test@example.com';
test.skip(!mail || !dbContainer, 'Requiere el entorno Supabase de ensayo y Mailpit.');

async function confirmMail(address, subject) {
  let latest;
  await expect.poll(async () => {
    const index = await fetch(mail + '/api/v1/messages').then(res => res.json());
    latest = index.messages.find(message => message.To.some(to => to.Address === address) && subject.test(message.Subject));
    return Boolean(latest);
  }, { timeout: 10000 }).toBe(true);
  const message = await fetch(mail + '/api/v1/message/' + latest.ID).then(res => res.json());
  const link = message.HTML.match(/href="([^"]+\/verify\?[^"]+)"/)?.[1].replaceAll('&amp;', '&');
  if (!link) throw new Error('El correo de Auth llegó sin enlace.');
  if (!['127.0.0.1', 'localhost'].includes(new URL(link).hostname)) throw new Error('El ensayo usa enlaces locales.');
  return link;
}

async function requestMagic(page, email, area = '6') {
  await page.goto('/#acceso');
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill(email);
  await page.getByRole('combobox', { name: 'Área', exact: true }).selectOption(area);
  await page.getByRole('button', { name: 'Enviar enlace de acceso' }).click();
}

async function login(page, email, password = initialPassword) {
  await page.goto('/#acceso-admin');
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: /Te damos la bienvenida/ })).toBeVisible();
}

async function checkVisualSettings(organizer, browser, baseURL, dbContainer) {
  await organizer.getByRole('button', { name: 'Personalización visual' }).click();
  const form = organizer.locator('#visual-form');
  const save = form.getByRole('button', { name: 'Guardar apariencia' });
  const reported = form.getByRole('status');
  await expect(form.locator('input[name=image]')).toBeEnabled();
  await form.getByRole('button', { name: 'Restaurar apariencia original' }).click();
  if (await save.isEnabled()) {
    await save.click();
    await expect(reported).toContainText('Apariencia guardada');
  }

  async function choose(width, color) {
    const png = await organizer.evaluate(({ width, color }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = 144;
      const context = canvas.getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, width, 144);
      return canvas.toDataURL().split(',')[1];
    }, { width, color });
    await form.locator('input[name=image]').setInputFiles({
      name: 'fondo-ensayo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
    });
    await expect(organizer.locator('.visual-preview-wide img')).toBeVisible();
    await expect.poll(() => organizer.locator('.visual-preview-wide img').evaluate(img => img.naturalWidth)).toBe(width);
  }

  const guest = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await choose(210, '#bf9f60');
    await form.getByRole('slider', { name: 'Intensidad de la capa verde oscura' }).press('End');
    await form.getByRole('slider', { name: 'Intensidad de los efectos' }).press('Home');
    await form.getByRole('checkbox', { name: 'Partículas doradas' }).uncheck();
    await guest.goto('/');
    await expect(guest.locator('.event-background')).toHaveCount(0);
    await save.click();
    await expect(reported).toContainText('Apariencia guardada');
    await guest.reload();
    const background = guest.locator('.event-background img');
    await expect(background).toBeVisible();
    await expect(background).toHaveCSS('object-fit', 'cover');
    await expect(background.locator('..')).toHaveCSS('--visual-overlay', '1');
    await expect(guest.locator('html')).toHaveClass(/particles-off/);
    await expect(guest.locator('html')).toHaveCSS('--gala-fx', '0');

    await choose(248, '#284f39');
    await save.click();
    await expect(reported).toHaveText('Apariencia guardada.');
    await guest.reload();
    await expect.poll(() => background.evaluate(img => img.naturalWidth)).toBe(248);
    const checkBucket = await run('docker', ['exec', dbContainer, 'psql', '-U', 'postgres', '-tA',
      '-c', "select count(*) from storage.objects where bucket_id='award-backgrounds'"]);
    expect(checkBucket.stdout.trim()).toBe('1');

    await form.getByRole('button', { name: 'Quitar imagen' }).click();
    await expect(organizer.locator('.visual-preview-wide img')).toBeHidden();
    await expect(background).toBeVisible();
    await save.click();
    await expect(reported).toHaveText('Apariencia guardada.');
    await guest.reload();
    await expect(guest.locator('.event-background')).toHaveCount(0);
    await expect(guest.locator('html')).toHaveClass(/particles-off/);

    await form.getByRole('button', { name: 'Restaurar apariencia original' }).click();
    await save.click();
    await expect(reported).toHaveText('Apariencia guardada.');
    await guest.reload();
    await expect(guest.locator('html')).not.toHaveClass(/particles-off/);
    await expect(guest.locator('html')).toHaveCSS('--gala-fx', '0.6');
    await expect(guest.locator('.event-background')).toHaveCount(0);
  } finally {
    await guest.close();
  }
}

test('Auth, PostgREST y administración sobre datos de ensayo', async ({ browser, baseURL }) => {
  test.setTimeout(100000);
  if (!['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname) || !dbContainer.startsWith('awards-int-')) {
    throw new Error('Esta prueba requiere una instancia descartable local.');
  }
  const participant = await browser.newPage({ baseURL });
  participant.setDefaultTimeout(7000);
  const organizer = await browser.newPage({ baseURL });
  const storage = process.env.AWARDS_TEST_STORAGE === '1';
  const png = storage ? Buffer.from(await organizer.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const context = canvas.getContext('2d');
    context.fillStyle = '#315b36';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  }), 'base64') : null;
  organizer.setDefaultTimeout(7000);
  try {
    await requestMagic(participant, 'sin-padron@example.com');
    await expect(participant.locator('#magic-notice')).toContainText('no está autorizado');

    await requestMagic(participant, voterEmail);
    await expect(participant.locator('#magic-notice')).toContainText('Solicitud enviada');
    await expect(participant.getByRole('button', { name: /Reenviar en/ })).toBeDisabled();
    const initialLink = await confirmMail(voterEmail, /confirm|magic|log in/i);
    // The link works in a fresh browser context without a local verifier or signup state.
    const fresh = await browser.newPage({ baseURL });
    try {
      await fresh.goto(initialLink);
      await expect(fresh).toHaveURL(/#votaciones$/);
      await fresh.reload();
      await expect(fresh.getByRole('heading', { name: 'Rey o reina de los stickers', exact: true })).toBeVisible();
    } finally {
      await fresh.close();
    }
    await participant.goto(initialLink);
    await expect(participant.locator('#magic-notice')).toContainText('venció, ya se usó o no es válido');
    // Start a fresh page to avoid the client's resend cooldown. Supabase also rate-limits requests.
    await participant.reload();
    await requestMagic(participant, voterEmail);
    await expect(participant.locator('#magic-notice')).toContainText('Solicitud enviada');
    const knownLink = await confirmMail(voterEmail, /magic|log in/i);
    await participant.goto(knownLink);
    await expect(participant).toHaveURL(/#votaciones$/);
    await participant.goto('/#perfil');
    await expect(participant.getByText('Correo confirmado')).toBeVisible();
    await expect(participant.getByText('TICS', { exact: true })).toBeVisible();
    await participant.goto('/#administracion');
    await expect(participant.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
    await participant.goto('/#votaciones/1');
    await expect(participant.getByRole('radio')).toHaveCount(6);
    await participant.getByRole('radio').first().check();
    await participant.getByRole('button', { name: 'Confirmar mi voto' }).click();
    await participant.getByRole('button', { name: 'Confirmar voto definitivo' }).click();
    await expect(participant.getByText('Voto registrado ·', { exact: false })).toBeVisible();
    await participant.reload();
    await expect(participant.getByRole('radio').first()).toBeChecked();

    // Seed the organizer through the existing password flow, on the local Auth service only.
    const auth = await fetch('http://127.0.0.1:15420/auth/v1/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: initialPassword,
        data: { first_name: 'Cuenta', last_name: 'De Ensayo', area_id: 6, privacy_version: '2026-1' } })
    });
    expect(auth.ok).toBe(true);
    await organizer.goto(await confirmMail(adminEmail, /confirm/i));
    await run('docker', ['exec', dbContainer, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1',
      '-c', "insert into public.admins select id from auth.users where email='admin-test@example.com' and email_confirmed_at is not null"]);
    await login(organizer, adminEmail);
    await organizer.goto('/#administracion');
    await expect(organizer.getByRole('heading', { name: 'Participación por área' })).toBeVisible();
    if (process.env.AWARDS_TEST_VISUAL === '1') {
      await checkVisualSettings(organizer, browser, baseURL, dbContainer);
      await organizer.getByRole('button', { name: 'Resumen', exact: true }).click();
    }
    await organizer.getByLabel('Habilitar votación').uncheck();
    await organizer.getByRole('button', { name: 'Guardar horario' }).click();
    await organizer.getByRole('button', { name: 'Guardar cambio' }).click();
    await expect(organizer.getByText(/Votación cerrada ·/)).toBeVisible();
    await participant.goto('/#votaciones/2');
    await expect(participant.getByText('La votación está cerrada.', { exact: false })).toBeVisible();

    await organizer.getByRole('button', { name: 'Padrón', exact: true }).click();
    await organizer.locator('input[name=roster]').setInputFiles({
      name: 'padron-prueba.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Correo,Área,Nombre completo\nimportado@example.com,TICS,Persona importada\n')
    });
    await organizer.getByRole('button', { name: 'Previsualizar importación' }).click();
    await expect(organizer.getByText(/1 filas listas/)).toBeVisible();
    await organizer.getByRole('button', { name: 'Importar integrantes' }).click();
    await organizer.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(organizer.locator('#roster-list').getByText('importado@example.com', { exact: true })).toBeVisible();
    if (process.env.AWARDS_TEST_XLSX) {
      await organizer.locator('input[name=roster]').setInputFiles(process.env.AWARDS_TEST_XLSX);
      await organizer.getByRole('button', { name: 'Previsualizar importación' }).click();
      await expect(organizer.locator('#roster-preview').getByText('xlsx-test@example.com', { exact: true })).toBeVisible({ timeout: 12000 });
      await organizer.getByRole('button', { name: 'Importar integrantes' }).click();
      await organizer.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(organizer.locator('#roster-list').getByText('xlsx-test@example.com', { exact: true })).toBeVisible();
    }

    await organizer.getByRole('navigation', { name: 'Administración' }).getByRole('button', { name: 'Nominaciones', exact: true }).click();
    const category = organizer.locator('[data-category-edit="1"]');
    await category.locator('xpath=../..').locator(':scope > summary').click();
    await category.locator('textarea[name=description]').fill('Descripción verificada durante el ensayo.');
    await category.getByRole('button', { name: 'Guardar categoría' }).click();
    await organizer.getByRole('button', { name: 'Guardar cambio' }).click();
    await expect(organizer.getByText('Cambios guardados.', { exact: true })).toBeVisible();
    const nominee = organizer.locator('[data-nominee-edit="1-1"]');
    await organizer.locator('[data-category-edit="1"]').locator('xpath=../..').locator(':scope > summary').click();
    await nominee.locator('xpath=..').locator(':scope > summary').click();
    await nominee.locator('textarea[name=description]').fill('Motivo revisado en la prueba de integración.');
    if (storage) await nominee.locator('input[name=image]').setInputFiles({ name: 'ensayo.png', mimeType: 'image/png', buffer: png });
    await nominee.getByRole('button', { name: 'Guardar candidatura' }).click();
    await organizer.getByRole('button', { name: 'Guardar cambio' }).click();
    await expect(nominee).toBeHidden();
    await participant.goto('/#nominaciones/1');
    await expect(participant.getByText('Descripción verificada durante el ensayo.')).toBeVisible();
    await expect(participant.getByText('Motivo revisado en la prueba de integración.')).toBeVisible();
    if (storage) {
      const image = participant.locator('.nominee').filter({ hasText: 'Luis Guillermo Luque Condori' }).locator('.portrait img');
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth === 144)).toBe(true);
      await organizer.getByRole('button', { name: 'Recuerdos', exact: true }).click();
      await organizer.getByText('Agregar fotografía', { exact: true }).click();
      const memoryForm = organizer.locator('[data-memory=""]');
      await memoryForm.locator('input[name=image]').setInputFiles({ name: 'recuerdo-ensayo.png', mimeType: 'image/png', buffer: png });
      await memoryForm.getByLabel('Leyenda confirmada (opcional)').fill('Recuerdo de ensayo');
      await memoryForm.getByLabel('Fotografía autorizada y visible para integrantes').check();
      await memoryForm.getByRole('button', { name: 'Guardar recuerdo' }).click();
      await organizer.getByRole('button', { name: 'Guardar cambio' }).click();
      await expect(organizer.getByText('Cambios guardados.', { exact: true })).toBeVisible();
      await participant.goto('/#recuerdos');
      await expect(participant.getByText('Recuerdo de ensayo', { exact: true })).toBeVisible();
      const memory = participant.locator('.gallery-photo img').first();
      await expect.poll(() => memory.evaluate(img => img.complete && img.naturalWidth === 144)).toBe(true);
    }

    await organizer.getByRole('button', { name: 'Música', exact: true }).click();
    await organizer.getByText('Agregar pista', { exact: true }).click();
    const musicForm = organizer.locator('[data-track=""]');
    await musicForm.getByLabel('Nombre de pista').fill('Pista de ensayo');
    if (storage) await musicForm.locator('input[name=audio]').setInputFiles(new URL('../public/assets/music-1.mp3', import.meta.url).pathname);
    else await musicForm.getByLabel('URL HTTPS de audio o YouTube').fill('https://example.com/pista.mp3');
    await musicForm.getByRole('button', { name: 'Guardar pista' }).click();
    const musicEntry = organizer.locator('#admin-body > section > details').filter({ hasText: 'Pista de ensayo' });
    await musicEntry.locator('summary').click();
    await musicEntry.getByRole('button', { name: 'Usar como pista inicial' }).click();
    await organizer.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(musicEntry.locator('summary')).toContainText('Inicial');
    await musicEntry.locator('summary').click();
    await musicEntry.getByRole('button', { name: 'Eliminar pista' }).click();
    await organizer.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(musicEntry).toHaveCount(0);

    await organizer.getByRole('button', { name: 'Resultados', exact: true }).click();
    const results = organizer.locator('.results-details').first();
    await results.locator('summary').click();
    await expect(results.getByText('1 · 100%')).toBeVisible();
    const download = organizer.waitForEvent('download');
    await organizer.getByRole('button', { name: 'Exportar resultados en CSV' }).click();
    expect((await download).suggestedFilename()).toBe('resultados-180dc.csv');
    await results.getByRole('button', { name: 'Publicar ganador o empate' }).click();
    await organizer.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(results.getByText(/Publicado/)).toBeVisible();
    await participant.goto('/#resultados');
    await expect(participant.getByRole('heading', { name: 'Ganadores' })).toBeVisible();
    await expect(participant.getByText('Luis Guillermo Luque Condori', { exact: true })).toBeVisible();

    await organizer.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(organizer.getByRole('link', { name: 'Ingresar' })).toBeVisible();
    await organizer.goto('/#recuperar');
    await organizer.getByRole('textbox', { name: 'Correo electrónico' }).fill(adminEmail);
    await organizer.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(organizer.getByRole('status')).toContainText('recibirás un enlace');
    await organizer.goto(await confirmMail(adminEmail, /reset|recuper/i));
    await expect(organizer.getByRole('heading', { name: /Crea una nueva contraseña/ })).toBeVisible();
    const newPassword = 'CambioDeEnsayo2026';
    await organizer.getByLabel('Contraseña', { exact: true }).fill(newPassword);
    await organizer.getByLabel('Confirmar contraseña').fill(newPassword);
    await organizer.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(organizer.getByRole('heading', { name: 'Acceso administrativo' })).toBeVisible();
    await login(organizer, adminEmail, newPassword);
    await expect(participant.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
    await participant.goto('/#perfil');
    await expect(participant.getByText('Votada', { exact: true })).toHaveCount(1);

    const missingName = await browser.newPage({ baseURL });
    try {
      const emailWithoutName = 'segundo-test@example.com';
      await requestMagic(missingName, emailWithoutName);
      await expect(missingName.locator('#magic-notice')).toContainText('una sola vez');
      await missingName.getByRole('textbox', { name: 'Nombres', exact: true }).fill('Persona');
      await missingName.getByRole('textbox', { name: 'Apellidos', exact: true }).fill('De Prueba');
      await missingName.getByRole('button', { name: 'Enviar enlace de acceso' }).click();
      await expect(missingName.locator('#magic-notice')).toContainText('Solicitud enviada');
      await missingName.goto(await confirmMail(emailWithoutName, /confirm|magic|log in/i));
      await expect(missingName).toHaveURL(/#votaciones$/);
      await missingName.goto('/#perfil');
      await expect(missingName.getByText('Persona De Prueba', { exact: true })).toBeVisible();
    } finally {
      await missingName.close();
    }
  } finally {
    await participant.close();
    await organizer.close();
  }
});
