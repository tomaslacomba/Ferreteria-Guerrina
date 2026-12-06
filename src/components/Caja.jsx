import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { cantidadTexto, fechaLarga, horaCorta, medioNombre, money, pct, round2 } from '../utils'
import Icon from './Icons.jsx'
import SaleList from './SaleList.jsx'

function resumir(ventas) {
  const r = { n: 0, vendido: 0, costo: 0, ganancia: 0, sinCosto: 0, medio: {}, vendedor: {} }
  for (const v of ventas) {
    if (v.anulada) continue
    r.n++
    r.vendido += Number(v.total)
    r.medio[v.medio_pago] = (r.medio[v.medio_pago] || 0) + Number(v.total)
    const quien = v.vendedor || 'Sin nombre'
    r.vendedor[quien] = (r.vendedor[quien] || 0) + Number(v.total)
    for (const i of v.items) {
      const q = Number(i.cantidad)
      const pv = Number(i.precio_venta)
      if (i.precio_compra == null) r.sinCosto += q * pv
      else {
        const pc = Number(i.precio_compra)
        r.costo += q * pc
        r.ganancia += q * (pv - pc)
      }
    }
  }
  for (const k of ['vendido', 'costo', 'ganancia', 'sinCosto']) r[k] = round2(r[k])
  return r
}

