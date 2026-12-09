-- Actualización 180DC Awards 2026: ejecutar una vez en el proyecto existente.
-- Conserva el padrón, los usuarios, los datos de votación y la configuración existente.
begin;

-- Acceso mediante Magic Link y validación de la lista autorizada.
-- Los correos y nombres son consultados únicamente por las funciones autorizadas.
alter table public.award_email_allowlist enable row level security;
revoke all on public.award_email_allowlist from public, anon, authenticated;

-- La lista se consulta desde funciones internas. El formulario nunca recibe nombres del padrón.
create or replace function public.award_profile_names(p_email text, p_metadata jsonb)
returns table (first_name text, last_name text)
language sql stable set search_path=''
as $$
  with supplied as (
    select nullif(trim(p_metadata->>'first_name'),'') as given_names,
           nullif(trim(p_metadata->>'last_name'),'') as surnames
  ), official as (
    select nullif(trim(regexp_replace(l.full_name,'[[:space:]]+',' ','g')),'') as full_name
    from public.award_email_allowlist l where l.email=lower(trim(p_email))
  ), chosen as (
    select coalesce(s.given_names, split_part(o.full_name,' ',1)) as given_names,
           coalesce(s.surnames, nullif(substr(o.full_name, strpos(o.full_name,' ')+1),o.full_name)) as surnames
    from supplied s left join official o on true
  )
  select n.given_names,n.surnames
  from chosen n
  where char_length(n.given_names) between 1 and 80
    and char_length(n.surnames) between 1 and 80
