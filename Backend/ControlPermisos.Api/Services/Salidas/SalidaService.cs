using System.Data.Common;
using ControlPermisos.Api.Data;
using ControlPermisos.Api.Models;

namespace ControlPermisos.Api.Services;

// Persistencia y reglas del módulo Salidas (PERMISO_SALIDA). Una salida es la autorización para
// dejar el puesto de trabajo e ir a una reunión o diligencia: no cuenta días hábiles ni minutos de
// jornada y no suma en los límites de permisos, así que no necesita PERMISO_PARAMETRO ni
// PERMISO_FERIADO. Lo que sí comparte con los permisos es el alcance: el área del empleado decide
// quién la ve y quién la modifica.
public sealed class SalidaService(PermisosDbContext dbContext) : OracleRepository(dbContext), ISalidaService
{
    // Cada usuario recibe las salidas de su alcance, con el mismo criterio de los permisos: el jefe
    // las de su área y las de su personal actual aunque se registraran en otra, el administrador de
    // departamento (y su secretaría) las de su departamento, el general y la consulta todas, y el
    // empleado solo las suyas.
    public Task<IReadOnlyList<SalidaDto>> GetSalidas(PermisoAlcance alcance, SalidaFiltro filtro, CancellationToken cancellationToken)
    {
        var condiciones = new List<string>();
        var valores = new List<(string Name, object? Value)>();
        switch (alcance.Nivel)
        {
            case PermisoValores.NivelJefe:
                condiciones.Add("""
                    (a.ID_AREA = :alcanceArea
                     OR (e.DEPARTAMENTO_IHSS_ID = :alcanceDepto
                         AND EXISTS (SELECT 1 FROM PERMISO_AREA_EMPLEADO ae
                                     WHERE ae.ID_EMPLEADO = s.ID_EMPLEADO AND ae.ID_AREA = :alcanceArea)))
                    """);
                valores.AddRange([("alcanceArea", alcance.IdArea), ("alcanceDepto", alcance.IdDepartamento)]);
                break;
            case PermisoValores.NivelAdminDepartamento:
            case PermisoValores.NivelSecretaria:
                condiciones.Add("(a.DEPARTAMENTO_IHSS_ID = :alcanceDepto OR e.DEPARTAMENTO_IHSS_ID = :alcanceDepto)");
                valores.Add(("alcanceDepto", alcance.IdDepartamento));
                break;
            case PermisoValores.NivelUsuario:
                condiciones.Add("s.ID_EMPLEADO = :alcanceEmpleado");
                valores.Add(("alcanceEmpleado", alcance.IdEmpleado));
                break;
        }
        if (filtro.Desde is { } desde)
        {
            condiciones.Add("s.FECHA_SALIDA >= :desde");
            valores.Add(("desde", desde.Date));
        }
        if (filtro.Hasta is { } hasta)
        {
            // Semiabierto: FECHA_SALIDA lleva hora.
            condiciones.Add("s.FECHA_SALIDA < :hastaExclusivo");
            valores.Add(("hastaExclusivo", hasta.Date.AddDays(1)));
        }
        if (filtro.IdEmpleado is { } idEmpleado)
        {
            condiciones.Add("s.ID_EMPLEADO = :idEmpleado");
            valores.Add(("idEmpleado", idEmpleado));
        }
        var where = condiciones.Count > 0 ? "WHERE " + string.Join(" AND ", condiciones) : string.Empty;

        return ReadList($"""
            SELECT s.ID_SALIDA, s.ID_EMPLEADO, e.NOMBRE_EMPLEADO AS EMPLEADO, e.NPAGO AS NO_PAGO, s.CARGO, s.LUGAR, s.ASUNTO,
                   s.FECHA_SALIDA, s.FECHA_REGRESO, s.MINUTOS, s.FECHA_SOLICITUD, s.ESTADO, s.FECHA_REGISTRO,
                   s.ID_AREA, a.NOMBRE AS NOMBRE_AREA, a.DEPARTAMENTO_IHSS_ID,
                   d.DEPARTAMENTO_IHSS_DESC AS NOMBRE_DEPARTAMENTO
            FROM PERMISO_SALIDA s
            LEFT JOIN EMPLEADOS_IHSS e ON e.EMPLEADOS_IHSS_ID = s.ID_EMPLEADO
            LEFT JOIN PERMISO_AREA a ON a.ID_AREA = s.ID_AREA
            LEFT JOIN DEPARTAMENTO_IHSS d ON d.DEPARTAMENTO_IHSS_ID = a.DEPARTAMENTO_IHSS_ID
            {where}
            ORDER BY s.FECHA_SALIDA DESC, s.ID_SALIDA DESC
            """, reader => new SalidaDto(
                ReadInt(reader, "ID_SALIDA"),
                ReadInt(reader, "ID_EMPLEADO"),
                ReadString(reader, "EMPLEADO"),
                ReadNullableString(reader, "NO_PAGO"),
                ReadString(reader, "CARGO"),
                ReadString(reader, "LUGAR"),
                ReadString(reader, "ASUNTO"),
                ReadDate(reader, "FECHA_SALIDA"),
                ReadNullableDate(reader, "FECHA_REGRESO"),
                ReadNullableInt(reader, "MINUTOS") ?? 0,
                ReadDate(reader, "FECHA_SOLICITUD"),
                ReadString(reader, "ESTADO").Trim().ToUpperInvariant(),
                ReadDate(reader, "FECHA_REGISTRO"),
                ReadNullableInt(reader, "ID_AREA"),
                ReadNullableString(reader, "NOMBRE_AREA"),
                ReadNullableInt(reader, "DEPARTAMENTO_IHSS_ID"),
                ReadNullableString(reader, "NOMBRE_DEPARTAMENTO")),
            cancellationToken, [.. valores]);
    }

