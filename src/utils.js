const fmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const fmtPct = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 })

export const money = (n) => fmt.format(Number(n) || 0)
export const moneyOrDash = (n) => (n === null || n === undefined ? '—' : fmt.format(Number(n)))
export const pct = (n) => fmtPct.format(n)

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100

// Número -> texto para mostrar en un campo ("1500.5" -> "1500,5")
export const toField = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','))

// Acepta "1500", "1500,50", "1.500,50", "1.500", "1500.5"
export function parseNum(value) {
  if (typeof value === 'number') return value
  let t = String(value ?? '').trim().replace(/\s/g, '').replace('$', '')
  if (!t) return NaN
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '')
  }
  return Number(t)
}

// Ganancia en % sobre el precio de compra. null si no hay precio de compra.
export function margenPct(compra, venta) {
  if (compra === null || compra === undefined || Number(compra) <= 0) return null
  return ((Number(venta) - Number(compra)) / Number(compra)) * 100
}

export const UNIDADES = ['Unidad', 'Metro', 'Kilo', 'Litro', 'Caja', 'Bolsa', 'Rollo', 'Par', 'Juego']

export const fechaCorta = (iso) =>
  new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

export const round3 = (n) => Math.round((n + Number.EPSILON) * 1000) / 1000

export const horaCorta = (iso) =>
  new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

export const fechaLarga = (iso) =>
  new Date(iso).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export const MEDIOS = [
  ['efectivo', 'Efectivo'],
  ['transferencia', 'Transferencia'],
  ['tarjeta', 'Tarjeta'],
  ['otro', 'Otro'],
]
export const medioNombre = (k) => (MEDIOS.find((m) => m[0] === k) || [k, k])[1]

// Cantidad: acepta 2, 2,5 o 2.5
export const cantidadTexto = (n) => String(n).replace('.', ',')
