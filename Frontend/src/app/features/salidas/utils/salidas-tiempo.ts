import { Salida, SalidaEstadoVista } from '../models/salidas.models';

// Cálculos de tiempo del módulo Salidas: estado, tiempo fuera y los formatos de fecha y hora.
// Las fechas de la API llegan como "2026-11-21T20:00:00" (sin zona): se parten a mano para que
// siempre se lean en la hora local, y se comparan como texto "yyyy-mm-ddTHH:mm".

const pad = (valor: number): string => String(valor).padStart(2, '0');

/** Fecha y hora locales como yyyy-mm-ddTHH:mm (el valor que usa el input datetime-local). */
export function minutoLocal(fecha: Date): string {
  return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}`
    + `T${pad(fecha.getHours())}:${pad(fecha.getMinutes())}`;
}

/** Fecha y hora de la API ("2026-11-21T20:00:00") como yyyy-mm-ddTHH:mm; vacío si no viene. */
export function apiMinuto(valor: string | null | undefined): string {
  return valor ? valor.slice(0, 16) : '';
}

/** Fecha y hora de la API como Date en hora local; null si no viene o no se entiende. */
export function fechaLocal(valor: string | null | undefined): Date | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(valor ?? '');
  if (!partes) return null;
  const [, anio, mes, dia, hora, minuto, segundo] = partes;
  return new Date(Number(anio), Number(mes) - 1, Number(dia), Number(hora), Number(minuto), Number(segundo ?? 0));
}

/** "2026-11-21T20:00:00" → "21/11/2026 20:00"; vacío → "-". */
export function formatMinuto(valor: string | null | undefined): string {
  const minuto = apiMinuto(valor);
  if (!minuto) return '-';
  const [dia, hora] = minuto.split('T');
  const [anio, mes, fecha] = dia.split('-');
  return `${fecha}/${mes}/${anio} ${hora}`;
}

/** Solo la hora de una fecha de la API ("20:00"); vacío → "-". */
export function formatHora(valor: string | null | undefined): string {
  const minuto = apiMinuto(valor);
  return minuto ? minuto.slice(11) : '-';
}

/**
 * Estado que se muestra. Anulada manda sobre todo lo demás; con el regreso registrado está
 * finalizada; si ya pasó la hora de salida está en curso (el tiempo fuera corre); antes de esa
 * hora está programada.
 */
export function estadoSalida(salida: Salida, ahora: Date): SalidaEstadoVista {
  if (salida.Estado === 'ANULADO') return 'ANULADA';
  if (salida.FechaRegreso) return 'FINALIZADA';
  return apiMinuto(salida.FechaSalida) <= minutoLocal(ahora) ? 'EN CURSO' : 'PROGRAMADA';
}

/**
 * Minutos que el empleado lleva (o llevó) fuera del puesto de trabajo. En la finalizada son los
 * que guardó la API al registrar el regreso; en la que está en curso, los que corren desde la
 * hora de salida; en la programada y la anulada sin regreso, 0.
 */
export function minutosFuera(salida: Salida, ahora: Date): number {
  if (salida.FechaRegreso) return salida.MinutosFuera;
  const salio = fechaLocal(salida.FechaSalida);
  if (!salio || salida.Estado === 'ANULADO') return 0;
  const minutos = Math.floor((ahora.getTime() - salio.getTime()) / 60_000);
  return minutos > 0 ? minutos : 0;
}

/** Minutos que faltan para la salida programada; 0 si ya pasó. */
export function minutosParaSalir(salida: Salida, ahora: Date): number {
  const salio = fechaLocal(salida.FechaSalida);
  if (!salio) return 0;
  const minutos = Math.ceil((salio.getTime() - ahora.getTime()) / 60_000);
  return minutos > 0 ? minutos : 0;
}

/** Minutos como "2 h 30 min", "3 d 1 h" o "45 min"; 0 → "-". Una salida puede durar días. */
export function formatDuracion(minutos: number): string {
  if (minutos <= 0) return '-';
  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor((minutos % 1440) / 60);
  const resto = minutos % 60;
  const partes = [
    dias > 0 ? `${dias} d` : '',
    horas > 0 ? `${horas} h` : '',
    // Con días, los minutos sueltos no aportan: "3 d 1 h" se lee mejor que "3 d 1 h 7 min".
    resto > 0 && dias === 0 ? `${resto} min` : '',
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(' ') : `${minutos} min`;
}
