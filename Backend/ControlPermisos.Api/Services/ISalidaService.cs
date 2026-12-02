using ControlPermisos.Api.Models;

namespace ControlPermisos.Api.Services;

/// <summary>
/// Filtro de la lista de salidas. Desde: las que salen ese día o después. Hasta: las que salen ese
/// día o antes. IdEmpleado: solo las de ese empleado. Vacío = sin límite (siempre dentro del
/// alcance del usuario).
/// </summary>
public sealed record SalidaFiltro(DateTime? Desde, DateTime? Hasta, int? IdEmpleado);

// Contrato del módulo Salidas. El alcance es el mismo de los permisos (PermisoAlcance): el jefe ve
// y registra su área, el administrador de departamento su departamento, el general todo, la
// consulta y la secretaría solo ven, y el empleado solo lo suyo.
public interface ISalidaService
{
    Task<IReadOnlyList<SalidaDto>> GetSalidas(PermisoAlcance alcance, SalidaFiltro filtro, CancellationToken cancellationToken);
    // Las reglas de negocio (área del empleado, salidas que se cruzan) fallan con ArgumentException.
    Task CreateSalida(PermisoAlcance alcance, SaveSalidaDto salida, CancellationToken cancellationToken);
    // false si la salida no existe o está fuera del alcance del usuario.
    Task<bool> UpdateSalida(PermisoAlcance alcance, int idSalida, SaveSalidaDto salida, CancellationToken cancellationToken);
    // Cierra la visita: guarda la hora del servidor en que el empleado volvió y el tiempo que estuvo fuera.
    Task<bool> RegistrarRegreso(PermisoAlcance alcance, int idSalida, CancellationToken cancellationToken);
    Task<bool> AnularSalida(PermisoAlcance alcance, int idSalida, CancellationToken cancellationToken);
}
