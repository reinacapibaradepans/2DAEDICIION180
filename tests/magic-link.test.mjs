import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { awardLinkRedirect, readAwardCallback, sessionFromAwardLink, magicLinkProblem } from '../magic-link.js';

test('el callback mantiene las rutas por hash y separa la recuperación administrativa', () => {
  const origin = 'https://example.com';
  assert.equal(awardLinkRedirect(origin), origin + '/?award_auth=1');
  assert.equal(readAwardCallback(origin + '/#votaciones/1'), null);
  assert.equal(readAwardCallback(origin + '/#access_token=test&refresh_token=test&type=recovery'), null);
  const valid = readAwardCallback(origin + '/?award_auth=1#access_token=nuevo&refresh_token=uno&type=signup');
  assert.equal(sessionFromAwardLink(valid, { access_token: 'nuevo' }), true);
  assert.equal(sessionFromAwardLink(valid, { access_token: 'anterior' }), false);
  const expired = readAwardCallback(origin + '/?award_auth=1#error=access_denied&error_code=otp_expired');
  assert.equal(sessionFromAwardLink(expired, { access_token: 'anterior' }), false);
  assert.equal(sessionFromAwardLink(readAwardCallback(origin + '/?award_auth=1'), { access_token: 'otro' }), false);
});

test('nombre adicional solo cuando el perfil lo requiere y reenvío limitado', () => {
  assert.equal(magicLinkProblem({ status: 400, message: 'Completa el registro institucional.' }, false).needsNames, true);
  assert.equal(magicLinkProblem({ status: 403, message: 'Revisa tu correo y el área seleccionada.' }, false).needsNames, undefined);
  assert.equal(magicLinkProblem({ status: 429 }, false).cooldown, true);
});

test('la migración crea perfiles con el nombre oficial y bloquea votos fuera de lista', async () => {
  const db = new PGlite();
  const read = file => readFile(new URL(file, import.meta.url), 'utf8');
  const id = '00000000-0000-4000-8000-000000000077';
  const data = { area_id: 6, privacy_version: '2026-1' };
  try {
    await db.exec(await read('platform-fixture.sql'));
    await db.exec(await read('../setup.sql'));
    await db.exec(await read('magic-link-allowlist-fixture.sql'));
    await db.exec(await read('../migraciones/20261209_gala_consolidada.sql'));
    await db.exec(`insert into public.award_email_allowlist values
      ('oficial@example.com','  Ana   Rojas Castro  '),('sin-nombre@example.com',null)`);
    const hook = async (email, metadata = data) => {
      const result = await db.query('select public.before_user_created($1::jsonb) as result',
        [JSON.stringify({ user: { email, user_metadata: metadata } })]);
      return result.rows[0].result;
    };
    assert.deepEqual(await hook('oficial@example.com'), {});
    assert.equal((await hook('externo@example.com')).error.http_code, 403);
    assert.equal((await hook('sin-nombre@example.com')).error.http_code, 400);
    assert.deepEqual(await hook('sin-nombre@example.com', { ...data, first_name: 'Eva', last_name: 'López' }), {});
    await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)',
      [id, 'oficial@example.com', data]);
    assert.deepEqual((await db.query('select first_name,last_name,area_id from public.profiles where id=$1', [id])).rows,
      [{ first_name: 'Ana', last_name: 'Rojas Castro', area_id: 6 }]);
    await db.exec('update public.event_settings set voting_open=true');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select public.is_member() as yes')).rows[0].yes, true);
    await db.exec("select public.cast_vote(1,'1-1')");
    await assert.rejects(db.exec("select public.cast_vote(1,'1-1')"), /Ya registraste/);
    await assert.rejects(db.exec('select * from public.award_email_allowlist'), /permission denied/);
    await assert.rejects(db.exec("select public.award_profile_names('oficial@example.com','{}')"), /permission denied/);
    await db.exec("reset role; delete from public.award_email_allowlist where email='oficial@example.com'; set role authenticated");
    assert.equal((await db.query('select public.is_member() as yes')).rows[0].yes, false);
    await assert.rejects(db.exec("select public.cast_vote(2,'2-1')"), /autorización vigente/);
    assert.equal((await db.query('select * from public.my_votes()')).rows.length, 1);
  } finally {
    await db.close();
  }
});
