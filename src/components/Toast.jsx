import Icon from './Icons.jsx'

const META = {
  ok: { icon: 'check', title: 'Listo' },
  add: { icon: 'plus', title: 'Producto agregado' },
  delete: { icon: 'trash', title: 'Eliminado' },
  error: { icon: 'alert', title: 'Atención' },
  sale: { icon: 'cash', title: 'Venta registrada' },
}

export default function Toast({ toast, onClose }) {
  if (!toast) return null
  const m = META[toast.type] ?? META.ok
  return (
    <div className="toast-wrap">
      <div key={toast.id} className={'toast ' + toast.type} role={toast.type === 'error' ? 'alert' : 'status'} style={{ '--dur': toast.dur + 'ms' }}>
        <span className="toast-icon">
          <Icon name={m.icon} size={26} />
        </span>
        <div className="toast-body">
          <strong>{toast.title || m.title}</strong>
          <span>{toast.msg}</span>
        </div>
        {toast.action && (
          <button className="btn small" onClick={() => { const run = toast.action.run; onClose(); run() }}>
            {toast.action.label}
          </button>
        )}
        <button className="toast-close" aria-label="Cerrar" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
        <span className="toast-bar" />
      </div>
    </div>
  )
}
