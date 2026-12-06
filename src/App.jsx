import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, configured } from './supabaseClient'
import Login from './components/Login.jsx'
import Products from './components/Products.jsx'
import History from './components/History.jsx'
import Sales from './components/Sales.jsx'
import Caja from './components/Caja.jsx'
import Employees from './components/Employees.jsx'
import Toast from './components/Toast.jsx'
import Confirm from './components/Confirm.jsx'

const TABS = {
  vender: 'Vender',
  caja: 'Caja',
  productos: 'Productos',
  historial: 'Historial de precios',
  empleados: 'Empleados',
}
const TABS_DUENO = ['vender', 'caja', 'productos', 'historial', 'empleados']

export default function App() {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [perfil, setPerfil] = useState(null)
  const [perfilError, setPerfilError] = useState('')
  const [tab, setTab] = useState('vender')
  const [version, setVersion] = useState(0)
  const [toast, setToast] = useState(null)
  const [confirmOpts, setConfirmOpts] = useState(null)
  const timer = useRef(null)
  const toastId = useRef(0)

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // rol del usuario (dueño o empleado)
  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) {
      setPerfil(null)
      setPerfilError('')
      return
    }
    let cancel = false
    supabase
      .from('perfiles')
      .select('rol,nombre')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancel) return
        if (error) return setPerfilError(error.message)
        const p = { rol: data?.rol ?? 'empleado', nombre: data?.nombre || session.user.email }
        setPerfil(p)
        setPerfilError('')
        setTab(p.rol === 'dueno' ? 'productos' : 'vender')
      })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const closeToast = useCallback(() => {
    clearTimeout(timer.current)
    setToast(null)
  }, [])

  // type: ok | add | delete | error | sale
  const notify = useCallback((msg, type = 'ok', action = null, title = '') => {
    clearTimeout(timer.current)
    const dur = action ? 12000 : type === 'error' ? 8000 : 5500
    setToast({ id: ++toastId.current, msg, type, action, title, dur })
    timer.current = setTimeout(() => setToast(null), dur)
  }, [])

  const ask = useCallback((opts) => new Promise((resolve) => setConfirmOpts({ ...opts, resolve })), [])
  const resolveConfirm = useCallback((value) => {
    setConfirmOpts((c) => {
      c?.resolve(value)
      return null
    })
  }, [])

  const bump = useCallback(() => setVersion((v) => v + 1), [])

  const undoLote = useCallback(
    async (lote) => {
      const { data, error } = await supabase.rpc('deshacer_lote', { p_lote: lote })
      if (error) return notify('No se pudo deshacer: ' + error.message, 'error')
      setVersion((v) => v + 1)
      notify(`Se restauraron ${data.actualizados} precios.`, 'ok', null, 'Cambio deshecho')
    },
    [notify]
  )

  if (!configured) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h1>Falta conectar la base de datos</h1>
          <p>
            Creá el archivo <code>.env</code> copiando <code>.env.example</code> y completá la URL y la
            clave de Supabase. Después reiniciá con <code>npm run dev</code>. Los pasos están en
            INSTRUCCIONES.md.
          </p>
        </div>
      </div>
    )
  }

  if (!ready) return <div className="center-screen muted">Cargando…</div>
  if (!session) return <Login />

  if (perfilError) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h1>Falta actualizar la base de datos</h1>
          <p>
            No se pudo leer tu perfil de usuario. Si todavía no ejecutaste <code>migracion_v4.sql</code> en
            Supabase (SQL Editor), hacelo y recargá la página.
          </p>
          <p className="muted small-text">Detalle: {perfilError}</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </div>
    )
  }

  if (!perfil) return <div className="center-screen muted">Cargando…</div>

  const esDueno = perfil.rol === 'dueno'
  const tabs = esDueno ? TABS_DUENO : ['vender']
  const current = tabs.includes(tab) ? tab : tabs[0]
  const common = { notify, ask, version, bump, undoLote }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Ferretería
        </div>
        <nav className="tabs" aria-label="Secciones">
          {tabs.map((t) => (
            <button key={t} className={current === t ? 'tab on' : 'tab'} onClick={() => setTab(t)}>
              {TABS[t]}
            </button>
          ))}
        </nav>
        <div className="user">
          <span className={'role ' + perfil.rol}>{esDueno ? 'Dueño' : 'Empleado'}</span>
          <span className="user-name">{perfil.nombre}</span>
          <button className="btn ghost small" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </header>

      <main className="content">
        <div key={current} className="page">
          {current === 'vender' && <Sales {...common} esDueno={esDueno} />}
          {current === 'caja' && <Caja {...common} />}
          {current === 'productos' && <Products {...common} />}
          {current === 'historial' && <History {...common} />}
          {current === 'empleados' && <Employees {...common} userId={userId} />}
        </div>
      </main>

      <Toast toast={toast} onClose={closeToast} />
      <Confirm opts={confirmOpts} onResolve={resolveConfirm} />
    </div>
  )
}
