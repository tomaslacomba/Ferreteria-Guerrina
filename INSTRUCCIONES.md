# Sistema para ferretería (versión 4)

Hecho con **Vite + React** (pantallas) y **Supabase** (base de datos PostgreSQL + login).

## Novedades de la versión 4
- **Diseño oscuro** con fondo negro, animaciones suaves y **avisos grandes y de colores** al agregar (verde) y eliminar (rojo) productos. Eliminar pide confirmación en una ventana bien visible.
- **Sección Vender**: los empleados buscan el producto, eligen la cantidad (admite decimales: metros, kilos…) y registran la venta con su medio de pago. No controla stock.
- **Caja**: el dueño ve en vivo lo vendido, el costo y la **ganancia**, por medio de pago y por empleado, y al final del día **cierra la caja**. Queda guardado el historial de cierres con el detalle de productos vendidos.
- **Empleados**: usuarios con rol **Dueño** o **Empleado**. Los empleados solo pueden vender y anular sus propias ventas: **no ven costos, ganancias ni precios de compra, ni pueden cambiar precios**. Esto está protegido en la base de datos, no solo oculto en la pantalla.

*(La versión 3 con importación de listas quedó anulada: la v4 parte de la v2.)*

---

## ¿Ya tenías la versión 2 funcionando? Seguí estos pasos para actualizar

1. **Cerrá el programa** si está corriendo (Ctrl + C en la terminal).
2. **Base de datos**: en Supabase abrí **SQL Editor → New query**, pegá todo el contenido de `supabase/migracion_v4.sql` y hacé clic en **Run**. Tiene que decir "Success". Tus productos e historial se conservan, y se puede ejecutar más de una vez.
   - **Los usuarios que ya existían quedan como Dueño.** Si ya habías creado usuarios para empleados, entrá a la sección **Empleados** y cambiales el rol.
   - Si habías ejecutado `migracion_v3.sql` (versión anulada), no pasa nada: la v4 la deja sin efecto y no borra datos.
3. **Archivos**: descomprimí `ferreteria_v4.zip` y copiá **sobre tu proyecto**, aceptando reemplazar: la carpeta `src`, la carpeta `supabase`, `package.json` e `INSTRUCCIONES.md`. **No reemplaces ni borres** tu archivo `.env` ni la carpeta `node_modules`.
4. Si habías instalado la v3, ejecutá `npm install` para dejar las librerías como corresponde. Si venías de la v2, no hace falta.
5. Ejecutá `npm run dev`. Hacé los pasos 2 y 3 seguidos: mientras la base está migrada pero los archivos son los viejos (o al revés), la pantalla puede dar errores.
6. Si habías publicado la función `leer-lista` en Supabase (era de la v3), podés borrarla desde **Edge Functions**.

Si venías de la versión 1, ejecutá primero `supabase/migracion_v2.sql` y después `supabase/migracion_v4.sql`.
Si es una instalación nueva, salteá esta sección y seguí desde la Parte 1 (usás solo `supabase/schema.sql`).

---

## PARTE 1 · Instalar lo necesario (una sola vez)

1. Instalá **Node.js (versión LTS)** desde https://nodejs.org y aceptá las opciones por defecto.
2. Instalá **VS Code** desde https://cursor.com (si todavía no lo tenés).
3. Abrí el **Símbolo del sistema** (tecla Windows, escribí `cmd`, Enter) y comprobá la instalación:

```
node -v
npm -v
```

Los dos tienen que mostrar un número de versión.

---

## PARTE 2 · Crear la base de datos en Supabase

1. Entrá a https://supabase.com, creá una cuenta y hacé clic en **New project**.
   Elegí un nombre (ej: `ferreteria`), una contraseña para la base (guardala) y la región más cercana (**South America (São Paulo)**).
2. Cuando el proyecto termine de crearse, abrí **SQL Editor** (menú izquierdo) → **New query**.
3. Abrí el archivo `supabase/schema.sql` de este proyecto, copiá **todo** su contenido, pegalo en el editor y hacé clic en **Run**.
   Debe decir "Success". Esto crea las tablas, el historial de precios y la seguridad.
4. Creá tu usuario: **Authentication → Users → Add user → Create new user**.
   Escribí un email y una contraseña, y tildá **Auto Confirm User**. **El primer usuario que se crea queda como Dueño** (ve todo y cierra la caja).
   Los empleados se crean después de la misma manera (ver la sección "Empleados" más abajo): quedan como **Empleado** automáticamente.
5. Para que nadie más pueda registrarse por su cuenta: **Authentication → Sign In / Providers** (o "Providers → Email") y desactivá **Allow new users to sign up**.
6. Copiá las claves de conexión: **Project Settings → API** (o "API Keys").
   Necesitás dos datos:
   - **Project URL** (algo como `https://abcdxyz.supabase.co`)
   - **anon public key** (clave pública "anon" o "publishable")

   No uses la clave `service_role`: esa nunca se pone en el frontend.

