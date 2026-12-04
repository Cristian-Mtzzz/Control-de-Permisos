import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  actualizar, boton, botones, campo, clic, elegir, empleados, enviar, errorApi, escribir, jefe, jefes, llamada, opcionesDe, sesion,
  textoDe,
} from '../../../testing/ui';
import { AuthService } from '../../../core/auth/auth.service';
import { PermisoJefe } from '../../permisos/models/permisos.models';
import { PermisosUsuariosComponent } from './permisos-usuarios.component';

// Módulo de usuarios del sistema (solo el administrador general): tabla con búsqueda, filtros y
// paginación; alta, edición con cambio de nivel, restablecer contraseña y eliminar.
describe('Módulo de usuarios', () => {
  let fixture: ComponentFixture<PermisosUsuariosComponent>;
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
  const seleccionado = (id: string): string => campo<HTMLSelectElement>(modal(), id).selectedOptions[0].textContent!.trim();
  const guardar = (): HTMLButtonElement => boton(modal(), /^(Guardar cambios|Crear usuario)$/);

  // Una cuenta de empleado (nivel usuario) y una de jefe con el mismo nombre que un empleado.
  const cuentaEmpleado = jefe({
    IdUsuario: 60, Usuario: 'luis.paz', NombrePersona: 'LUIS PAZ', Nivel: 'USUARIO', IdDepartamento: 10, IdArea: null,
    NombreArea: null, IdEmpleado: 2, NombreEmpleado: 'LUIS PAZ',
  });
  const jefaAna = jefe({ IdUsuario: 61, Usuario: 'ana.jefa', NombrePersona: 'ANA LOPEZ' });
  const todos: PermisoJefe[] = [...jefes, cuentaEmpleado, jefaAna];

  async function iniciar(usuarios: PermisoJefe[] = todos): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PermisosUsuariosComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        // Sesión del administrador general admin.permisos (el usuario 50 de la lista).
        { provide: AuthService, useValue: { currentUser: signal({ UserId: 50, UserName: 'admin.permisos', FullName: 'ADMINISTRADOR', Nivel: 'ADMIN' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PermisosUsuariosComponent);
    fixture.componentRef.setInput('sesion', sesion('ADMIN'));
    fixture.componentRef.setInput('empleados', empleados);
    cambios = 0;
    fixture.componentInstance.changed.subscribe(() => cambios++);
    await actualizar(fixture);
    llamada(http, 'GET', '/permisos/jefes').flush(usuarios);
    await actualizar(fixture);
  }

  // Tras guardar: recarga los usuarios.
  async function recargaTrasGuardar(): Promise<void> {
    llamada(http, 'GET', '/permisos/jefes').flush(todos);
    await actualizar(fixture);
  }

  afterEach(() => {
    try {
      http?.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('si no se pueden cargar los usuarios lo dice', async () => {
    TestBed.configureTestingModule({
      imports: [PermisosUsuariosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { currentUser: signal(null) } }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PermisosUsuariosComponent);
    fixture.componentRef.setInput('sesion', sesion('ADMIN'));
    fixture.componentRef.setInput('empleados', empleados);
    await actualizar(fixture);
    expect(texto()).toContain('Cargando usuarios...');
    errorApi(llamada(http, 'GET', '/permisos/jefes'), 503, 'La base de datos no está disponible temporalmente.');
    await actualizar(fixture);
    expect(alerta()).toBe('La base de datos no está disponible temporalmente.');
    expect(texto()).toContain('Todavía no hay usuarios registrados.');
  });

  describe('tabla', () => {
    beforeEach(async () => iniciar());

    it('muestra cada usuario con su cuenta, nivel, alcance y acciones', async () => {
      expect(filas()).toHaveLength(7);
      expect(filaDe('JEFE SOPORTE').textContent).toContain('Local');
      expect(filaDe('JEFE DOMINIO').textContent).toContain('Dominio BA');
      expect(filaDe('ADMINISTRADOR').textContent).toContain('Todos los departamentos');
      expect(filaDe('JEFE NOMINA').textContent).toContain('NOMINA · RECURSOS HUMANOS');
      expect(filaDe('LUIS PAZ').textContent).toContain('Usuario (empleado)');
      const acciones = (fila: HTMLElement): (string | null)[] =>
        Array.from(fila.querySelectorAll('button')).map((accion) => accion.getAttribute('data-tip'));
      // Local: editar, eliminar y restablecer; dominio: sin restablecer; la propia: sin eliminar.
      expect(acciones(filaDe('JEFE SOPORTE'))).toEqual(['Editar', 'Eliminar', 'Restablecer contraseña']);
      expect(acciones(filaDe('JEFE DOMINIO'))).toEqual(['Editar', 'Eliminar']);
      expect(acciones(filaDe('ADMINISTRADOR'))).toEqual(['Editar', 'Restablecer contraseña']);
      for (const accion of Array.from(filaDe('JEFE SOPORTE').querySelectorAll('button'))) {
        expect(accion.classList).toContain('icon-button');
        expect(accion.querySelector('.sr-only')!.textContent!.trim()).toBe(accion.getAttribute('data-tip'));
      }
    });

    it('busca por nombre, usuario o alcance en cualquier orden y sin tildes', async () => {
      const busqueda = (): HTMLInputElement => campo(raiz(), 'input[name="usuariosBusqueda"]');
      await escribir(fixture, busqueda(), 'paz luis');
      expect(filas()).toEqual(['LUIS PAZ']);
      await escribir(fixture, busqueda(), 'jefe.dominio');
      expect(filas()).toEqual(['JEFE DOMINIO']);
      await escribir(fixture, busqueda(), 'nómina');
      expect(filas()).toEqual(['JEFE NOMINA']);
      await escribir(fixture, busqueda(), 'nadie así');
      expect(texto()).toContain('Ningún usuario coincide con la búsqueda.');
      await clic(fixture, boton(raiz(), 'Limpiar filtros'));
      expect(filas()).toHaveLength(7);
    });

    it('filtra por nivel, departamento y estado', async () => {
      await elegir(fixture, campo(raiz(), 'select[name="usuariosNivel"]'), 'Jefe de departamento');
      expect(filas()).toEqual(['ADMIN RRHH']);
      await elegir(fixture, campo(raiz(), 'select[name="usuariosNivel"]'), 'Todos los niveles');
      await elegir(fixture, campo(raiz(), 'select[name="usuariosDepto"]'), 'RECURSOS HUMANOS');
      expect(filas()).toEqual(['JEFE NOMINA', 'ADMIN RRHH']);
      await elegir(fixture, campo(raiz(), 'select[name="usuariosEstado"]'), 'Inactivos');
      expect(texto()).toContain('Ningún usuario coincide con la búsqueda.');
    });

  });

  describe('crear', () => {
    beforeEach(async () => iniciar());

    it('orden del formulario, filtros en cascada, validaciones y alta', async () => {
      await clic(fixture, boton(raiz(), 'Nuevo usuario'));
      expect(Array.from(modal().querySelectorAll('select[id^="jefe-"], input[id^="jefe-"]')).map((item) => item.id)).toEqual([
        'jefe-cuenta', 'jefe-dominio', 'jefe-nivel', 'jefe-departamento', 'jefe-area', 'jefe-empleado', 'jefe-usuario',
      ]);
      expect(guardar().disabled).toBe(true);
      expect(texto()).toContain('Falta el área que dirige.');
      // El dominio solo se elige en la cuenta de dominio.
      expect(campo<HTMLSelectElement>(modal(), '#jefe-dominio').disabled).toBe(true);
      await elegir(fixture, campo(modal(), '#jefe-cuenta'), 'Usuario de dominio');
      expect(campo<HTMLSelectElement>(modal(), '#jefe-dominio').disabled).toBe(false);
      await elegir(fixture, campo(modal(), '#jefe-cuenta'), 'Usuario local');
      expect(opcionesDe(campo(modal(), '#jefe-nivel')))
        .toEqual(['Usuario (empleado)', 'Jefe de área', 'Secretaría de departamento', 'Jefe de departamento', 'Administrador general']);
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Selecciona el departamento y el área del jefe.');

      // Solo los departamentos habilitados; el departamento deja solo su personal.
      expect(opcionesDe(campo(modal(), '#jefe-departamento'))).toEqual(['Selecciona el departamento', 'INFORMATICA', 'RECURSOS HUMANOS']);
      await elegir(fixture, campo(modal(), '#jefe-departamento'), 'RECURSOS HUMANOS');
      expect(opcionesDe(campo(modal(), '#jefe-empleado'))).toEqual(['Selecciona al empleado', 'MARIA RUIZ']);
      // Con un área se ven su personal y el del departamento sin área.
      await elegir(fixture, campo(modal(), '#jefe-departamento'), 'INFORMATICA');
      await elegir(fixture, campo(modal(), '#jefe-area'), 'SOPORTE');
      expect(opcionesDe(campo(modal(), '#jefe-empleado'))).toEqual(['Selecciona al empleado', 'ANA LOPEZ', 'PEDRO SIN AREA']);
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Selecciona al empleado.');

      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'ANA LOPEZ');
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Escribe el usuario.');
      // Otra área quita al empleado que ya no está en la lista.
      await elegir(fixture, campo(modal(), '#jefe-area'), 'DESARROLLO');
      expect(seleccionado('#jefe-empleado')).toBe('Selecciona al empleado');
      await elegir(fixture, campo(modal(), '#jefe-area'), 'SOPORTE');
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'ANA LOPEZ');

      await escribir(fixture, campo(modal(), '#jefe-usuario'), '  ana.lopez ');
      expect(guardar().disabled).toBe(false);
      await elegir(fixture, campo(modal(), '#jefe-cuenta'), 'Usuario de dominio');
      await elegir(fixture, campo(modal(), '#jefe-dominio'), 'HRN');
      await enviar(fixture, formulario());
      const crear = llamada(http, 'POST', '/permisos/jefes');
      expect(crear.request.body).toEqual({
        Usuario: 'ana.lopez', NombrePersona: 'ANA LOPEZ', Nivel: 'JEFE', IdDepartamento: null, IdArea: 100,
        Dominio: 1, DominioP: 'HRN', Estado: null, IdEmpleado: null,
      });
      errorApi(crear, 400, 'Ya existe un usuario con ese nombre.');
      await actualizar(fixture);
      expect(alerta()).toBe('Ya existe un usuario con ese nombre.');

      await enviar(fixture, formulario());
      llamada(http, 'POST', '/permisos/jefes').flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Usuario creado. Entra con su usuario de dominio ana.lopez y su contraseña de dominio.');
      expect(cambios).toBe(1);
      await recargaTrasGuardar();
    });

    it('un usuario en blanco no habilita el botón', async () => {
      await clic(fixture, boton(raiz(), 'Nuevo usuario'));
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'ANA LOPEZ');
      await escribir(fixture, campo(modal(), '#jefe-usuario'), ' ');
      expect(guardar().disabled).toBe(true);
      expect(texto()).toContain('Falta el usuario.');
    });

    it('jefe de departamento: el empleado completa departamento y área', async () => {
      await clic(fixture, boton(raiz(), 'Nuevo usuario'));
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'LUIS PAZ');
      expect(seleccionado('#jefe-departamento')).toBe('INFORMATICA');
      expect(seleccionado('#jefe-area')).toBe('DESARROLLO');
      await escribir(fixture, campo(modal(), '#jefe-usuario'), 'luis.paz');
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Jefe de departamento');
      expect(texto()).toContain('Ve su departamento y administra sus áreas');
      await elegir(fixture, campo(modal(), '#jefe-departamento'), 'Selecciona el departamento');
      await enviar(fixture, formulario());
      expect(alerta()).toBe('Selecciona el departamento que administra.');
      await elegir(fixture, campo(modal(), '#jefe-departamento'), 'INFORMATICA');
      await enviar(fixture, formulario());
      expect(llamada(http, 'POST', '/permisos/jefes').request.body).toMatchObject({ Nivel: 'ADMIN_DEPTO', IdDepartamento: 10, IdArea: null });
    });

    it('usuario (empleado): la cuenta queda atada al empleado elegido', async () => {
      await clic(fixture, boton(raiz(), 'Nuevo usuario'));
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Usuario (empleado)');
      expect(texto()).toContain('Empleado dueño de la cuenta');
      expect(texto()).toContain('Falta el empleado dueño de la cuenta.');
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'MARIA RUIZ');
      await escribir(fixture, campo(modal(), '#jefe-usuario'), 'maria.ruiz');
      await enviar(fixture, formulario());
      expect(llamada(http, 'POST', '/permisos/jefes').request.body)
        .toMatchObject({ Nivel: 'USUARIO', NombrePersona: 'MARIA RUIZ', IdEmpleado: 3, IdArea: null, IdDepartamento: null });
    });

    it('administrador general: sin departamento ni área', async () => {
      await clic(fixture, boton(raiz(), 'Nuevo usuario'));
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'LUIS PAZ');
      await escribir(fixture, campo(modal(), '#jefe-usuario'), 'luis.paz');
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Administrador general');
      expect(texto()).toContain('El departamento y el área solo sirven para buscar al empleado.');
      await enviar(fixture, formulario());
      expect(llamada(http, 'POST', '/permisos/jefes').request.body).toMatchObject({ Nivel: 'ADMIN', IdDepartamento: null, IdArea: null });
    });
  });

  describe('editar', () => {
    beforeEach(async () => iniciar());

    it('jefe → usuario: pide al empleado, lo toma si tiene el mismo nombre y guarda', async () => {
      await clic(fixture, boton(filaDe('ANA LOPEZ'), 'Editar'));
      expect(modal().querySelector('#jefe-empleado')).toBeNull();
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Usuario (empleado)');
      // Antes el selector de empleado no salía al editar y "Guardar cambios" quedaba bloqueado.
      expect(seleccionado('#jefe-empleado')).toBe('ANA LOPEZ');
      expect(guardar().disabled).toBe(false);
      await enviar(fixture, formulario());
      const cambio = llamada(http, 'PUT', '/permisos/jefes/61');
      expect(cambio.request.body).toMatchObject({ Nivel: 'USUARIO', IdEmpleado: 1, IdArea: null, IdDepartamento: null });
      cambio.flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Usuario actualizado.');
      await recargaTrasGuardar();
    });

    it('jefe → usuario sin empleado del mismo nombre: dice qué falta y se habilita al elegirlo', async () => {
      await clic(fixture, boton(filaDe('JEFE SOPORTE'), 'Editar'));
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Usuario (empleado)');
      expect(seleccionado('#jefe-empleado')).toBe('Selecciona al empleado');
      expect(guardar().disabled).toBe(true);
      expect(texto()).toContain('Falta el empleado dueño de la cuenta.');
      // El área del jefe sirve de filtro: su personal y el del departamento sin área.
      expect(opcionesDe(campo(modal(), '#jefe-empleado'))).toEqual(['Selecciona al empleado', 'ANA LOPEZ', 'PEDRO SIN AREA']);
      await elegir(fixture, campo(modal(), '#jefe-area'), 'Todas las áreas');
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'PEDRO SIN AREA');
      expect(guardar().disabled).toBe(false);
      // Quitar al empleado no borra el nombre de la cuenta, pero vuelve a bloquear el botón.
      await elegir(fixture, campo(modal(), '#jefe-empleado'), 'Selecciona al empleado');
      expect(guardar().disabled).toBe(true);
      expect(fixture.componentInstance.jefeForm.NombrePersona).toBe('PEDRO SIN AREA');
    });

    it('usuario → jefe: departamento y área se eligen y se guarda', async () => {
      await clic(fixture, boton(filaDe('LUIS PAZ'), 'Editar'));
      // La cuenta de empleado muestra a su empleado elegido.
      expect(seleccionado('#jefe-empleado')).toBe('LUIS PAZ');
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Jefe de área');
      expect(modal().querySelector('#jefe-empleado')).toBeNull();
      const departamento = campo<HTMLSelectElement>(modal(), '#jefe-departamento');
      const area = campo<HTMLSelectElement>(modal(), '#jefe-area');
      expect(departamento.disabled).toBe(false);
      expect(seleccionado('#jefe-departamento')).toBe('INFORMATICA');
      expect(area.disabled).toBe(false);
      expect(guardar().disabled).toBe(true);
      expect(texto()).toContain('Falta el área que dirige.');
      // Cambiar de departamento ofrece sus áreas.
      await elegir(fixture, departamento, 'RECURSOS HUMANOS');
      expect(opcionesDe(campo(modal(), '#jefe-area'))).toEqual(['Selecciona el área', 'NOMINA']);
      await elegir(fixture, campo(modal(), '#jefe-area'), 'NOMINA');
      expect(guardar().disabled).toBe(false);
      await enviar(fixture, formulario());
      expect(llamada(http, 'PUT', '/permisos/jefes/60').request.body)
        .toMatchObject({ Nivel: 'JEFE', IdArea: 200, IdDepartamento: null, IdEmpleado: null, NombrePersona: 'LUIS PAZ' });
    });

    it('jefe de departamento → jefe de área y secretaría', async () => {
      await clic(fixture, boton(filaDe('ADMIN RRHH'), 'Editar'));
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Jefe de área');
      expect(seleccionado('#jefe-departamento')).toBe('RECURSOS HUMANOS');
      await elegir(fixture, campo(modal(), '#jefe-area'), 'NOMINA');
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Secretaría de departamento');
      expect(modal().querySelector('#jefe-area')).toBeNull();
      // Ningún campo oculto deja su caja de búsqueda huérfana (se veían campos duplicados).
      const sinHuerfanas = (): void => expect(modal().querySelectorAll('.searchable-select').length)
        .toBe(modal().querySelectorAll('.searchable-select select').length);
      sinHuerfanas();
      for (const nivel of ['Jefe de área', 'Jefe de departamento', 'Administrador general', 'Secretaría de departamento']) {
        await elegir(fixture, campo(modal(), '#jefe-nivel'), nivel);
        sinHuerfanas();
        if (nivel === 'Jefe de área') expect(modal().querySelector('.searchable-select #jefe-area')).not.toBeNull();
      }
      expect(guardar().disabled).toBe(false);
      await enviar(fixture, formulario());
      expect(llamada(http, 'PUT', '/permisos/jefes/54').request.body)
        .toMatchObject({ Nivel: 'SECRETARIA', IdDepartamento: 20, IdArea: null });
    });

    it('jefe de área → jefe de departamento', async () => {
      await clic(fixture, boton(filaDe('JEFE NOMINA'), 'Editar'));
      expect(campo<HTMLInputElement>(modal(), '#jefe-usuario').value).toBe('jefe.nomina');
      await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Jefe de departamento');
      await elegir(fixture, campo(modal(), '#jefe-departamento'), 'INFORMATICA');
      await enviar(fixture, formulario());
      const cambio = llamada(http, 'PUT', '/permisos/jefes/53');
      expect(cambio.request.body).toMatchObject({ Usuario: 'jefe.nomina', Nivel: 'ADMIN_DEPTO', IdArea: null, IdDepartamento: 10 });
      cambio.flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Usuario actualizado.');
      await recargaTrasGuardar();
    });

    it('de dominio a local: estado y aviso de la contraseña 1234', async () => {
      await clic(fixture, boton(filaDe('JEFE DOMINIO'), 'Editar'));
      expect(texto()).toContain('Editar usuario');
      await elegir(fixture, campo(modal(), '#jefe-cuenta'), 'Usuario local');
      await elegir(fixture, campo(modal(), '#jefe-estado'), 'Inactivo');
      await enviar(fixture, formulario());
      const cambio = llamada(http, 'PUT', '/permisos/jefes/52');
      expect(cambio.request.body).toMatchObject({ Dominio: 0, Estado: 'INACTIVO', IdArea: 101 });
      cambio.flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('Ahora es local: entra con BA\\jefe.dominio y la contraseña 1234');
      await recargaTrasGuardar();
    });

    it('la cuenta propia no cambia su nivel ni su estado', async () => {
      await clic(fixture, boton(filaDe('ADMINISTRADOR'), 'Editar'));
      expect(campo<HTMLSelectElement>(modal(), '#jefe-nivel').disabled).toBe(true);
      expect(campo<HTMLSelectElement>(modal(), '#jefe-estado').disabled).toBe(true);
      expect(texto()).toContain('Es tu propia cuenta');
      expect(modal().querySelector('#jefe-departamento')).toBeNull();
      await enviar(fixture, formulario());
      expect(llamada(http, 'PUT', '/permisos/jefes/50').request.body).toMatchObject({ Nivel: 'ADMIN', IdArea: null, IdDepartamento: null });
    });

  });

  it('pagina de 25 en 25', async () => {
    await iniciar(Array.from({ length: 28 }, (_, i) =>
      jefe({ IdUsuario: 900 + i, Usuario: 'u' + i, NombrePersona: 'PERSONA ' + String(i + 1).padStart(2, '0') })));
    expect(filas()).toHaveLength(25);
    expect(texto()).toContain('1–25 de 28 registros');
    await clic(fixture, boton(raiz(), 'Siguiente'));
    expect(filas()).toEqual(['PERSONA 26', 'PERSONA 27', 'PERSONA 28']);
  });

  it('administrador general → jefe de área: elige departamento y área', async () => {
    await iniciar([...todos, jefe({ IdUsuario: 70, Usuario: 'otro.admin', NombrePersona: 'OTRO ADMIN', Nivel: 'ADMIN', IdDepartamento: null, IdArea: null })]);
    await clic(fixture, boton(filaDe('OTRO ADMIN'), 'Editar'));
    await elegir(fixture, campo(modal(), '#jefe-nivel'), 'Jefe de área');
    expect(campo<HTMLSelectElement>(modal(), '#jefe-area').disabled).toBe(true);
    await elegir(fixture, campo(modal(), '#jefe-departamento'), 'INFORMATICA');
    expect(campo<HTMLSelectElement>(modal(), '#jefe-area').disabled).toBe(false);
    await elegir(fixture, campo(modal(), '#jefe-area'), 'SOPORTE');
    await enviar(fixture, formulario());
    expect(llamada(http, 'PUT', '/permisos/jefes/70').request.body).toMatchObject({ Nivel: 'JEFE', IdArea: 100 });
  });

  describe('acciones de la fila', () => {
    beforeEach(async () => iniciar());

    it('restablecer contraseña: error y éxito', async () => {
      await clic(fixture, boton(filaDe('JEFE SOPORTE'), 'Restablecer contraseña'));
      errorApi(llamada(http, 'PUT', '/permisos/jefes/51/reset-password'), 404,
        'Solo se restablece la contraseña de cuentas locales propias del control de permisos que administras.');
      await actualizar(fixture);
      expect(alerta()).toContain('Solo se restablece la contraseña');

      await clic(fixture, boton(filaDe('JEFE SOPORTE'), 'Restablecer contraseña'));
      llamada(http, 'PUT', '/permisos/jefes/51/reset-password').flush(null, ok);
      await actualizar(fixture);
      expect(texto()).toContain('La contraseña de JEFE SOPORTE quedó en 1234');
      await recargaTrasGuardar();
    });

    it('eliminar pide confirmación; cancelar no llama a la API', async () => {
      await clic(fixture, boton(filaDe('JEFE SOPORTE'), 'Eliminar'));
      expect(modal().textContent).toContain('JEFE SOPORTE');
      await clic(fixture, boton(modal(), 'Cancelar'));
      expect(raiz().querySelector('.workshop-modal')).toBeNull();
      http.expectNone((request) => request.method === 'DELETE');

      await clic(fixture, boton(filaDe('JEFE NOMINA'), 'Eliminar'));
      await enviar(fixture, formulario());
      errorApi(llamada(http, 'DELETE', '/permisos/jefes/53'), 404, 'No se encontró el usuario indicado o no lo administras.');
      await actualizar(fixture);
      expect(alerta()).toContain('no lo administras');
      await clic(fixture, boton(modal(), 'Cerrar ventana'));

      await clic(fixture, boton(filaDe('JEFE SOPORTE'), 'Eliminar'));
      await enviar(fixture, formulario());
      llamada(http, 'DELETE', '/permisos/jefes/51').flush(null, ok);
      await actualizar(fixture);
      expect(raiz().querySelector('.workshop-modal')).toBeNull();
      expect(texto()).toContain('Usuario jefe.soporte eliminado.');
      expect(botones(raiz(), 'Nuevo usuario')).toHaveLength(1);
      await recargaTrasGuardar();
    });
  });
});