    public Task CreateSalida(PermisoAlcance alcance, SaveSalidaDto salida, CancellationToken cancellationToken) =>
        Guardar(alcance, null, salida, cancellationToken);

    public Task<bool> UpdateSalida(PermisoAlcance alcance, int idSalida, SaveSalidaDto salida, CancellationToken cancellationToken) =>
        Guardar(alcance, idSalida, salida, cancellationToken);

    // Alta (idSalida null) o edición, con la tabla bloqueada para que dos registros simultáneos del
    // mismo empleado no pasen ambos la revisión de cruces. La fecha y hora de solicitud las pone el
    // servidor al registrar y no cambian al editar; la de regreso no se toca aquí.
    private Task<bool> Guardar(PermisoAlcance alcance, int? idSalida, SaveSalidaDto salida, CancellationToken cancellationToken) =>
        InTransaction(async (connection, transaction) =>
        {
            await LockTable(connection, transaction, "PERMISO_SALIDA", cancellationToken);

            // Área con la que se guarda: al editar sin cambiar de empleado se conserva la original
            // (la salida es de cuando el empleado estaba ahí); en un alta o con otro empleado, la
            // que el empleado tiene hoy, y el empleado debe estar activo.
            int? idArea = null;
            if (idSalida is { } id)
            {
                if (await LeerModificable(connection, transaction, alcance, id, "editar", cancellationToken) is not { } actual) return false;
                if (actual.IdEmpleado == salida.IdEmpleado && actual.IdArea is not null) idArea = actual.IdArea;
            }

            var conservaArea = idArea is not null;
            idArea ??= await AreaDelEmpleado(connection, transaction, alcance, salida.IdEmpleado, cancellationToken);
            var area = await LeerArea(connection, transaction, idArea.Value, cancellationToken)
                ?? throw new ArgumentException("El área del empleado ya no existe.");
            if (!conservaArea)
            {
                if (area.Estado != PermisoValores.Activo || area.EstadoDepartamento != PermisoValores.Activo)
                {
                    throw new ArgumentException("El área del empleado o su departamento está desactivado.");
                }
                await ValidarEmpleado(connection, transaction, salida.IdEmpleado, area.IdDepartamento, cancellationToken);
            }

            await ValidarCruces(connection, transaction, salida.IdEmpleado, salida.FechaSalida, idSalida, cancellationToken);

            (string Name, object? Value)[] valores =
            [
                ("idEmpleado", salida.IdEmpleado), ("cargo", salida.Cargo.Trim()), ("lugar", salida.Lugar.Trim()),
                ("asunto", salida.Asunto.Trim()), ("fechaSalida", salida.FechaSalida), ("idArea", idArea),
            ];

            if (idSalida is { } idActual)
            {
                await Execute(connection, transaction, """
                    UPDATE PERMISO_SALIDA
                    SET ID_EMPLEADO = :idEmpleado,
                        CARGO = :cargo,
                        LUGAR = :lugar,
                        ASUNTO = :asunto,
                        FECHA_SALIDA = :fechaSalida,
                        ID_AREA = :idArea
                    WHERE ID_SALIDA = :idSalida
                    """, cancellationToken, [.. valores, ("idSalida", idActual)]);
                return true;
            }

            var nuevoId = await NextId(connection, transaction, "PERMISO_SALIDA", "ID_SALIDA", cancellationToken, tablaBloqueada: true);
            await Execute(connection, transaction, """
                INSERT INTO PERMISO_SALIDA
                    (ID_SALIDA, ID_EMPLEADO, CARGO, LUGAR, ASUNTO, FECHA_SALIDA, FECHA_REGRESO, MINUTOS,
                     FECHA_SOLICITUD, ESTADO, FECHA_REGISTRO, ID_AREA)
                VALUES
                    (:idSalida, :idEmpleado, :cargo, :lugar, :asunto, :fechaSalida, NULL, 0,
                     SYSDATE, 'ACTIVO', SYSDATE, :idArea)
                """, cancellationToken, [.. valores, ("idSalida", nuevoId)]);
            return true;
        }, cancellationToken);

