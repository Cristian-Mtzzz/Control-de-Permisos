import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  actualizar, boton, botones, campo, clic, elegir, empleados, enviar, errorApi, escribir, llamada, minuto, opcionesDe, salida, salidas,
  sesion, textoDe,
} from '../../../testing/ui';
import { PermisoEmpleado, PermisoSesion } from '../../permisos/models/permisos.models';
import { Salida, SalidaAlcance } from '../models/salidas.models';
import { SalidasComponent } from './salidas.component';

// Sección Salidas: se registran, se consultan y se cierran con "Registrar regreso". El empleado
// solo ve y solicita las suyas; el jefe y los administradores además editan y anulan las de su alcance.
describe('Sección Salidas', () => {
  let fixture: ComponentFixture<SalidasComponent>;
  let http: HttpTestingController;
  const raiz = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (): string => textoDe(fixture);
  const alerta = (): string => raiz().querySelector('[role="alert"]')?.textContent?.trim() ?? '';
  const filas = (): string[] => Array.from(raiz().querySelectorAll<HTMLTableRowElement>('tbody tr'))
    .map((fila) => fila.cells[0].textContent!.trim());
  const fila = (numero: number): HTMLTableRowElement => {
    const encontrada = Array.from(raiz().querySelectorAll<HTMLTableRowElement>('tbody tr'))
      .find((item) => item.cells[0].textContent!.trim() === String(8000 + numero));
    if (!encontrada) throw new Error(`No hay una fila de la salida #${numero}: ${filas().join(' | ')}`);
    return encontrada;
  };

  // Fecha y hora de salida para el formulario: mañana a las 20:00, siempre dentro del rango que
  // admite el campo (un año a cada lado), así la prueba no caduca.
  const manana = ((): string => {
    const dia = new Date();
    dia.setDate(dia.getDate() + 1);
    const dos = (valor: number): string => String(valor).padStart(2, '0');
    return `${dia.getFullYear()}-${dos(dia.getMonth() + 1)}-${dos(dia.getDate())}T20:00`;
  })();

  const todoElAlcance: SalidaAlcance = { falta: false, idDepartamento: 0, idsArea: null, nombre: 'INFORMATICA · Todas las áreas' };

  // El formulario se abre con el botón de la sección.
  async function abrirFormulario(): Promise<void> {
    await clic(fixture, boton(raiz(), 'Registrar salida'));
  }

  async function iniciar(
    datos: PermisoSesion,
    lista: Salida[] = salidas,
    alcance: SalidaAlcance = todoElAlcance,
    personal: PermisoEmpleado[] = empleados,
  ): Promise<void> {
    TestBed.configureTestingModule({
      imports: [SalidasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SalidasComponent);
    fixture.componentRef.setInput('sesion', datos);
    fixture.componentRef.setInput('empleados', personal);
    fixture.componentRef.setInput('alcance', alcance);
    await actualizar(fixture);
    llamada(http, 'GET', '/salidas').flush(lista);
    await actualizar(fixture);
  }

  afterEach(() => {
    try {
      http?.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  describe('jefe de área', () => {
    beforeEach(async () => iniciar(sesion('JEFE')));

    it('lista las salidas con su estado y el tiempo fuera', () => {
      expect(filas()).toEqual(['8001', '8002', '8003', '8004']);
      expect(raiz().querySelector('thead th')?.textContent?.trim()).toBe('No. de pago');
      // La de hace una hora sigue abierta; la de mañana no empieza; la cerrada trae sus 2 h 30 min.
      expect(fila(1).textContent).toContain('EN CURSO');
      expect(fila(1).textContent).toContain('Sin registrar');
      expect(fila(2).textContent).toContain('PROGRAMADA');
      expect(fila(3).textContent).toContain('FINALIZADA');
      expect(fila(3).textContent).toContain('2 h 30 min');
      expect(fila(4).textContent).toContain('ANULADA');
      expect(texto()).toContain('1 empleado fuera de su puesto');
    });

    // Solo la que está en curso se puede cerrar; la programada todavía no.
    it('cierra la visita con Registrar regreso', async () => {
      expect(botones(fila(2), 'Registrar regreso').length).toBe(0);
      await clic(fixture, boton(fila(1), 'Registrar regreso'));
      expect(texto()).toContain('Registrar regreso de la salida #1');

      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));
      llamada(http, 'PUT', '/salidas/1/regreso').flush(null);
      llamada(http, 'GET', '/salidas').flush([salida({ IdSalida: 1, FechaRegreso: minuto(0), MinutosFuera: 60 })]);
      await actualizar(fixture);
      expect(texto()).toContain('Regreso de ANA LOPEZ registrado.');
      expect(fila(1).textContent).toContain('FINALIZADA');
    });

    it('solo ofrece a los empleados de su área (ni otras áreas ni los que no tienen)', async () => {
      await abrirFormulario();
      expect(opcionesDe(campo<HTMLSelectElement>(raiz(), '#salida-empleado'))).toEqual(['Selecciona el empleado', 'ANA LOPEZ']);
    });

    it('registra una salida con sus datos y la fecha y hora en que deja el puesto', async () => {
      await abrirFormulario();
      // La fecha y hora de solicitud no se escriben: las toma del sistema.
      expect(campo<HTMLInputElement>(raiz(), '#salida-solicitud').disabled).toBe(true);
      expect(campo<HTMLInputElement>(raiz(), '#salida-regreso').value).toContain('Registrar regreso');

      await elegir(fixture, campo<HTMLSelectElement>(raiz(), '#salida-empleado'), 'ANA LOPEZ');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-cargo'), 'asistente');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-lugar'), 'edificio central');
      await escribir(fixture, campo<HTMLTextAreaElement>(raiz(), '#salida-asunto'), 'reunion de seguimiento');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-fecha'), manana);
      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));

      const peticion = llamada(http, 'POST', '/salidas');
      expect(peticion.request.body).toEqual({
        IdEmpleado: 1, Cargo: 'ASISTENTE', Lugar: 'EDIFICIO CENTRAL', Asunto: 'REUNION DE SEGUIMIENTO',
        FechaSalida: manana,
      });
      peticion.flush(null);
      llamada(http, 'GET', '/salidas').flush(salidas);
      await actualizar(fixture);
      expect(texto()).toContain('Salida registrada.');
    });

    it('muestra el mensaje de la API cuando la salida se cruza con otra', async () => {
      await abrirFormulario();
      await elegir(fixture, campo<HTMLSelectElement>(raiz(), '#salida-empleado'), 'ANA LOPEZ');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-cargo'), 'ASISTENTE');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-lugar'), 'SALA 2');
      await escribir(fixture, campo<HTMLTextAreaElement>(raiz(), '#salida-asunto'), 'REUNION');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-fecha'), manana);
      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));
      errorApi(llamada(http, 'POST', '/salidas'), 400, 'El empleado tiene la salida #1 sin regreso registrado.');
      await actualizar(fixture);
      expect(alerta()).toContain('sin regreso registrado');
    });

    // El campo tiene tope arriba y abajo, y si el año se escribe a mano el aviso sale sin llamar
    // a la API (que revisa lo mismo).
    it('avisa cuando la fecha de salida está fuera del año anterior o el siguiente', async () => {
      await abrirFormulario();
      const fecha = campo<HTMLInputElement>(raiz(), '#salida-fecha');
      const anio = new Date().getFullYear();
      expect(fecha.min.startsWith(String(anio - 1))).toBe(true);
      expect(fecha.max.startsWith(String(anio + 1))).toBe(true);

      await elegir(fixture, campo<HTMLSelectElement>(raiz(), '#salida-empleado'), 'ANA LOPEZ');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-cargo'), 'ASISTENTE');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-lugar'), 'SALA 2');
      await escribir(fixture, campo<HTMLTextAreaElement>(raiz(), '#salida-asunto'), 'REUNION');
      await escribir(fixture, fecha, '2206-11-21T20:00');
      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));

      expect(alerta()).toContain('más de un año adelante');
      http.expectNone((peticion) => peticion.method === 'POST');
    });

    it('anula una salida sin borrarla', async () => {
      await clic(fixture, boton(fila(1), 'Anular'));
      expect(texto()).toContain('Anular la salida #1');
      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));
      llamada(http, 'PUT', '/salidas/1/anular').flush(null);
      llamada(http, 'GET', '/salidas').flush([salida({ IdSalida: 1, Estado: 'ANULADO' })]);
      await actualizar(fixture);
      expect(texto()).toContain('Salida anulada.');
    });

    // La finalizada y la anulada ya no se tocan.
    it('no edita ni anula lo que ya se cerró', () => {
      expect(botones(fila(3), /Editar|Anular|Registrar regreso/).length).toBe(0);
      expect(botones(fila(4), /Editar|Anular|Registrar regreso/).length).toBe(0);
      expect(fila(3).textContent).toContain('Finalizada');
      expect(fila(4).textContent).toContain('Anulada');
    });
  });

  describe('reporte', () => {
    beforeEach(async () => iniciar(sesion('JEFE')));

    // El reporte pide a la API el rango completo, no solo lo cargado en pantalla.
    it('pide el rango antes de exportar y avisa si falta', async () => {
      await clic(fixture, boton(raiz(), 'Exportar reporte'));
      expect(texto()).toContain('Exportar reporte de salidas');
      expect(boton(raiz(), 'Exportar a Excel').disabled).toBe(true);
      expect(texto()).toContain('Elige la fecha "desde" y la fecha "hasta"');

      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-report-desde'), '2026-11-01');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-report-hasta'), '2026-11-30');
      expect(boton(raiz(), 'Exportar a Excel').disabled).toBe(false);
    });
  });

  describe('empleado', () => {
    // La cuenta de empleado: la API solo le manda las suyas.
    const empleado = (): PermisoSesion => ({ ...sesion('USUARIO'), IdEmpleado: 1 });

    beforeEach(async () => iniciar(empleado(), [salidas[0], salidas[2]], todoElAlcance, [empleados[0]]));

    it('ve las suyas, puede registrar su regreso y no edita ni anula', () => {
      expect(filas()).toEqual(['8001', '8003']);
      expect(botones(fila(1), 'Registrar regreso').length).toBe(1);
      expect(botones(fila(1), /Editar|Anular/).length).toBe(0);
      // Sin columna de área: solo ve lo suyo.
      expect(texto()).not.toContain('SOPORTE');
    });

    it('no exporta el reporte: solo ve lo suyo', () => {
      expect(botones(raiz(), 'Exportar reporte').length).toBe(0);
    });

    it('solicita una salida solo para su propia ficha', async () => {
      await abrirFormulario();
      const selector = campo<HTMLSelectElement>(raiz(), '#salida-empleado');
      expect(Array.from(selector.options).map((opcion) => opcion.textContent!.trim()))
        .toEqual(['Selecciona el empleado', 'ANA LOPEZ']);
      expect(fixture.componentInstance.salidaForm.IdEmpleado).toBe(1);
    });
  });

  describe('empleado sin área', () => {
    it('el administrador lo elige, escoge el área y se le asigna antes de registrar la salida', async () => {
      await iniciar(sesion('ADMIN'));
      const avisos: number[] = [];
      fixture.componentInstance.personalChanged.subscribe(() => avisos.push(1));
      await abrirFormulario();
      await elegir(fixture, campo<HTMLSelectElement>(raiz(), '#salida-empleado'), 'PEDRO SIN AREA · sin área');
      const area = campo<HTMLSelectElement>(raiz(), '#salida-area-asignar');
      expect(opcionesDe(area)).toEqual(['Selecciona el área', 'SOPORTE', 'DESARROLLO']);
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-cargo'), 'asistente');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-lugar'), 'edificio central');
      await escribir(fixture, campo<HTMLTextAreaElement>(raiz(), '#salida-asunto'), 'reunion');
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '#salida-fecha'), manana);
      expect(campo<HTMLButtonElement>(raiz(), '.workshop-modal button[type="submit"]').disabled).toBe(true);
      await elegir(fixture, area, 'DESARROLLO');
      await enviar(fixture, campo<HTMLFormElement>(raiz(), '.workshop-modal form'));

      const asignar = llamada(http, 'PUT', '/permisos/personal/4');
      expect(asignar.request.body).toEqual({ IdArea: 101 });
      asignar.flush(null, { status: 204, statusText: 'No Content' });
      expect(llamada(http, 'POST', '/salidas').request.body.IdEmpleado).toBe(4);
    });
  });

  describe('área elegida arriba', () => {
    it('con un área elegida solo ofrece a los de esa área, sin los que no tienen área', async () => {
      await iniciar(sesion('ADMIN_DEPTO'), salidas, { falta: false, idDepartamento: 10, idsArea: [101], nombre: 'INFORMATICA · Área: DESARROLLO' });
      await abrirFormulario();
      expect(opcionesDe(campo<HTMLSelectElement>(raiz(), '#salida-empleado'))).toEqual(['Selecciona el empleado', 'LUIS PAZ']);
    });

    it('con "Todas las áreas" también ofrece a los que no tienen área', async () => {
      await iniciar(sesion('ADMIN_DEPTO'), salidas, { falta: false, idDepartamento: 10, idsArea: [100, 101], todasLasAreas: true, nombre: 'INFORMATICA · Todas las áreas' });
      await abrirFormulario();
      expect(opcionesDe(campo<HTMLSelectElement>(raiz(), '#salida-empleado'))).toEqual(['Selecciona el empleado', 'ANA LOPEZ', 'LUIS PAZ', 'PEDRO SIN AREA · sin área']);
    });
  });

  describe('secretaría', () => {
    beforeEach(async () => iniciar(sesion('SECRETARIA')));

    it('no ve a los empleados sin área: no asigna áreas', async () => {
      await abrirFormulario();
      expect(opcionesDe(campo<HTMLSelectElement>(raiz(), '#salida-empleado')).join()).not.toContain('PEDRO');
    });

    it('registra las salidas del departamento, pero no las edita ni las anula', async () => {
      expect(filas().length).toBe(4);
      expect(botones(raiz(), 'Registrar salida').length).toBe(1);
      expect(botones(raiz(), /^(Editar|Anular)$/).length).toBe(0);
      // Cierra la visita de las que registra: el regreso es parte de la salida, no una edición.
      expect(botones(fila(1), 'Registrar regreso').length).toBe(1);

      await abrirFormulario();
      expect(texto()).toContain('Registrar salida');
    });
  });

  describe('administrador general', () => {
    it('sin departamento ni área elegidos no muestra nada', async () => {
      await iniciar(sesion('ADMIN'), salidas, { falta: true, idDepartamento: 0, idsArea: [], nombre: '' });
      expect(filas().length).toBe(1);
      expect(texto()).toContain('Elige el departamento y el área');
    });

    // Con un área elegida solo quedan las salidas registradas en ella.
    it('filtra por el área elegida arriba', async () => {
      await iniciar(sesion('ADMIN'), salidas, { falta: false, idDepartamento: 10, idsArea: [101], nombre: 'INFORMATICA · Área: DESARROLLO' });
      expect(filas()).toEqual(['8002']);
      expect(fila(2).textContent).toContain('DESARROLLO');
    });
  });

  describe('filtros', () => {
    beforeEach(async () => iniciar(sesion('JEFE')));

    it('busca por empleado, cargo, lugar o asunto', async () => {
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '.permisos-search'), 'ANALISTA');
      expect(filas()).toEqual(['8002']);
      // Palabras en cualquier orden.
      await escribir(fixture, campo<HTMLInputElement>(raiz(), '.permisos-search'), 'lopez ana');
      expect(filas().length).toBeGreaterThan(0);
    });

    it('filtra por estado', async () => {
      await elegir(fixture, campo<HTMLSelectElement>(raiz(), 'select[name="salidaEstadoFilter"]'), 'En curso');
      expect(filas()).toEqual(['8001']);
    });

    // Un "desde" anterior a lo cargado pide a la API las salidas que faltan.
    it('pide a la API las salidas anteriores a lo cargado', async () => {
      await escribir(fixture, campo<HTMLInputElement>(raiz(), 'input[name="salidaDesde"]'), '2015-01-01');
      llamada(http, 'GET', '/salidas').flush(salidas);
      await actualizar(fixture);
      expect(fixture.componentInstance.cargadoDesde).toBe('2015-01-01');
    });
  });
});
