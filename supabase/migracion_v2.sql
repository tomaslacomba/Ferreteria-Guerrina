-- =====================================================================
-- FERRETERÍA - MIGRACIÓN de la versión 1 a la versión 2
-- Conserva todos tus productos y el historial.
--   * El "precio" actual pasa a llamarse "precio de venta".
--   * Se agregan "precio de compra" (vacío en los productos existentes) y "unidad".
-- Pegá TODO este archivo en Supabase > SQL Editor > New query y ejecutalo (Run).
-- Se puede ejecutar más de una vez sin problemas.
-- =====================================================================

do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'productos' and column_name = 'precio'
  ) then
    alter table productos rename column precio to precio_venta;
  end if;
end $$;

alter table productos add column if not exists precio_compra numeric(14,2) check (precio_compra >= 0);
alter table productos add column if not exists unidad text;

alter table historial_precios add column if not exists campo text not null default 'venta';
alter table historial_precios alter column precio_anterior drop not null;
alter table historial_precios alter column precio_nuevo drop not null;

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
