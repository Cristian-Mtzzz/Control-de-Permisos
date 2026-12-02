import { Permiso } from './permisos.models';
import { apiDay, dayKey, isActive } from './permisos-resumen';
import { Salida } from './salidas.models';
import { apiMinuto, minutoLocal, minutosFuera } from './salidas-tiempo';

// Cálculos del panel de analítica del resumen: totales del período, distribución por tipo,
// tendencia de los últimos meses y comparación por área o departamento. Todo se hace sobre lo
// que la pantalla ya tiene cargado (permisos, vacaciones y salidas del alcance del usuario) y
// sin los registros anulados, que no cuentan en ningún total.
//
// Las fechas se manejan como texto yyyy-mm-dd, igual que en el resto del Control de permisos.

/** Período del panel: un día, la semana, el mes o el año en curso. */
export type AnaliticaPeriodo = 'hoy' | 'semana' | 'mes' | 'anio';

export const ANALITICA_PERIODOS: { value: AnaliticaPeriodo; label: string }[] = [
  { value: 'hoy', label: 'Hoy' },
  { value: 'semana', label: 'Esta semana' },
  { value: 'mes', label: 'Este mes' },
  { value: 'anio', label: 'Este año' },
];

export interface RangoPeriodo {
  desde: string;
  hasta: string;
  /** "Hoy, 20/11/2026", "Del 16/11/2026 al 22/11/2026"... */
  etiqueta: string;
}

const dosDigitos = (valor: number): string => String(valor).padStart(2, '0');
const comoTexto = (fecha: Date): string => dayKey(fecha);
const enLetra = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** Rango del período, con la semana de lunes a domingo (como el resumen). */
export function rangoPeriodo(periodo: AnaliticaPeriodo, hoy: Date): RangoPeriodo {
  if (periodo === 'hoy') {
    const dia = comoTexto(hoy);
    return { desde: dia, hasta: dia, etiqueta: `Hoy, ${enLetra(dia)}` };
  }
  if (periodo === 'semana') {
    const lunes = new Date(hoy);
    // getDay: 0 = domingo; la semana laboral empieza el lunes.
    lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
    const domingo = new Date(lunes);
    domingo.setDate(lunes.getDate() + 6);
    const [desde, hasta] = [comoTexto(lunes), comoTexto(domingo)];
    return { desde, hasta, etiqueta: `Del ${enLetra(desde)} al ${enLetra(hasta)}` };
  }
  if (periodo === 'mes') {
    const desde = `${hoy.getFullYear()}-${dosDigitos(hoy.getMonth() + 1)}-01`;
    const hasta = comoTexto(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0));
    return { desde, hasta, etiqueta: `Del ${enLetra(desde)} al ${enLetra(hasta)}` };
  }
  return {
    desde: `${hoy.getFullYear()}-01-01`,
    hasta: `${hoy.getFullYear()}-12-31`,
    etiqueta: `Año ${hoy.getFullYear()}`,
  };
}

/** El permiso o las vacaciones tocan algún día del rango. */
export function permisoEnRango(permiso: Permiso, rango: RangoPeriodo): boolean {
  return apiDay(permiso.FechaInicio) <= rango.hasta && apiDay(permiso.FechaFin) >= rango.desde;
}

/** La salida empezó dentro del rango (es el día que la identifica). */
export function salidaEnRango(salida: Salida, rango: RangoPeriodo): boolean {
  const dia = apiDay(salida.FechaSalida);
  return dia >= rango.desde && dia <= rango.hasta;
}

const salidaActiva = (salida: Salida): boolean => salida.Estado === 'ACTIVO';

/** Números grandes de las tarjetas del panel. */
export interface AnaliticaTotales {
  /** Permisos, vacaciones y salidas del período, sin los anulados. */
  Solicitudes: number;
  Permisos: number;
  Vacaciones: number;
  Salidas: number;
  /** Días hábiles de los permisos por día y de las vacaciones del período. */
  DiasHabiles: number;
  /** Horas de los permisos por hora del período. */
  HorasPermiso: number;
  /** Horas fuera del puesto de las salidas del período (las abiertas, lo que llevan corrido). */
  HorasFuera: number;
  /** Empleados distintos con permiso, vacaciones o salida hoy. */
  AusentesHoy: number;
  /** Salidas que ahora mismo siguen sin regreso registrado. */
  FueraAhora: number;
  /** Empleados distintos con algún registro en el período. */
  Empleados: number;
}

const horas = (minutos: number): number => Math.round((minutos / 60) * 10) / 10;

