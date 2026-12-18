-- =====================================================================================================
-- GALILEO · Cerrar los datos de Los Teros a las cuentas de los músicos (18-dic-2026)
-- =====================================================================================================
-- Por qué: las cuentas de los músicos de Galileo se crean en este mismo Supabase, donde siguen los datos
-- de la empresa Los Teros (clientes, órdenes, ventas, gastos, presupuestos, albaranes, flota, perfiles…).
-- Las reglas de esas tablas dejaban leer, cambiar y borrar TODO a cualquier cuenta. Galileo no usa
-- ninguna tabla (guarda sus cosas en el almacén privado «clavija-pistas», siempre desde el servidor).
--
-- Qué hace (no borra ningún dato ni ninguna regla de las que ya hay; se puede pegar más de una vez):
--  1) Apunta el equipo de Los Teros: las cuentas que ya existían antes de Galileo (17-nov-2026).
--  2) Cada tabla de «public» queda solo para ese equipo: una regla «restrictiva» que se suma a las que
--     ya tenía. Las tablas que no tenían reglas, también (y el equipo sigue entrando).
--  3) Las vistas miran las reglas de quien las lee; las funciones que se saltan las reglas ya no se
--     pueden llamar desde la app (sí desde el servidor y este editor).
--  4) Archivos: los de Los Teros, solo para su equipo, y ningún almacén público.
--
-- Cómo: Supabase → SQL Editor → New query → pegar todo esto → Run. Al final salen las cuentas del
-- equipo y las tablas cerradas.
-- =====================================================================================================

-- 1) El equipo de Los Teros ---------------------------------------------------------------------------
create table if not exists public.equipo_los_teros (uid uuid primary key);
alter table public.equipo_los_teros enable row level security;
-- (sin reglas: desde la app nadie la lee ni la cambia)
insert into public.equipo_los_teros (uid)
  select id from auth.users where created_at < timestamptz '2026-11-17 00:00:00+00'
  on conflict do nothing;

create or replace function public.es_equipo_los_teros() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.equipo_los_teros e where e.uid = (select auth.uid()));
$$;
revoke all on function public.es_equipo_los_teros() from public;
grant execute on function public.es_equipo_los_teros() to anon, authenticated;

-- 2) Las tablas -----------------------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in
    select c.oid::regclass as tabla, c.relrowsecurity as con_reglas
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname <> 'equipo_los_teros'
  loop
    if not t.con_reglas then
      execute format('alter table %s enable row level security', t.tabla);
      execute format('drop policy if exists equipo_los_teros_entra on %s', t.tabla);
      execute format('create policy equipo_los_teros_entra on %s for all to authenticated using (public.es_equipo_los_teros()) with check (public.es_equipo_los_teros())', t.tabla);
    end if;
    execute format('drop policy if exists solo_equipo_los_teros on %s', t.tabla);
    execute format('create policy solo_equipo_los_teros on %s as restrictive for all to anon, authenticated using (public.es_equipo_los_teros()) with check (public.es_equipo_los_teros())', t.tabla);
  end loop;
end $$;

-- 3) Vistas y funciones -------------------------------------------------------------------------------
do $$
declare v record; f record;
begin
  for v in select c.oid::regclass as vista, c.relkind from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
  loop
    if v.relkind = 'v' then
      begin
        execute format('alter view %s set (security_invoker = true)', v.vista);
      exception when others then
        execute format('revoke all on %s from anon, authenticated', v.vista);
      end;
    else
      execute format('revoke all on %s from anon, authenticated', v.vista);
    end if;
  end loop;
  -- (si algún día la app de Los Teros vuelve a necesitar una: grant execute on function public.<nombre>(…) to authenticated;)
  for f in
    select p.oid::regprocedure as funcion
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname <> 'es_equipo_los_teros'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.funcion);
  end loop;
end $$;

-- 4) Archivos -------------------------------------------------------------------------------------------
-- (Galileo no pasa por aquí: sube y baja con permisos firmados desde su servidor)
-- (si Supabase no deja tocar algo de aquí, avisa en «Messages» y lo de arriba se queda hecho igual)
do $$
begin
  execute 'drop policy if exists solo_equipo_los_teros on storage.objects';
  execute 'create policy solo_equipo_los_teros on storage.objects as restrictive for all to anon, authenticated using (public.es_equipo_los_teros()) with check (public.es_equipo_los_teros())';
exception when others then
  raise warning 'Archivos: no se ha podido poner la regla (%)', sqlerrm;
end $$;
do $$
begin
  update storage.buckets set public = false where public;
exception when others then
  raise warning 'Archivos: no se han podido cerrar los almacenes públicos (%)', sqlerrm;
end $$;

-- Comprobación ------------------------------------------------------------------------------------------
select
  (select count(*) from public.equipo_los_teros) as cuentas_del_equipo_los_teros,
  (select count(*) from auth.users) - (select count(*) from public.equipo_los_teros) as cuentas_de_musicos_sin_acceso,
  (select count(*) from pg_policies where policyname = 'solo_equipo_los_teros' and schemaname = 'public') as tablas_cerradas,
  (select count(*) from storage.buckets where public) as almacenes_publicos;