    // Cierra la visita: guarda la hora del servidor en que el empleado volvió y los minutos que
    // estuvo fuera (redondeados al minuto). Solo se registra una vez y nunca antes de la salida.
    public Task<bool> RegistrarRegreso(PermisoAlcance alcance, int idSalida, CancellationToken cancellationToken) =>
        InTransaction(async (connection, transaction) =>
        {
            if (await LeerModificable(connection, transaction, alcance, idSalida, "cerrar", cancellationToken) is not { } actual) return false;
            if (actual.FechaSalida > DateTime.Now)
            {
                throw new ArgumentException(
                    $"La salida está programada para el {actual.FechaSalida:dd/MM/yyyy} a las {actual.FechaSalida:HH:mm}: "
                    + "el regreso se registra cuando el empleado vuelva.");
            }
            await Execute(connection, transaction, """
                UPDATE PERMISO_SALIDA
                SET FECHA_REGRESO = SYSDATE,
                    MINUTOS = ROUND((SYSDATE - FECHA_SALIDA) * 24 * 60)
                WHERE ID_SALIDA = :idSalida
                """, cancellationToken, ("idSalida", idSalida));
            return true;
        }, cancellationToken);

    // Anular conserva el registro: ESTADO pasa a ANULADO y la salida deja de contar en los cruces.
    public Task<bool> AnularSalida(PermisoAlcance alcance, int idSalida, CancellationToken cancellationToken) =>
        InTransaction(async (connection, transaction) =>
        {
            if (await LeerModificable(connection, transaction, alcance, idSalida, "anular", cancellationToken) is null) return false;
            await Execute(connection, transaction,
                "UPDATE PERMISO_SALIDA SET ESTADO = 'ANULADO' WHERE ID_SALIDA = :idSalida", cancellationToken,
                ("idSalida", idSalida));
            return true;
        }, cancellationToken);

