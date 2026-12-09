import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
const run = promisify(execFile);
const target = process.argv[2];
if (!target) throw new Error('Indica un contenedor PostgreSQL de pruebas con la instalación y platform-fixture.sql.');
const query = async statement => run('docker', ['exec', target, 'psql', '-U', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1', '-c', statement]);
const uid = '00000000-0000-4000-8000-000000000010';
await query(`
  insert into public.roster(email,area_id) values('simultaneo@example.com',1);
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
  values('${uid}','simultaneo@example.com',now(),
  '{"first_name":"Ejemplo","last_name":"Concurrente","area_id":1,"privacy_version":"2026-1"}');
  update public.event_settings set voting_open=true,opens_at=null,closes_at=null where id=1;
`);
const vote = async (nominee, delay = '') => query(`begin;
  set local role authenticated;
  select set_config('request.jwt.claim.sub','${uid}',true);
  select public.cast_vote(1,'${nominee}'); ${delay} commit;`);
const submissions = await Promise.allSettled([vote('1-1', 'select pg_sleep(0.5);'), vote('1-2')]);
assert.equal(submissions.filter(s => s.status === 'fulfilled').length, 1);
assert.match(submissions.find(s => s.status === 'rejected').reason.stderr, /Ya registraste/);
assert.equal((await query(`select count(*) from public.votes where user_id='${uid}' and category_id=1`)).stdout.trim(), '1');
console.log('PostgreSQL: dos transacciones simultáneas, un voto confirmado y un duplicado rechazado.');
