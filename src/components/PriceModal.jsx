import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { moneyOrDash, parseNum, pct, round2 } from '../utils'

const MODES = {
  pct: { title: 'Aumentar un %', help: 'Sube o baja los precios un porcentaje. Para bajar, usá un número negativo (ej: -10).' },
  fijo: { title: 'Precio fijo', help: 'Todos los productos seleccionados quedan con el mismo precio.' },
  margen: { title: 'Margen', help: 'El precio de venta pasa a ser el precio de compra más un porcentaje de ganancia.' },
}

const CAMPOS = {
  pct: [
    ['ambos', 'Compra y venta', 'Cuando el proveedor te sube los precios'],
    ['compra', 'Solo precio de compra', ''],
    ['venta', 'Solo precio de venta', 'Cuando cambiás tu ganancia'],
  ],
  fijo: [
    ['venta', 'Precio de venta', ''],
    ['compra', 'Precio de compra', ''],
  ],
}

function Cell({ before, after }) {
  if (before === after) return <span>{moneyOrDash(after)}</span>
  return (
    <span>
      <span className="old">{moneyOrDash(before)}</span> <strong>{moneyOrDash(after)}</strong>
    </span>
  )
}

export default function PriceModal({ ids, onClose, onDone }) {
  const [mode, setMode] = useState('pct')
  const [campo, setCampo] = useState('ambos')
  const [value, setValue] = useState('')
  const [sample, setSample] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      .from('productos')
      .select('id,nombre,precio_compra,precio_venta')
      .in('id', ids.slice(0, 5))
      .then(({ data }) => setSample(data ?? []))
  }, [ids])

  function changeMode(m) {
    setMode(m)
    setCampo(m === 'pct' ? 'ambos' : 'venta')
  }

  const num = parseNum(value)
  const valid = !Number.isNaN(num) && (mode === 'fijo' ? num >= 0 : num > -100)

  function calc(s) {
    let c = s.precio_compra === null ? null : Number(s.precio_compra)
    let v = Number(s.precio_venta)
    if (mode === 'pct') {
      const f = 1 + num / 100
      if (campo !== 'compra') v = round2(v * f)
      if (campo !== 'venta' && c !== null) c = round2(c * f)
    } else if (mode === 'fijo') {
      if (campo === 'venta') v = round2(num)
      else c = round2(num)
    } else if (c !== null) {
      v = round2(c * (1 + num / 100))
    }
    return { c, v }
  }

  const label =
    mode === 'pct'
      ? `${num > 0 ? '+' : ''}${pct(num)}% en ${campo === 'ambos' ? 'compra y venta' : campo === 'compra' ? 'precio de compra' : 'precio de venta'}`
      : mode === 'fijo'
      ? `${campo === 'venta' ? 'precio de venta' : 'precio de compra'} fijo`
      : `venta = compra + ${pct(num)}%`

  async function apply() {
    setBusy(true)
    setError('')
    let res
    if (mode === 'pct') res = await supabase.rpc('aumentar_precios', { p_ids: ids, p_porcentaje: num, p_campo: campo })
    else if (mode === 'fijo') res = await supabase.rpc('fijar_precios', { p_ids: ids, p_precio: num, p_campo: campo })
    else res = await supabase.rpc('fijar_margen', { p_ids: ids, p_margen: num })
    if (res.error) {
      setError('No se pudo aplicar el cambio: ' + res.error.message)
      setBusy(false)
      return
    }
    onDone({ ...res.data, omitidos: ids.length - res.data.actualizados }, label)
  }

  const sinCostoEnMuestra = sample.some((s) => s.precio_compra === null)

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide">
        <h2>
          Cambiar precios de {ids.length} {ids.length === 1 ? 'producto' : 'productos'}
        </h2>

        <div className="segmented" role="tablist">
          {Object.entries(MODES).map(([k, v]) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => changeMode(k)}>
              {v.title}
            </button>
          ))}
        </div>
        <p className="muted small-text">{MODES[mode].help}</p>

        {mode !== 'margen' && (
          <div className="radios" role="radiogroup" aria-label="Qué precio cambiar">
            <span className="units-label">¿Qué precio cambiar?</span>
            {CAMPOS[mode].map(([k, name, note]) => (
              <label key={k} className={'radio' + (campo === k ? ' on' : '')}>
                <input type="radio" name="campo" checked={campo === k} onChange={() => setCampo(k)} />
                <span>
                  {name}
                  {note && <span className="hint"> {note}</span>}
                </span>
              </label>
            ))}
          </div>
        )}

        <label>
          {mode === 'pct' ? 'Porcentaje' : mode === 'fijo' ? 'Nuevo precio' : 'Margen de ganancia (%)'}
          <input
            autoFocus
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={mode === 'fijo' ? 'Ej: 2500' : mode === 'pct' ? 'Ej: 15' : 'Ej: 40'}
          />
        </label>

        {valid && sample.length > 0 && (
          <div className="preview">
            <p className="muted">Así quedarían los primeros productos:</p>
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="num">Compra</th>
                  <th className="num">Venta</th>
                </tr>
              </thead>
              <tbody>
                {sample.map((s) => {
                  const n = calc(s)
                  return (
                    <tr key={s.id}>
                      <td>{s.nombre}</td>
                      <td className="num">
                        <Cell before={s.precio_compra === null ? null : Number(s.precio_compra)} after={n.c} />
                      </td>
                      <td className="num">
                        <Cell before={Number(s.precio_venta)} after={n.v} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {ids.length > sample.length && <p className="muted">…y {ids.length - sample.length} más.</p>}
          </div>
        )}

        {valid && sinCostoEnMuestra && (mode === 'margen' || (mode === 'pct' && campo === 'compra')) && (
          <p className="warn">Los productos sin precio de compra no se modifican con esta opción.</p>
        )}
        {valid && mode !== 'fijo' && Math.abs(num) >= 30 && (
          <p className="warn">Es un cambio grande. Revisá que el número esté bien escrito.</p>
        )}
        {error && <p className="error">{error}</p>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!valid || busy} onClick={apply}>
            {busy ? 'Aplicando…' : `Aplicar a ${ids.length} ${ids.length === 1 ? 'producto' : 'productos'}`}
          </button>
        </div>
      </div>
    </div>
  )
}
