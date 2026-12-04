// Búsqueda de texto de las tablas de mantenimiento.

export type FiltroEstado = '' | 'ACTIVO' | 'INACTIVO';

// Texto sin tildes y en mayúsculas, para que "estadisticas" encuentre "ESTADÍSTICAS".
export function normalizarBusqueda(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
}

// Cada palabra buscada debe aparecer en alguno de los textos, en cualquier orden: "PONCE FERNANDO"
// encuentra a "FERNANDO PONCE PEREZ".
export function coincideBusqueda(busqueda: string, ...textos: (string | null | undefined)[]): boolean {
  const palabras = normalizarBusqueda(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const contenido = textos.map(normalizarBusqueda).join(' ');
  return palabras.every((palabra) => contenido.includes(palabra));
}