$$;
revoke execute on function public.award_profile_names(text,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.before_user_created(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb := event->'user'->'user_metadata';
begin
  if not coalesce(
    (m->>'area_id') ~ '^[0-9]{1,8}$'
    and (m->>'privacy_version') = '2026-1', false
  ) then
    return jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Completa el registro institucional.'));
  end if;
  if not public.registration_allowed(event->'user'->>'email', (m->>'area_id')::integer) then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','Revisa tu correo y el área seleccionada.'));
  end if;
  if not exists(select 1 from public.award_profile_names(event->'user'->>'email',m)) then
    return jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Completa el registro institucional.'));
  end if;
  return '{}'::jsonb;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_award_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m jsonb := new.raw_user_meta_data;
  selected_area integer;
  normalized_email text := lower(trim(new.email));
  official_name text;
  resolved_first_name text;
  resolved_last_name text;
begin
  if not coalesce((m->>'area_id') ~ '^[0-9]{1,8}$'
    and (m->>'privacy_version')='2026-1',false) then
    raise exception 'Completa el registro institucional.';
  end if;
  selected_area := (m->>'area_id')::integer;
  if not public.registration_allowed(normalized_email,selected_area) then
    raise exception 'Correo no autorizado o area incorrecta.';
  end if;
  select n.first_name,n.last_name into resolved_first_name,resolved_last_name
  from public.award_profile_names(normalized_email,m) n;
  if not found then raise exception 'Completa el registro institucional.'; end if;
  select l.full_name into strict official_name from public.award_email_allowlist l where l.email=normalized_email for share;
  perform 1 from public.areas a where a.id=selected_area and a.active for share;
  if not found then raise exception 'El area no esta habilitada.'; end if;
  insert into public.roster(email,area_id,full_name,active)
  values(normalized_email,selected_area,official_name,true)
  on conflict(email) do update set active=true,full_name=excluded.full_name
    where public.roster.area_id=excluded.area_id;
  if not found then raise exception 'El area no coincide con la autorizacion existente.'; end if;
  insert into public.profiles(id,first_name,last_name,area_id)
  values(new.id,resolved_first_name,resolved_last_name,selected_area);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from auth.users u
    join public.profiles p on p.id=u.id
    join public.roster r on r.email=lower(u.email) and r.area_id=p.area_id
    join public.award_email_allowlist l on l.email=lower(trim(u.email))
    where u.id=auth.uid() and r.active and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  )
$function$;

CREATE OR REPLACE FUNCTION public.cast_vote(p_category integer, p_nominee text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare state public.event_settings;
begin
  select * into strict state from public.event_settings where id=1 for share;
  perform 1 from auth.users u
    join public.profiles p on p.id=u.id
    join public.roster r on r.email=lower(u.email) and r.area_id=p.area_id
    join public.award_email_allowlist l on l.email=lower(trim(u.email))
    where u.id=auth.uid() and r.active and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    for share of u,p,r,l;
  if not found then raise exception 'Necesitas un correo confirmado y autorización vigente.' using errcode='42501'; end if;

  perform 1 from public.categories c join public.nominees n on n.category_id=c.id
    where c.id=p_category and n.id=p_nominee and c.active and n.active;
  if not found then raise exception 'La opción elegida no está habilitada para esta categoría.' using errcode='23514'; end if;
  if not public.event_is_open(state,clock_timestamp()) then raise exception 'La votación está cerrada.' using errcode='23514'; end if;
  insert into public.votes(user_id,category_id,nominee_id) values(auth.uid(),p_category,p_nominee);
exception when unique_violation then
  raise exception 'Ya registraste tu voto en esta categoría.' using errcode='23505';
end;
$function$;

-- Personalización visual y permisos de Storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('award-backgrounds', 'award-backgrounds', false, 5242880, array['image/webp','image/jpeg','image/png']);

create table public.award_visual_settings (
  id boolean primary key default true check (id),
  background_path text check (background_path ~ '^[0-9a-f-]{36}[.](webp|jpg|png)$'),
  background_object_id uuid references storage.objects(id) on delete restrict,
  overlay_percent smallint not null default 82 check (overlay_percent between 75 and 100),
  particles_enabled boolean not null default true,
  effects_intensity smallint not null default 60 check (effects_intensity between 0 and 100),
  revision bigint not null default 0,
  check ((background_path is null) = (background_object_id is null))
);
insert into public.award_visual_settings default values;

alter table public.award_visual_settings enable row level security;
revoke all on public.award_visual_settings from public, anon, authenticated;
grant select(id,background_path,overlay_percent,particles_enabled,effects_intensity,revision) on public.award_visual_settings to anon, authenticated;
create policy award_visual_public_read on public.award_visual_settings for select to anon, authenticated using (true);

-- Solo se pueden firmar URLs públicas de la imagen que está activa.
create policy award_background_read_active on storage.objects for select to anon, authenticated using (
  bucket_id = 'award-backgrounds'
  and exists (select 1 from public.award_visual_settings s where s.background_path = objects.name)
);
create policy award_background_admin_read on storage.objects for select to authenticated using (
  bucket_id = 'award-backgrounds' and (select public.is_admin())
);
create policy award_background_admin_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'award-backgrounds'
  and name ~ '^[0-9a-f-]{36}[.](webp|jpg|png)$'
  and (select public.is_admin())
);
create policy award_background_admin_delete on storage.objects for delete to authenticated using (
  bucket_id = 'award-backgrounds' and (select public.is_admin())
  and not exists (select 1 from public.award_visual_settings s where s.background_path = objects.name)
);

create function public.set_award_background(
  p_path text, p_overlay integer, p_particles boolean, p_effects integer, p_revision bigint
)
returns table (
  background_path text, overlay_percent smallint, particles_enabled boolean, effects_intensity smallint, revision bigint
)
language plpgsql security definer set search_path=''
as $$
declare
  config public.award_visual_settings;
  object_id uuid;
begin
  perform public.require_admin();
  if p_overlay is null or p_overlay not between 75 and 100 then
    raise exception 'La intensidad debe estar entre 75 y 100 por ciento.' using errcode='22023';
  end if;
  if p_particles is null or p_effects is null or p_effects not between 0 and 100 then
    raise exception 'La intensidad de los efectos debe estar entre 0 y 100 por ciento.' using errcode='22023';
  end if;
  select s.* into strict config from public.award_visual_settings s where s.id for update;
  if config.revision is distinct from p_revision then
    raise exception 'Otra sesión actualizó el fondo. Recarga la configuración antes de guardar.' using errcode='40001';
  end if;

  if p_path is not null then
    select o.id into object_id from storage.objects o
    where o.bucket_id = 'award-backgrounds' and o.name = p_path for key share;
    if not found then
      raise exception 'La imagen no está disponible en el bucket de fondos.' using errcode='22023';
    end if;
  end if;
  return query
    update public.award_visual_settings s
    set background_path = p_path,
        background_object_id = object_id,
        overlay_percent = p_overlay,
        particles_enabled = p_particles,
        effects_intensity = p_effects,
        revision = s.revision + 1
    where s.id
    returning s.background_path, s.overlay_percent, s.particles_enabled, s.effects_intensity, s.revision;
end;
$$;
revoke execute on function public.set_award_background(text,integer,boolean,integer,bigint) from public,anon,authenticated;
grant execute on function public.set_award_background(text,integer,boolean,integer,bigint) to authenticated;

create trigger award_visual_audit after update on public.award_visual_settings
for each row execute function public.audit_admin_change();

commit;
