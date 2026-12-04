import {
  ReportColumn, addReportSheet, cellText, createReportWorkbook, downloadReportWorkbook, excelDate, generatedAt, reportFileName,
} from '../../../shared/utils/excel-report';
import { apiDay, formatDay } from '../../permisos/utils/permisos-resumen';
import { SALIDA_ESTADOS, Salida, SalidaEstadoVista } from '../models/salidas.models';
import { formatDuracion, formatMinuto, minutosFuera } from './salidas-tiempo';

// Reporte de la sección Salidas: el mismo formato de los demás (hoja de detalle y hoja de
// totales por empleado). El tiempo fuera de una salida abierta es el que lleva corrido.

// Filtros de la ventana "Exportar reporte". Las fechas son yyyy-mm-dd (input date) y se comparan
// con el día de la salida. Estado vacío = todos.
export interface SalidaReportFilters {
  desde: string;
  hasta: string;
  estado: SalidaEstadoVista | '';
}

export const emptySalidaReportFilters = (): SalidaReportFilters => ({ desde: '', hasta: '', estado: '' });

const estadoLabel = (estado: SalidaEstadoVista): string =>
  SALIDA_ESTADOS.find((item) => item.value === estado)?.label ?? estado;

/** Las salidas del rango y del estado elegidos; estadoDe es el estado que muestra la pantalla. */
export function filterSalidasForReport(
  salidas: readonly Salida[],
  filters: SalidaReportFilters,
  estadoDe: (salida: Salida) => SalidaEstadoVista,
): Salida[] {
  return salidas.filter((salida) => {
    const dia = apiDay(salida.FechaSalida);
    if (filters.desde && dia < filters.desde) return false;
    if (filters.hasta && dia > filters.hasta) return false;
    return !filters.estado || estadoDe(salida) === filters.estado;
  });
}

const horas = (minutos: number): number => Math.round((minutos / 60) * 100) / 100;

function filtersLabel(filters: SalidaReportFilters, alcanceName: string): string {
  const periodo = filters.desde && filters.hasta ? `Del ${formatDay(filters.desde)} al ${formatDay(filters.hasta)}`
    : filters.desde ? `Desde el ${formatDay(filters.desde)}`
      : filters.hasta ? `Hasta el ${formatDay(filters.hasta)}` : 'Todas las salidas';
  return [
    alcanceName || 'Todos los departamentos',
    periodo,
    filters.estado ? `Estado: ${estadoLabel(filters.estado).toLowerCase()}` : '',
  ].filter(Boolean).join(' · ');
}

/** Totales de una persona en el reporte. */
interface ResumenSalidas {
  Empleado: string;
  Salidas: number;
  Finalizadas: number;
  Abiertas: number;
  Minutos: number;
}

function resumenPorEmpleado(salidas: readonly Salida[], ahora: Date): ResumenSalidas[] {
  const filas = new Map<number, ResumenSalidas>();
  // Las anuladas no suman: no fueron.
  for (const salida of salidas.filter((item) => item.Estado === 'ACTIVO')) {
    const fila = filas.get(salida.IdEmpleado)
      ?? { Empleado: salida.Empleado, Salidas: 0, Finalizadas: 0, Abiertas: 0, Minutos: 0 };
    fila.Salidas++;
    if (salida.FechaRegreso) fila.Finalizadas++; else fila.Abiertas++;
    fila.Minutos += minutosFuera(salida, ahora);
    filas.set(salida.IdEmpleado, fila);
  }
  return [...filas.values()].sort((a, b) => b.Minutos - a.Minutos || a.Empleado.localeCompare(b.Empleado));
}

/**
 * Genera y descarga el Excel de las salidas: hoja "Salidas" con las columnas de la tabla web y
 * hoja "Por empleado" con los totales de las que no están anuladas.
 */
export async function exportSalidasReport(
  salidas: readonly Salida[],
  filters: SalidaReportFilters,
  // Departamento y área de la pantalla, por ejemplo "GERENCIA DE INFORMATICA · Todas las áreas".
  alcanceName: string,
  estadoDe: (salida: Salida) => SalidaEstadoVista,
  ahora: Date,
): Promise<void> {
  const workbook = await createReportWorkbook('Reporte de salidas del puesto de trabajo');
  const filterText = filtersLabel(filters, alcanceName);
  const finalizadas = salidas.filter((salida) => estadoDe(salida) === 'FINALIZADA').length;
  const enCurso = salidas.filter((salida) => estadoDe(salida) === 'EN CURSO').length;

  const columns: ReportColumn<Salida>[] = [
    { header: 'No. de pago', width: 14, value: (s) => cellText(s.NoPago) },
    { header: 'Empleado', width: 34, value: (s) => s.Empleado },
    { header: 'Cargo', width: 26, value: (s) => cellText(s.Cargo) },
    { header: 'Departamento', width: 26, value: (s) => cellText(s.NombreDepartamento) },
    { header: 'Área', width: 18, value: (s) => cellText(s.NombreArea, 'Sin área') },
    { header: 'Lugar de la reunión', width: 30, wrap: true, value: (s) => cellText(s.Lugar) },
    { header: 'Asunto a tratar', width: 44, wrap: true, value: (s) => cellText(s.Asunto) },
    { header: 'Salida', width: 18, value: (s) => formatMinuto(s.FechaSalida) },
    { header: 'Regreso', width: 18, value: (s) => s.FechaRegreso ? formatMinuto(s.FechaRegreso) : 'Sin registrar' },
    { header: 'Tiempo fuera', width: 14, value: (s) => formatDuracion(minutosFuera(s, ahora)) },
    { header: 'Horas fuera', width: 12, value: (s) => horas(minutosFuera(s, ahora)) },
    { header: 'Fecha de solicitud', width: 17, format: 'date', value: (s) => excelDate(s.FechaSolicitud) },
    { header: 'Estado', width: 13, value: (s) => estadoDe(s) },
  ];
  addReportSheet(workbook, {
    sheetName: 'Salidas',
    title: 'REPORTE DE SALIDAS DEL PUESTO DE TRABAJO',
    subtitle: `${salidas.length} salidas · ${finalizadas} finalizadas · ${enCurso} en curso · ${filterText} · ${generatedAt()}`,
    tableName: 'ReporteSalidas',
    columns,
    rows: salidas,
  });

  const summaryColumns: ReportColumn<ResumenSalidas>[] = [
    { header: 'Empleado', width: 34, value: (r) => r.Empleado },
    { header: 'Salidas', width: 10, value: (r) => r.Salidas },
    { header: 'Finalizadas', width: 13, value: (r) => r.Finalizadas },
    { header: 'Sin cerrar', width: 12, value: (r) => r.Abiertas },
    { header: 'Tiempo fuera', width: 14, value: (r) => formatDuracion(r.Minutos) },
    { header: 'Horas fuera', width: 12, value: (r) => horas(r.Minutos) },
  ];
  addReportSheet(workbook, {
    sheetName: 'Por empleado',
    title: 'SALIDAS POR EMPLEADO',
    subtitle: `Sin las anuladas · en las que siguen abiertas se cuenta el tiempo corrido hasta ahora · ${filterText} · ${generatedAt()}`,
    tableName: 'ResumenSalidasPorEmpleado',
    columns: summaryColumns,
    rows: resumenPorEmpleado(salidas, ahora),
  });

  await downloadReportWorkbook(workbook, reportFileName('salidas'));
}
