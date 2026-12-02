using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ControlPermisos.Api.Models;
using ControlPermisos.Api.Services;

namespace ControlPermisos.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/salidas")]
// Salidas del puesto de trabajo para reuniones o diligencias. Sigue el mismo flujo de los permisos
// y las vacaciones: el acceso no se decide por rol sino por el perfil del usuario en
// USUARIOS_PERMISOS (nivel, departamento o área), que se lee de la base en cada solicitud. El jefe
// ve y registra las de su área; el administrador de departamento, las de su departamento; el
// general, todas; la consulta y la secretaría solo ven; y el empleado solo solicita y consulta las
// suyas (no las edita ni las anula, pero sí registra su regreso).
public sealed class SalidasController(ISalidaService salidaService, IPermisoAreaService areaService) : ControllerBase
{
    private const string SalidaNotFound = "No se encontró la salida indicada.";

    // ?desde=yyyy-MM-dd deja las salidas de ese día o después; ?hasta=yyyy-MM-dd, las de ese día o
    // antes; ?idEmpleado=, las de un empleado. Sin filtros devuelve todo el historial del alcance.
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<SalidaDto>>> GetSalidas(
        [FromQuery] DateTime? desde,
        [FromQuery] DateTime? hasta,
        [FromQuery] int? idEmpleado,
        CancellationToken cancellationToken)
    {
        if (idEmpleado is <= 0) return BadRequest(new { Message = "El empleado no es válido." });
        if (desde is { } inicio && hasta is { } fin && fin.Date < inicio.Date)
        {
            return BadRequest(new { Message = "La fecha \"desde\" no puede ser posterior a la fecha \"hasta\"." });
        }
        return Ok(await salidaService.GetSalidas(
            await Alcance(cancellationToken), new SalidaFiltro(desde, hasta, idEmpleado), cancellationToken));
    }

    [HttpPost]
    public async Task<IActionResult> CreateSalida(SaveSalidaDto salida, CancellationToken cancellationToken)
    {
        if (ValidateSalida(salida) is { } message) return BadRequest(new { Message = message });
        await salidaService.CreateSalida(await EscrituraAlcance(cancellationToken), salida, cancellationToken);
        return NoContent();
    }

    [HttpPut("{idSalida:int}")]
    public async Task<IActionResult> UpdateSalida(int idSalida, SaveSalidaDto salida, CancellationToken cancellationToken)
    {
        if (idSalida <= 0) return BadRequest(new { Message = "La salida no es válida." });
        if (ValidateSalida(salida) is { } message) return BadRequest(new { Message = message });
        return await salidaService.UpdateSalida(await ModificarAlcance(cancellationToken), idSalida, salida, cancellationToken)
            ? NoContent()
            : NotFound(new { Message = SalidaNotFound });
    }

    // Cierra la visita con la hora del servidor. Lo hace quien registra, incluido el empleado dueño
    // de la salida: es quien vuelve a su puesto.
    [HttpPut("{idSalida:int}/regreso")]
    public async Task<IActionResult> RegistrarRegreso(int idSalida, CancellationToken cancellationToken)
    {
        if (idSalida <= 0) return BadRequest(new { Message = "La salida no es válida." });
        return await salidaService.RegistrarRegreso(await EscrituraAlcance(cancellationToken), idSalida, cancellationToken)
            ? NoContent()
            : NotFound(new { Message = SalidaNotFound });
    }

    [HttpPut("{idSalida:int}/anular")]
    public async Task<IActionResult> AnularSalida(int idSalida, CancellationToken cancellationToken)
    {
        if (idSalida <= 0) return BadRequest(new { Message = "La salida no es válida." });
        return await salidaService.AnularSalida(await ModificarAlcance(cancellationToken), idSalida, cancellationToken)
            ? NoContent()
            : NotFound(new { Message = "No se encontró una salida activa con ese número." });
    }

    // Nivel, departamento y área se leen de la base en cada solicitud (no del token).
    private async Task<PermisoAlcance> Alcance(CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub"), out var userId))
        {
            throw new ArgumentException("No se pudo identificar al usuario.");
        }
        return await areaService.GetAlcance(userId, cancellationToken);
    }

    // Registrar salidas y cerrar su regreso: todos menos la consulta. La secretaría registra las de
    // su departamento y el empleado las suyas.
    private async Task<PermisoAlcance> EscrituraAlcance(CancellationToken cancellationToken)
    {
        var alcance = await Alcance(cancellationToken);
        return alcance.SoloLectura
            ? throw new UnauthorizedAccessException("Tu usuario es de consulta: puede ver y exportar, pero no modificar.")
            : alcance;
    }

    // Editar y anular: lo que la secretaría y el empleado tampoco hacen con lo ya registrado.
    private async Task<PermisoAlcance> ModificarAlcance(CancellationToken cancellationToken)
    {
        var alcance = await EscrituraAlcance(cancellationToken);
        return alcance.ModificaRegistros
            ? alcance
            : throw new UnauthorizedAccessException(alcance.EsSecretaria
                ? "Tu usuario de secretaría registra las salidas del departamento, pero no las edita ni las anula: "
                  + "pídeselo al jefe del departamento."
                : "Tu usuario registra sus salidas y su regreso, pero no las modifica: pídele el cambio a tu jefe.");
    }

    // Reglas de forma; las de negocio (área del empleado y salidas que se cruzan) las aplica el servicio.
    internal static string? ValidateSalida(SaveSalidaDto salida)
    {
        if (salida.IdEmpleado <= 0) return "Selecciona el empleado.";
        if (string.IsNullOrWhiteSpace(salida.Cargo)) return "Escribe el cargo del empleado.";
        if (salida.Cargo.Trim().Length > SalidaValores.MaxCargo)
        {
            return $"El cargo no puede superar {SalidaValores.MaxCargo} caracteres.";
        }
        if (string.IsNullOrWhiteSpace(salida.Lugar)) return "Escribe el lugar donde se desarrollará la reunión.";
        if (salida.Lugar.Trim().Length > SalidaValores.MaxLugar)
        {
            return $"El lugar no puede superar {SalidaValores.MaxLugar} caracteres.";
        }
        if (string.IsNullOrWhiteSpace(salida.Asunto)) return "Escribe la descripción o el asunto a tratar.";
        if (salida.Asunto.Trim().Length > SalidaValores.MaxAsunto)
        {
            return $"El asunto no puede superar {SalidaValores.MaxAsunto} caracteres.";
        }
        // Puede ser futura (hoy se solicita la de mañana) o pasada (se registra al volver); lo que
        // no se admite es una fecha vacía, sin hora o fuera del año anterior y el siguiente.
        if (salida.FechaSalida == default) return "Indica la fecha y la hora de salida del puesto de trabajo.";
        var fecha = salida.FechaSalida.Date;
        if (fecha > DateTime.Today.AddDays(SalidaValores.MaxDiasAdelante))
        {
            return "La fecha de salida no puede ser de más de un año adelante: revisa el año que escribiste.";
        }
        return fecha < DateTime.Today.AddDays(-SalidaValores.MaxDiasAtras)
            ? "La fecha de salida no puede ser de más de un año atrás: revisa el año que escribiste."
            : null;
    }
}