    // Un empleado no puede tener dos salidas activas abiertas a la vez, ni una salida que empiece
    // mientras otra sigue sin regreso o dentro del tiempo que estuvo fuera en otra.
    private static async Task ValidarCruces(
        DbConnection connection,
        DbTransaction transaction,
        int idEmpleado,
        DateTime fechaSalida,
        int? idSalida,
        CancellationToken cancellationToken)
    {
        var abierta = await ReadRows(connection, transaction, """
            SELECT ID_SALIDA, FECHA_SALIDA FROM PERMISO_SALIDA
            WHERE ID_EMPLEADO = :idEmpleado AND ESTADO = 'ACTIVO' AND FECHA_REGRESO IS NULL
              AND ID_SALIDA <> :idSalida
            """, reader => (Id: ReadInt(reader, "ID_SALIDA"), Salida: ReadDate(reader, "FECHA_SALIDA")),
            cancellationToken, ("idEmpleado", idEmpleado), ("idSalida", idSalida ?? 0));
        if (abierta.Count > 0)
        {
            throw new ArgumentException(
                $"El empleado tiene la salida #{abierta[0].Id} del {abierta[0].Salida:dd/MM/yyyy} a las {abierta[0].Salida:HH:mm} "
                + "sin regreso registrado. Registra ese regreso antes de agregar otra salida.");
        }

        // La salida que se guarda queda abierta hasta que se registre el regreso, así que ocupa
        // desde su hora en adelante: se cruza con cualquier salida ya cerrada que termine después
        // de esa hora, tanto si empieza antes como si empieza después.
        var cruce = await ReadRows(connection, transaction, """
            SELECT ID_SALIDA, FECHA_SALIDA, FECHA_REGRESO FROM PERMISO_SALIDA
            WHERE ID_EMPLEADO = :idEmpleado AND ESTADO = 'ACTIVO' AND FECHA_REGRESO IS NOT NULL
              AND ID_SALIDA <> :idSalida
              AND FECHA_REGRESO >= :fechaSalida
            ORDER BY FECHA_SALIDA
            """, reader => (
                Id: ReadInt(reader, "ID_SALIDA"),
                Salida: ReadDate(reader, "FECHA_SALIDA"),
                Regreso: ReadDate(reader, "FECHA_REGRESO")),
            cancellationToken, ("idEmpleado", idEmpleado), ("idSalida", idSalida ?? 0), ("fechaSalida", fechaSalida));
        if (cruce.Count > 0)
        {
            throw new ArgumentException(
                $"El empleado ya tiene la salida #{cruce[0].Id}, del {cruce[0].Salida:dd/MM/yyyy HH:mm} al "
                + $"{cruce[0].Regreso:dd/MM/yyyy HH:mm}, que termina después de esta hora de salida: "
                + "esta quedaría abierta sobre ella.");
        }
    }

    // Salida que se va a editar, cerrar o anular (accion), bloqueada hasta el fin de la
    // transacción. Devuelve null si no existe o está fuera del alcance del usuario; anulada o con
    // el regreso ya registrado no se modifica.
    private static async Task<SalidaActual?> LeerModificable(
        DbConnection connection,
        DbTransaction transaction,
        PermisoAlcance alcance,
        int idSalida,
        string accion,
        CancellationToken cancellationToken)
    {
        var filas = await ReadRows(connection, transaction, """
            SELECT s.ESTADO, s.ID_EMPLEADO, s.ID_AREA, s.FECHA_SALIDA, s.FECHA_REGRESO, a.DEPARTAMENTO_IHSS_ID
            FROM PERMISO_SALIDA s
            LEFT JOIN PERMISO_AREA a ON a.ID_AREA = s.ID_AREA
            WHERE s.ID_SALIDA = :idSalida
            FOR UPDATE OF s.ESTADO
            """, reader => new SalidaActual(
                ReadString(reader, "ESTADO").Trim().ToUpperInvariant(),
                ReadInt(reader, "ID_EMPLEADO"),
                ReadNullableInt(reader, "ID_AREA"),
                ReadDate(reader, "FECHA_SALIDA"),
                ReadNullableDate(reader, "FECHA_REGRESO"),
                ReadNullableInt(reader, "DEPARTAMENTO_IHSS_ID")),
            cancellationToken, ("idSalida", idSalida));
        if (filas.Count == 0) return null;
        var actual = filas[0];
        // Dentro del alcance: el área con que se registró y, en la cuenta de empleado, que sea suya.
        var dentro = actual is { IdArea: { } area, IdDepartamento: { } departamento }
            ? alcance.IncluyeArea(area, departamento) && alcance.IncluyeEmpleado(actual.IdEmpleado)
            : alcance.VeTodo;
        if (!dentro) return null;
        if (actual.Estado != PermisoValores.Activo)
        {
            throw new ArgumentException($"La salida está anulada y ya no se puede {accion}.");
        }
        if (actual.FechaRegreso is { } regreso)
        {
            throw new ArgumentException(
                $"La salida ya tiene el regreso registrado el {regreso:dd/MM/yyyy} a las {regreso:HH:mm} y no se puede {accion}.");
        }
        return actual;
    }

    // ---- Empleado y área (el mismo criterio de PermisoService) ---------------------------

