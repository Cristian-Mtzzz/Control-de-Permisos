import { permiso, salida } from '../testing/ui';
import {
  analiticaTotales, distribucionPorTipo, lineaTendencia, porArea, rangoPeriodo, tendenciaMensual,
} from './resumen-analitica';

// Cálculos del panel de analítica del resumen. El 20/11/2026 es viernes: la semana va del lunes
// 16 al domingo 22.
describe('Panel de analítica', () => {
  const ahora = new Date(2026, 10, 20, 10, 0, 0);

  const permisoDia = permiso({
    IdPermiso: 1, Tipo: 'DIA', IdEmpleado: 1, FechaInicio: '2026-11-18T00:00:00', FechaFin: '2026-11-19T00:00:00',
    DiasHabiles: 2, NombreArea: 'SOPORTE',
  });
  const permisoHora = permiso({
    IdPermiso: 2, Tipo: 'HORA', IdEmpleado: 2, FechaInicio: '2026-11-20T00:00:00', FechaFin: '2026-11-20T00:00:00',
    HoraSalida: '09:00', HoraEntrada: '11:30', DiasHabiles: 0, Minutos: 150, NombreArea: 'DESARROLLO',
  });
  const vacaciones = permiso({
    IdPermiso: 3, Tipo: 'VAC', IdEmpleado: 3, FechaInicio: '2026-11-02T00:00:00', FechaFin: '2026-11-06T00:00:00',
    DiasHabiles: 5, NombreArea: 'SOPORTE',
  });
  const anulado = permiso({
    IdPermiso: 4, Tipo: 'DIA', IdEmpleado: 1, Estado: 'ANULADO', FechaInicio: '2026-11-20T00:00:00',
    FechaFin: '2026-11-20T00:00:00', DiasHabiles: 1, NombreArea: 'SOPORTE',
  });
  const permisos = [permisoDia, permisoHora, vacaciones, anulado];

  const salidaCerrada = salida({
    IdSalida: 1, IdEmpleado: 1, FechaSalida: '2026-11-19T08:00:00', FechaRegreso: '2026-11-19T10:00:00',
    MinutosFuera: 120, NombreArea: 'SOPORTE',
  });
  const salidaDeOtroMes = salida({
    IdSalida: 2, IdEmpleado: 2, FechaSalida: '2026-10-05T08:00:00', FechaRegreso: '2026-10-05T09:00:00',
    MinutosFuera: 60, NombreArea: 'DESARROLLO',
  });
  const salidas = [salidaCerrada, salidaDeOtroMes];

  it('arma el rango de cada período', () => {
    expect(rangoPeriodo('hoy', ahora)).toEqual({ desde: '2026-11-20', hasta: '2026-11-20', etiqueta: 'Hoy, 20/11/2026' });
    expect(rangoPeriodo('semana', ahora)).toEqual({
      desde: '2026-11-16', hasta: '2026-11-22', etiqueta: 'Del 16/11/2026 al 22/11/2026',
    });
    expect(rangoPeriodo('mes', ahora)).toEqual({
      desde: '2026-11-01', hasta: '2026-11-30', etiqueta: 'Del 01/11/2026 al 30/11/2026',
    });
    expect(rangoPeriodo('anio', ahora)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31', etiqueta: 'Año 2026' });
  });

  it('suma los totales del mes sin contar los anulados', () => {
    const totales = analiticaTotales(permisos, salidas, rangoPeriodo('mes', ahora), ahora);
    expect(totales.Solicitudes).toBe(4);
    expect(totales.Permisos).toBe(2);
    expect(totales.Vacaciones).toBe(1);
    expect(totales.Salidas).toBe(1);
    // 2 días del permiso por día + 5 de vacaciones; el anulado no cuenta.
    expect(totales.DiasHabiles).toBe(7);
    expect(totales.HorasPermiso).toBe(2.5);
    expect(totales.HorasFuera).toBe(2);
    expect(totales.Empleados).toBe(3);
  });

  it('cuenta como ausentes hoy a quienes tienen algo vigente hoy', () => {
    const totales = analiticaTotales(permisos, salidas, rangoPeriodo('hoy', ahora), ahora);
    // Solo el permiso por hora del 20; el anulado de ese día no cuenta.
    expect(totales.AusentesHoy).toBe(1);
    expect(totales.Solicitudes).toBe(1);
  });

  it('la semana deja fuera lo de otras semanas', () => {
    const totales = analiticaTotales(permisos, salidas, rangoPeriodo('semana', ahora), ahora);
    // Permiso del 18-19, permiso por hora del 20 y la salida del 19; las vacaciones son del 2 al 6.
    expect(totales.Solicitudes).toBe(3);
  });

  it('reparte la distribución por tipo con sus porcentajes y arcos', () => {
    const partes = distribucionPorTipo(permisos, salidas, rangoPeriodo('mes', ahora));
    expect(partes.map((parte) => [parte.Label, parte.Total, parte.Porcentaje]))
      .toEqual([['Permiso por día', 1, 25], ['Permiso por hora', 1, 25], ['Vacaciones', 1, 25], ['Salidas', 1, 25]]);
    expect(partes.every((parte) => parte.Arco.startsWith('M '))).toBe(true);
  });

  // Un solo tipo ocupa el anillo completo: se dibuja con dos medios arcos.
  it('con un solo tipo dibuja el anillo entero', () => {
    const partes = distribucionPorTipo([permisoHora], [], rangoPeriodo('mes', ahora));
    expect(partes).toHaveLength(1);
    expect(partes[0].Porcentaje).toBe(100);
    expect(partes[0].Arco.split('M ')).toHaveLength(3);
  });

  it('sin registros no hay distribución', () => {
    expect(distribucionPorTipo([anulado], [], rangoPeriodo('mes', ahora))).toEqual([]);
  });

  it('arma la tendencia de los últimos meses por fecha de inicio', () => {
    const puntos = tendenciaMensual(permisos, salidas, ahora, 3);
    expect(puntos.map((punto) => punto.Mes)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(puntos[1]).toMatchObject({ Permisos: 0, Vacaciones: 0, Salidas: 1, Total: 1 });
    expect(puntos[2]).toMatchObject({ Permisos: 2, Vacaciones: 1, Salidas: 1, Total: 4 });
    expect(puntos[2].Etiqueta).toBe('nov 26');
  });

  it('dibuja la línea de la tendencia dentro del lienzo', () => {
    const linea = lineaTendencia([0, 5, 10], 100, 50, 10);
    expect(linea).toBe('M 0.00 50.00 L 50.00 25.00 L 100.00 0.00');
    expect(lineaTendencia([], 100, 50, 10)).toBe('');
  });

  it('agrupa por área y deja de mayor a menor', () => {
    const filas = porArea(permisos, salidas, rangoPeriodo('mes', ahora));
    expect(filas.map((fila) => [fila.Nombre, fila.Total])).toEqual([['SOPORTE', 3], ['DESARROLLO', 1]]);
    expect(filas[0]).toMatchObject({ Permisos: 1, Vacaciones: 1, Salidas: 1 });
  });

  it('agrupa por departamento cuando se ven varios', () => {
    const filas = porArea(permisos, salidas, rangoPeriodo('mes', ahora), true);
    expect(filas.map((fila) => fila.Nombre)).toEqual(['INFORMATICA']);
    expect(filas[0].Total).toBe(4);
  });
});
