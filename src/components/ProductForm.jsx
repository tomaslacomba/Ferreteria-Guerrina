import { useState } from 'react'
import { supabase } from '../supabaseClient'
import { UNIDADES, margenPct, money, parseNum, pct, round2, toField } from '../utils'

async function ensure(table, list, name) {
  const n = name.trim()
  const found = list.find((x) => x.nombre.toLowerCase() === n.toLowerCase())
  if (found) return found.id
  const { data, error } = await supabase.from(table).insert({ nombre: n }).select('id').single()
  if (error) throw error
  return data.id
}

export default function ProductForm({ product, proveedores, tipos, notify, onClose, onSaved }) {
  const [nombre, setNombre] = useState(product?.nombre ?? '')
  const [proveedor, setProveedor] = useState(product?.proveedores?.nombre ?? '')
  const [tipo, setTipo] = useState(product?.tipos?.nombre ?? '')
  const [compra, setCompra] = useState(toField(product?.precio_compra))
  const [venta, setVenta] = useState(toField(product?.precio_venta))
  const [margen, setMargen] = useState('')
  const [unidad, setUnidad] = useState(product?.unidad ?? '')
  const [otra, setOtra] = useState(Boolean(product?.unidad) && !UNIDADES.includes(product.unidad))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // El precio de compra es obligatorio al crear (para poder calcular ganancias).
  // Al editar un producto viejo que nunca tuvo costo, se puede dejar vacío.
  const compraObligatorio = !product || product.precio_compra !== null

  const compraN = parseNum(compra)
  const ventaN = parseNum(venta)
  const m = margenPct(compraN, ventaN)
  const hayGanancia = !Number.isNaN(compraN) && !Number.isNaN(ventaN) && compraN > 0

  function pickUnidad(u) {
    setOtra(false)
    setUnidad(unidad === u ? '' : u)
  }
  function toggleOtra() {
    setUnidad('')
    setOtra(!otra)
  }
  function onMargen(value) {
    setMargen(value)
    const mm = parseNum(value)
    if (!Number.isNaN(mm) && mm > -100 && !Number.isNaN(compraN)) {
      setVenta(toField(round2(compraN * (1 + mm / 100))))
    }
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!nombre.trim()) return setError('Ingresá el nombre del producto.')
    if (!proveedor.trim()) return setError('Ingresá el proveedor.')
    if (compra.trim() === '' && compraObligatorio) return setError('Ingresá el precio de compra (lo que te cuesta).')
    if (compra.trim() !== '' && (Number.isNaN(compraN) || compraN < 0)) return setError('El precio de compra no es válido.')
    if (Number.isNaN(ventaN) || ventaN < 0) return setError('Ingresá el precio de venta.')

    setBusy(true)
    try {
      const proveedor_id = await ensure('proveedores', proveedores, proveedor)
      const tipo_id = tipo.trim() ? await ensure('tipos', tipos, tipo) : null
      const unidadFinal = unidad.trim() || null
      const compraFinal = compra.trim() === '' ? null : compraN

      if (product) {
        const { error } = await supabase
          .from('productos')
          .update({ nombre: nombre.trim(), proveedor_id, tipo_id, unidad: unidadFinal })
          .eq('id', product.id)
        if (error) throw error
        if (ventaN !== Number(product.precio_venta)) {
          const { error: e2 } = await supabase.rpc('fijar_precios', { p_ids: [product.id], p_precio: ventaN, p_campo: 'venta' })
          if (e2) throw e2
        }
        if (compraFinal !== null && compraFinal !== (product.precio_compra === null ? null : Number(product.precio_compra))) {
          const { error: e3 } = await supabase.rpc('fijar_precios', { p_ids: [product.id], p_precio: compraFinal, p_campo: 'compra' })
          if (e3) throw e3
        }
        notify(`«${nombre.trim()}» se guardó con los cambios.`, 'ok', null, 'Producto actualizado')
        onSaved()
      } else {
        const { data, error } = await supabase
          .from('productos')
          .insert({
            nombre: nombre.trim(),
            precio_compra: compraFinal,
            precio_venta: ventaN,
            unidad: unidadFinal,
            proveedor_id,
            tipo_id,
          })
          .select('id')
          .single()
        if (error) throw error
        notify(`«${nombre.trim()}» se agregó a la lista de productos.`, 'add')
        onSaved(data.id)
      }
    } catch (err) {
      setError('No se pudo guardar: ' + err.message)
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal wide" onSubmit={submit}>
        <h2>{product ? 'Editar producto' : 'Agregar producto'}</h2>

        <label>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus placeholder="Ej: Cable unipolar 2,5 mm" />
        </label>

        <div className="row2">
          <label>
            Proveedor
            <input
              list="lista-proveedores"
              value={proveedor}
              onChange={(e) => setProveedor(e.target.value)}
              placeholder="Elegí o escribí uno nuevo"
            />
            <datalist id="lista-proveedores">
              {proveedores.map((p) => (
                <option key={p.id} value={p.nombre} />
              ))}
            </datalist>
          </label>
          <label>
            <span>
              Tipo <span className="opt">(opcional)</span>
            </span>
            <input list="lista-tipos" value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Ej: Electricidad" />
            <datalist id="lista-tipos">
              {tipos.map((t) => (
                <option key={t.id} value={t.nombre} />
              ))}
            </datalist>
          </label>
        </div>

        <fieldset className="prices">
          <legend>Precios</legend>
          <div className="row2">
            <label>
              Precio de compra
              <span className="hint">Lo que te cuesta a vos</span>
              <input inputMode="decimal" value={compra} onChange={(e) => setCompra(e.target.value)} placeholder="$ 0,00" />
            </label>
            <label>
              Precio de venta
              <span className="hint">Lo que paga el cliente</span>
              <input inputMode="decimal" value={venta} onChange={(e) => setVenta(e.target.value)} placeholder="$ 0,00" />
            </label>
          </div>

          <label className="margin-helper">
            ¿Querés calcular la venta con un margen?
            <span className="inline-field">
              Compra + <input inputMode="decimal" value={margen} onChange={(e) => onMargen(e.target.value)} placeholder="40" /> %
            </span>
          </label>

          {hayGanancia && (
            <p className={'profit ' + (ventaN - compraN < 0 ? 'neg' : 'pos')}>
              {ventaN - compraN < 0
                ? `Estás vendiendo por debajo del costo: perdés ${money(compraN - ventaN)} por cada una.`
                : `Ganás ${money(ventaN - compraN)} por cada una (${pct(m)}% sobre el costo).`}
            </p>
          )}
        </fieldset>

        <div className="units">
          <span className="units-label">
            ¿Cómo se vende? <span className="opt">(opcional)</span>
          </span>
          <div className="chips">
            {UNIDADES.map((u) => (
              <button type="button" key={u} className={'chip' + (unidad === u && !otra ? ' on' : '')} aria-pressed={unidad === u && !otra} onClick={() => pickUnidad(u)}>
                {u}
              </button>
            ))}
            <button type="button" className={'chip' + (otra ? ' on' : '')} aria-pressed={otra} onClick={toggleOtra}>
              Otra…
            </button>
          </div>
          {otra && (
            <input
              className="other-unit"
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              placeholder="Escribí la unidad. Ej: docena, plancha, tambor"
              autoFocus
            />
          )}
          {!unidad && !otra && <span className="hint">Sin elegir, el producto queda sin unidad.</span>}
        </div>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </div>
  )
}