---

## PARTE 3 · Abrir el proyecto en VS Code e instalar dependencias

1. Descomprimí `ferreteria.zip` en una carpeta, por ejemplo `C:\Proyectos\ferreteria`.
2. En VS Code: **File → Open Folder…** y elegí la carpeta `ferreteria`.
3. Abrí la terminal dentro de VS Code con **Ctrl + ñ** (o menú **Terminal → New Terminal**).
   Si preferís el Símbolo del sistema de Windows, abrilo y entrá a la carpeta:

```
cd C:\Proyectos\ferreteria
```

4. Si la terminal de VS Code es PowerShell y te da un error de "scripts deshabilitados", cambiala a **Command Prompt** desde la flecha al lado del `+` de la terminal, o usá el Símbolo del sistema común.
5. Instalá las dependencias:

```
npm install
```

6. Creá tu archivo de configuración copiando el de ejemplo:

```
copy .env.example .env
```

7. Abrí el archivo `.env` en VS Code y reemplazá los dos valores por los de tu Supabase (Parte 2, paso 6):

```
VITE_SUPABASE_URL=https://abcdxyz.supabase.co
VITE_SUPABASE_ANON_KEY=tu_clave_anon_publica
```

Guardá el archivo (Ctrl + S).

---

## PARTE 4 · Ejecutarlo en tu computadora

```
npm run dev
```

