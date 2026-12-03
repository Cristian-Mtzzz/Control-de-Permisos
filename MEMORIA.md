# Memoria del proyecto: Control de Permisos
_Última actualización: 2026-12-03_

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
- Probar frontend: `cd Frontend` y `npx ng test --watch=false`. 17 archivos / 196 pruebas.
- Detalle completo de puesta en marcha y tablas: `README.md` y `docs/base-de-datos.md`.

## Estructura clave
- `Backend/ControlPermisos.Api/Controllers/` — `AuthController`, `PermisosController` (permisos,
  vacaciones, personal, departamentos, áreas y usuarios), `SalidasController`, `HealthController`.
- `Backend/ControlPermisos.Api/Services/` — reglas y acceso a datos: `PermisoService`,
  `SalidaService`, `PermisoAreaService` (alcance por nivel), `PermisoReglas`, `PermisoParametros`,
  `AuthService`, `PasswordHashing`, `LoginAttemptLimiter`.
- `Backend/ControlPermisos.Api/Data/OracleRepository.cs` — SQL directo: `ReadList`, `ReadRows`,
  `Execute`, `InTransaction`, `LockTable`, `NextId`.
- `Backend/ControlPermisos.Api.Tests/` — pruebas de la API con xUnit.
- `Frontend/src/app/permisos/` — pantalla principal por pestañas: `permisos.component`,
  `permisos-areas.component` (mantenimiento), `permisos-personal.component`, `salidas.component`,
  y los módulos de impresión y reporte (`memo-pdf`, `permiso-impresion`, `permisos-report`,
  `permisos-resumen`, `salidas-report`).
- `docs/sql/` — tablas del esquema y migraciones (una por cambio de base, en orden).
- `docs/interno/` — despliegue y scripts internos; `docs/base-de-datos.md`, el diccionario de datos.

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
- El frontend sirve `/api` por `proxy.conf.json`; si la API no está arriba, la pantalla falla sin
  mensaje claro.

## Pendientes
- [ ] Cruces entre módulos: un permiso por hora y una salida del puesto pueden solaparse en la
      misma franja; hoy cada módulo valida solo lo suyo.
- [ ] Índice único en `PERMISO_SALIDA` (empleado + fecha de salida) para que la base rechace el
      duplicado aunque falle la validación de la aplicación.
- [ ] Hay cambios sin commit en `PermisosController.cs`, los componentes de permisos y áreas y sus
      pruebas, más el borrado de `resumen-analitica*`. Todo con pruebas verdes.
