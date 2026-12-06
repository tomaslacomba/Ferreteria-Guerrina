import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { fechaCorta, moneyOrDash } from '../utils'

export default function History({ version, undoLote, ask }) {
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    supabase
      .from('historial_precios')
      .select('id,lote,producto_id,campo,precio_anterior,precio_nuevo,motivo,usuario,revertido,fecha,productos(nombre)')
      .order('fecha', { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (error) {
          setError('No se pudo cargar el historial: ' + error.message)
        } else {
          const map = new Map()
          for (const r of data) {
            const key = r.lote ?? 'solo-' + r.id
            if (!map.has(key)) map.set(key, { key, lote: r.lote, fecha: r.fecha, motivo: r.motivo, usuario: r.usuario, items: [] })
            map.get(key).items.push(r)
          }
          setGroups([...map.values()])
        }
        setLoading(false)
      })
  }, [version])

  if (loading) return <p className="muted">Cargando…</p>
  if (error) return <p className="error">{error}</p>
  if (groups.length === 0) return <p className="empty">Todavía no hay cambios de precios registrados.</p>

  return (
    <div className="history">
      <p className="muted">Se muestran los últimos cambios. Cada fila agrupa los productos modificados en una sola operación.</p>
      {groups.map((g) => {
        const done = g.items.every((i) => i.revertido)
        const productos = new Set(g.items.map((i) => i.producto_id)).size
        return (
          <details key={g.key} className="hgroup">
            <summary>
              <span className="hwhen">{fechaCorta(g.fecha)}</span>
              <span className="hwhat">{g.motivo || 'Cambio de precio'}</span>
              <span className="hcount">
                {productos} {productos === 1 ? 'producto' : 'productos'}
              </span>
              <span className="hwho">{g.usuario}</span>
              {g.lote &&
                (done ? (
                  <span className="muted">Deshecho</span>
                ) : (
                  <button
                    className="btn small"
                    onClick={async (e) => {
                      e.preventDefault()
                      const ok = await ask({
                        title: 'Deshacer cambio',
                        message: 'Se van a restaurar los precios anteriores de este cambio.',
                        confirmLabel: 'Sí, deshacer',
                      })
                      if (ok) undoLote(g.lote)
                    }}
                  >
                    Deshacer
                  </button>
                ))}
            </summary>
            <table>
              <tbody>
                {g.items.slice(0, 200).map((i) => (
                  <tr key={i.id}>
                    <td>{i.productos?.nombre ?? '(producto eliminado)'}</td>
                    <td>
                      <span className={'tag ' + i.campo}>{i.campo === 'compra' ? 'Compra' : 'Venta'}</span>
                    </td>
                    <td className="num old">{moneyOrDash(i.precio_anterior)}</td>
                    <td className="num">{moneyOrDash(i.precio_nuevo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {g.items.length > 200 && <p className="muted">Se muestran 200 cambios de {g.items.length}.</p>}
          </details>
        )
      })}
    </div>
  )
}
