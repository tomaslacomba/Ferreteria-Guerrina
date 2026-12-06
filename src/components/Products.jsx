import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { margenPct, money, parseNum, pct } from '../utils'
import ProductForm from './ProductForm.jsx'
import PriceModal from './PriceModal.jsx'

const PAGE = 50
const SELECT =
  'id,nombre,precio_compra,precio_venta,unidad,proveedor_id,tipo_id,actualizado_en,proveedores(nombre),tipos(nombre)'
const KEY = { compra: 'precio_compra', venta: 'precio_venta' }
const EMPTY = { q: '', proveedor: '', tipo: '', sinCosto: false }

export default function Products({ notify, ask, undoLote, version, bump }) {
  const [proveedores, setProveedores] = useState([])
  const [tipos, setTipos] = useState([])
  const [filters, setFilters] = useState(EMPTY)
  const [debouncedQ, setDebouncedQ] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(new Set())
  const [selectingAll, setSelectingAll] = useState(false)
  const [editing, setEditing] = useState(null) // null = cerrado, {} = nuevo, objeto = editar
  const [priceModal, setPriceModal] = useState(false)
  const [inline, setInline] = useState(null) // { id, campo, val }
  const [flashId, setFlashId] = useState(null)
  const cancelRef = useRef(false)
  const reqRef = useRef(0)

  const loadLists = useCallback(async () => {
    const [p, t] = await Promise.all([
      supabase.from('proveedores').select('id,nombre').order('nombre'),
      supabase.from('tipos').select('id,nombre').order('nombre'),
    ])
    if (p.error || t.error) return notify('No se pudieron cargar proveedores y tipos.', 'error')
    setProveedores(p.data)
    setTipos(t.data)
  }, [notify])

  useEffect(() => {
    loadLists()
  }, [loadLists, version])

  // búsqueda por nombre con pequeña espera mientras se escribe
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ((prev) => {
        if (prev !== filters.q) {
          setPage(0)
          setSelected(new Set())
        }
        return filters.q
      })
    }, 300)
    return () => clearTimeout(t)
  }, [filters.q])

  function applyFilters(query) {
    if (filters.proveedor) query = query.eq('proveedor_id', filters.proveedor)
    if (filters.tipo) query = query.eq('tipo_id', filters.tipo)
    if (filters.sinCosto) query = query.is('precio_compra', null)
    const q = debouncedQ.trim().replace(/[\\%_]/g, (c) => '\\' + c)
    if (q) query = query.ilike('nombre', `%${q}%`)
    return query
  }

  useEffect(() => {
    const req = ++reqRef.current
    setLoading(true)
    applyFilters(supabase.from('productos').select(SELECT, { count: 'exact' }))
      .order('nombre')
      .order('id')
      .range(page * PAGE, page * PAGE + PAGE - 1)
      .then(({ data, error, count }) => {
        if (req !== reqRef.current) return
        if (error) notify('No se pudieron cargar los productos: ' + error.message, 'error')
        else {
          setRows(data)
          setTotal(count ?? 0)
        }
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, filters.proveedor, filters.tipo, filters.sinCosto, page, version])

  function setFilter(key, value) {
    setFilters((f) => ({ ...f, [key]: value }))
    if (key !== 'q') {
      setPage(0)
      setSelected(new Set())
    }
  }

  function clearFilters() {
    setFilters(EMPTY)
    setDebouncedQ('')
    setPage(0)
    setSelected(new Set())
  }

  // ----- selección -----
  const pageIds = rows.map((r) => r.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))

  function togglePage() {
    const next = new Set(selected)
    if (allPageSelected) pageIds.forEach((id) => next.delete(id))
    else pageIds.forEach((id) => next.add(id))
    setSelected(next)
  }

  function toggleOne(id) {
    const next = new Set(selected)
    next.has(id) ? next.delete(id) : next.add(id)
    setSelected(next)
  }

  async function selectAllResults() {
    setSelectingAll(true)
    const ids = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await applyFilters(supabase.from('productos').select('id'))
        .order('id')
        .range(from, from + 999)
      if (error) {
        notify('No se pudo seleccionar todo: ' + error.message, 'error')
        setSelectingAll(false)
        return
      }
      ids.push(...data.map((r) => r.id))
      if (data.length < 1000) break
    }
    setSelected(new Set(ids))
    setSelectingAll(false)
  }

  // ----- edición de precios directamente en la tabla -----
  function startInline(r, campo) {
    const cur = r[KEY[campo]]
    setInline({ id: r.id, campo, val: cur === null ? '' : String(cur).replace('.', ',') })
  }

  async function saveInline(row) {
    const { campo, val } = inline
    const key = KEY[campo]
    const nombrePrecio = campo === 'venta' ? 'Precio de venta' : 'Precio de compra'
    setInline(null)
    if (String(val).trim() === '') {
      if (row[key] !== null) notify('Ingresá un precio válido.', 'error')
      return
    }
    const n = parseNum(val)
    if (Number.isNaN(n) || n < 0) return notify('El precio ingresado no es válido.', 'error')
    if (row[key] !== null && n === Number(row[key])) return
    const { data, error } = await supabase.rpc('fijar_precios', { p_ids: [row.id], p_precio: n, p_campo: campo })
    if (error) return notify('No se pudo guardar el precio: ' + error.message, 'error')
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, [key]: n } : r)))
    notify(`${nombrePrecio} de "${row.nombre}" actualizado.`, 'ok', { label: 'Deshacer', run: () => undoLote(data.lote) })
  }

  function priceCell(r, campo) {
    const value = r[KEY[campo]]
    if (inline && inline.id === r.id && inline.campo === campo) {
      return (
        <input
          className="inline-price"
          autoFocus
          inputMode="decimal"
          value={inline.val}
          onChange={(e) => setInline({ ...inline, val: e.target.value })}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              cancelRef.current = true
              e.currentTarget.blur()
            }
          }}
          onBlur={() => {
            if (cancelRef.current) {
              cancelRef.current = false
              setInline(null)
            } else saveInline(r)
          }}
        />
      )
    }
    if (value === null) {
      return (
        <button className="price-btn missing" title="Clic para cargar el precio de compra" onClick={() => startInline(r, campo)}>
          Cargar
        </button>
      )
    }
    return (
      <button className={'price-btn' + (campo === 'venta' ? ' strong' : '')} title="Clic para cambiar el precio" onClick={() => startInline(r, campo)}>
        {money(value)}
      </button>
    )
  }

  function margen(r) {
    const m = margenPct(r.precio_compra, r.precio_venta)
    if (m === null) return <span className="muted">—</span>
    return (
      <span className={m < 0 ? 'neg' : 'pos'} title="Ganancia sobre el precio de compra">
        {m > 0 ? '+' : ''}
        {pct(m)}%
      </span>
    )
  }

  async function removeProduct(row) {
    const ok = await ask({
      title: 'Eliminar producto',
      message: `Vas a eliminar «${row.nombre}». Las ventas ya registradas con este producto se conservan, pero el producto desaparece de la lista y no se puede recuperar.`,
      confirmLabel: 'Sí, eliminar',
      danger: true,
    })
    if (!ok) return
    const { error } = await supabase.from('productos').delete().eq('id', row.id)
    if (error) return notify('No se pudo eliminar: ' + error.message, 'error')
    setSelected((s) => {
      const n = new Set(s)
      n.delete(row.id)
      return n
    })
    notify(`«${row.nombre}» fue eliminado de la lista.`, 'delete')
    bump()
  }

  const pages = Math.max(1, Math.ceil(total / PAGE))
  const hasFilters = filters.q || filters.proveedor || filters.tipo || filters.sinCosto
  const proveedorNombre = proveedores.find((p) => p.id === filters.proveedor)?.nombre

  return (
    <>
      <section className="toolbar">
        <label className="grow">
          Buscar producto
          <input type="search" placeholder="Nombre del producto" value={filters.q} onChange={(e) => setFilter('q', e.target.value)} />
        </label>
        <label>
          Proveedor
          <select value={filters.proveedor} onChange={(e) => setFilter('proveedor', e.target.value)}>
            <option value="">Todos</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo
          <select value={filters.tipo} onChange={(e) => setFilter('tipo', e.target.value)}>
            <option value="">Todos</option>
            {tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" onClick={() => setEditing({})}>
          Agregar producto
        </button>
      </section>

      <div className="subtoolbar">
        <label className="check-inline">
          <input type="checkbox" checked={filters.sinCosto} onChange={(e) => setFilter('sinCosto', e.target.checked)} />
          Ver solo los que no tienen precio de compra
        </label>
        {hasFilters && (
          <button className="link" onClick={clearFilters}>
            Limpiar filtros
          </button>
        )}
      </div>

      {selected.size > 0 && (
        <section className="bulkbar">
          <strong>
            {selected.size} {selected.size === 1 ? 'producto seleccionado' : 'productos seleccionados'}
          </strong>
          <button className="btn primary" onClick={() => setPriceModal(true)}>
            Cambiar precios
          </button>
          <button className="btn ghost-light" onClick={() => setSelected(new Set())}>
            Quitar selección
          </button>
        </section>
      )}

      {allPageSelected && total > rows.length && selected.size < total && (
        <div className="notice">
          Están seleccionados los {rows.length} productos de esta página.{' '}
          <button className="link" onClick={selectAllResults} disabled={selectingAll}>
            {selectingAll
              ? 'Seleccionando…'
              : proveedorNombre && !filters.q && !filters.tipo && !filters.sinCosto
              ? `Seleccionar los ${total} productos de ${proveedorNombre}`
              : `Seleccionar los ${total} productos de la búsqueda`}
          </button>
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="check">
                <input type="checkbox" checked={allPageSelected} onChange={togglePage} aria-label="Seleccionar la página" />
              </th>
              <th>Producto</th>
              <th>Proveedor</th>
              <th>Tipo</th>
              <th className="num">Compra</th>
              <th className="num">Venta</th>
              <th className="num" title="Ganancia sobre el precio de compra">
                Margen
              </th>
              <th className="actions"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={(selected.has(r.id) ? 'sel' : '') + (flashId === r.id ? ' flash' : '')}>
                <td className="check">
                  <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)} aria-label={'Seleccionar ' + r.nombre} />
                </td>
                <td>
                  {r.nombre}
                  {r.unidad && <span className="unit">por {r.unidad.toLowerCase()}</span>}
                </td>
                <td>{r.proveedores?.nombre}</td>
                <td>{r.tipos?.nombre || <span className="muted">—</span>}</td>
                <td className="num">
                  {priceCell(r, 'compra')}
                </td>
                <td className="num">
                  {priceCell(r, 'venta')}
                </td>
                <td className="num">
                  {margen(r)}
                </td>
                <td className="actions">
                  <button className="link" onClick={() => setEditing(r)}>
                    Editar
                  </button>
                  <button className="link danger" onClick={() => removeProduct(r)}>
                    Eliminar
                  </button>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan="8" className="empty">
                  {hasFilters
                    ? 'No hay productos que coincidan con los filtros.'
                    : 'Todavía no cargaste productos. Usá "Agregar producto" para empezar.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {loading && <div className="loading">Cargando…</div>}
      </div>

      <footer className="pager">
        <span>
          {total} {total === 1 ? 'producto' : 'productos'}
        </span>
        <div>
          <button className="btn ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </button>
          <span className="pageinfo">
            Página {page + 1} de {pages}
          </span>
          <button className="btn ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </button>
        </div>
      </footer>

      {editing && (
        <ProductForm
          product={editing.id ? editing : null}
          proveedores={proveedores}
          tipos={tipos}
          notify={notify}
          onClose={() => setEditing(null)}
          onSaved={(id) => {
            setEditing(null)
            bump()
            if (id) {
              setFlashId(id)
              setTimeout(() => setFlashId(null), 4000)
            }
          }}
        />
      )}

      {priceModal && (
        <PriceModal
          ids={[...selected]}
          onClose={() => setPriceModal(false)}
          onDone={(res, label) => {
            setPriceModal(false)
            setSelected(new Set())
            bump()
            const extra = res.omitidos > 0 ? ` ${res.omitidos} no se modificaron por no tener precio de compra.` : ''
            notify(`${res.actualizados} productos actualizados (${label}).${extra}`, 'ok', {
              label: 'Deshacer',
              run: () => undoLote(res.lote),
            })
          }}
        />
      )}
    </>
  )
}
