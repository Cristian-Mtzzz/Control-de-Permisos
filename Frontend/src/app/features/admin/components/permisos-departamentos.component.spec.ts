import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  actualizar, boton, botones, campo, clic, departamentos, elegir, enviar, errorApi, escribir, llamada, opcionesDe, sesion, textoDe,
} from '../../../testing/ui';
import { PermisoDepartamento, PermisoSesion } from '../../permisos/models/permisos.models';
import { PermisosDepartamentosComponent } from './permisos-departamentos.component';

// Módulo de departamentos del administrador general: tabla con búsqueda, filtro y paginación,
// y la ventana para agregar uno.
describe('Módulo de departamentos', () => {
  let fixture: ComponentFixture<PermisosDepartamentosComponent>;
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
    const fila = Array.from(raiz().querySelectorAll('tbody tr')).find((item) => item.textContent!.includes(nombre));
    if (!fila) throw new Error(`No se ve la fila de ${nombre}.`);
    return fila as HTMLElement;
  };

  async function iniciar(datos: PermisoSesion = sesion('ADMIN')): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PermisosDepartamentosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PermisosDepartamentosComponent);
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

  it('lista los departamentos con su jornada y la acción de activar o desactivar', async () => {
    await iniciar();
    expect(filas()).toEqual(['INFORMATICA', 'RECURSOS HUMANOS']);
    expect(filaDe('RECURSOS HUMANOS').textContent).toContain('07:00 a 15:00');
    const accion = filaDe('INFORMATICA').querySelector('button')!;
    expect(accion.getAttribute('data-tip')).toBe('Desactivar');
    expect(accion.classList).toContain('icon-button');
    expect(accion.querySelector('.sr-only')!.textContent!.trim()).toBe('Desactivar');
  });

  it('busca sin importar tildes ni mayúsculas, filtra por estado y limpia los filtros', async () => {
    const inactivo: PermisoDepartamento = { ...departamentos[1], IdDepartamento: 59, Nombre: 'ESTADÍSTICAS', Estado: 'INACTIVO' };
    await iniciar({ ...sesion('ADMIN'), Departamentos: [...departamentos, inactivo] });

    await escribir(fixture, campo(raiz(), 'input[name="departamentosBusqueda"]'), 'estadisticas');
    expect(filas()).toEqual(['ESTADÍSTICAS']);
    expect(filaDe('ESTADÍSTICAS').textContent).toContain('Activar');

    await escribir(fixture, campo(raiz(), 'input[name="departamentosBusqueda"]'), 'humanos rec');
    expect(filas()).toEqual(['RECURSOS HUMANOS']);

    await escribir(fixture, campo(raiz(), 'input[name="departamentosBusqueda"]'), 'no existe');
    expect(texto()).toContain('Ningún departamento coincide con la búsqueda.');
    await clic(fixture, boton(raiz(), 'Limpiar filtros'));
    expect(filas()).toHaveLength(3);

    await elegir(fixture, campo(raiz(), 'select[name="departamentosEstado"]'), 'Inactivos');
    expect(filas()).toEqual(['ESTADÍSTICAS']);
    await elegir(fixture, campo(raiz(), 'select[name="departamentosEstado"]'), 'Activos');
    expect(filas()).toEqual(['INFORMATICA', 'RECURSOS HUMANOS']);
  });

  it('pagina de 25 en 25 y una búsqueda vuelve a la primera página', async () => {
    const muchos = Array.from({ length: 30 }, (_, i): PermisoDepartamento =>
      ({ ...departamentos[0], IdDepartamento: 100 + i, Nombre: `DEPTO ${String(i + 1).padStart(2, '0')}` }));
    await iniciar({ ...sesion('ADMIN'), Departamentos: muchos });
    expect(filas()).toHaveLength(25);
    expect(texto()).toContain('1–25 de 30 registros');

    await clic(fixture, boton(raiz(), 'Siguiente'));
    expect(filas()).toEqual(['DEPTO 26', 'DEPTO 27', 'DEPTO 28', 'DEPTO 29', 'DEPTO 30']);

    // "3" está en DEPTO 03, 13, 23 y 30.
    await escribir(fixture, campo(raiz(), 'input[name="departamentosBusqueda"]'), 'depto 3');
    expect(filas()).toEqual(['DEPTO 03', 'DEPTO 13', 'DEPTO 23', 'DEPTO 30']);
    expect(texto()).toContain('1–4 de 4 registros');
  });

  it('agregar departamento: regional, edificio y departamento en orden, error y éxito', async () => {
    await iniciar();
    await clic(fixture, boton(raiz(), 'Agregar departamento'));
    llamada(http, 'GET', '/permisos/departamentos/disponibles').flush([
      { IdDepartamento: 30, Nombre: 'CONTABILIDAD', Empleados: 5, IdEdificio: 1, NombreEdificio: 'CENTRAL', IdRegional: 1, NombreRegional: 'CENTRO' },
      { IdDepartamento: 31, Nombre: 'ALMACEN', Empleados: 3, IdEdificio: 2, NombreEdificio: 'BODEGA', IdRegional: 2, NombreRegional: 'NORTE' },
      { IdDepartamento: 32, Nombre: 'COMPRAS', Empleados: 2, IdEdificio: 3, NombreEdificio: 'ANEXO', IdRegional: 1, NombreRegional: 'CENTRO' },
      { IdDepartamento: 33, Nombre: 'SIN UBICAR', Empleados: 1, IdEdificio: null, NombreEdificio: null, IdRegional: null, NombreRegional: null },
    ]);
    await actualizar(fixture);
    const select = (id: string): HTMLSelectElement => campo<HTMLSelectElement>(modal(), id);
    // Al abrir solo se puede elegir la regional.
    expect(opcionesDe(select('#departamento-regional'))).toEqual(['Selecciona la regional', 'CENTRO', 'NORTE', 'Sin regional']);
    expect(select('#departamento-edificio').disabled).toBe(true);
    expect(select('#departamento-nuevo').disabled).toBe(true);
    expect(boton(modal(), 'Agregar').disabled).toBe(true);

    // La regional habilita solo sus edificios; el edificio, solo sus departamentos.
    await elegir(fixture, select('#departamento-regional'), 'CENTRO');
    expect(opcionesDe(select('#departamento-edificio'))).toEqual(['Selecciona el edificio', 'ANEXO', 'CENTRAL']);
    await elegir(fixture, select('#departamento-edificio'), 'CENTRAL');
    expect(opcionesDe(select('#departamento-nuevo'))).toEqual(['Selecciona el departamento', 'CONTABILIDAD']);
    expect(texto()).toContain('1 departamento(s) disponibles en este edificio.');

    // Otra regional quita el edificio y el departamento elegidos.
    await elegir(fixture, select('#departamento-nuevo'), 'CONTABILIDAD');
    await elegir(fixture, select('#departamento-regional'), 'NORTE');
    expect(select('#departamento-nuevo').disabled).toBe(true);
    expect(boton(modal(), 'Agregar').disabled).toBe(true);

    // Un departamento sin regional ni edificio también se puede agregar.
    await elegir(fixture, select('#departamento-regional'), 'Sin regional');
    await elegir(fixture, select('#departamento-edificio'), 'Sin edificio');
    expect(opcionesDe(select('#departamento-nuevo'))).toEqual(['Selecciona el departamento', 'SIN UBICAR']);

    await elegir(fixture, select('#departamento-regional'), 'CENTRO');
    await elegir(fixture, select('#departamento-edificio'), 'CENTRAL');
    await elegir(fixture, select('#departamento-nuevo'), 'CONTABILIDAD');

    await enviar(fixture, formulario());
    const agregar = llamada(http, 'POST', '/permisos/departamentos');
    expect(agregar.request.body).toEqual({ IdDepartamento: 30 });
    errorApi(agregar, 400, 'El departamento ya usa el control de permisos.');
    await actualizar(fixture);
    expect(alerta()).toBe('El departamento ya usa el control de permisos.');

    await enviar(fixture, formulario());
    llamada(http, 'POST', '/permisos/departamentos').flush(null, ok);
    await actualizar(fixture);
    expect(raiz().querySelector('.workshop-modal')).toBeNull();
    expect(texto()).toContain('CONTABILIDAD ya usa el control de permisos.');
    expect(cambios).toBe(1);
  });

  it('si no se pueden cargar los departamentos disponibles lo dice en la ventana', async () => {
    await iniciar();
    await clic(fixture, boton(raiz(), 'Agregar departamento'));
    errorApi(llamada(http, 'GET', '/permisos/departamentos/disponibles'), 0);
    await actualizar(fixture);
    expect(alerta()).toBe('No se pudieron cargar los departamentos.');
    await clic(fixture, boton(modal(), 'Cerrar ventana'));
    expect(raiz().querySelector('.workshop-modal')).toBeNull();
  });

  it('desactivar muestra el motivo de la API; activar avisa al panel', async () => {
    await iniciar({ ...sesion('ADMIN'), Departamentos: [departamentos[0], { ...departamentos[1], Estado: 'INACTIVO' }] });
    await clic(fixture, boton(filaDe('INFORMATICA'), 'Desactivar'));
    const desactivar = llamada(http, 'PUT', '/permisos/departamentos/10');
    expect(desactivar.request.body).toEqual({ Estado: 'INACTIVO' });
    errorApi(desactivar, 400, 'El departamento tiene 2 área(s) activa(s) y 0 administrador(es).');
    await actualizar(fixture);
    expect(alerta()).toContain('2 área(s) activa(s)');
    expect(cambios).toBe(0);

    await clic(fixture, boton(filaDe('RECURSOS HUMANOS'), 'Activar'));
    llamada(http, 'PUT', '/permisos/departamentos/20').flush(null, ok);
    await actualizar(fixture);
    expect(texto()).toContain('RECURSOS HUMANOS activado.');
    expect(alerta()).toBe('');
    expect(cambios).toBe(1);
    // Mientras guarda, las acciones de la tabla quedan bloqueadas (ya terminó: están libres).
    expect(botones(raiz(), /^(Desactivar|Activar)$/).every((accion) => !accion.disabled)).toBe(true);
  });
});
