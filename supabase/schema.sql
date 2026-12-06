-- =====================================================================
-- FERRETERÍA v4 - Esquema completo para una instalación NUEVA en Supabase
-- Pegá TODO este archivo en Supabase > SQL Editor > New query y ejecutalo (Run).
-- (Si ya tenías datos de una versión anterior, usá migracion_v2.sql y migracion_v4.sql en lugar de este.)
-- =====================================================================

create extension if not exists pgcrypto;

create table if not exists proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  creado_en timestamptz not null default now()
);

create table if not exists tipos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  creado_en timestamptz not null default now()
);

create table if not exists productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  precio_compra numeric(14,2) check (precio_compra >= 0),
  precio_venta numeric(14,2) not null check (precio_venta >= 0),
  unidad text,
  proveedor_id uuid not null references proveedores(id),
  tipo_id uuid references tipos(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists productos_proveedor_idx on productos(proveedor_id);
create index if not exists productos_tipo_idx on productos(tipo_id);
create index if not exists productos_nombre_idx on productos(lower(nombre));

create table if not exists historial_precios (
  id bigint generated always as identity primary key,
  lote uuid,
  producto_id uuid not null references productos(id) on delete cascade,
  campo text not null default 'venta',
  precio_anterior numeric(14,2),
  precio_nuevo numeric(14,2),
  motivo text,
  usuario text,
  revertido boolean not null default false,
  fecha timestamptz not null default now()
);

create index if not exists historial_fecha_idx on historial_precios(fecha desc);
create index if not exists historial_lote_idx on historial_precios(lote);

-- ---------- Trigger: guarda cada cambio de precio en el historial ----------
create or replace function registrar_cambio_precio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.actualizado_en := now();
  if new.precio_venta is distinct from old.precio_venta then
    insert into historial_precios (lote, producto_id, campo, precio_anterior, precio_nuevo, motivo, usuario)
    values (
      nullif(current_setting('app.lote', true), '')::uuid,
      new.id, 'venta', old.precio_venta, new.precio_venta,
      nullif(current_setting('app.motivo', true), ''),
      auth.jwt() ->> 'email'
    );
  end if;
  if new.precio_compra is distinct from old.precio_compra then
    insert into historial_precios (lote, producto_id, campo, precio_anterior, precio_nuevo, motivo, usuario)
    values (
      nullif(current_setting('app.lote', true), '')::uuid,
      new.id, 'compra', old.precio_compra, new.precio_compra,
      nullif(current_setting('app.motivo', true), ''),
      auth.jwt() ->> 'email'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists productos_cambio_precio on productos;
create trigger productos_cambio_precio
before update on productos
for each row execute function registrar_cambio_precio();

-- ---------- Funciones para cambios de precios ----------
drop function if exists aumentar_precios(uuid[], numeric);
drop function if exists fijar_precios(uuid[], numeric);

-- Aumentar (o bajar con negativo) un porcentaje: p_campo = 'venta' | 'compra' | 'ambos'
create or replace function aumentar_precios(p_ids uuid[], p_porcentaje numeric, p_campo text default 'ambos')
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_lote uuid := gen_random_uuid();
  v_n int;
  v_f numeric;
begin
  if p_porcentaje is null or p_porcentaje <= -100 then
    raise exception 'El porcentaje debe ser mayor a -100';
  end if;
  if p_campo not in ('venta', 'compra', 'ambos') then
    raise exception 'Campo inválido: %', p_campo;
  end if;
  v_f := 1 + p_porcentaje / 100;
  perform set_config('app.lote', v_lote::text, true);
  perform set_config(
    'app.motivo',
    'Ajuste de ' || p_porcentaje::text || '% en '
      || case p_campo when 'venta' then 'precio de venta'
                      when 'compra' then 'precio de compra'
                      else 'precios de compra y venta' end,
    true
  );
  update productos set
    precio_venta  = case when p_campo in ('venta', 'ambos')  then round(precio_venta * v_f, 2)  else precio_venta end,
    precio_compra = case when p_campo in ('compra', 'ambos') then round(precio_compra * v_f, 2) else precio_compra end
  where id = any(p_ids)
    and (p_campo <> 'compra' or precio_compra is not null);
  get diagnostics v_n = row_count;
  return jsonb_build_object('lote', v_lote, 'actualizados', v_n);
end;
$$;

-- Poner un precio exacto: p_campo = 'venta' | 'compra'
create or replace function fijar_precios(p_ids uuid[], p_precio numeric, p_campo text default 'venta')
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_lote uuid := gen_random_uuid();
  v_n int;
begin
  if p_precio is null or p_precio < 0 then
    raise exception 'El precio no puede ser negativo';
  end if;
  if p_campo not in ('venta', 'compra') then
    raise exception 'Campo inválido: %', p_campo;
  end if;
  perform set_config('app.lote', v_lote::text, true);
  perform set_config(
    'app.motivo',
    case when p_campo = 'venta' then 'Precio de venta' else 'Precio de compra' end
      || case when cardinality(p_ids) = 1 then ' manual' else ' fijo para varios productos' end,
    true
  );
  if p_campo = 'venta' then
    update productos set precio_venta = round(p_precio, 2) where id = any(p_ids);
  else
    update productos set precio_compra = round(p_precio, 2) where id = any(p_ids);
  end if;
  get diagnostics v_n = row_count;
  return jsonb_build_object('lote', v_lote, 'actualizados', v_n);
end;
$$;

-- Precio de venta = precio de compra + margen %  (solo productos con precio de compra)
create or replace function fijar_margen(p_ids uuid[], p_margen numeric)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_lote uuid := gen_random_uuid();
  v_n int;
begin
  if p_margen is null or p_margen <= -100 then
    raise exception 'El margen debe ser mayor a -100';
  end if;
  perform set_config('app.lote', v_lote::text, true);
  perform set_config('app.motivo', 'Precio de venta = compra + ' || p_margen::text || '%', true);
  update productos
     set precio_venta = round(precio_compra * (1 + p_margen / 100), 2)
   where id = any(p_ids) and precio_compra is not null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('lote', v_lote, 'actualizados', v_n);
end;
$$;

-- Deshacer un cambio (restaura los precios anteriores de ese lote)
create or replace function deshacer_lote(p_lote uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_lote uuid := gen_random_uuid();
  v_n int;
begin
  select count(distinct producto_id) into v_n
    from historial_precios where lote = p_lote and revertido = false;

  perform set_config('app.lote', v_lote::text, true);
  perform set_config('app.motivo', 'Deshacer cambio anterior', true);

  update productos p
     set precio_venta = h.precio_anterior
    from historial_precios h
   where h.lote = p_lote and h.campo = 'venta' and h.revertido = false
     and h.producto_id = p.id and h.precio_anterior is not null;

  update productos p
     set precio_compra = h.precio_anterior
    from historial_precios h
   where h.lote = p_lote and h.campo = 'compra' and h.revertido = false
     and h.producto_id = p.id;

  update historial_precios set revertido = true where lote = p_lote;
  return jsonb_build_object('lote', v_lote, 'actualizados', v_n);
end;
$$;

revoke execute on function aumentar_precios(uuid[], numeric, text) from public, anon;
revoke execute on function fijar_precios(uuid[], numeric, text) from public, anon;
revoke execute on function fijar_margen(uuid[], numeric) from public, anon;
revoke execute on function deshacer_lote(uuid) from public, anon;
grant execute on function aumentar_precios(uuid[], numeric, text) to authenticated;
grant execute on function fijar_precios(uuid[], numeric, text) to authenticated;
grant execute on function fijar_margen(uuid[], numeric) to authenticated;
grant execute on function deshacer_lote(uuid) to authenticated;

-- =====================================================================
-- VERSIÓN 4: usuarios con rol (dueño / empleado), ventas y cierre de caja
-- =====================================================================

-- ---------- Perfiles (cada usuario del sistema tiene un rol) ----------
create table if not exists perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nombre text,
  rol text not null default 'empleado' check (rol in ('dueno', 'empleado')),
  creado_en timestamptz not null default now()
);

-- Los usuarios que ya existían quedan como DUEÑO (se pueden cambiar desde la pantalla Empleados)
insert into perfiles (user_id, email, nombre, rol)
select id, email, split_part(email, '@', 1), 'dueno' from auth.users
on conflict (user_id) do nothing;

create or replace function rol_actual()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select rol from perfiles where user_id = auth.uid()), 'empleado')
$$;

