# Memoria del proyecto: Control de Permisos
_Última actualización: 2026-12-04_

## Qué es
Sistema web para registrar y controlar permisos, vacaciones y salidas del puesto de trabajo de los
empleados de una institución, organizados por departamento y área. Genera memorandos y reportes.
Usuarios: administración general, jefes de departamento, secretarías, jefes de área y empleados.

## Stack
- Backend: ASP.NET Core 8 (API REST), JWT, Oracle (esquema `TRANSACIONES_SOPORTE`).
- Frontend: Angular 20 standalone (señales, `input.required()`, `@if/@for`), Vitest.
- Reportes: Excel y PDF generados en el navegador.
- Correr API: `cd Backend/ControlPermisos.Api` y `dotnet run` → http://localhost:5080 (`/swagger`).
- Correr frontend: `cd Frontend`, `npm ci` la primera vez, `npm start` → http://localhost:50307.
- Probar API: `cd Backend` y `dotnet test` (no necesita Oracle). 108 pruebas.
- Probar frontend: `cd Frontend` y `npx ng test --watch=false`. 19 archivos / 213 pruebas.
- Detalle completo de puesta en marcha y tablas: `README.md` y `docs/base-de-datos.md`.

## Estructura clave
- Backend por capas y, dentro, por módulo (Auth, Permisos, Salidas). Los `namespace` NO siguen
  las subcarpetas (siguen siendo `ControlPermisos.Api.Services` / `.Models`): decisión para no tocar usings.
  - `Controllers/` — Auth, Permisos (permisos, vacaciones, personal, departamentos, áreas, usuarios), Salidas, Health.
  - `Services/Permisos/` — `PermisoService`, `PermisoAreaService` (alcance por nivel, áreas, usuarios),
    `PermisoReglas`, `PermisoParametros`. `Services/Auth/`, `Services/Salidas/`.
  - `Data/OracleRepository.cs` — SQL directo: `ReadList`, `ReadRows`, `Execute`, `InTransaction`, `NextId`.
- Frontend `src/app/`: `core/` (api-url, auth: servicio, guardas, interceptor), `features/<módulo>/`
  con `components/ models/ services/ utils/`, `shared/` (`components/ directives/ utils/`), `testing/ui.ts`.
  - `features/permisos/` — panel (`permisos.component`, menú lateral y pestañas), personal, memo-pdf,
    permiso-impresion, permisos-report, permisos-resumen.
  - `features/salidas/`, `features/auth/` (login y cambio de contraseña).
  - `features/admin/components/` — `permisos-departamentos`, `permisos-areas`, `permisos-usuarios`.
  - `shared/utils/busqueda.ts` — `coincideBusqueda` (palabras en cualquier orden, sin tildes).
- Las URL siguen siendo `/login`, `/change-password` y `/permisos` (la reorganización fue de archivos).
- `docs/sql/` — tablas y migraciones; `docs/base-de-datos.md` — diccionario de datos.

## Convenciones
- Todo el código, los mensajes al usuario y los comentarios en español.
- Niveles de acceso en `PermisoAlcance`: ADMIN, ADMIN_DEPTO, SECRETARIA, JEFE, USUARIO, CONSULTA.
  Se derivan en `PermisoAreaService.GetAlcance` de las columnas de `USUARIOS_PERMISOS`
  (`PERMISO_ADMIN`, `PERMISO_SECRETARIA`, `ID_DEPTO_PERMISO`, `ID_AREA_PERMISO`,
  `ID_EMPLEADO_PERMISO`). **No existe una columna NIVEL.**
- La API valida el alcance en cada endpoint; la pantalla solo oculta lo que el usuario no puede usar.
  Nunca confiar solo en la vista.
- Cada cambio de base lleva su script en `docs/sql/migracion-*.sql` y su línea en el README.
- Las validaciones de entrada viven en métodos estáticos (`ValidateSalida`, `PermisoReglas`) para
  poder probarlas sin base de datos.

## Historial
- 2026-10-28 — arranque del sistema: permisos por área y departamento; se eliminaron las constancias.
- 2026-10-29 — logo de la institución y ajustes a los permisos.
- 2026-11-05 — cambios de funcionamiento general.
- 2026-11-16 — formatos impresos del permiso por día y por hora; memorandos de permisos y vacaciones.
- 2026-11-23 — README reescrito como documentación de referencia.
- 2026-12-02 — "cambios en el sistema": se quitó el panel de analítica del resumen general
  (dos tableros encimados) y otros ajustes.
- 2026-12-03 — auditoría de validaciones (permisos por hora y día, vacaciones y salidas),
  comprobación contra Oracle de que no hay registros duplicados ni cruzados, tope de fechas y
  cruces de salidas, restricción de los usuarios del sistema al administrador general, y borrado
  de los archivos huérfanos del panel de analítica.

## Decisiones
- 2026-12-03 — los usuarios del sistema (`/api/permisos/jefes`: listar, crear, editar, restablecer
  contraseña y eliminar) solo los maneja el administrador general. Motivo: el administrador de
  departamento administra su personal y sus áreas, pero no crea cuentas de acceso. La sección
  "Usuarios del sistema" quedó dentro de `@if (esAdmin)` y `loadJefes()` no se llama sin ese nivel.