function Desglose({ titulo, datos }) {
  const filas = Object.entries(datos || {}).sort((a, b) => b[1] - a[1])
  return (
    <div className="desglose">
      <h4>{titulo}</h4>
      {filas.length === 0 ? <p className="muted small-text">Sin datos</p> : (
        <table>
          <tbody>
            {filas.map(([k, v]) => (
              <tr key={k}>
                <td>{titulo === 'Por medio de pago' ? medioNombre(k) : k}</td>
                <td className="num">{money(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default function Caja({ notify, ask, version, bump }) {
  const [ventas, setVentas] = useState([])
  const [cierres, setCierres] = useState([])
  const [loading, setLoading] = useState(true)
  const [closing, setClosing] = useState(false)
  const [hecho, setHecho] = useState(null)
  const [abierto, setAbierto] = useState(null)
  const [detalle, setDetalle] = useState({})

  const load = useCallback(async () => {
    const [v, c] = await Promise.all([
      supabase.rpc('ventas_abiertas'),
      supabase.from('cierres_caja').select('*').order('cerrado_en', { ascending: false }).limit(60),
    ])
    if (v.error) notify('No se pudieron cargar las ventas: ' + v.error.message, 'error')
    else setVentas(v.data)
    if (c.error) notify('No se pudo cargar el historial de cierres: ' + c.error.message, 'error')
    else setCierres(c.data)
    setLoading(false)
  }, [notify])

  useEffect(() => {
    load()
  }, [load, version])

  const r = useMemo(() => resumir(ventas), [ventas])
  const margen = r.costo > 0 ? (r.ganancia / r.costo) * 100 : null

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
    load()
  }

  async function cerrar() {
    const ok = await ask({
      title: 'Cerrar caja',
      message:
        `Se van a cerrar ${r.n} ${r.n === 1 ? 'venta' : 'ventas'} por ${money(r.vendido)}, con una ganancia de ${money(r.ganancia)}.` +
        ' Después del cierre no se pueden anular.',
      confirmLabel: 'Sí, cerrar caja',
    })
    if (!ok) return
    setClosing(true)
    const { data, error } = await supabase.rpc('cerrar_caja')
    setClosing(false)
    if (error) return notify('No se pudo cerrar la caja: ' + error.message, 'error')
    setHecho(data)
    notify(`Ganancia del cierre: ${money(data.ganancia)}.`, 'ok', null, 'Caja cerrada')
    bump()
  }

  async function toggle(c) {
    if (abierto === c.id) return setAbierto(null)
    setAbierto(c.id)
    if (!detalle[c.id]) {
      const { data, error } = await supabase.rpc('detalle_cierre', { p_cierre: c.id })
      if (error) return notify('No se pudo cargar el detalle: ' + error.message, 'error')
      setDetalle((d) => ({ ...d, [c.id]: data }))
    }
  }

  if (loading) return <p className="muted">Cargando…</p>

  return (
    <div className="caja">
      {hecho && (
        <section className="closed-banner">
          <span className="closed-check"><Icon name="check" size={30} /></span>
          <div>
            <h2>Caja cerrada</h2>
            <p>
              {hecho.cant_ventas} {hecho.cant_ventas === 1 ? 'venta' : 'ventas'} · vendido {money(hecho.total_vendido)} · costo {money(hecho.total_costo)}
            </p>
          </div>
          <div className="closed-gain">
            <span>Ganancia del día</span>
            <strong>{money(hecho.ganancia)}</strong>
          </div>
          <button className="toast-close" aria-label="Cerrar aviso" onClick={() => setHecho(null)}><Icon name="close" size={18} /></button>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Caja abierta</h2>
          <button className="btn primary" disabled={r.n === 0 || closing} onClick={cerrar}>
            {closing ? 'Cerrando…' : 'Cerrar caja'}
          </button>
        </div>

        <div className="stats">
          <div className="stat hero">
            <span>Ganancia</span>
            <strong key={r.ganancia} className={r.ganancia < 0 ? 'neg' : 'pos'}>{money(r.ganancia)}</strong>
            <small>{margen === null ? 'Sin costos cargados' : `${pct(margen)}% sobre el costo`}</small>
          </div>
          <div className="stat">
            <span>Vendido</span>
            <strong>{money(r.vendido)}</strong>
            <small>{r.n} {r.n === 1 ? 'venta' : 'ventas'}</small>
          </div>
          <div className="stat">
            <span>Costo de lo vendido</span>
            <strong>{money(r.costo)}</strong>
          </div>
        </div>

        {r.sinCosto > 0 && (
          <p className="notice-line">
            Se vendieron {money(r.sinCosto)} en productos que no tienen precio de compra. Su ganancia no está incluida: cargá el costo en Productos.
          </p>
        )}

        <div className="desgloses">
          <Desglose titulo="Por medio de pago" datos={r.medio} />
          <Desglose titulo="Por empleado" datos={r.vendedor} />
        </div>
      </section>

      <section className="panel">
        <h2>Ventas de esta caja</h2>
        <SaleList ventas={ventas} onAnular={anular} costos vendedor />
      </section>

      <section className="panel">
        <h2>Cierres anteriores</h2>
        {cierres.length === 0 ? (
          <p className="empty">Todavía no cerraste ninguna caja.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cierre</th>
                  <th className="num">Ventas</th>
                  <th className="num">Vendido</th>
                  <th className="num">Costo</th>
                  <th className="num">Ganancia</th>
                  <th>Cerró</th>
                </tr>
              </thead>
              <tbody>
                {cierres.map((c) => (
                  <Fragment key={c.id}>
                    <tr className="clickable" onClick={() => toggle(c)} aria-expanded={abierto === c.id}>
                      <td>
                        <span className="chev">{abierto === c.id ? '▾' : '▸'}</span> {fechaLarga(c.cerrado_en)} <span className="muted">{horaCorta(c.cerrado_en)}</span>
                      </td>
                      <td className="num">{c.cant_ventas}</td>
                      <td className="num">{money(c.total_vendido)}</td>
                      <td className="num">{money(c.total_costo)}</td>
                      <td className="num"><strong className={Number(c.ganancia) < 0 ? 'neg' : 'pos'}>{money(c.ganancia)}</strong></td>
                      <td>{c.cerrado_por}</td>
                    </tr>
                    {abierto === c.id && (
                      <tr className="detail-row">
                        <td colSpan="6">
                          <div className="desgloses">
                            <Desglose titulo="Por medio de pago" datos={c.por_medio} />
                            <Desglose titulo="Por empleado" datos={c.por_vendedor} />
                          </div>
                          {Number(c.venta_sin_costo) > 0 && (
                            <p className="notice-line">En ese cierre se vendieron {money(c.venta_sin_costo)} en productos sin precio de compra (su ganancia no estaba incluida).</p>
                          )}
                          <h4>Productos vendidos</h4>
                          {!detalle[c.id] ? <p className="muted">Cargando…</p> : (
                            <table className="sale-items">
                              <thead>
                                <tr><th>Producto</th><th className="num">Cantidad</th><th className="num">Vendido</th><th className="num">Ganancia</th></tr>
                              </thead>
                              <tbody>
                                {detalle[c.id].map((p, k) => (
                                  <tr key={k}>
                                    <td>{p.nombre}</td>
                                    <td className="num">{cantidadTexto(Number(p.cantidad))} {p.unidad ? p.unidad.toLowerCase() : ''}</td>
                                    <td className="num">{money(p.vendido)}</td>
                                    <td className="num">{p.sin_costo ? <span className="muted">sin costo</span> : <span className="pos">{money(p.ganancia)}</span>}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
