import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'

export default function Employees({ notify, ask, userId, version }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [names, setNames] = useState({})

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('perfiles').select('user_id,email,nombre,rol,creado_en').order('creado_en')
    if (error) notify('No se pudieron cargar los usuarios: ' + error.message, 'error')
    else {
      setRows(data)
      setNames(Object.fromEntries(data.map((r) => [r.user_id, r.nombre ?? ''])))
    }
    setLoading(false)
  }, [notify])

  useEffect(() => {
    load()
  }, [load, version])

  async function save(row, nombre, rol) {
    const { error } = await supabase.rpc('actualizar_empleado', { p_user: row.user_id, p_nombre: nombre, p_rol: rol })
    if (error) return notify('No se pudo guardar: ' + error.message, 'error')
    notify(`Se guardaron los datos de ${nombre || row.email}.`)
    load()
  }

  async function changeRol(row, rol) {
    if (rol === 'dueno') {
      const ok = await ask({
        title: 'Dar permisos de dueño',
        message: `${row.nombre || row.email} va a poder ver los costos y las ganancias, cambiar precios, cerrar la caja y administrar usuarios.`,
        confirmLabel: 'Sí, dar permisos',
      })
      if (!ok) return
    }
    save(row, names[row.user_id] ?? row.nombre, rol)
  }

  return (
    <div className="employees">
      <section className="panel">
        <h2>Empleados y usuarios</h2>
        <p className="muted">
          Los <strong>empleados</strong> solo pueden registrar y anular sus propias ventas: no ven costos, ganancias ni cambian precios.
          El <strong>dueño</strong> ve todo y cierra la caja.
        </p>

        {loading ? (
          <p className="muted">Cargando…</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Email</th>
                  <th>Rol</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const soyYo = r.user_id === userId
                  return (
                    <tr key={r.user_id}>
                      <td>
                        <input
                          className="cell"
                          value={names[r.user_id] ?? ''}
                          onChange={(e) => setNames((n) => ({ ...n, [r.user_id]: e.target.value }))}
                          onBlur={() => (names[r.user_id] ?? '') !== (r.nombre ?? '') && save(r, names[r.user_id], r.rol)}
                          aria-label={'Nombre de ' + r.email}
                        />
                        {soyYo && <span className="tag">Vos</span>}
                      </td>
                      <td>{r.email}</td>
                      <td>
                        <select value={r.rol} disabled={soyYo} onChange={(e) => changeRol(r, e.target.value)} aria-label={'Rol de ' + r.email}>
                          <option value="empleado">Empleado</option>
                          <option value="dueno">Dueño</option>
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>¿Cómo agrego un empleado nuevo?</h3>
        <ol className="steps">
          <li>En Supabase entrá a <strong>Authentication → Users → Add user → Create new user</strong>.</li>
          <li>Escribí su email y una contraseña, y tildá <strong>Auto Confirm User</strong>.</li>
          <li>Pasale el link del sistema, su email y su contraseña. Aparece en esta lista como <strong>Empleado</strong> automáticamente.</li>
        </ol>
        <p className="muted small-text">Cada persona debería tener su propio usuario: así en la caja se ve cuánto vendió cada una.</p>
      </section>
    </div>
  )
}
