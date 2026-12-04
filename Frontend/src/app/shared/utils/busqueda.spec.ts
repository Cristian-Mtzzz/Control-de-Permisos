import { coincideBusqueda, normalizarBusqueda } from './busqueda';

describe('búsqueda', () => {
  it('quita acentos y pasa a mayúsculas', () => {
    expect(normalizarBusqueda('  Pérez Núñez ')).toBe('PEREZ NUNEZ');
    expect(normalizarBusqueda(null)).toBe('');
  });

  it('acepta las palabras en cualquier orden y repartidas entre los textos', () => {
    expect(coincideBusqueda('perez fernando', 'FERNANDO PONCE PÉREZ')).toBe(true);
    expect(coincideBusqueda('ponce 1001', 'FERNANDO PONCE PEREZ', '1001')).toBe(true);
    expect(coincideBusqueda('perez lopez', 'FERNANDO PONCE PEREZ')).toBe(false);
    expect(coincideBusqueda('   ', 'CUALQUIERA')).toBe(true);
    expect(coincideBusqueda('ana', null, undefined)).toBe(false);
  });
});
