import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { MEDIOS, cantidadTexto, medioNombre, money, parseNum, round2, round3 } from '../utils'
import Icon from './Icons.jsx'
import SaleList from './SaleList.jsx'

export default function Sales({ notify, ask, esDueno, version }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [active, setActive] = useState(0)
  const [cart, setCart] = useState([])
  const [medio, setMedio] = useState('efectivo')
  const [saving, setSaving] = useState(false)
  const [ventas, setVentas] = useState([])
  const [loadingVentas, setLoadingVentas] = useState(true)
  const inputRef = useRef(null)
  const reqRef = useRef(0)

  const loadVentas = useCallback(async () => {
    const { data, error } = await supabase.rpc('ventas_abiertas')
    if (error) notify('No se pudieron cargar las ventas: ' + error.message, 'error')
    else setVentas(data)
    setLoadingVentas(false)
  }, [notify])

  useEffect(() => {
    loadVentas()
  }, [loadVentas, version])

  // ----- búsqueda de productos (todas las palabras tienen que estar en el nombre) -----
  useEffect(() => {
    const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5)
    if (!words.length) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    const t = setTimeout(async () => {
      const req = ++reqRef.current
      let query = supabase.from('catalogo').select('id,nombre,precio_venta,unidad,proveedor')
      for (const w of words) query = query.ilike('nombre', `%${w.replace(/[\\%_]/g, (c) => '\\' + c)}%`)
      const { data, error } = await query.order('nombre').limit(30)
      if (req !== reqRef.current) return
      if (error) notify('No se pudo buscar: ' + error.message, 'error')
      else {
        setResults(data)
        setActive(0)
      }
      setSearching(false)
    }, 180)
    return () => clearTimeout(t)
  }, [q, notify])

  // ----- carrito -----
  function add(p) {
    setCart((c) => {
      const i = c.findIndex((l) => l.id === p.id)
      if (i >= 0) {
        return c.map((l, j) => (j === i ? { ...l, cantidad: cantidadTexto(round3((parseNum(l.cantidad) || 0) + 1)) } : l))
      }
      return [...c, { id: p.id, nombre: p.nombre, unidad: p.unidad, precio: Number(p.precio_venta), cantidad: '1' }]
    })
    setQ('')
    setResults([])
    setActive(0)
    inputRef.current?.focus()
  }

  const setQty = (id, value) => setCart((c) => c.map((l) => (l.id === id ? { ...l, cantidad: value } : l)))
  const step = (id, delta) =>
    setCart((c) =>
      c.map((l) => {
        if (l.id !== id) return l
        const n = parseNum(l.cantidad)
        const base = Number.isNaN(n) ? 0 : n
        const next = delta < 0 && base <= 1 ? base : round3(Math.max(0, base + delta))
        return { ...l, cantidad: cantidadTexto(next) }
      })
    )
  const remove = (id) => setCart((c) => c.filter((l) => l.id !== id))

  const lines = cart.map((l) => {
    const n = parseNum(l.cantidad)
    return { ...l, n, valida: !Number.isNaN(n) && n > 0, subtotal: round2(l.precio * (Number.isNaN(n) ? 0 : n)) }
  })
  const total = round2(lines.reduce((a, l) => a + l.subtotal, 0))
  const todoValido = lines.length > 0 && lines.every((l) => l.valida)

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      add(results[active])
    } else if (e.key === 'Escape') {
      setQ('')
    }
  }

  async function registrar() {
    if (!todoValido || saving) return
    setSaving(true)
    const items = lines.map((l) => ({ producto_id: l.id, cantidad: l.n }))
    const { data, error } = await supabase.rpc('registrar_venta', { p_items: items, p_medio: medio })
    setSaving(false)
    if (error) return notify('No se pudo registrar la venta: ' + error.message, 'error')
    const cambio = Math.abs(Number(data.total) - total) > 0.005
    notify(
      `Total cobrado: ${money(data.total)} en ${medioNombre(medio).toLowerCase()}.` +
        (cambio ? ' Cambió el precio de algún producto desde que lo agregaste.' : ''),
      'sale'
    )
    setCart([])
    setMedio('efectivo')
    loadVentas()
    inputRef.current?.focus()
  }

  async function anular(v) {
    const ok = await ask({
      title: 'Anular venta',
      message: `Vas a anular la venta de ${money(v.total)}. Deja de contar en la caja y no se puede volver a activar.`,
      confirmLabel: 'Sí, anular',
      danger: true,
    })
    if (!ok) return
    const { error } = await supabase.rpc('anular_venta', { p_id: v.id })
    if (error) return notify('No se pudo anular: ' + error.message, 'error')
    notify(`La venta de ${money(v.total)} quedó anulada.`, 'delete', null, 'Venta anulada')
    loadVentas()
  }

  const activas = ventas.filter((v) => !v.anulada)
  const totalCaja = round2(activas.reduce((a, v) => a + Number(v.total), 0))

  return (
    <div className="sales">
      <div className="sales-grid">
        {/* ---------- buscador ---------- */}
        <section className="panel">
          <h2>Buscar producto</h2>
          <div className="search-big">
            <Icon name="search" size={22} />
            <input
              ref={inputRef}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Escribí el nombre del producto…"
              aria-label="Buscar producto"
            />
          </div>

          <div className="results" role="listbox" aria-label="Resultados">
            {results.map((p, i) => (
              <button key={p.id} role="option" aria-selected={i === active} className={'result' + (i === active ? ' on' : '')} onMouseEnter={() => setActive(i)} onClick={() => add(p)}>
                <span className="result-name">
                  {p.nombre}
                  {p.unidad && <span className="unit">por {p.unidad.toLowerCase()}</span>}
                  <small>{p.proveedor}</small>
                </span>
                <span className="result-price">{money(p.precio_venta)}</span>
                <span className="result-add"><Icon name="plus" size={18} /></span>
              </button>
            ))}
            {!searching && q.trim() && results.length === 0 && <p className="empty">No se encontró ningún producto con ese nombre.</p>}
            {!q.trim() && <p className="empty hintbox">Escribí para buscar. Tocá un producto (o usá las flechas y Enter) para agregarlo a la venta.</p>}
          </div>
        </section>

        {/* ---------- venta actual ---------- */}
        <section className="panel cart">
          <h2>Venta actual</h2>

          {lines.length === 0 ? (
            <p className="empty hintbox">Todavía no agregaste productos.</p>
          ) : (
            <div className="cart-lines">
              {lines.map((l) => (
                <div key={l.id} className="cart-line">
                  <div className="cart-name">
                    {l.nombre}
                    <small>{money(l.precio)}{l.unidad ? ` por ${l.unidad.toLowerCase()}` : ''}</small>
                  </div>
                  <div className={'qty' + (l.valida ? '' : ' bad')}>
                    <button onClick={() => step(l.id, -1)} aria-label="Menos"><Icon name="minus" size={16} /></button>
                    <input inputMode="decimal" value={l.cantidad} onChange={(e) => setQty(l.id, e.target.value)} onFocus={(e) => e.target.select()} aria-label={'Cantidad de ' + l.nombre} />
                    <button onClick={() => step(l.id, 1)} aria-label="Más"><Icon name="plus" size={16} /></button>
                  </div>
                  <div className="cart-sub">{money(l.subtotal)}</div>
                  <button className="cart-x" onClick={() => remove(l.id)} aria-label={'Quitar ' + l.nombre}><Icon name="close" size={16} /></button>
                </div>
              ))}
            </div>
          )}

          <div className="total-row">
            <span>Total</span>
            <strong key={total} className="total-amount">{money(total)}</strong>
          </div>

          <div className="pay" role="radiogroup" aria-label="Medio de pago">
            {MEDIOS.map(([k, label]) => (
              <button key={k} role="radio" aria-checked={medio === k} className={medio === k ? 'on' : ''} onClick={() => setMedio(k)}>
                {label}
              </button>
            ))}
          </div>

          <button className="btn primary big" disabled={!todoValido || saving} onClick={registrar}>
            {saving ? 'Registrando…' : 'Registrar venta'}
          </button>
          {lines.some((l) => !l.valida) && <p className="warn-text">Revisá las cantidades: tienen que ser un número mayor a 0.</p>}
          {cart.length > 0 && (
            <button className="link muted-link" onClick={() => setCart([])}>Vaciar venta</button>
          )}
        </section>
      </div>

      {/* ---------- ventas de la caja ---------- */}
      <section className="panel">
        <div className="panel-head">
          <h2>{esDueno ? 'Ventas de la caja abierta' : 'Mis ventas de esta caja'}</h2>
          <span className="muted">
            {activas.length} {activas.length === 1 ? 'venta' : 'ventas'} · {money(totalCaja)}
          </span>
        </div>
        {loadingVentas ? <p className="muted">Cargando…</p> : <SaleList ventas={ventas} onAnular={anular} vendedor={esDueno} />}
      </section>
    </div>
  )
}
