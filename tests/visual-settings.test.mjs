import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('solo administración cambia el fondo; visitantes leen y firman solo el fondo activo', async () => {
  const db = new PGlite();
  const read = file => readFile(new URL(file, import.meta.url), 'utf8');
  const admin = '00000000-0000-4000-8000-000000000060';
  const active = '00000000-0000-4000-8000-000000000061.png';
  const staged = '00000000-0000-4000-8000-000000000062.png';
  try {
    await db.exec(await read('platform-fixture.sql'));
    await db.exec(await read('../setup.sql'));
    await db.exec(await read('magic-link-allowlist-fixture.sql'));
    await db.exec(await read('../migraciones/20261209_gala_consolidada.sql'));
    await db.exec(`insert into public.award_email_allowlist(email,full_name) values ('organizacion@example.com','Cuenta Ensayo');
      insert into public.roster(email,area_id) values ('organizacion@example.com',6);
      insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
        ('${admin}','organizacion@example.com',now(),'{"first_name":"Cuenta","last_name":"Ensayo","area_id":6,"privacy_version":"2026-1"}');
      insert into public.admins values ('${admin}');`);

    await db.exec('set role anon');
    assert.deepEqual((await db.query('select background_path,overlay_percent,revision from public.award_visual_settings')).rows,
      [{ background_path: null, overlay_percent: 82, revision: 0 }]);
    await assert.rejects(db.query('select public.set_award_background(null,82,true,60,0)'), /permission denied/);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select public.set_award_background(null,82,true,60,0)'), /administrativo/);
    await assert.rejects(db.query("update public.award_visual_settings set overlay_percent=80 where id"), /permission denied/);
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('award-backgrounds',$1)", [active]), /row-level security/);

    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await db.query("insert into storage.objects(bucket_id,name) values('award-backgrounds',$1),('award-backgrounds',$2)",
      [active, staged]);
    await assert.rejects(db.query('select public.set_award_background($1,50,true,60,0)', [active]), /75 y 100/);
    await assert.rejects(db.query("select public.set_award_background('no-existe.png',82,true,60,0)"), /no está disponible/);
    await assert.rejects(db.query('select public.set_award_background($1,82,true,101,0)', [active]), /0 y 100/);
    const saved = await db.query('select * from public.set_award_background($1,85,false,30,0)', [active]);
    assert.deepEqual(saved.rows, [{ background_path: active, overlay_percent: 85, particles_enabled: false, effects_intensity: 30, revision: 1 }]);
    await assert.rejects(db.query('select public.set_award_background($1,85,false,30,0)', [staged]), /Otra sesión/);
    assert.equal((await db.query('delete from storage.objects where name=$1 returning name',[active])).rows.length, 0);
    await db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
    assert.deepEqual((await db.query("select name from storage.objects where bucket_id='award-backgrounds'")).rows, [{ name: active }]);

    await db.exec('reset role');
    await assert.rejects(db.query('delete from storage.objects where name=$1', [active]), /foreign key/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await db.exec('set role authenticated');
    const restored = await db.query('select * from public.set_award_background(null,82,true,60,1)');
    assert.deepEqual(restored.rows, [{ background_path: null, overlay_percent: 82, particles_enabled: true, effects_intensity: 60, revision: 2 }]);
    assert.equal((await db.query('delete from storage.objects where name=$1 returning name', [active])).rows.length, 1);
    assert.equal((await db.query("select * from public.admin_audit where entity='award_visual_settings'")).rows.length, 2);
  } finally {
    await db.close();
  }
});
