import { minuto, salida } from '../../../testing/ui';
import {
  apiMinuto, estadoSalida, fechaLocal, formatDuracion, formatHora, formatMinuto, minutoLocal, minutosFuera, minutosParaSalir,
} from './salidas-tiempo';

// Estado y tiempo fuera de una salida: lo que la tabla recalcula cada segundo.
describe('Tiempo de las salidas', () => {
  const ahora = new Date(2026, 10, 20, 14, 30, 0);

  it('lee y da formato a las fechas con hora', () => {
    expect(apiMinuto('2026-11-20T08:05:00')).toBe('2026-11-20T08:05');
    expect(apiMinuto(null)).toBe('');
    expect(formatMinuto('2026-11-20T08:05:00')).toBe('20/11/2026 08:05');
    expect(formatMinuto(null)).toBe('-');
    expect(formatHora('2026-11-20T08:05:00')).toBe('08:05');
    expect(minutoLocal(ahora)).toBe('2026-11-20T14:30');
    // Sin zona: la hora se lee tal cual, sin corrimientos.
    expect(fechaLocal('2026-11-20T08:05:00')).toEqual(new Date(2026, 10, 20, 8, 5, 0));
    expect(fechaLocal('no es fecha')).toBeNull();
  });

  // El estado no se guarda en la base: sale de la fecha de salida y la de regreso.
  it('calcula el estado que se muestra', () => {
    const programada = salida({ IdSalida: 1, FechaSalida: '2026-11-21T20:00:00' });
    const enCurso = salida({ IdSalida: 2, FechaSalida: '2026-11-20T13:00:00' });
    const finalizada = salida({ IdSalida: 3, FechaSalida: '2026-11-20T09:00:00', FechaRegreso: '2026-11-20T11:30:00', MinutosFuera: 150 });
    const anulada = salida({ IdSalida: 4, FechaSalida: '2026-11-20T13:00:00', Estado: 'ANULADO' });

    expect(estadoSalida(programada, ahora)).toBe('PROGRAMADA');
    expect(estadoSalida(enCurso, ahora)).toBe('EN CURSO');
    expect(estadoSalida(finalizada, ahora)).toBe('FINALIZADA');
    expect(estadoSalida(anulada, ahora)).toBe('ANULADA');
  });

  // Una salida pedida hoy para mañana a las 20:00 no corre hasta esa hora.
  it('empieza a correr al llegar la hora de salida', () => {
    const manana = salida({ IdSalida: 1, FechaSalida: '2026-11-21T20:00:00', FechaSolicitud: '2026-11-20T10:00:00' });
    expect(estadoSalida(manana, ahora)).toBe('PROGRAMADA');
    expect(minutosFuera(manana, ahora)).toBe(0);
    // Faltan de las 14:30 del 20 a las 20:00 del 21: 29 horas y media.
    expect(minutosParaSalir(manana, ahora)).toBe(29 * 60 + 30);

    const llegoLaHora = new Date(2026, 10, 21, 20, 0, 0);
    expect(estadoSalida(manana, llegoLaHora)).toBe('EN CURSO');
    expect(minutosFuera(manana, llegoLaHora)).toBe(0);
    expect(minutosFuera(manana, new Date(2026, 10, 21, 21, 15, 0))).toBe(75);
    expect(minutosParaSalir(manana, llegoLaHora)).toBe(0);
  });

  it('en la finalizada usa los minutos que guardó la API', () => {
    const finalizada = salida({ IdSalida: 3, FechaSalida: '2026-11-20T09:00:00', FechaRegreso: '2026-11-20T11:30:00', MinutosFuera: 150 });
    expect(minutosFuera(finalizada, ahora)).toBe(150);
    // La anulada que nunca cerró no acumula tiempo.
    expect(minutosFuera(salida({ IdSalida: 4, Estado: 'ANULADO' }), new Date())).toBe(0);
  });

  it('da formato a la duración, que puede pasar de un día', () => {
    expect(formatDuracion(0)).toBe('-');
    expect(formatDuracion(45)).toBe('45 min');
    expect(formatDuracion(150)).toBe('2 h 30 min');
    expect(formatDuracion(120)).toBe('2 h');
    expect(formatDuracion(1500)).toBe('1 d 1 h');
    expect(formatDuracion(2880)).toBe('2 d');
  });

  // Los datos de prueba se arman con desplazamientos en minutos desde ahora.
  it('el ayudante minuto() devuelve fechas con hora', () => {
    expect(minuto(0)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/);
    // Una hora después es una hora más tarde, sin importar cuándo corra la prueba.
    const diferencia = (fechaLocal(minuto(60))!.getTime() - fechaLocal(minuto(0))!.getTime()) / 60_000;
    expect(diferencia).toBe(60);
  });
});
