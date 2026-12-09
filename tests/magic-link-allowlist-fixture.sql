-- Solo para pruebas locales. Modela las columnas que usan las funciones de producción.
create table public.award_email_allowlist (email text primary key, full_name text);
alter table public.award_email_allowlist enable row level security;
revoke all on public.award_email_allowlist from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.registration_allowed(p_email text, p_area integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.award_email_allowlist l where l.email=lower(trim(p_email)))
    and exists(select 1 from public.areas a where a.id=p_area and a.active)
    and not exists(select 1 from public.roster r where r.email=lower(trim(p_email)) and r.area_id<>p_area)
$function$;
