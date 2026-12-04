import { ChangeDetectorRef, Component, OnInit, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/utils/api-response';
import { FiltroEstado, coincideBusqueda, normalizarBusqueda } from '../../../shared/utils/busqueda';
import { SearchableSelectDirective } from '../../../shared/directives/searchable-select.directive';
import { PagePipe, TablePageSizeComponent, TablePaginatorComponent } from '../../../shared/components/table-paginator';
import {
  PERMISO_DOMINIOS, PERMISO_NIVELES, PermisoArea, PermisoDepartamento, PermisoEmpleado, PermisoJefe, PermisoNivel,
  PermisoSesion, SavePermisoJefeRequest, nivelLabel,
} from '../../permisos/models/permisos.models';
import { PermisosService } from '../../permisos/services/permisos.service';

type UsuariosWindow = 'none' | 'usuario' | 'eliminar';
// Filtro de nivel: uno de los niveles, todos ('') o las cuentas que todavía no tienen nivel.
export type FiltroNivel = '' | PermisoNivel | 'SIN_NIVEL';

// Los usuarios nuevos son locales por defecto: entran con 1234 y se les pide cambiarla. Uno de
// dominio entra con su contraseña de Active Directory, así que debe existir allá.
const emptyJefe = (): SavePermisoJefeRequest => ({
  Usuario: '', NombrePersona: '', Nivel: 'JEFE', IdDepartamento: null, IdArea: null, Dominio: 0, DominioP: 'BA', Estado: null,
  IdEmpleado: null,
});

@Component({
  selector: 'app-permisos-usuarios',
  imports: [FormsModule, SearchableSelectDirective, PagePipe, TablePageSizeComponent, TablePaginatorComponent],
  templateUrl: './permisos-usuarios.component.html',
})
// Cuentas de acceso al Control de permisos y su nivel. Solo las maneja el administrador general:
// el panel no muestra este módulo a nadie más y la API rechaza esas llamadas igual.
export class PermisosUsuariosComponent implements OnInit {
  private readonly permisosService = inject(PermisosService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly authService = inject(AuthService);

  readonly sesion = input.required<PermisoSesion>();
  // Empleados visibles: el usuario se crea eligiendo al empleado (de ahí sale su nombre).
  readonly empleados = input.required<PermisoEmpleado[]>();
  // Avisa al panel para que recargue la sesión (los conteos de jefes por área).
  readonly changed = output<void>();

  readonly dominios = PERMISO_DOMINIOS;
  readonly niveles = PERMISO_NIVELES;
  readonly nivelLabel = nivelLabel;
  jefes: PermisoJefe[] = [];
  cargando = true;
  activeWindow: UsuariosWindow = 'none';
  isSaving = false;
  message = '';
  errorMessage = '';

  busqueda = '';
  nivelFiltro: FiltroNivel = '';
  deptoFiltro = 0;
  estadoFiltro: FiltroEstado = '';
  page = 1;
  pageSize = 25;

  editingJefeId: number | null = null;
  // La cuenta tal como estaba al abrir la edición.
  private original: PermisoJefe | null = null;
  jefeForm: SavePermisoJefeRequest = emptyJefe();
  jefeEmpleadoId = 0;
  jefeAEliminar: PermisoJefe | null = null;

  ngOnInit(): void {
    this.loadJefes();
  }

  get variosDepartamentos(): boolean { return this.sesion().Departamentos.length > 1; }

  get departamentosActivos(): PermisoDepartamento[] {
    return this.sesion().Departamentos.filter((departamento) => departamento.Estado === 'ACTIVO');
  }

  // ---- Tabla ---------------------------------------------------------------------------

  get filtrados(): PermisoJefe[] {
    return this.jefes.filter((jefe) =>
      (!this.nivelFiltro || (this.nivelFiltro === 'SIN_NIVEL' ? jefe.Nivel === '' : jefe.Nivel === this.nivelFiltro))
      && (this.deptoFiltro === 0 || jefe.IdDepartamento === this.deptoFiltro)
      && (!this.estadoFiltro || jefe.Estado === this.estadoFiltro)
      && coincideBusqueda(this.busqueda, jefe.NombrePersona, jefe.Usuario, this.alcanceJefe(jefe)));
  }

  // Cualquier cambio de búsqueda o filtro vuelve a la primera página.
  actualizarFiltro(): void {
    this.page = 1;
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.nivelFiltro = '';
    this.deptoFiltro = 0;
    this.estadoFiltro = '';
    this.actualizarFiltro();
  }

  loadJefes(): void {
    this.cargando = true;
    this.permisosService.getJefes().pipe(
      finalize(() => { this.cargando = false; this.changeDetector.markForCheck(); })
    ).subscribe({
      next: (jefes) => { this.jefes = jefes; },
      error: (error) => { this.errorMessage = apiErrorMessage(error, 'No se pudieron cargar los usuarios.'); },
    });
  }

  // Nadie se elimina ni se cambia el nivel a sí mismo (la API también lo rechaza).
  esUsuarioActual(jefe: PermisoJefe | null): boolean {
    return Boolean(jefe) && jefe!.Usuario.trim().toLowerCase() === this.authService.currentUser()?.UserName.toLowerCase();
  }

  get editandoPropio(): boolean { return this.esUsuarioActual(this.original); }

  tipoCuenta(jefe: PermisoJefe): string {
    return jefe.Dominio === 1 ? `Dominio ${jefe.DominioP}` : 'Local';
  }

  // Lo que ve cada usuario según su nivel: un área, un departamento o todo.
  alcanceJefe(jefe: PermisoJefe): string {
    if (jefe.Nivel === 'JEFE') {
      return this.variosDepartamentos ? `${jefe.NombreArea ?? '-'} · ${jefe.NombreDepartamento ?? '-'}` : jefe.NombreArea ?? '-';
    }
    if (jefe.Nivel === 'USUARIO') return jefe.NombreEmpleado ?? 'Sus propios permisos';
    if (jefe.Nivel === 'ADMIN_DEPTO' || jefe.Nivel === 'SECRETARIA') return jefe.NombreDepartamento ?? '-';
    return jefe.Nivel ? 'Todos los departamentos' : 'Sin nivel asignado';
  }

  // ---- Formulario ----------------------------------------------------------------------

  get creando(): boolean { return this.editingJefeId === null; }

  // Qué pide cada nivel. Al crear, el departamento y el área siempre se ofrecen porque además
  // sirven para encontrar al empleado.
  get pideDepartamento(): boolean { return this.creando || this.jefeForm.Nivel !== 'ADMIN'; }

  get pideArea(): boolean {
    return this.creando || this.jefeForm.Nivel === 'JEFE' || this.jefeForm.Nivel === 'USUARIO';
  }

  // La cuenta de empleado (nivel usuario) queda atada a su ficha: se elige al crear y también al
  // pasar una cuenta existente a ese nivel.
  get pideEmpleado(): boolean { return this.creando || this.jefeForm.Nivel === 'USUARIO'; }

  get areasJefe(): PermisoArea[] {
    const idDepartamento = this.jefeForm.IdDepartamento;
    return idDepartamento
      ? this.sesion().Areas.filter((area) => area.Estado === 'ACTIVO' && area.IdDepartamento === idDepartamento)
      : [];
  }

  // Empleados del departamento elegido (o de todos). Con un área, su personal y el del
  // departamento que todavía no tiene área. Al editar, el empleado de la cuenta siempre está.
  get empleadosJefe(): PermisoEmpleado[] {
    const { IdDepartamento, IdArea } = this.jefeForm;
    const lista = this.empleados().filter((empleado) =>
      (!IdDepartamento || empleado.IdDepartamento === IdDepartamento)
      && (!IdArea || empleado.IdArea === IdArea || empleado.IdArea === null));
    const propio = this.empleadoDeLaCuenta;
    return propio && !lista.some((empleado) => empleado.IdEmpleado === propio.IdEmpleado) ? [propio, ...lista] : lista;
  }

  // El empleado al que ya estaba atada la cuenta, aunque hoy no esté entre los visibles.
  private get empleadoDeLaCuenta(): PermisoEmpleado | null {
    const original = this.original;
    if (!original?.IdEmpleado) return null;
    return this.empleados().find((empleado) => empleado.IdEmpleado === original.IdEmpleado) ?? {
      IdEmpleado: original.IdEmpleado, NombreCompleto: original.NombreEmpleado ?? original.NombrePersona, NoPago: null,
      IdDepartamento: original.IdDepartamento ?? 0, IdArea: null, NombreArea: null,
    };
  }

  openJefeWindow(jefe: PermisoJefe | null = null): void {
    this.clearMessages();
    this.editingJefeId = jefe?.IdUsuario ?? null;
    this.original = jefe;
    this.jefeEmpleadoId = jefe?.IdEmpleado ?? 0;
    // El nombre no se escribe a mano: una cuenta sin nombre en la base usa su usuario para poder guardarse.
    this.jefeForm = jefe === null ? this.nuevoJefe() : {
      Usuario: jefe.Usuario,
      NombrePersona: jefe.NombrePersona || jefe.Usuario,
      Nivel: jefe.Nivel || 'JEFE',
      IdDepartamento: jefe.Nivel !== 'ADMIN' ? jefe.IdDepartamento : null,
      IdArea: jefe.Nivel === 'JEFE' ? jefe.IdArea : null,
      Dominio: jefe.Dominio,
      DominioP: jefe.DominioP || 'BA',
      Estado: jefe.Estado,
      IdEmpleado: jefe.IdEmpleado,
    };
    this.activeWindow = 'usuario';
  }

  // Al cambiar el nivel se ajusta lo que depende de él: el área deja de valer si no es del
  // departamento, y al pasar a usuario se busca al empleado de la cuenta.
  cambiarNivel(): void {
    const form = this.jefeForm;
    if (form.Nivel === 'USUARIO' && this.jefeEmpleadoId === 0) {
      const propio = this.empleadoDeLaCuenta ?? this.empleadoConElNombre(form.NombrePersona);
      if (propio) this.selectJefeEmpleado(propio.IdEmpleado);
    }
    this.cambiarDepartamentoJefe();
  }

  // Cada cambio quita lo que ya no está en su lista: el área y el empleado.
  cambiarDepartamentoJefe(): void {
    if (this.jefeForm.IdArea !== null && !this.areasJefe.some((area) => area.IdArea === this.jefeForm.IdArea)) {
      this.jefeForm.IdArea = null;
    }
    this.cambiarAreaJefe();
  }

  cambiarAreaJefe(): void {
    if (this.jefeEmpleadoId !== 0 && !this.empleadosJefe.some((empleado) => empleado.IdEmpleado === this.jefeEmpleadoId)) {
      this.selectJefeEmpleado(0);
    }
  }

  // El nombre del usuario es el del empleado elegido. Si todavía no se eligieron, se completan
  // su departamento y su área.
  selectJefeEmpleado(idEmpleado: number): void {
    this.jefeEmpleadoId = idEmpleado;
    const empleado = this.empleadosJefe.find((item) => item.IdEmpleado === idEmpleado)
      ?? this.empleados().find((item) => item.IdEmpleado === idEmpleado);
    this.jefeForm.IdEmpleado = empleado ? idEmpleado : null;
    // Al editar, quitar al empleado no borra el nombre que ya tenía la cuenta.
    if (empleado) this.jefeForm.NombrePersona = empleado.NombreCompleto;
    else if (this.creando) this.jefeForm.NombrePersona = '';
    if (!empleado) return;
    if (this.jefeForm.IdDepartamento === null
      && this.departamentosActivos.some((departamento) => departamento.IdDepartamento === empleado.IdDepartamento)) {
      this.jefeForm.IdDepartamento = empleado.IdDepartamento;
    }
    if (this.jefeForm.IdArea === null && this.areasJefe.some((area) => area.IdArea === empleado.IdArea)) {
      this.jefeForm.IdArea = empleado.IdArea;
    }
  }

  saveJefe(): void {
    this.clearMessages();
    const form = this.jefeForm;
    if (this.nivelIncompleto(form)) return;
    if (!form.NombrePersona.trim()) {
      this.errorMessage = 'Selecciona al empleado.';
      return;
    }
    if (!form.Usuario.trim()) {
      this.errorMessage = 'Escribe el usuario.';
      return;
    }
    // Pasar de dominio a local deja la contraseña en 1234 (lo hace la API): se avisa.
    const pasaALocal = !this.creando && form.Dominio === 0 && this.original?.Dominio === 1;
    const success = this.creando ? this.createdMessage(form)
      : pasaALocal ? `Usuario actualizado. Ahora es local: entra con ${form.Usuario.trim()} y la contraseña 1234; se le pedirá cambiarla.`
        : 'Usuario actualizado.';
    this.run(this.permisosService.saveJefe(this.editingJefeId, this.limpiarNivel({
      ...form, Usuario: form.Usuario.trim(), NombrePersona: form.NombrePersona.trim(),
    })), success, true);
  }

  resetPassword(jefe: PermisoJefe): void {
    this.clearMessages();
    this.run(this.permisosService.resetJefePassword(jefe.IdUsuario),
      `La contraseña de ${jefe.NombrePersona} quedó en 1234; se le pedirá cambiarla al entrar.`, false);
  }

  // Eliminar pide confirmación. La API rechaza eliminar el propio usuario.
  openEliminarJefe(jefe: PermisoJefe): void {
    this.clearMessages();
    this.jefeAEliminar = jefe;
    this.activeWindow = 'eliminar';
  }

  confirmEliminarJefe(): void {
    const jefe = this.jefeAEliminar;
    if (!jefe) return;
    this.clearMessages();
    this.run(this.permisosService.deleteJefe(jefe.IdUsuario), `Usuario ${jefe.Usuario} eliminado.`, true);
  }

  closeWindow(): void {
    this.activeWindow = 'none';
    this.editingJefeId = null;
    this.original = null;
    this.jefeAEliminar = null;
  }

  // El botón de guardar se habilita con el formulario completo.
  get jefeCompleto(): boolean {
    const form = this.jefeForm;
    return Boolean(form.Usuario.trim() && form.NombrePersona.trim())
      && (form.Nivel !== 'JEFE' || Boolean(form.IdArea))
      && ((form.Nivel !== 'ADMIN_DEPTO' && form.Nivel !== 'SECRETARIA') || Boolean(form.IdDepartamento))
      && (form.Nivel !== 'USUARIO' || Boolean(form.IdEmpleado));
  }

  // Lo que falta para guardar, dicho debajo del botón deshabilitado.
  get faltante(): string {
    const form = this.jefeForm;
    if (form.Nivel === 'JEFE' && !form.IdArea) return 'Falta el área que dirige.';
    if ((form.Nivel === 'ADMIN_DEPTO' || form.Nivel === 'SECRETARIA') && !form.IdDepartamento) return 'Falta el departamento.';
    if (form.Nivel === 'USUARIO' && !form.IdEmpleado) return 'Falta el empleado dueño de la cuenta.';
    if (!form.NombrePersona.trim()) return 'Falta el empleado.';
    if (!form.Usuario.trim()) return 'Falta el usuario.';
    return '';
  }

  // Usuario nuevo; con un solo departamento a la vista ya va en él.
  private nuevoJefe(): SavePermisoJefeRequest {
    const unico = this.departamentosActivos.length === 1 ? this.departamentosActivos[0].IdDepartamento : null;
    return { ...emptyJefe(), IdDepartamento: unico };
  }

  private empleadoConElNombre(nombre: string): PermisoEmpleado | null {
    const buscado = normalizarBusqueda(nombre);
    if (!buscado) return null;
    const iguales = this.empleadosJefe.filter((empleado) => normalizarBusqueda(empleado.NombreCompleto) === buscado);
    return iguales.length === 1 ? iguales[0] : null;
  }

  private nivelIncompleto(form: SavePermisoJefeRequest): boolean {
    if (form.Nivel === 'JEFE' && !form.IdArea) this.errorMessage = 'Selecciona el departamento y el área del jefe.';
    else if (form.Nivel === 'ADMIN_DEPTO' && !form.IdDepartamento) this.errorMessage = 'Selecciona el departamento que administra.';
    else if (form.Nivel === 'SECRETARIA' && !form.IdDepartamento) this.errorMessage = 'Selecciona el departamento de la secretaría.';
    else if (form.Nivel === 'USUARIO' && !form.IdEmpleado) this.errorMessage = 'Selecciona al empleado de la cuenta.';
    return this.errorMessage !== '';
  }

  // Solo se envía el dato que corresponde al nivel elegido.
  private limpiarNivel(form: SavePermisoJefeRequest): SavePermisoJefeRequest {
    return {
      ...form,
      IdArea: form.Nivel === 'JEFE' ? form.IdArea : null,
      IdDepartamento: form.Nivel === 'ADMIN_DEPTO' || form.Nivel === 'SECRETARIA' ? form.IdDepartamento : null,
      IdEmpleado: form.Nivel === 'USUARIO' ? form.IdEmpleado : null,
    };
  }

  private createdMessage(form: SavePermisoJefeRequest): string {
    return form.Dominio === 1
      ? `Usuario creado. Entra con su usuario de dominio ${form.Usuario.trim()} y su contraseña de dominio.`
      : `Usuario creado. Entra con el usuario ${form.Usuario.trim()} y la contraseña 1234; se le pedirá cambiarla.`;
  }

  // Tras guardar se recargan los usuarios y se avisa al panel para que actualice la sesión.
  private run(request: Observable<void>, success: string, closeOnSuccess: boolean): void {
    this.isSaving = true;
    request.pipe(
      finalize(() => { this.isSaving = false; this.changeDetector.markForCheck(); })
    ).subscribe({
      next: () => {
        if (closeOnSuccess) this.closeWindow();
        this.message = success;
        this.loadJefes();
        this.changed.emit();
      },
      error: (error) => { this.errorMessage = apiErrorMessage(error, 'No se pudieron guardar los cambios.'); },
    });
  }

  private clearMessages(): void {
    this.message = '';
    this.errorMessage = '';
  }
}
