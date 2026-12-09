import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { validateRoster } from '../roster.js';

const user = '00000000-0000-4000-8000-000000000001';
const admin = '00000000-0000-4000-8000-000000000002';
const pending = '00000000-0000-4000-8000-000000000003';
const member2 = '00000000-0000-4000-8000-000000000004';
const meta = { first_name: 'Integrante', last_name: 'De prueba', area_id: 1, privacy_version: '2026-1' };
const sql = new PGlite();
const args = [user,admin,pending,member2];

async function as(role, id, fn) {
  await sql.exec(`set role ${role}`);
  await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
  try { return await fn(); }
  finally {
    await sql.exec("reset role; select set_config('request.jwt.claim.sub','',false)");
  }
}
const get = async (statement, values) => (await sql.query(statement, values)).rows;
const action = (statement, params) => sql.query(statement, params);

before(async () => {
  await sql.exec(await readFile(new URL('platform-fixture.sql', import.meta.url), 'utf8'));
  await sql.exec(await readFile(new URL('../setup.sql', import.meta.url), 'utf8'));
  await sql.exec(`insert into public.roster(email,area_id) values
    ('member@example.com',1),('admin@example.com',1),('pending@example.com',1),('member2@example.com',1)`);
  for (const [i, email] of ['member@example.com','admin@example.com','pending@example.com','member2@example.com'].entries()) {
    await action('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values ($1,$2,$3,$4)',
      [args[i], email, i === 2 ? null : new Date().toISOString(), meta]);
  }
  await action('insert into public.admins values($1)', [admin]);
  await sql.exec(`insert into storage.objects values
    ('nominee-photos','30.webp'),('nominee-photos','no-publicada.webp'),('award-memories','recuerdo-1.webp')`);
});
after(() => sql.close());

test('el padrón autoriza el área y el hook rechaza altas inválidas', async () => {
  {
    assert.deepEqual(await get("select public.registration_allowed('MEMBER@example.com',1) as allowed"), [{ allowed: true }]);
    assert.deepEqual(await get("select public.registration_allowed('member@example.com',2) as allowed"), [{ allowed: false }]);
    assert.deepEqual(await get("select public.registration_allowed('other@example.com',1) as allowed"), [{ allowed: false }]);
  }
  await as('supabase_auth_admin', '', async () => {
    const event = { user: { email: 'other@example.com', user_metadata: meta } };
    const [r] = await get('select public.before_user_created($1) as result', [event]);
    assert.equal(r.result.error.http_code, 403);
  });
  await assert.rejects(action('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',
    ['00000000-0000-4000-8000-000000000005','other@example.com',meta]), /padrón/);
  assert.equal((await get('select count(*)::integer as total from public.profiles'))[0].total, 4);
});

test('la fecha, el área y la confirmación controlan el acceso al voto', async () => {
  await as('authenticated', user, () => assert.rejects(action("select public.cast_vote(1,'1-1')"), /cerrada/));
  await as('authenticated', admin, () => sql.exec("update public.event_settings set voting_open=true, opens_at=now()+interval '1 day' where id=1"));
  await as('authenticated', user, () => assert.rejects(action("select public.cast_vote(1,'1-1')"), /cerrada/));
  await as('authenticated', admin, () => sql.exec("update public.event_settings set opens_at=now()-interval '2 hour', closes_at=now()-interval '1 hour' where id=1"));
  await as('authenticated', user, () => assert.rejects(action("select public.cast_vote(1,'1-1')"), /cerrada/));
  await as('authenticated', admin, () => sql.exec("update public.event_settings set closes_at=null where id=1"));
  await as('authenticated', pending, () => assert.rejects(action("select public.cast_vote(1,'1-1')"), /confirmado/));
  await as('authenticated', user, () => assert.rejects(action("select public.cast_vote(1,'2-1')"), /no está habilitada/));
  await as('authenticated', user, async () => {
    await action("select public.cast_vote(1,'1-1')");
    await assert.rejects(action("select public.cast_vote(1,'1-2')"), /Ya registraste/);
    assert.deepEqual(await get('select * from public.my_votes()'), [{ category_id: 1, nominee_id: '1-1' }]);
  });
  await as('authenticated', admin, () => sql.exec("update public.roster set active=false where email='member2@example.com'"));
  await as('authenticated', member2, () => assert.rejects(action("select public.cast_vote(1,'1-2')"), /autorización vigente/));
  await as('authenticated', admin, () => sql.exec("update public.roster set active=true where email='member2@example.com'"));
});

