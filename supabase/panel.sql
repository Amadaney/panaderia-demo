-- Base de datos del panel. Pega todo en Supabase > SQL Editor > Run.
-- Se puede correr más de una vez. Un proyecto de Supabase por cliente.
-- Antes: Authentication > Sign In / Providers > apaga "Allow new users to sign up".

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Lo que ve la web. Una sola fila.
create table if not exists public.site_published (
  id int primary key default 1 check (id = 1),
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 600000),
  version int not null default 1,
  updated_at timestamptz not null default now()
);

-- Borrador: solo lo ven los administradores (una promo sin anunciar es un secreto).
create table if not exists public.site_draft (
  id int primary key default 1 check (id = 1),
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 600000),
  updated_at timestamptz not null default now()
);

-- Versiones publicadas antes, para poder volver atrás.
create table if not exists public.site_versions (
  version int primary key,
  doc jsonb not null,
  published_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

alter table public.admins enable row level security;
alter table public.site_published enable row level security;
alter table public.site_draft enable row level security;
alter table public.site_versions enable row level security;

drop policy if exists "admin lee su fila" on public.admins;
create policy "admin lee su fila" on public.admins for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "todos leen lo publicado" on public.site_published;
create policy "todos leen lo publicado" on public.site_published for select to anon, authenticated using (true);
drop policy if exists "admin publica" on public.site_published;
create policy "admin publica" on public.site_published for insert to authenticated with check ((select public.is_admin()));
drop policy if exists "admin actualiza" on public.site_published;
create policy "admin actualiza" on public.site_published for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admin maneja el borrador" on public.site_draft;
create policy "admin maneja el borrador" on public.site_draft for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admin maneja versiones" on public.site_versions;
create policy "admin maneja versiones" on public.site_versions for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Permisos de tabla (los proyectos nuevos de Supabase no los dan solos). RLS decide cada fila.
revoke all on public.admins, public.site_published, public.site_draft, public.site_versions from anon, authenticated;
grant select on public.admins to authenticated;
grant select on public.site_published to anon, authenticated;
grant insert, update on public.site_published to authenticated;
grant select, insert, update, delete on public.site_draft, public.site_versions to authenticated;

-- Publicar: guarda la versión y cambia la web en un solo paso.
-- "expected" evita que dos personas se pisen: si alguien publicó antes, falla con un aviso.
create or replace function public.publish_site(new_doc jsonb, expected int) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  current_version int;
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(20261221);
  select version into current_version from public.site_published where id = 1;
  if coalesce(current_version, 0) <> expected then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  insert into public.site_published (id, doc, version) values (1, new_doc, expected + 1)
    on conflict (id) do update set doc = excluded.doc, version = excluded.version, updated_at = now();
  insert into public.site_versions (version, doc) values (expected + 1, new_doc);
  delete from public.site_versions where version <= expected + 1 - 20;
  delete from public.site_draft where id = 1;
  return expected + 1;
end;
$$;
revoke execute on function public.publish_site(jsonb, int) from public, anon;
grant execute on function public.publish_site(jsonb, int) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Fotos: cualquiera las ve; solo administradores suben. Máximo 3 MB y solo imágenes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('fotos', 'fotos', true, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
  on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "admin sube fotos" on storage.objects;
create policy "admin sube fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (select public.is_admin()));
drop policy if exists "admin borra fotos" on storage.objects;
create policy "admin borra fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (select public.is_admin()));

-- DESPUÉS de crear al dueño en Authentication > Users, corre esto con SU correo, en minúsculas y sin los dos guiones.
-- Tiene que salir una fila. Si no sale ninguna, el correo no coincide y el dueño no podrá editar.
-- insert into public.admins (user_id) select id from auth.users where email = 'correo@ejemplo.com' on conflict do nothing returning user_id;
