import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const shots = process.env.AWARDS_SCREENSHOTS;
async function capture(page, name, animations = 'disabled') {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true, animations });
}

test('portada, fuentes, reproducción y rutas sin errores ni archivos faltantes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith('http://127.0.0.1')) errors.push(response.url());
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '180DC Awards 2026' })).toBeVisible();
  await expect(page.getByText('Modo demostración')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('500 32px "Playfair Display"'))).toBe(true);
  await capture(page, '01-portada');
  await page.getByRole('link', { name: 'Comenzar experiencia' }).click();
  await expect(page.getByRole('heading', { name: 'Rey o reina de los stickers', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pausar música' })).toBeVisible();
  await page.getByRole('button', { name: 'Siguiente pista' }).click();
  await expect(page.locator('#track-name')).toHaveText('Legado');
  await page.getByRole('button', { name: 'Silenciar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Activar sonido' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Nominaciones' }).click();
  await expect(page.getByRole('heading', { name: 'Nominaciones' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pausar música' })).toBeVisible();
  await capture(page, '03-nominaciones');
  expect(errors).toEqual([]);
});

test('voto simulado, cancelación, persistencia, omisión, perfil y cierre', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/#votaciones/1');
  await expect(page.getByRole('button', { name: 'Confirmar mi voto', exact: true })).toBeDisabled();
  await page.getByRole('radio').first().check();
  await capture(page, '04-votaciones');
  await page.getByRole('button', { name: 'Confirmar mi voto', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Tu voto será definitivo');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Voto de demostración ·', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar mi voto', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar voto definitivo' }).click();
  await expect(page.getByText('Voto de demostración ·', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expect(page.getByRole('radio').first()).toBeDisabled();
  await page.getByRole('link', { name: 'Siguiente →' }).click();
  await page.getByRole('link', { name: 'Omitir →' }).click();
  await expect(page.getByRole('heading', { name: 'Premio Óscar al drama' })).toBeVisible();
  await page.getByRole('link', { name: '← Anterior' }).click();
  await expect(page.getByRole('heading', { name: 'Noticiero 180' })).toBeVisible();
  await page.goto('/#perfil');
  await expect(page.getByText('Perfil de ejemplo', { exact: true })).toBeVisible();
  await expect(page.getByText('Votada', { exact: true })).toHaveCount(1);
  await page.goto('/#votaciones/9');
  await page.getByRole('link', { name: 'Ver mi participación' }).click();
  await expect(page.getByText('8 categorías pendientes')).toBeVisible();
});

test('registro, privacidad, galería y navegación de imágenes', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/#registro');
  await expect(page.getByRole('combobox', { name: 'Área', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tu voto cuenta' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar enlace de acceso' })).toBeVisible();
  await expect(page.locator('#auth-form input[type=password]')).toHaveCount(0);
  await capture(page, '02-registro');
  await page.getByRole('button', { name: 'Leer aviso de privacidad' }).click();
  await expect(page.getByRole('dialog')).toContainText('90 días');
  await page.keyboard.press('Escape');
  await page.goto('/#recuerdos');
  if (process.env.AWARDS_EXPECT_GALLERY === '1') {
    await expect(page.getByRole('button', { name: /Ampliar recuerdo/ })).toHaveCount(8);
    await page.getByRole('button', { name: 'Recuerdo siguiente' }).click();
    await expect(page.locator('.gallery-position')).not.toHaveText('1 / 8');
    await page.getByRole('button', { name: 'Recuerdo anterior' }).click();
    await expect(page.locator('.gallery-position')).toHaveText('1 / 8');
    await page.getByRole('button', { name: 'Ampliar recuerdo 1' }).click();
    await expect(page.getByRole('dialog')).toContainText('1 / 8');
    await page.getByRole('button', { name: 'Siguiente →' }).click();
    await expect(page.getByRole('dialog')).toContainText('2 / 8');
    await page.keyboard.press('Escape');
    await page.locator('.gallery-photo').last().scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.gallery-photo img').last().evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.locator('.gallery').evaluate(track => { track.scrollLeft = 0; });
    await page.evaluate(() => scrollTo(0, 0));
  } else await expect(page.getByText('La galería se encuentra pendiente de fotos aprobadas.')).toBeVisible();
  await capture(page, '05-recuerdos');
});

test('administración de muestra, filtros, exportación y secuencia de ceremonia', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/#administracion');
  await expect(page.getByRole('heading', { name: 'Participación por área' })).toBeVisible();
  await capture(page, '06-administracion');
  await page.getByRole('button', { name: 'Participantes', exact: true }).click();
  await expect(page.getByText('Inés Demo')).toBeVisible();
  await page.getByRole('combobox', { name: 'Área', exact: true }).selectOption('6');
  await expect(page.getByText('Alex Demo')).toBeVisible();
  await expect(page.getByText('Inés Demo')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar participantes en CSV' }).click();
  expect((await download).suggestedFilename()).toBe('participacion-180dc.csv');
  await page.getByRole('link', { name: 'Modo ceremonia' }).click();
  const fullscreen = page.getByRole('button', { name: 'Pantalla completa' });
  await fullscreen.click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await fullscreen.click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.getByRole('button', { name: 'Presentar nominados' }).click();
  await expect(page.locator('.ceremony-nominees article')).toHaveCount(6);
  await page.getByRole('button', { name: 'Revelar reconocimiento' }).click();
  await expect(page.getByRole('status', { name: 'Cuenta regresiva' })).toBeVisible();
  await expect(page.locator('.ceremony-winners')).toBeVisible();
  if (shots) {
    await expect.poll(() => page.locator('.confetti i').first().evaluate(el => Number(getComputedStyle(el).opacity) > .1)).toBe(true);
  }
  await capture(page, '07-ceremonia', 'allow');
  await page.getByRole('button', { name: 'Volver a presentar' }).click();
  await expect(page.getByRole('button', { name: 'Presentar nominados' })).toBeVisible();
});

for (const [width, height] of [[1920,1080],[1366,768],[768,1024],[390,844]]) {
  test(`responsivo ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('.hero-emblem')).toBeVisible();
    if (width < 951) {
      await page.getByRole('button', { name: /Menú/ }).click();
      await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
      await page.getByRole('button', { name: /Menú/ }).click();
    }
    if (width === 390) await capture(page, '08-movil');
    for (const route of ['inicio','registro','nominaciones','votaciones/4','recuerdos','administracion','ceremonia']) {
      await page.goto('/#' + route);
      await expect(page.locator('h1').first()).toBeVisible();
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      expect(fits, route).toBe(true);
    }
  });
}

test('movimiento reducido y vista previa visual administrativa', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#inicio');
  await expect(page.locator('.gala-dust').first()).toBeHidden();
  await page.goto('/#administracion');
  await page.getByRole('button', { name: 'Personalización visual' }).click();
  const effects = page.getByRole('slider', { name: 'Intensidad de los efectos' });
  await expect(effects).toBeVisible();
  await page.getByRole('checkbox', { name: 'Partículas doradas' }).uncheck();
  await expect(page.locator('.preview-dust').first()).toBeHidden();
  await page.getByRole('button', { name: 'Restaurar apariencia original' }).click();
  await expect(page.getByRole('checkbox', { name: 'Partículas doradas' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Guardar apariencia' })).toBeDisabled();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 300, 200);
    gradient.addColorStop(0, '#246644');
    gradient.addColorStop(.6, '#77a587');
    gradient.addColorStop(1, '#d4a86b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 300, 200);
    return canvas.toDataURL().split(',')[1];
  });
  await page.locator('#visual-form input[type=file]').setInputFiles({
    name: 'fondo-de-ensayo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
  });
  await expect(page.locator('.visual-preview-mobile img')).toBeVisible();
  await capture(page, '09-personalizacion');
  await page.goto('/#ceremonia');
  await page.getByRole('button', { name: 'Presentar nominados' }).click();
  await page.getByRole('button', { name: 'Revelar reconocimiento' }).click();
  await expect(page.locator('.ceremony-winners')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Cuenta regresiva' })).toHaveCount(0);
});