Abrí en el navegador la dirección que aparece (normalmente http://localhost:5173), ingresá con el email y la contraseña del paso 4 de la Parte 2 y empezá a cargar productos.

Para detenerlo: **Ctrl + C** en la terminal.

> Si cambiás el archivo `.env`, detené el programa (Ctrl + C) y volvé a ejecutar `npm run dev`.

---

## PARTE 5 · Publicarlo en internet (para que el local solo abra un link)

Se usa **Vercel** (gratis para esto) conectado a GitHub.

1. Creá una cuenta en https://github.com y subí el proyecto (en VS Code: panel **Source Control → Publish to GitHub**).
   El archivo `.env` NO se sube (ya está excluido en `.gitignore`), y está bien que así sea.
2. Entrá a https://vercel.com, creá una cuenta con GitHub y hacé clic en **Add New → Project**. Elegí el repositorio.
3. Vercel detecta Vite solo. Antes de desplegar, abrí **Environment Variables** y cargá las mismas dos variables del `.env`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Hacé clic en **Deploy**. Al terminar te da un link tipo `https://ferreteria.vercel.app`: ese es el que abre el local.
   Los datos se guardan en Supabase, así que se mantienen aunque cierren el navegador o cambien de computadora.

Cada vez que cambies código y lo subas a GitHub, Vercel actualiza el sitio solo.

---

## PARTE 6 · Empleados y roles

- **Dueño**: ve todo (productos, costos, historial, caja y ganancias), cambia precios, cierra la caja y administra usuarios.
- **Empleado**: solo ve la pantalla **Vender**. Busca productos (ve nombre y precio de venta, nunca el costo), registra ventas y puede anular **sus propias** ventas mientras la caja siga abierta.

**Agregar un empleado**
1. En Supabase: **Authentication → Users → Add user → Create new user**.
2. Escribí su email y una contraseña, y tildá **Auto Confirm User**.
3. Pasale el link del sistema, su email y su contraseña. Aparece solo en la pestaña **Empleados** con el rol Empleado, y ahí podés ponerle su nombre (es el que se ve en la caja).

Desde **Empleados** también podés convertir a alguien en Dueño (no podés sacarte el rol a vos mismo, para no quedarte sin acceso). Cada persona debe tener **su propio usuario**, así se sabe cuánto vendió cada una. No le des a un empleado tu usuario de dueño.

---

## Cómo se usa

**Vender (empleados y dueño)**
1. Escribí parte del nombre del producto en el buscador grande. Podés escribir varias palabras (por ejemplo `cable 2,5`).
2. Tocá el producto, o usá las flechas ↑ ↓ y **Enter**, para agregarlo. Si lo agregás de nuevo, suma una unidad.
3. Ajustá la **cantidad** con − / + o escribiéndola (admite decimales: `2,5`).
4. Elegí el **medio de pago** (efectivo, transferencia, tarjeta u otro) y tocá **Registrar venta**.
5. Abajo ves las ventas de la caja. Si te equivocaste, **Anular** (pide confirmación).

El precio lo toma siempre la base de datos al registrar; si el dueño lo cambió mientras armabas la venta, el aviso te lo indica.

**Caja (dueño)**
- Arriba ves **Ganancia**, **Vendido** y **Costo de lo vendido** de todas las ventas desde el último cierre, más el desglose por medio de pago y por empleado. Cada venta de la lista muestra su ganancia.
- La ganancia de cada producto es (precio de venta − precio de compra) × cantidad, con los precios **del momento de la venta**. Si después cambiás un precio, las ventas viejas no se alteran.
- Si se vendió algo **sin precio de compra cargado**, aparece un aviso: esa venta cuenta en lo vendido pero no en la ganancia. Cargá el costo en Productos.
- **Cerrar caja**: al final del día, tocá el botón. Se calculan los totales y la ganancia, y la caja queda en cero para el día siguiente. **Después de cerrar no se pueden anular esas ventas.**
- Más abajo está el historial de **cierres anteriores**; tocá uno para ver el desglose y los productos vendidos.
- Si te olvidás de cerrar un día, las ventas siguen en la caja abierta hasta que cierres.

**Productos (dueño)**
- **Agregar producto**: botón arriba a la derecha. Proveedor y tipo se eligen de la lista o se escriben nuevos. Completá precio de compra y de venta (o un margen) y mirá cuánto ganás por unidad. La unidad (metro, kilo, etc.) es opcional. Al guardar aparece un aviso verde y la fila se resalta.
- **Eliminar**: pide confirmación. Las ventas ya registradas se conservan.
- **Cambiar un precio**: clic sobre el precio de compra o de venta en la tabla, escribí el valor y Enter (Esc cancela).
- **Cambios masivos**: tildá productos (o filtrá por proveedor y seleccioná todos) y usá **Cambiar precios**: aumentar un %, precio fijo, o margen sobre la compra. Siempre hay vista previa y **Deshacer**.
- **Historial de precios**: todos los cambios, con opción de deshacer.

Formatos de precio aceptados: `1500`, `1500,50`, `1.500,50`.

---

## Problemas frecuentes

| Problema | Solución |
|---|---|
| "Falta conectar la base de datos" | No existe `.env` o está vacío. Revisá la Parte 3, pasos 6 y 7, y reiniciá `npm run dev`. |
| "Falta actualizar la base de datos" | No se ejecutó `migracion_v4.sql` (o `schema.sql` en una instalación nueva). Ejecutalo en el SQL Editor y recargá. |
| "Email o contraseña incorrectos" | Revisá el usuario en Supabase → Authentication → Users y que esté confirmado. |
| Un empleado ve solo "Vender" y no puede ver productos | Es lo esperado. Si necesita más permisos, pasalo a Dueño desde la sección Empleados. |
| Soy dueño pero me aparece solo "Vender" | Tu usuario quedó como Empleado. En Supabase → Table Editor → tabla `perfiles`, cambiá tu `rol` a `dueno`. |
| Un empleado nuevo no aparece en la lista | Verificá que lo creaste en Authentication → Users y recargá la sección Empleados. |
| "No se pudo cerrar la caja: No hay ventas para cerrar" | No hay ventas activas (anuladas o ya cerradas). |
| `npm` no se reconoce como comando | Node.js no está instalado o hay que cerrar y volver a abrir la terminal. |
| Error de scripts deshabilitados en PowerShell | Usá el Símbolo del sistema (cmd) en vez de PowerShell. |
| Puerto 5173 ocupado | Vite elige otro y lo muestra en pantalla; usá esa dirección. |
| El panel de Supabase muestra "A browser extension may have caused an error" | Es el traductor de Chrome: desactivalo para el sitio de Supabase y recargá. |

---

## Recomendaciones

- Plan gratuito de Supabase: pausa el proyecto tras una semana sin uso y no incluye copias de seguridad descargables. Con ventas y caja reales conviene el plan Pro (verificá el precio actual en supabase.com/pricing).
- Usá contraseñas fuertes y un usuario por persona.
- Esta versión **no controla stock** (por decisión). Las ventas ya guardan nombre, cantidad y precios, así que sumar el stock después es posible sin perder nada.
- Posibles próximos pasos: control de stock, importación de listas desde Excel, ticket o recibo imprimible, efectivo contado vs. esperado al cerrar caja.

## Estructura

```
ferreteria/
├── supabase/schema.sql        Instalación NUEVA: tablas, ventas, caja, roles y seguridad
├── supabase/migracion_v2.sql  De la versión 1 a la 2
├── supabase/migracion_v4.sql  De la versión 2 a la 4 (roles, ventas y caja)
├── src/
│   ├── App.jsx                Sesión, rol, pestañas, avisos y confirmaciones
│   ├── components/
│   │   ├── Sales.jsx          Vender (búsqueda, venta actual, medio de pago)
│   │   ├── SaleList.jsx       Lista de ventas de la caja
│   │   ├── Caja.jsx           Ganancias, cierre de caja e historial de cierres
│   │   ├── Employees.jsx      Usuarios y roles
│   │   ├── Products.jsx, ProductForm.jsx, PriceModal.jsx, History.jsx
│   │   ├── Toast.jsx, Confirm.jsx, Icons.jsx, Login.jsx
│   ├── supabaseClient.js
│   └── styles.css             Tema oscuro y animaciones
├── .env.example
└── package.json
```