create or replace function es_dueno()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select rol_actual() = 'dueno'
$$;

-- Los usuarios nuevos quedan como EMPLEADO (el primero de todos queda como dueño)
create or replace function nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into perfiles (user_id, email, nombre, rol)
  values (
    new.id, new.email, split_part(coalesce(new.email, ''), '@', 1),
    case when exists (select 1 from perfiles where rol = 'dueno') then 'empleado' else 'dueno' end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_perfil on auth.users;
create trigger on_auth_user_created_perfil
after insert on auth.users
for each row execute function nuevo_usuario();

-- El dueño cambia el nombre o el rol de un usuario
create or replace function actualizar_empleado(p_user uuid, p_nombre text, p_rol text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not es_dueno() then
    raise exception 'Solo el dueño puede modificar usuarios';
  end if;
  if p_rol not in ('dueno', 'empleado') then
    raise exception 'Rol inválido';
  end if;
  if p_user = auth.uid() and p_rol <> 'dueno' then
    raise exception 'No podés sacarte a vos mismo el rol de dueño';
  end if;
  update perfiles
     set nombre = coalesce(nullif(trim(p_nombre), ''), nombre), rol = p_rol
   where user_id = p_user;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- Cierres de caja y ventas ----------
create table if not exists cierres_caja (
  id uuid primary key default gen_random_uuid(),
  cerrado_en timestamptz not null default now(),
  cerrado_por text,
  desde timestamptz,
  hasta timestamptz,
  cant_ventas int not null,
  total_vendido numeric(14,2) not null,
  total_costo numeric(14,2) not null,
  ganancia numeric(14,2) not null,
  venta_sin_costo numeric(14,2) not null default 0,
  por_medio jsonb not null default '{}'::jsonb,
  por_vendedor jsonb not null default '{}'::jsonb
);

create table if not exists ventas (
  id uuid primary key default gen_random_uuid(),
  creada_en timestamptz not null default now(),
  vendedor_id uuid,
  vendedor text,
  medio_pago text not null default 'efectivo'
    check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'otro')),
  total numeric(14,2) not null default 0,
  anulada boolean not null default false,
  anulada_en timestamptz,
  cierre_id uuid references cierres_caja(id)
);

