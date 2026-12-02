using ControlPermisos.Api.Controllers;
using ControlPermisos.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace ControlPermisos.Api.Tests;

// Validaciones de forma del módulo Salidas: se rechazan con 400 antes de consultar el alcance o la
// base, por eso los servicios no hacen falta (null). Las reglas de negocio (área del empleado y
// salidas que se cruzan) las aplica SalidaService contra la base.
public sealed class SalidasControllerTests
{
    private static readonly SalidasController Controller = new(null!, null!);

    private static SaveSalidaDto Salida(
        int idEmpleado = 10,
        string cargo = "JEFE DE SOPORTE",
        string lugar = "EDIFICIO CENTRAL, SALA 2",
        string asunto = "REUNION DE SEGUIMIENTO AL PLAN ANUAL") =>
        new(idEmpleado, cargo, lugar, asunto, DateTime.Now.AddHours(2));

    private static void EsBadRequest(IActionResult result, string mensaje)
    {
        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        Assert.Contains(mensaje, badRequest.Value?.GetType().GetProperty("Message")?.GetValue(badRequest.Value) as string);
    }

    [Fact]
    public async Task SalidaSinEmpleadoSeRechaza()
    {
        EsBadRequest(await Controller.CreateSalida(Salida(idEmpleado: 0), default), "Selecciona el empleado");
    }

    [Theory]
    [InlineData("", "Escribe el cargo")]
    [InlineData("   ", "Escribe el cargo")]
    public async Task SalidaSinCargoSeRechaza(string cargo, string mensaje)
    {
        EsBadRequest(await Controller.CreateSalida(Salida(cargo: cargo), default), mensaje);
        EsBadRequest(await Controller.UpdateSalida(7, Salida(cargo: cargo), default), mensaje);
    }

    [Theory]
    [InlineData("", "Escribe el lugar")]
    [InlineData("   ", "Escribe el lugar")]
    public async Task SalidaSinLugarSeRechaza(string lugar, string mensaje)
    {
        EsBadRequest(await Controller.CreateSalida(Salida(lugar: lugar), default), mensaje);
    }

    [Theory]
    [InlineData("", "Escribe la descripción o el asunto")]
    [InlineData("   ", "Escribe la descripción o el asunto")]
    public async Task SalidaSinAsuntoSeRechaza(string asunto, string mensaje)
    {
        EsBadRequest(await Controller.CreateSalida(Salida(asunto: asunto), default), mensaje);
    }

    // Los textos caben en las columnas de PERMISO_SALIDA.
    [Fact]
    public async Task SalidaConTextosMuyLargosSeRechaza()
    {
        EsBadRequest(await Controller.CreateSalida(Salida(cargo: new string('A', SalidaValores.MaxCargo + 1)), default),
            $"El cargo no puede superar {SalidaValores.MaxCargo} caracteres");
        EsBadRequest(await Controller.CreateSalida(Salida(lugar: new string('A', SalidaValores.MaxLugar + 1)), default),
            $"El lugar no puede superar {SalidaValores.MaxLugar} caracteres");
        EsBadRequest(await Controller.CreateSalida(Salida(asunto: new string('A', SalidaValores.MaxAsunto + 1)), default),
            $"El asunto no puede superar {SalidaValores.MaxAsunto} caracteres");
    }

    [Fact]
    public async Task SalidaSinFechaDeSalidaSeRechaza()
    {
        var sinFecha = new SaveSalidaDto(10, "JEFE", "SALA 2", "REUNION", default);
        EsBadRequest(await Controller.CreateSalida(sinFecha, default), "Indica la fecha y la hora de salida");
    }

    // La fecha y hora de salida puede ser futura: hoy se registra la salida de mañana.
    [Fact]
    public void SalidaProgramadaParaManianaEsValida()
    {
        var manana = new SaveSalidaDto(10, "JEFE", "SALA 2", "REUNION", DateTime.Today.AddDays(1).AddHours(20));
        Assert.Null(SalidasController.ValidateSalida(manana));
    }

    // Un año a cada lado: más allá es un año escrito por error.
    [Fact]
    public void SalidaConFechaFueraDeRangoSeRechaza()
    {
        var muyAdelante = new SaveSalidaDto(10, "JEFE", "SALA 2", "REUNION", DateTime.Today.AddYears(2).AddHours(8));
        Assert.Contains("más de un año adelante", SalidasController.ValidateSalida(muyAdelante));
        var muyAtras = new SaveSalidaDto(10, "JEFE", "SALA 2", "REUNION", DateTime.Today.AddYears(-2).AddHours(8));
        Assert.Contains("más de un año atrás", SalidasController.ValidateSalida(muyAtras));
        var dentro = new SaveSalidaDto(10, "JEFE", "SALA 2", "REUNION", DateTime.Today.AddDays(-30).AddHours(8));
        Assert.Null(SalidasController.ValidateSalida(dentro));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-3)]
    public async Task SalidaConNumeroInvalidoSeRechaza(int idSalida)
    {
        EsBadRequest(await Controller.UpdateSalida(idSalida, Salida(), default), "La salida no es válida");
        EsBadRequest(await Controller.RegistrarRegreso(idSalida, default), "La salida no es válida");
        EsBadRequest(await Controller.AnularSalida(idSalida, default), "La salida no es válida");
    }

    // Los mismos filtros de la lista de permisos: el empleado y el rango de fechas.
    [Fact]
    public async Task FiltrosInvalidosDeLaListaSeRechazan()
    {
        var porEmpleado = await Controller.GetSalidas(null, null, 0, default);
        EsBadRequest(porEmpleado.Result!, "El empleado no es válido");
        var porRango = await Controller.GetSalidas(DateTime.Today, DateTime.Today.AddDays(-1), null, default);
        EsBadRequest(porRango.Result!, "no puede ser posterior");
    }
}