- 2026-12-03 — la fecha de salida se limita a un año hacia atrás y uno hacia adelante
  (`SalidaValores.MaxDiasAdelante/MaxDiasAtras`). Motivo: descarta años escritos por error (2206)
  sin estorbar a quien programa una reunión o registra una salida vieja. Validado en la API y en la
  pantalla con el mismo mensaje.
- 2026-12-03 — el cruce de salidas también detecta la salida anterior que termina después de la
  nueva hora de inicio (`FECHA_REGRESO >= :fechaSalida`). Motivo: antes solo se comparaba la hora
  de inicio y una salida podía quedar abierta encima de otra.
- Rol de secretaría: exporta el resumen y las salidas, genera el memorando de permisos y el memo
  de vacaciones, y ve todos los registros de su departamento. Se revisó el 2026-12-03 y no le
  faltaba nada; lo que parecía faltar era caché del navegador.

- 2026-12-04 — menú lateral: "Mantenimiento" (pestañas Departamentos | Áreas) y "Usuarios" aparte.
  Departamentos y Usuarios solo el administrador general; el de departamento entra a Mantenimiento
  directo a sus áreas, sin pestañas. Tablas con buscador, filtros y paginación de 25.
- 2026-12-04 — formulario de usuario con campos fijos por nivel también al editar: JEFE pide
  departamento y área; USUARIO pide el empleado dueño (antes no salía al editar y el botón quedaba
  bloqueado); la cuenta propia no puede cambiar su nivel ni su estado.
- 2026-12-04 — el usuario quitó a propósito los títulos h2 de los tres módulos de mantenimiento.
- 2026-12-04 — todos los buscadores usan `coincideBusqueda` (palabras en cualquier orden, sin tildes).
- 2026-12-04 — permisos, vacaciones y salidas listan también a los empleados sin área ("· sin área")
  para quien maneja personal (no secretaría): se elige el área y al guardar se hace PUT
  /permisos/personal/{id} y luego el registro. El reporte sigue sin listar a los sin área.
- 2026-12-07 — formularios: el jefe solo ve a los de su área; con un área elegida arriba solo salen los
  de esa área; los sin área solo con "Todas las áreas" (alcance.todasLasAreas en Salidas).
- 2026-12-04 — áreas viejas pasadas a mayúsculas (docs/sql/migracion-areas-mayusculas.sql, ejecutada).

## Trampas conocidas
- `ng test` falla con "failed to find the runner" si se corre desde la ruta en minúscula (`c:`).
  Correrlo desde PowerShell con la unidad en mayúscula (`C:`).
- Mientras la API del usuario está corriendo, `dotnet test` no puede escribir en `bin`. Usar
  `dotnet test -p:UseAppHost=false -p:OutputPath=<carpeta temporal>\testbin\`.
- La contraseña de Oracle nunca se escribe en disco ni se imprime: va por stdin a `sqlplus`
  (`CONNECT usuario/"clave"@"fuente"`), leyendo la cadena de `appsettings.json`.
- `sqlplus` avisa `SP2-0734: unknown command beginning "﻿WHENEVER"` por el BOM del stdin. Es
  cosmético: el script corre igual.
- Al parchear código con backticks o `${}` (plantillas de TypeScript), usar las herramientas de
  edición, nunca un heredoc de bash: la expansión del shell rompe el archivo.
- Los formularios de permisos, vacaciones y salidas solo listan empleados CON área asignada
  (PERMISO_AREA_EMPLEADO) y de departamentos habilitados. El 2026-12-04, 255 de 282 empleados de
  departamentos habilitados no tenían área: si "no aparece" un empleado, revisar eso primero.
- git mv falla con archivos nuevos sin seguimiento: mover esos con fs/mv.
- Las celdas de tabla (`td.row-actions`) no llevan display:flex: dejan de ser celdas y la fila se
  ve montada. El espacio entre botones va con margen.
- `SearchableSelectDirective` envuelve cada select: al destruirse debe quitar su envoltorio
  (`wrapper.remove()`), si no, los select dentro de @if dejaban cajas huérfanas duplicadas.
- Con RxJS, `request = a.pipe(switchMap(() => request))` se llama a sí misma en bucle: guardar
  antes la petición en una constante.
- El ng serve del usuario (puerto 50307) se levantó desde `permisosrontend` en minúscula y no
  recompila los cambios: para probar, levantar otro en 50317 y copiar el token de localStorage.
- El frontend sirve `/api` por `proxy.conf.json`; si la API no está arriba, la pantalla falla sin
  mensaje claro.

## Pendientes
- [ ] Cruces entre módulos: un permiso por hora y una salida del puesto pueden solaparse en la
      misma franja; hoy cada módulo valida solo lo suyo.
- [ ] Índice único en `PERMISO_SALIDA` (empleado + fecha de salida) para que la base rechace el
      duplicado aunque falle la validación de la aplicación.
- [ ] Hay cambios sin commit: mantenimiento separado, usuarios, reorganización de carpetas, buscadores y empleados sin área. 218 pruebas front verdes.
