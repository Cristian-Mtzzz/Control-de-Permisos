import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  actualizar, areas, boton, campo, clic, elegir, enviar, errorApi, escribir, llamada, opcionesDe, sesion, sinLlamadas, textoDe,
} from '../../../testing/ui';
import { PermisoArea, PermisoSesion } from '../../permisos/models/permisos.models';
import { PermisosAreasComponent } from './permisos-areas.component';

// Módulo de áreas: el administrador general maneja las de todos los departamentos; el de
// departamento, solo las del suyo.
describe('Módulo de áreas', () => {
  let fixture: ComponentFixture<PermisosAreasComponent>;
  let http: HttpTestingController;
  let cambios: number;
  const raiz = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (): string => textoDe(fixture);
  const modal = (): HTMLElement => campo(raiz(), '.workshop-modal');
  const formulario = (): HTMLFormElement => campo(modal(), 'form');
  const alerta = (): string => raiz().querySelector('[role="alert"]')?.textContent?.trim() ?? '';
  const ok = { status: 204, statusText: 'No Content' };
  const filas = (): string[] => Array.from(raiz().querySelectorAll('tbody tr')).map((fila) => fila.querySelector('td')!.textContent!.trim());
  const filaDe = (nombre: string): HTMLElement => {
    const fila = Array.from(raiz().querySelectorAll('tbody tr')).find((item) => item.querySelector('td')?.textContent?.trim() === nombre);
    if (!fila) throw new Error(`No se ve la fila de ${nombre}.`);
    return fila as HTMLElement;
  };

  async function iniciar(datos: PermisoSesion): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PermisosAreasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PermisosAreasComponent);
    fixture.componentRef.setInput('sesion', datos);
    cambios = 0;
    fixture.componentInstance.changed.subscribe(() => cambios++);
    await actualizar(fixture);
  }

  afterEach(() => {
    try {
      http?.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  describe('administrador general', () => {
    beforeEach(async () => iniciar(sesion('ADMIN')));

    it('lista las áreas de todos los departamentos con sus acciones', async () => {
      expect(filas()).toEqual(['SOPORTE', 'DESARROLLO', 'ANTIGUA', 'NOMINA']);
      expect(filaDe('NOMINA').textContent).toContain('RECURSOS HUMANOS');
      const acciones = (fila: HTMLElement): (string | null)[] =>
        Array.from(fila.querySelectorAll('button')).map((accion) => accion.getAttribute('data-tip'));
      expect(acciones(filaDe('SOPORTE'))).toEqual(['Editar', 'Desactivar']);
      expect(acciones(filaDe('ANTIGUA'))).toEqual(['Editar', 'Activar']);
      // Ya no hay departamentos ni usuarios en este módulo.
      expect(texto()).not.toContain('Agregar departamento');
      expect(texto()).not.toContain('Nuevo usuario');
      http.expectNone('/api/permisos/jefes');
    });

    it('busca por nombre del área o del departamento y filtra por departamento y estado', async () => {
      const busqueda = (): HTMLInputElement => campo(raiz(), 'input[name="areasBusqueda"]');
      await escribir(fixture, busqueda(), 'nómina');
      expect(filas()).toEqual(['NOMINA']);
      await escribir(fixture, busqueda(), 'informatica');
      expect(filas()).toEqual(['SOPORTE', 'DESARROLLO', 'ANTIGUA']);
      await escribir(fixture, busqueda(), 'zzz');
      expect(texto()).toContain('Ninguna área coincide con la búsqueda.');
      await clic(fixture, boton(raiz(), 'Limpiar filtros'));
      expect(busqueda().value).toBe('');
      expect(filas()).toHaveLength(4);

      expect(opcionesDe(campo(raiz(), 'select[name="areasDepto"]'))).toEqual(['Todos los departamentos', 'INFORMATICA', 'RECURSOS HUMANOS']);
      await elegir(fixture, campo(raiz(), 'select[name="areasDepto"]'), 'RECURSOS HUMANOS');
      expect(filas()).toEqual(['NOMINA']);
      await elegir(fixture, campo(raiz(), 'select[name="areasDepto"]'), 'INFORMATICA');
      await elegir(fixture, campo(raiz(), 'select[name="areasEstado"]'), 'Inactivas');
      expect(filas()).toEqual(['ANTIGUA']);
    });

    it('pagina de 25 en 25', async () => {
      const muchas = Array.from({ length: 27 }, (_, i): PermisoArea =>
        ({ ...areas[0], IdArea: 500 + i, Nombre: 'AREA ' + String(i + 1).padStart(2, '0') }));
      fixture.componentRef.setInput('sesion', { ...sesion('ADMIN'), Areas: muchas });
      await actualizar(fixture);
      expect(filas()).toHaveLength(25);
      expect(texto()).toContain('1–25 de 27 registros');
      await clic(fixture, boton(raiz(), 'Siguiente'));
      expect(filas()).toEqual(['AREA 26', 'AREA 27']);
    });

    it('el botón de guardar se habilita con nombre y departamento', async () => {
      await clic(fixture, boton(raiz(), 'Nueva área'));
      const guardar = (): HTMLButtonElement => boton(modal(), 'Guardar');
      expect(guardar().disabled).toBe(true);
      await escribir(fixture, campo(modal(), '#area-nombre'), 'redes');
      expect(guardar().disabled).toBe(true);
      await elegir(fixture, campo(modal(), '#area-departamento'), 'INFORMATICA');
      expect(guardar().disabled).toBe(false);
      await clic(fixture, boton(modal(), 'Cerrar ventana'));
      expect(raiz().querySelector('.workshop-modal')).toBeNull();
    });

    it('con el filtro puesto en un departamento, la nueva área ya va en él', async () => {
      await elegir(fixture, campo(raiz(), 'select[name="areasDepto"]'), 'RECURSOS HUMANOS');
      await clic(fixture, boton(raiz(), 'Nueva área'));
      expect(campo<HTMLSelectElement>(modal(), '#area-departamento').selectedOptions[0].textContent!.trim()).toBe('RECURSOS HUMANOS');
    });

    it('nueva área: valida nombre y departamento, y crea en mayúsculas', async () => {
      await clic(fixture, boton(raiz(), 'Nueva área'));
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Escribe el nombre del área.');

      await escribir(fixture, campo(modal(), '#area-nombre'), 'redes');
      expect(campo<HTMLInputElement>(modal(), '#area-nombre').value).toBe('REDES');
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Selecciona el departamento del área.');
      sinLlamadas(http, 'POST', '/permisos/areas');

      await elegir(fixture, campo(modal(), '#area-departamento'), 'INFORMATICA');
      await enviar(fixture, formulario());
      const crear = llamada(http, 'POST', '/permisos/areas');
      expect(crear.request.body).toEqual({ Nombre: 'REDES', Estado: null, IdDepartamento: 10 });
      errorApi(crear, 400, 'Ya existe un área con ese nombre en el departamento.');
      await actualizar(fixture);
      expect(alerta()).toBe('Ya existe un área con ese nombre en el departamento.');

      await enviar(fixture, formulario());
      llamada(http, 'POST', '/permisos/areas').flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Área creada.');
      expect(cambios).toBe(1);
    });

    it('editar conserva el estado; desactivar con personal muestra el motivo; activar', async () => {
      await clic(fixture, boton(filaDe('SOPORTE'), 'Editar'));
      expect(campo<HTMLInputElement>(modal(), '#area-nombre').value).toBe('SOPORTE');
      expect(modal().querySelector('#area-departamento')).toBeNull();
      await escribir(fixture, campo(modal(), '#area-nombre'), 'SOPORTE TECNICO');
      await enviar(fixture, formulario());
      const renombrar = llamada(http, 'PUT', '/permisos/areas/100');
      expect(renombrar.request.body).toEqual({ Nombre: 'SOPORTE TECNICO', Estado: 'ACTIVO', IdDepartamento: 10 });
      renombrar.flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Área actualizada.');

      await clic(fixture, boton(filaDe('SOPORTE'), 'Desactivar'));
      errorApi(llamada(http, 'PUT', '/permisos/areas/100'), 400, 'El área tiene 1 empleado(s) y 1 jefe(s) activo(s).');
      await actualizar(fixture);
      expect(alerta()).toContain('El área tiene 1 empleado(s)');

      await clic(fixture, boton(filaDe('ANTIGUA'), 'Activar'));
      const activar = llamada(http, 'PUT', '/permisos/areas/102');
      expect(activar.request.body).toEqual({ Nombre: 'ANTIGUA', Estado: 'ACTIVO', IdDepartamento: null });
      activar.flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Área ANTIGUA activada.');
      expect(alerta()).toBe('');
      expect(cambios).toBe(2);
    });
  });

  describe('administrador de departamento', () => {
    beforeEach(async () => iniciar(sesion('ADMIN_DEPTO')));

    it('solo sus áreas, sin columna ni filtro de departamento', async () => {
      expect(texto()).toContain('INFORMATICA');
      expect(filas()).toEqual(['SOPORTE', 'DESARROLLO', 'ANTIGUA']);
      expect(raiz().querySelector('select[name="areasDepto"]')).toBeNull();
      expect(Array.from(raiz().querySelectorAll('th')).map((th) => th.textContent!.trim())).not.toContain('Departamento');
      http.expectNone('/api/permisos/jefes');
    });

    it('nueva área va a su departamento sin elegirlo', async () => {
      await clic(fixture, boton(raiz(), 'Nueva área'));
      expect(modal().querySelector('#area-departamento')).toBeNull();
      expect(modal().textContent).toContain('INFORMATICA');
      await escribir(fixture, campo(modal(), '#area-nombre'), 'redes');
      await enviar(fixture, formulario());
      expect(llamada(http, 'POST', '/permisos/areas').request.body).toEqual({ Nombre: 'REDES', Estado: null, IdDepartamento: 10 });
    });
  });
});