export function analiticaTotales(
  permisos: readonly Permiso[],
  salidas: readonly Salida[],
  rango: RangoPeriodo,
  ahora: Date,
): AnaliticaTotales {
  const delPeriodo = permisos.filter((permiso) => isActive(permiso) && permisoEnRango(permiso, rango));
  const salidasPeriodo = salidas.filter((salida) => salidaActiva(salida) && salidaEnRango(salida, rango));
  const hoy = dayKey(ahora);
  const ausentes = new Set<number>();
  for (const permiso of permisos) {
    if (isActive(permiso) && apiDay(permiso.FechaInicio) <= hoy && apiDay(permiso.FechaFin) >= hoy) {
      ausentes.add(permiso.IdEmpleado);
    }
  }
  for (const salida of salidas) {
    if (salidaActiva(salida) && apiDay(salida.FechaSalida) === hoy) ausentes.add(salida.IdEmpleado);
  }

  const vacaciones = delPeriodo.filter((permiso) => permiso.Tipo === 'VAC');
  const porDia = delPeriodo.filter((permiso) => permiso.Tipo === 'DIA');
  const porHora = delPeriodo.filter((permiso) => permiso.Tipo === 'HORA');
  const empleados = new Set<number>([
    ...delPeriodo.map((permiso) => permiso.IdEmpleado),
    ...salidasPeriodo.map((salida) => salida.IdEmpleado),
  ]);

  return {
    Solicitudes: delPeriodo.length + salidasPeriodo.length,
    Permisos: porDia.length + porHora.length,
    Vacaciones: vacaciones.length,
    Salidas: salidasPeriodo.length,
    DiasHabiles: [...porDia, ...vacaciones].reduce((total, permiso) => total + permiso.DiasHabiles, 0),
    HorasPermiso: horas(porHora.reduce((total, permiso) => total + permiso.Minutos, 0)),
    HorasFuera: horas(salidasPeriodo.reduce((total, salida) => total + minutosFuera(salida, ahora), 0)),
    AusentesHoy: ausentes.size,
    FueraAhora: salidas.filter((salida) =>
      salidaActiva(salida) && !salida.FechaRegreso && apiMinuto(salida.FechaSalida) <= minutoLocal(ahora)).length,
    Empleados: empleados.size,
  };
}

// Colores de las gráficas: los mismos de las etiquetas de tipo del sistema (styles.css).
export const COLOR_DIA = '#2b5797';
export const COLOR_HORA = '#1c7c6e';
export const COLOR_VAC = '#8a5a10';
export const COLOR_SALIDA = '#6b3fa0';

/** Una porción de la dona de distribución por tipo. */
export interface PorcionTipo {
  Label: string;
  Total: number;
  Porcentaje: number;
  Color: string;
  /** Trazo del arco en un lienzo de 100 × 100 con radio 40. */
  Arco: string;
}

const PI2 = Math.PI * 2;

/**
 * Distribución por tipo del período (permiso por día, por hora, vacaciones y salidas), ya con el
 * arco de cada porción. Un solo tipo con registros dibuja el anillo completo (dos medios arcos,
 * porque un arco de 360° no se puede trazar de una vez).
 */
export function distribucionPorTipo(
  permisos: readonly Permiso[],
  salidas: readonly Salida[],
  rango: RangoPeriodo,
): PorcionTipo[] {
  const delPeriodo = permisos.filter((permiso) => isActive(permiso) && permisoEnRango(permiso, rango));
  const totales = [
    { Label: 'Permiso por día', Total: delPeriodo.filter((permiso) => permiso.Tipo === 'DIA').length, Color: COLOR_DIA },
    { Label: 'Permiso por hora', Total: delPeriodo.filter((permiso) => permiso.Tipo === 'HORA').length, Color: COLOR_HORA },
    { Label: 'Vacaciones', Total: delPeriodo.filter((permiso) => permiso.Tipo === 'VAC').length, Color: COLOR_VAC },
    {
      Label: 'Salidas',
      Total: salidas.filter((salida) => salidaActiva(salida) && salidaEnRango(salida, rango)).length,
      Color: COLOR_SALIDA,
    },
  ].filter((parte) => parte.Total > 0);

  const total = totales.reduce((suma, parte) => suma + parte.Total, 0);
  if (total === 0) return [];

  let desde = -Math.PI / 2;
  return totales.map((parte) => {
    const angulo = (parte.Total / total) * PI2;
    const hasta = desde + angulo;
    const arco = angulo >= PI2 - 1e-9
      ? `${arcoDona(desde, desde + Math.PI)} ${arcoDona(desde + Math.PI, desde + PI2)}`
      : arcoDona(desde, hasta);
    desde = hasta;
    return {
      Label: parte.Label,
      Total: parte.Total,
      Porcentaje: Math.round((parte.Total / total) * 100),
      Color: parte.Color,
      Arco: arco,
    };
  });
}