    // El empleado debe estar activo y ser del departamento del área.
    private static async Task ValidarEmpleado(
        DbConnection connection,
        DbTransaction transaction,
        int idEmpleado,
        int idDepartamento,
        CancellationToken cancellationToken)
    {
        var filas = await ReadRows(connection, transaction, """
            SELECT ESTADO, DEPARTAMENTO_IHSS_ID FROM EMPLEADOS_IHSS WHERE EMPLEADOS_IHSS_ID = :idEmpleado
            """, reader => (Estado: ReadNullableInt(reader, "ESTADO"), IdDepartamento: ReadNullableInt(reader, "DEPARTAMENTO_IHSS_ID")),
            cancellationToken, ("idEmpleado", idEmpleado));
        if (filas.Count == 0) throw new ArgumentException("El empleado seleccionado no existe.");
        if (filas[0].Estado != 1) throw new ArgumentException("El empleado está inactivo: ya no se le pueden registrar salidas.");
        if (filas[0].IdDepartamento != idDepartamento)
        {
            throw new ArgumentException("El empleado ya no pertenece al departamento de esa área. Asígnale un área de su departamento actual.");
        }
    }

    // Área actual del empleado en su departamento actual. Toda salida necesita una, y debe estar
    // dentro del alcance del usuario.
    private static async Task<int> AreaDelEmpleado(
        DbConnection connection,
        DbTransaction transaction,
        PermisoAlcance alcance,
        int idEmpleado,
        CancellationToken cancellationToken)
    {
        var filas = await ReadRows(connection, transaction, """
            SELECT ae.ID_AREA, a.DEPARTAMENTO_IHSS_ID
            FROM PERMISO_AREA_EMPLEADO ae
            JOIN PERMISO_AREA a ON a.ID_AREA = ae.ID_AREA
            JOIN EMPLEADOS_IHSS e ON e.EMPLEADOS_IHSS_ID = ae.ID_EMPLEADO AND e.DEPARTAMENTO_IHSS_ID = a.DEPARTAMENTO_IHSS_ID
            WHERE ae.ID_EMPLEADO = :idEmpleado
            """, reader => (IdArea: ReadInt(reader, "ID_AREA"), IdDepartamento: ReadInt(reader, "DEPARTAMENTO_IHSS_ID")),
            cancellationToken, ("idEmpleado", idEmpleado));
        if (!alcance.IncluyeEmpleado(idEmpleado))
        {
            throw new ArgumentException("Tu usuario solo puede registrar tus propias salidas.");
        }
        if (filas.Count == 0)
        {
            throw new ArgumentException(alcance.EsEmpleado
                ? "Todavía no estás asignado a un área de tu departamento. Pídele a tu jefe que te agregue en Personal."
                : "El empleado no tiene un área asignada en su departamento. Agrégalo primero en la sección Personal.");
        }
        if (!alcance.IncluyeArea(filas[0].IdArea, filas[0].IdDepartamento))
        {
            throw new ArgumentException(alcance.Nivel == PermisoValores.NivelJefe
                ? "El empleado no pertenece a tu área."
                : "El empleado no pertenece a tu departamento.");
        }
        return filas[0].IdArea;
    }

    private static async Task<AreaDatos?> LeerArea(
        DbConnection connection,
        DbTransaction transaction,
        int idArea,
        CancellationToken cancellationToken)
    {
        var filas = await ReadRows(connection, transaction, """
            SELECT a.DEPARTAMENTO_IHSS_ID, a.ESTADO, pd.ESTADO AS ESTADO_DEPARTAMENTO
            FROM PERMISO_AREA a
            JOIN PERMISO_DEPARTAMENTO pd ON pd.DEPARTAMENTO_IHSS_ID = a.DEPARTAMENTO_IHSS_ID
            WHERE a.ID_AREA = :idArea
            """, reader => new AreaDatos(
                ReadInt(reader, "DEPARTAMENTO_IHSS_ID"),
                ReadString(reader, "ESTADO").Trim().ToUpperInvariant(),
                ReadString(reader, "ESTADO_DEPARTAMENTO").Trim().ToUpperInvariant()),
            cancellationToken, ("idArea", idArea));
        return filas.Count == 0 ? null : filas[0];
    }

    private sealed record AreaDatos(int IdDepartamento, string Estado, string EstadoDepartamento);

    // Salida guardada que se va a editar, cerrar o anular.
    private sealed record SalidaActual(
        string Estado,
        int IdEmpleado,
        int? IdArea,
        DateTime FechaSalida,
        DateTime? FechaRegreso,
        int? IdDepartamento);
}
