namespace ControlPermisos.Api.Models;

// Contratos del módulo Salidas (PERMISO_SALIDA): la salida del puesto de trabajo para una reunión
// o diligencia oficial. No es un permiso: no cuenta días hábiles, no tiene jornada ni límites y no
// suma en los topes de PERMISO_PARAMETRO. Sigue el mismo flujo de los permisos y las vacaciones:
// se organiza por departamento y área, cada usuario ve y registra lo de su alcance (el empleado
// solo lo suyo), y anular conserva el registro.

/// <summary>
/// Salida tal como la muestra la tabla. FechaSalida es cuándo deja el puesto de trabajo (fecha y
/// hora, puede ser futura: se registra hoy para mañana). FechaRegreso la escribe el botón
/// "Registrar regreso" con la hora del servidor; mientras está vacía la salida sigue abierta y el
/// tiempo fuera corre desde FechaSalida. MinutosFuera es la duración ya cerrada (0 sin regreso).
/// FechaSolicitud es la fecha y hora del sistema en que se registró y no cambia.
/// IdArea es el área del empleado cuando se registró; el departamento es el de esa área.
/// </summary>
public sealed record SalidaDto(
    int IdSalida,
    int IdEmpleado,
    string Empleado,
    string? NoPago,
    string Cargo,
    string Lugar,
    string Asunto,
    DateTime FechaSalida,
    DateTime? FechaRegreso,
    int MinutosFuera,
    DateTime FechaSolicitud,
    string Estado,
    DateTime FechaRegistro,
    int? IdArea,
    string? NombreArea,
    int? IdDepartamento,
    string? NombreDepartamento);

/// <summary>
/// Alta o edición de una salida. La fecha y hora de solicitud las pone el servidor al registrarla
/// y no se envían; la de regreso tampoco: la guarda "Registrar regreso" cuando el empleado vuelve.
/// </summary>
public sealed record SaveSalidaDto(
    int IdEmpleado,
    string Cargo,
    string Lugar,
    string Asunto,
    DateTime FechaSalida);

/// <summary>Estados de PERMISO_SALIDA y los que calcula la pantalla.</summary>
public static class SalidaValores
{
    // Lo que guarda la columna ESTADO.
    public const string Activo = PermisoValores.Activo;
    public const string Anulado = PermisoValores.Anulado;

    // Máximos de las columnas de PERMISO_SALIDA.
    public const int MaxCargo = 150;
    public const int MaxLugar = 200;
    public const int MaxAsunto = 1000;

    // Hasta dónde puede llegar la fecha y hora de salida. Un año a cada lado alcanza para programar
    // una reunión o registrar una salida vieja, y descarta las fechas escritas por error (2206 en
    // lugar de 2026, o 1026).
    public const int MaxDiasAdelante = 366;
    public const int MaxDiasAtras = 366;
}