test('RLS mantiene privados padrón, administración, votos y archivos', async () => {
  await as('anon', '', async () => {
    assert.equal((await get('select id from public.categories')).length, 9);
    assert.equal((await get('select * from storage.objects')).length, 0);
    await assert.rejects(action('select public.admin_participation()'), /permission denied/);
  });
  await as('authenticated', user, async () => {
    assert.equal((await get('select id from public.profiles')).length, 1);
    assert.equal((await get('select email from public.roster')).length, 0);
    assert.deepEqual(await get('select name from storage.objects'), [{ name: '30.webp' }]);
    await assert.rejects(action('select * from public.votes'), /permission denied/);
    await assert.rejects(action('select public.admin_results()'), /administrativo/);
    await assert.rejects(action('select public.admin_participation()'), /administrativo/);
    await assert.rejects(action('select public.publish_category(1)'), /administrativo/);
    assert.equal((await get("update public.profiles set area_id=2 where id=auth.uid() returning id")).length, 0);
  });
  await as('authenticated', admin, async () => {
    const p = await get('select * from public.admin_participation()');
    assert.equal(p.length, 4);
    assert.equal(p.find(r => r.email === 'member@example.com').completed, 1);
    assert.equal('nominee_id' in p[0], false);
    await assert.rejects(action('select * from public.votes'), /permission denied/);
    await action('update public.memories set approved=true where id=1');
  });
  await as('authenticated', user, async () => {
    assert.equal((await get("select name from storage.objects where bucket_id='award-memories'")).length, 1);
  });
});

test('el catálogo preserva el historial y la publicación conserva el empate', async () => {
  await as('authenticated', admin, async () => {
    await assert.rejects(action("update public.categories set description='Edición' where id=1"), /Cierra o pausa/);
    await assert.rejects(action('select public.publish_category(1)'), /Cierra la votación/);
  });
  await as('authenticated', member2, () => action("select public.cast_vote(1,'1-2')"));
  await as('authenticated', admin, async () => {
    await action('update public.event_settings set voting_open=false where id=1');
    await assert.rejects(action("update public.nominees set active=false where id='1-1'"), /candidaturas/);
    await assert.rejects(action("insert into public.nominees(category_id,name) values(1,'Otro')"), /candidaturas/);
    await assert.rejects(action("update public.categories set active=false where id=1"), /título, tipo y estado/);
    await action("update public.categories set description='Descripción revisada' where id=1");
    await action("update public.nominees set description='Descripción revisada',crop=50 where id='1-1'");
    await assert.rejects(action('select public.publish_category(2)'), /no tiene votos/);
    await action("update public.event_settings set voting_open=true, closes_at=now()-interval '1 hour' where id=1");
    await action('select public.publish_category(1)');
    assert.deepEqual(await get('select voting_open from public.event_settings'), [{ voting_open: false }]);
    await action('update public.event_settings set music_enabled=false where id=1');
    await assert.rejects(action('update public.event_settings set voting_open=true where id=1'), /no puede reabrirse/);
  });
  await as('anon', '', async () => {
    const rows = await get('select winners from public.published_results');
    assert.deepEqual(rows[0].winners.map(w => w.id).sort(), ['1-1','1-2']);
  });
});

test('importación conserva existentes y registra auditoría; la música tiene una pista inicial', async () => {
  const imported = [{ email: 'MEMBER@example.com', area_id: 2 }, { email: 'new@example.com', area_id: 2, full_name: 'Nuevo Ejemplo' }];
  await as('authenticated', admin, async () => {
    assert.deepEqual(await get('select public.import_roster($1::jsonb) as total', [JSON.stringify(imported)]), [{ total: 1 }]);
    assert.equal((await get("select area_id from public.roster where email='member@example.com'"))[0].area_id, 1);
    assert.equal((await get("select * from public.admin_audit where operation='IMPORT'")).length, 1);
    await action('select public.set_initial_track(2)');
    assert.deepEqual(await get('select id from public.award_music where initial'), [{ id: 2 }]);
  });
});

test('la previsualización señala duplicados y áreas desconocidas', () => {
  const areas = [{ id: 1, name: 'TICS', active: true }];
  const result = validateRoster([
    ['Correo', 'Área', 'Nombre completo'], ['ALGUIEN@example.com', 'TICS', 'Nombre Ejemplo'],
    ['alguien@example.com', 'TICS', 'Otro'], ['otro@example.com', 'Área ausente'], ['new@example.com', 'TICS', 'Persona Nueva']
  ], areas, [{ email: 'new@example.com' }]);
  assert.equal(result.valid.length, 1);
  assert.match(result.errors[0], /repetido/);
  assert.match(result.errors[1], /desconocida/);
  assert.equal(result.ignored.length, 1);
});
