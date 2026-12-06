import { cantidadTexto, horaCorta, medioNombre, money } from '../utils'

// Lista de ventas de la caja abierta. Con costos=true (solo dueño) muestra la ganancia.
export default function SaleList({ ventas, onAnular, costos = false, vendedor = false }) {
  if (!ventas.length) return <p className="empty">Todavía no hay ventas en esta caja.</p>

  return (
    <div className="sale-list">
      {ventas.map((v) => {
        const ganancia = costos
          ? v.items.reduce(
              (a, i) => (i.precio_compra == null ? a : a + Number(i.cantidad) * (Number(i.precio_venta) - Number(i.precio_compra))),
              0
            )
          : null
        const resumen =
          v.items
            .slice(0, 2)
            .map((i) => i.nombre)
            .join(', ') + (v.items.length > 2 ? ` y ${v.items.length - 2} más` : '')
        return (
          <details key={v.id} className={'sale' + (v.anulada ? ' void' : '')}>
            <summary>
              <span className="sale-time">{horaCorta(v.creada_en)}</span>
              <span className="sale-main">{resumen}</span>
              {vendedor && <span className="sale-who">{v.vendedor}</span>}
              <span className="chip-mini">{medioNombre(v.medio_pago)}</span>
              {costos && !v.anulada &&
                (v.items.some((i) => i.precio_compra != null) ? (
                  <span className={'sale-gain ' + (ganancia < 0 ? 'neg' : 'pos')}>{ganancia >= 0 ? '+' : ''}{money(ganancia)}</span>
                ) : (
                  <span className="sale-gain muted">sin costo</span>
                ))}
              <span className="sale-total">{money(v.total)}</span>
              {v.anulada ? (
                <span className="tag void-tag">Anulada</span>
              ) : (
                onAnular && (
                  <button
                    className="link danger"
                    onClick={(e) => {
                      e.preventDefault()
                      onAnular(v)
                    }}
                  >
                    Anular
                  </button>
                )
              )}
            </summary>
            <table className="sale-items">
              <tbody>
                {v.items.map((i, k) => (
                  <tr key={k}>
                    <td>{i.nombre}</td>
                    <td className="num">
                      {cantidadTexto(Number(i.cantidad))} {i.unidad ? i.unidad.toLowerCase() : ''}
                    </td>
                    <td className="num">{money(i.precio_venta)}</td>
                    <td className="num">{money(Number(i.cantidad) * Number(i.precio_venta))}</td>
                    {costos && (
                      <td className="num">
                        {i.precio_compra == null ? (
                          <span className="muted" title="Este producto no tenía precio de compra">sin costo</span>
                        ) : (
                          <span className="pos">+{money(Number(i.cantidad) * (Number(i.precio_venta) - Number(i.precio_compra)))}</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )
      })}
    </div>
  )
}
