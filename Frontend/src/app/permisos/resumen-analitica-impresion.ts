import { AnaliticaTotales, BarraArea, COLOR_DIA, COLOR_SALIDA, COLOR_VAC, PorcionTipo, PuntoTendencia } from './resumen-analitica';

// Hoja de impresión del panel de analítica: el navegador la abre en su diálogo de impresión, donde
// se guarda como PDF (el mismo mecanismo del formato de permiso, permiso-impresion.ts). Se arma
// aquí el HTML con las mismas gráficas SVG que muestra la pantalla, para que el PDF salga igual.

export interface AnaliticaImpresion {
  /** Departamento y área a la vista. */
  Alcance: string;
  /** "Este mes", "Esta semana"... */
  Periodo: string;
  /** "Del 01/11/2026 al 30/11/2026" */
  Rango: string;
  Totales: AnaliticaTotales;
  Distribucion: readonly PorcionTipo[];
  Tendencia: readonly PuntoTendencia[];
  Areas: readonly BarraArea[];
  PorDepartamento: boolean;
}

const escapar = (texto: string): string =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const generado = (ahora = new Date()): string => {
  const dos = (valor: number): string => String(valor).padStart(2, '0');
  return `${dos(ahora.getDate())}/${dos(ahora.getMonth() + 1)}/${ahora.getFullYear()} ${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`;
};

function tarjeta(etiqueta: string, valor: number | string, detalle: string): string {
  return `<div class="tarjeta"><span class="etiqueta">${escapar(etiqueta)}</span>`
    + `<strong>${escapar(String(valor))}</strong><small>${escapar(detalle)}</small></div>`;
}

function dona(distribucion: readonly PorcionTipo[], total: number): string {
  if (distribucion.length === 0) return '<p class="vacio">No hay registros en el período.</p>';
  const arcos = distribucion
    .map((parte) => `<path d="${parte.Arco}" stroke="${parte.Color}" stroke-width="16" fill="none" />`)
    .join('');
  const leyenda = distribucion
    .map((parte) => `<li><span class="punto" style="background:${parte.Color}"></span>`
      + `<span class="nombre">${escapar(parte.Label)}</span>`
      + `<span class="valor">${parte.Total} · ${parte.Porcentaje}%</span></li>`)
    .join('');
  return `<div class="dona">
      <svg viewBox="0 0 100 100">${arcos}
        <text x="50" y="47" text-anchor="middle" class="dona-numero">${total}</text>
        <text x="50" y="59" text-anchor="middle" class="dona-texto">en total</text>
      </svg>
      <ul class="leyenda">${leyenda}</ul>
    </div>`;
}

// La tendencia se imprime como barras: en papel se leen mejor que las líneas.
function tendencia(puntos: readonly PuntoTendencia[]): string {
  const maximo = Math.max(1, ...puntos.map((punto) => punto.Total));
  const barras = puntos.map((punto) => {
    const alto = (punto.Total / maximo) * 100;
    return `<li><span class="barra-vertical"><span style="height:${alto.toFixed(1)}%"></span></span>`
      + `<span class="mes">${escapar(punto.Etiqueta)}</span><span class="cuenta">${punto.Total}</span></li>`;
  }).join('');
  return `<ul class="tendencia">${barras}</ul>`;
}

function areas(filas: readonly BarraArea[], porDepartamento: boolean): string {
  if (filas.length === 0) return '<p class="vacio">No hay registros en el período.</p>';
  const cuerpo = filas.map((fila) => `<tr><td>${escapar(fila.Nombre)}</td><td class="num">${fila.Permisos}</td>`
    + `<td class="num">${fila.Vacaciones}</td><td class="num">${fila.Salidas}</td>`
    + `<td class="num"><strong>${fila.Total}</strong></td></tr>`).join('');
  return `<table class="tabla">
      <thead><tr><th>${porDepartamento ? 'Departamento' : 'Área'}</th><th class="num">Permisos</th>
      <th class="num">Vacaciones</th><th class="num">Salidas</th><th class="num">Total</th></tr></thead>
      <tbody>${cuerpo}</tbody>
    </table>`;
}