create index if not exists ventas_abiertas_idx on ventas(creada_en desc) where cierre_id is null;
create index if not exists ventas_cierre_idx on ventas(cierre_id);

-- Cada renglón guarda el nombre y los precios del momento de la venta
-- (si después cambia o se borra el producto, la venta histórica no se altera)
create table if not exists venta_items (
  id bigint generated always as identity primary key,
  venta_id uuid not null references ventas(id) on delete cascade,
  producto_id uuid references productos(id) on delete set null,
  nombre text not null,
  unidad text,
  cantidad numeric(12,3) not null check (cantidad > 0),
  precio_venta numeric(14,2) not null,
  precio_compra numeric(14,2)
);

create index if not exists venta_items_venta_idx on venta_items(venta_id);

-- ---------- Catálogo para vender: no incluye costos ----------
create or replace view catalogo as
  select p.id, p.nombre, p.precio_venta, p.unidad, pr.nombre as proveedor
    from productos p
    join proveedores pr on pr.id = p.proveedor_id;

revoke all on catalogo from public, anon;
grant select on catalogo to authenticated;

-- ---------- Registrar una venta (los precios los toma la base, no el navegador) ----------
create or replace function registrar_venta(p_items jsonb, p_medio text default 'efectivo')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_total numeric(14,2);
  v_nombre text;
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión';
  end if;
  if p_medio is null or p_medio not in ('efectivo', 'transferencia', 'tarjeta', 'otro') then
    raise exception 'Medio de pago inválido';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as i(producto_id uuid, cantidad numeric)
     where i.producto_id is null or i.cantidad is null or round(i.cantidad, 3) <= 0
  ) then
    raise exception 'Hay una cantidad inválida';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as i(producto_id uuid, cantidad numeric)
      left join productos p on p.id = i.producto_id
     where p.id is null
  ) then
    raise exception 'Hay un producto que ya no existe';
  end if;

  select coalesce(nullif(nombre, ''), split_part(email, '@', 1)) into v_nombre
    from perfiles where user_id = auth.uid();

  insert into ventas (id, vendedor_id, vendedor, medio_pago, total)
  values (v_id, auth.uid(), coalesce(v_nombre, auth.jwt() ->> 'email'), p_medio, 0);

  insert into venta_items (venta_id, producto_id, nombre, unidad, cantidad, precio_venta, precio_compra)
  select v_id, p.id, p.nombre, p.unidad, round(i.cantidad, 3), p.precio_venta, p.precio_compra
    from jsonb_to_recordset(p_items) as i(producto_id uuid, cantidad numeric)
    join productos p on p.id = i.producto_id;

  select round(sum(cantidad * precio_venta), 2) into v_total from venta_items where venta_id = v_id;
  update ventas set total = v_total where id = v_id;

  return jsonb_build_object('id', v_id, 'total', v_total);