// Arco del anillo entre dos ángulos, en un lienzo de 100 × 100 con centro (50, 50) y radio 40.
function arcoDona(desde: number, hasta: number): string {
  const punto = (angulo: number): string =>
    `${(50 + 40 * Math.cos(angulo)).toFixed(2)} ${(50 + 40 * Math.sin(angulo)).toFixed(2)}`;
  const mayor = hasta - desde > Math.PI ? 1 : 0;
  return `M ${punto(desde)} A 40 40 0 ${mayor} 1 ${punto(hasta)}`;
}

/** Un mes de la tendencia. */
export interface PuntoTendencia {
  /** yyyy-mm */
  Mes: string;
  /** "nov 26" */
  Etiqueta: string;
  Permisos: number;
  Vacaciones: number;
  Salidas: number;
  Total: number;
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Últimos meses (el actual incluido) con cuántos permisos, vacaciones y salidas empezaron en cada
 * uno. Se cuenta por la fecha de inicio para que un registro que cruza de mes no se cuente dos veces.
 */
export function tendenciaMensual(
  permisos: readonly Permiso[],
  salidas: readonly Salida[],
  hoy: Date,
  meses = 12,
): PuntoTendencia[] {
  const puntos: PuntoTendencia[] = [];
  for (let atras = meses - 1; atras >= 0; atras--) {
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1);
    const mes = `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}`;
    const delMes = permisos.filter((permiso) => isActive(permiso) && apiDay(permiso.FechaInicio).slice(0, 7) === mes);
    const punto: PuntoTendencia = {
      Mes: mes,
      Etiqueta: `${MESES_CORTOS[fecha.getMonth()]} ${String(fecha.getFullYear()).slice(2)}`,
      Permisos: delMes.filter((permiso) => permiso.Tipo !== 'VAC').length,
      Vacaciones: delMes.filter((permiso) => permiso.Tipo === 'VAC').length,
      Salidas: salidas.filter((salida) => salidaActiva(salida) && apiDay(salida.FechaSalida).slice(0, 7) === mes).length,
      Total: 0,
    };
    punto.Total = punto.Permisos + punto.Vacaciones + punto.Salidas;
    puntos.push(punto);
  }
  return puntos;
}

/** Línea de la tendencia en un lienzo de ancho × alto, con el máximo de la serie arriba. */
export function lineaTendencia(valores: readonly number[], ancho: number, alto: number, maximo: number): string {
  if (valores.length === 0) return '';
  const paso = valores.length > 1 ? ancho / (valores.length - 1) : 0;
  const tope = maximo > 0 ? maximo : 1;
  return valores
    .map((valor, indice) => `${indice === 0 ? 'M' : 'L'} ${(indice * paso).toFixed(2)} ${(alto - (valor / tope) * alto).toFixed(2)}`)
    .join(' ');
}

/** Una barra de la comparación por área (o por departamento). */
export interface BarraArea {
  Nombre: string;
  Permisos: number;
  Vacaciones: number;
  Salidas: number;
  Total: number;
}

/**
 * Permisos, vacaciones y salidas del período agrupados por área o, cuando se ven varios
 * departamentos, por departamento. De mayor a menor, con los que no tienen área al final.
 */
export function porArea(
  permisos: readonly Permiso[],
  salidas: readonly Salida[],
  rango: RangoPeriodo,
  porDepartamento = false,
): BarraArea[] {
  const filas = new Map<string, BarraArea>();
  const fila = (nombre: string | null): BarraArea => {
    const clave = nombre?.trim() || (porDepartamento ? 'Sin departamento' : 'Sin área');
    const actual = filas.get(clave) ?? { Nombre: clave, Permisos: 0, Vacaciones: 0, Salidas: 0, Total: 0 };
    filas.set(clave, actual);
    return actual;
  };

  for (const permiso of permisos) {
    if (!isActive(permiso) || !permisoEnRango(permiso, rango)) continue;
    const actual = fila(porDepartamento ? permiso.NombreDepartamento : permiso.NombreArea);
    if (permiso.Tipo === 'VAC') actual.Vacaciones++; else actual.Permisos++;
    actual.Total++;
  }
  for (const salida of salidas) {
    if (!salidaActiva(salida) || !salidaEnRango(salida, rango)) continue;
    const actual = fila(porDepartamento ? salida.NombreDepartamento : salida.NombreArea);
    actual.Salidas++;
    actual.Total++;
  }
  return [...filas.values()].sort((a, b) => b.Total - a.Total || a.Nombre.localeCompare(b.Nombre));
}