/** HTML completo de la hoja; se expone para poder probarlo sin abrir el navegador. */
export function documentoAnalitica(datos: AnaliticaImpresion, ahora = new Date()): string {
  const t = datos.Totales;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Reporte de permisos, vacaciones y salidas</title>
<style>
  @page { size: letter portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #15232b; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; }
  h1 { margin: 0 0 2px; font-size: 16px; }
  h2 { margin: 16px 0 8px; font-size: 12px; }
  .cabecera { border-bottom: 2px solid #1f4e8c; padding-bottom: 8px; }
  .cabecera p { margin: 2px 0 0; color: #5b6b78; font-size: 10px; }
  .tarjetas { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .tarjeta { flex: 1 1 30%; border: 1px solid #d9e0e8; border-radius: 6px; padding: 8px 10px; }
  .tarjeta .etiqueta { display: block; color: #5b6b78; font-size: 9px; font-weight: 600; }
  .tarjeta strong { display: block; font-size: 20px; line-height: 1.2; }
  .tarjeta small { color: #5b6b78; font-size: 9px; }
  .dona { display: flex; align-items: center; gap: 16px; }
  .dona svg { width: 150px; height: 150px; }
  .dona-numero { font-size: 14px; font-weight: 700; }
  .dona-texto { font-size: 6px; fill: #5b6b78; }
  .leyenda { list-style: none; margin: 0; padding: 0; }
  .leyenda li { display: flex; align-items: center; gap: 6px; padding: 2px 0; }
  .punto { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }
  .leyenda .nombre { min-width: 110px; }
  .leyenda .valor { color: #5b6b78; }
  .tendencia { display: flex; align-items: flex-end; gap: 4px; list-style: none; margin: 0; padding: 0; height: 130px; }
  .tendencia li { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; }
  .barra-vertical { display: flex; width: 100%; height: 100px; align-items: flex-end; }
  .barra-vertical span { width: 100%; background: ${COLOR_DIA}; border-radius: 2px 2px 0 0; }
  .mes { color: #5b6b78; font-size: 8px; }
  .cuenta { font-size: 8px; font-weight: 600; }
  .tabla { width: 100%; border-collapse: collapse; }
  .tabla th, .tabla td { border: 1px solid #d9e0e8; padding: 4px 6px; text-align: left; }
  .tabla th { background: #f1f4f8; font-size: 10px; }
  .tabla .num { text-align: right; }
  .vacio { color: #5b6b78; }
  .pie { margin-top: 14px; color: #5b6b78; font-size: 9px; }
</style>
</head>
<body>
  <div class="cabecera">
    <h1>Reporte de permisos, vacaciones y salidas</h1>
    <p>${escapar(datos.Alcance || 'Todos los departamentos')} · ${escapar(datos.Periodo)}: ${escapar(datos.Rango)}</p>
  </div>

  <h2>Resumen del período</h2>
  <div class="tarjetas">
    ${tarjeta('Solicitudes del período', t.Solicitudes, `${t.Permisos} permisos · ${t.Vacaciones} vacaciones · ${t.Salidas} salidas`)}
    ${tarjeta('Días hábiles de ausencia', t.DiasHabiles, 'permisos por día y vacaciones')}
    ${tarjeta('Horas de permiso', t.HorasPermiso, 'permisos por hora')}
    ${tarjeta('Horas fuera por salidas', t.HorasFuera, `${t.FueraAhora} sin regreso registrado`)}
    ${tarjeta('Empleados ausentes hoy', t.AusentesHoy, 'con permiso, vacaciones o salida')}
    ${tarjeta('Empleados del período', t.Empleados, 'distintos, sin anulados')}
  </div>

  <h2>Distribución por tipo</h2>
  ${dona(datos.Distribucion, t.Solicitudes)}

  <h2>Tendencia de los últimos 12 meses</h2>
  ${tendencia(datos.Tendencia)}

  <h2>${datos.PorDepartamento ? 'Por departamento' : 'Por área'}</h2>
  ${areas(datos.Areas, datos.PorDepartamento)}

  <p class="pie">Generado el ${generado(ahora)} · No se cuentan los registros anulados ·
  Colores: permisos ${COLOR_DIA}, vacaciones ${COLOR_VAC}, salidas ${COLOR_SALIDA}.</p>
</body>
</html>`;
}

/**
 * Abre el diálogo de impresión con la hoja del panel (ahí se guarda como PDF). Igual que el
 * formato de permiso: se escribe en un iframe oculto para no abrir otra ventana.
 */
export function imprimirAnalitica(datos: AnaliticaImpresion, documento: Document = window.document): void {
  const marco = documento.createElement('iframe');
  marco.setAttribute('aria-hidden', 'true');
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  documento.body.appendChild(marco);
  const ventana = marco.contentWindow;
  if (!ventana) { marco.remove(); return; }
  ventana.document.open();
  ventana.document.write(documentoAnalitica(datos));
  ventana.document.close();
  ventana.focus();
  ventana.print();
  setTimeout(() => marco.remove(), 1000);
}