end;
$$;

-- ---------- Ventas de la caja abierta ----------
-- El dueño ve todas, con costos. Cada empleado ve solo las suyas, sin costos.
create or replace function ventas_abiertas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dueno boolean := es_dueno();
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', v.id,
        'creada_en', v.creada_en,
        'vendedor', v.vendedor,
        'medio_pago', v.medio_pago,
        'total', v.total,
        'anulada', v.anulada,
        'items', coalesce((
          select jsonb_agg(
            case when v_dueno
              then jsonb_build_object('nombre', i.nombre, 'unidad', i.unidad, 'cantidad', i.cantidad,
                                      'precio_venta', i.precio_venta, 'precio_compra', i.precio_compra)
              else jsonb_build_object('nombre', i.nombre, 'unidad', i.unidad, 'cantidad', i.cantidad,
                                      'precio_venta', i.precio_venta)
            end order by i.id)
            from venta_items i where i.venta_id = v.id
        ), '[]'::jsonb)
      ) order by v.creada_en desc)
      from ventas v
     where v.cierre_id is null
       and (v_dueno or v.vendedor_id = auth.uid())
  ), '[]'::jsonb);
end;
$$;

-- ---------- Anular una venta (mientras la caja no esté cerrada) ----------
create or replace function anular_venta(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v ventas%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión';
  end if;
  select * into v from ventas where id = p_id for update;
  if not found then
    raise exception 'La venta no existe';
  end if;
  if v.cierre_id is not null then
    raise exception 'La caja de esa venta ya fue cerrada';
  end if;
  if v.anulada then
    raise exception 'La venta ya estaba anulada';
  end if;
  if not (es_dueno() or v.vendedor_id = auth.uid()) then
    raise exception 'No podés anular ventas de otra persona';
  end if;
  update ventas set anulada = true, anulada_en = now() where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- Cerrar caja: calcula totales y ganancias de todas las ventas abiertas ----------
create or replace function cerrar_caja()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_n int;
  v_total numeric(14,2);
  v_desde timestamptz;
  v_hasta timestamptz;
  v_costo numeric(14,2);
  v_gan numeric(14,2);
  v_sin numeric(14,2);
  v_medio jsonb;
  v_vend jsonb;
  v_quien text;
begin
  if not es_dueno() then
    raise exception 'Solo el dueño puede cerrar la caja';
  end if;

  -- evita que entre una venta mientras se cierra
  lock table ventas in share row exclusive mode;

  select count(*), coalesce(sum(total), 0), min(creada_en), max(creada_en)
    into v_n, v_total, v_desde, v_hasta
    from ventas where cierre_id is null and not anulada;
  if v_n = 0 then
    raise exception 'No hay ventas para cerrar';
  end if;

  select coalesce(sum(i.cantidad * i.precio_compra), 0),
         coalesce(sum(i.cantidad * (i.precio_venta - i.precio_compra)), 0)
    into v_costo, v_gan
    from venta_items i join ventas v on v.id = i.venta_id
   where v.cierre_id is null and not v.anulada and i.precio_compra is not null;

  select coalesce(sum(i.cantidad * i.precio_venta), 0)
    into v_sin
    from venta_items i join ventas v on v.id = i.venta_id
   where v.cierre_id is null and not v.anulada and i.precio_compra is null;

  select coalesce(jsonb_object_agg(medio_pago, t), '{}'::jsonb) into v_medio
    from (select medio_pago, sum(total) as t from ventas
           where cierre_id is null and not anulada group by medio_pago) x;

  select coalesce(jsonb_object_agg(vendedor, t), '{}'::jsonb) into v_vend
    from (select coalesce(vendedor, 'Sin nombre') as vendedor, sum(total) as t from ventas
           where cierre_id is null and not anulada group by 1) x;

  v_quien := coalesce((select nombre from perfiles where user_id = auth.uid()), auth.jwt() ->> 'email');

  insert into cierres_caja (id, cerrado_por, desde, hasta, cant_ventas, total_vendido, total_costo,
                            ganancia, venta_sin_costo, por_medio, por_vendedor)
  values (v_id, v_quien, v_desde, v_hasta, v_n, round(v_total, 2), round(v_costo, 2),
          round(v_gan, 2), round(v_sin, 2), v_medio, v_vend);

  update ventas set cierre_id = v_id where cierre_id is null;

  return (select to_jsonb(c) from cierres_caja c where c.id = v_id);
end;
$$;

-- ---------- Detalle de un cierre: productos vendidos ----------
create or replace function detalle_cierre(p_cierre uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not es_dueno() then
    raise exception 'Solo el dueño puede ver el detalle';
  end if;
  return coalesce((
    select jsonb_agg(t.r order by (t.r ->> 'vendido')::numeric desc)
      from (
        select jsonb_build_object(
                 'nombre', i.nombre,
                 'unidad', i.unidad,
                 'cantidad', sum(i.cantidad),
                 'vendido', round(sum(i.cantidad * i.precio_venta), 2),
                 'ganancia', round(coalesce(sum(i.cantidad * (i.precio_venta - i.precio_compra))
                                            filter (where i.precio_compra is not null), 0), 2),
                 'sin_costo', bool_or(i.precio_compra is null)
               ) as r
          from venta_items i join ventas v on v.id = i.venta_id
         where v.cierre_id = p_cierre and not v.anulada
         group by i.nombre, i.unidad
      ) t
  ), '[]'::jsonb);
end;
$$;

-- ---------- Seguridad ----------
-- Solo el DUEÑO accede directamente a productos, costos, historial, ventas y cierres.
-- Los empleados trabajan únicamente a través del catálogo y las funciones de venta.
alter table perfiles enable row level security;
alter table proveedores enable row level security;
alter table tipos enable row level security;
alter table productos enable row level security;
alter table historial_precios enable row level security;
alter table cierres_caja enable row level security;
alter table ventas enable row level security;
alter table venta_items enable row level security;

drop policy if exists "proveedores_autenticados" on proveedores;
drop policy if exists "tipos_autenticados" on tipos;
drop policy if exists "productos_autenticados" on productos;
drop policy if exists "historial_leer" on historial_precios;
drop policy if exists "historial_marcar_revertido" on historial_precios;

drop policy if exists "proveedores_dueno" on proveedores;
create policy "proveedores_dueno" on proveedores
  for all to authenticated using ((select es_dueno())) with check ((select es_dueno()));

drop policy if exists "tipos_dueno" on tipos;
create policy "tipos_dueno" on tipos
  for all to authenticated using ((select es_dueno())) with check ((select es_dueno()));

drop policy if exists "productos_dueno" on productos;
create policy "productos_dueno" on productos
  for all to authenticated using ((select es_dueno())) with check ((select es_dueno()));

drop policy if exists "historial_dueno" on historial_precios;
create policy "historial_dueno" on historial_precios
  for all to authenticated using ((select es_dueno())) with check ((select es_dueno()));

drop policy if exists "perfiles_leer" on perfiles;
create policy "perfiles_leer" on perfiles
  for select to authenticated using (user_id = auth.uid() or (select es_dueno()));

drop policy if exists "cierres_dueno" on cierres_caja;
create policy "cierres_dueno" on cierres_caja
  for select to authenticated using ((select es_dueno()));

drop policy if exists "ventas_dueno" on ventas;
create policy "ventas_dueno" on ventas
  for select to authenticated using ((select es_dueno()));

drop policy if exists "venta_items_dueno" on venta_items;
create policy "venta_items_dueno" on venta_items
  for select to authenticated using ((select es_dueno()));

-- ---------- Permisos de las funciones ----------
revoke execute on function rol_actual() from public, anon;
revoke execute on function es_dueno() from public, anon;
revoke execute on function nuevo_usuario() from public, anon, authenticated;
revoke execute on function actualizar_empleado(uuid, text, text) from public, anon;
revoke execute on function registrar_venta(jsonb, text) from public, anon;
revoke execute on function ventas_abiertas() from public, anon;
revoke execute on function anular_venta(uuid) from public, anon;
revoke execute on function cerrar_caja() from public, anon;
revoke execute on function detalle_cierre(uuid) from public, anon;
grant execute on function rol_actual() to authenticated;
grant execute on function es_dueno() to authenticated;
grant execute on function actualizar_empleado(uuid, text, text) to authenticated;
grant execute on function registrar_venta(jsonb, text) to authenticated;
grant execute on function ventas_abiertas() to authenticated;
grant execute on function anular_venta(uuid) to authenticated;
grant execute on function cerrar_caja() to authenticated;
grant execute on function detalle_cierre(uuid) to authenticated;
