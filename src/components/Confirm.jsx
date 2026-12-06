import { useEffect, useRef } from 'react'
import Icon from './Icons.jsx'

export default function Confirm({ opts, onResolve }) {
  const cancelRef = useRef(null)

  useEffect(() => {
    if (!opts) return
    cancelRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onResolve(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [opts, onResolve])

  if (!opts) return null
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onResolve(false)}>
      <div className={'modal confirm' + (opts.danger ? ' danger' : '')} role="alertdialog" aria-modal="true" aria-labelledby="cf-title">
        <span className="confirm-icon">
          <Icon name={opts.danger ? 'trash' : 'alert'} size={30} />
        </span>
        <h2 id="cf-title">{opts.title}</h2>
        <p>{opts.message}</p>
        <div className="modal-actions">
          <button ref={cancelRef} className="btn ghost" onClick={() => onResolve(false)}>
            Cancelar
          </button>
          <button className={'btn ' + (opts.danger ? 'danger-btn' : 'primary')} onClick={() => onResolve(true)}>
            {opts.confirmLabel || 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  )
}
