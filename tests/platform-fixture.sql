-- Contratos mínimos de esquemas gestionados por Supabase, para pruebas SQL aisladas.
create role anon;
create role authenticated;
create role supabase_auth_admin;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key,email text not null unique, email_confirmed_at timestamptz,
  raw_user_meta_data jsonb, created_at timestamptz not null default now(), deleted_at timestamptz, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth,storage to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text, id uuid primary key default gen_random_uuid());
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to anon,authenticated;
