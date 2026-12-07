import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject, input, output } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, switchMap } from 'rxjs';
import { coincideBusqueda } from '../../../shared/utils/busqueda';
import { PermisosService } from '../../permisos/services/permisos.service';
import { apiErrorMessage } from '../../../shared/utils/api-response';
import { SearchableSelectDirective } from '../../../shared/directives/searchable-select.directive';
import { MayusculasDirective } from '../../../shared/directives/mayusculas.directive';
import { PagePipe, TablePageSizeComponent, TablePaginatorComponent } from '../../../shared/components/table-paginator';
import { PermisoArea, PermisoEmpleado, PermisoSesion } from '../../permisos/models/permisos.models';
import { apiDay, dayKey, formatDay } from '../../permisos/utils/permisos-resumen';
import { SALIDA_ESTADOS, Salida, SalidaAlcance, SalidaEstadoVista, SaveSalidaRequest } from '../models/salidas.models';
import {
  apiMinuto, estadoSalida, formatDuracion, formatHora, formatMinuto, minutoLocal, minutosFuera, minutosParaSalir,
} from '../utils/salidas-tiempo';
import {
  SalidaReportFilters, emptySalidaReportFilters, exportSalidasReport, filterSalidasForReport,
} from '../utils/salidas-report';
import { SalidasService } from '../services/salidas.service';

type SalidaWindow = 'none' | 'salida' | 'regreso' | 'anular' | 'report';

// La pantalla carga las salidas desde el 1 de enero del año anterior, como los permisos; las más
// viejas se piden al filtrar por fecha.
const inicioCarga = (): string => `${new Date().getFullYear() - 1}-01-01`;

const emptySalida = (): SaveSalidaRequest => ({ IdEmpleado: 0, Cargo: '', Lugar: '', Asunto: '', FechaSalida: '' });

@Component({
  selector: 'app-salidas',
  imports: [
    FormsModule, SearchableSelectDirective, MayusculasDirective, PagePipe, TablePageSizeComponent, TablePaginatorComponent,
  ],
  templateUrl: './salidas.component.html',
})
// Salidas del puesto de trabajo para reuniones o diligencias. Sigue el mismo flujo de los permisos
// y las vacaciones: el jefe ve y registra las de su área, el administrador de departamento las de
// su departamento (igual que su secretaría, que registra pero no modifica), el general todas, la
// consulta solo las ve, y el empleado solo
// solicita y consulta las suyas. Lo propio de esta sección es el tiempo fuera: la salida se
// registra con la fecha y hora en que el empleado dejará su puesto (puede ser mañana), el tiempo
// empieza a correr al llegar esa hora y se cierra con "Registrar regreso", que guarda en la base
// la hora en que volvió.
export class SalidasComponent implements OnInit {
  private readonly salidasService = inject(SalidasService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly permisosService = inject(PermisosService);

  readonly sesion = input.required<PermisoSesion>();
  readonly empleados = input.required<PermisoEmpleado[]>();
  // Departamento y área elegidos arriba, como en permisos y vacaciones.
  readonly alcance = input.required<SalidaAlcance>();
  // Avisa que a un empleado se le asignó área al registrar su salida, para recargar el personal.
  readonly personalChanged = output<void>();
  areaAsignar = 0;

  salidas: Salida[] = [];
  cargadoDesde = inicioCarga();
  private salidasRequest = 0;

  isLoading = false;
  isSaving = false;
  isExporting = false;
  message = '';
  errorMessage = '';

  // Filtros de la tabla.
  searchTerm = '';
  estadoFilter: SalidaEstadoVista | '' = '';
  desde = '';
  hasta = '';
  page = 1;
  pageSize = 10;
  readonly estados = SALIDA_ESTADOS;

  // Hora actual: con ella corre el tiempo fuera de las salidas en curso, así que se actualiza
  // cada segundo (la tabla muestra una página de diez filas).
  now = new Date();

  reportFilters: SalidaReportFilters = emptySalidaReportFilters();

  activeWindow: SalidaWindow = 'none';
  editingId: number | null = null;
  selectedSalida: Salida | null = null;
  salidaForm: SaveSalidaRequest = emptySalida();

  readonly formatDay = formatDay;
  readonly formatMinuto = formatMinuto;
  readonly formatHora = formatHora;
  readonly formatDuracion = formatDuracion;

  constructor() {
    const timer = setInterval(() => {
      this.now = new Date();
      this.changeDetector.markForCheck();
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  ngOnInit(): void {
    this.loadSalidas();
  }

  // ---- Nivel y alcance -----------------------------------------------------------------

  get nivel(): string { return this.sesion().Nivel; }
  get veTodo(): boolean { return this.nivel === 'ADMIN' || this.nivel === 'CONSULTA'; }
  get esEmpleado(): boolean { return this.nivel === 'USUARIO'; }
  // Ve y exporta, pero no registra nada: solo la consulta. La secretaría registra las salidas de
  // su departamento, pero no las edita ni las anula.
  get soloLectura(): boolean { return this.nivel === 'CONSULTA'; }
  get esSecretaria(): boolean { return this.nivel === 'SECRETARIA'; }
  // Edita y anula lo ya registrado: los que registran menos la secretaría y el empleado.
  get modificaRegistros(): boolean { return !this.soloLectura && !this.esSecretaria && !this.esEmpleado; }
  // Ve más de un área: necesita la columna de área.
  get veVarias(): boolean { return this.nivel !== 'JEFE' && !this.esEmpleado; }
  get variosDepartamentos(): boolean { return this.sesion().Departamentos.length > 1; }
  get muestraDepartamento(): boolean { return this.veTodo && this.variosDepartamentos && this.alcance().idDepartamento === 0; }
  get faltaFiltro(): boolean { return this.alcance().falta; }
  // Exporta el reporte: todos menos el empleado (solo ve lo suyo).
  get exportaReporte(): boolean { return !this.esEmpleado; }

  // Columnas de la tabla, para el mensaje de tabla vacía.
  get columnas(): number { return 11 + (this.veVarias ? 1 : 0) + (this.muestraDepartamento ? 1 : 0); }

  // Editar y anular, como lo valida la API: solo las salidas registradas en el alcance del
  // usuario, y mientras el regreso no esté registrado.
  puedeModificar(salida: Salida): boolean {
    const estado = this.estado(salida);
    if (!this.modificaRegistros || (estado !== 'PROGRAMADA' && estado !== 'EN CURSO')) return false;
    return this.enAlcance(salida);
  }

  // El regreso lo registra quien registra salidas, incluido el empleado dueño: es quien vuelve.
  puedeRegistrarRegreso(salida: Salida): boolean {
    if (this.soloLectura || this.estado(salida) !== 'EN CURSO') return false;
    return this.esEmpleado ? salida.IdEmpleado === this.sesion().IdEmpleado : this.enAlcance(salida);
  }

  private enAlcance(salida: Salida): boolean {
    if (this.veTodo) return true;
    if (this.nivel === 'JEFE') return salida.IdArea !== null && salida.IdArea === this.sesion().IdArea;
    if (this.esEmpleado) return salida.IdEmpleado === this.sesion().IdEmpleado;
    return salida.IdDepartamento !== null && salida.IdDepartamento === this.sesion().IdDepartamento;
  }

  // ---- Estado y tiempo -----------------------------------------------------------------

  estado(salida: Salida): SalidaEstadoVista { return estadoSalida(salida, this.now); }

  // Tiempo fuera: el que corre en la salida en curso y el guardado en la finalizada.
  tiempoFuera(salida: Salida): string {
    const estado = this.estado(salida);
    if (estado === 'PROGRAMADA') return '-';
    if (estado === 'ANULADA' && !salida.FechaRegreso) return '-';
    return formatDuracion(minutosFuera(salida, this.now));
  }

  // Detalle bajo el estado: lo que falta para salir o lo que lleva fuera.
  detalleEstado(salida: Salida): string {
    const estado = this.estado(salida);
    if (estado === 'PROGRAMADA') {
      const faltan = minutosParaSalir(salida, this.now);
      return faltan > 0 ? `sale en ${formatDuracion(faltan)}` : 'sale ya';
    }
    if (estado === 'EN CURSO') return `fuera ${formatDuracion(minutosFuera(salida, this.now))}`;
    return '';
  }

  // ---- Tabla ---------------------------------------------------------------------------

  // Salidas del departamento y el área elegidos arriba; sin elegirlos, ninguna.
  private get salidasAlcance(): Salida[] { return this.filtrarAlcance(this.salidas); }

  private filtrarAlcance(lista: readonly Salida[]): Salida[] {
    const { falta, idDepartamento, idsArea } = this.alcance();
    if (falta) return [];
    if (idsArea === null) return [...lista];
    const areas = new Set(idsArea);
    return lista.filter((salida) =>
      (idDepartamento === 0 || salida.IdDepartamento === idDepartamento)
      && salida.IdArea !== null && areas.has(salida.IdArea));
  }

  get filtradas(): Salida[] {
    return this.salidasAlcance.filter((salida) =>
      (!this.estadoFilter || this.estado(salida) === this.estadoFilter)
      && (!this.desde || apiDay(salida.FechaSalida) >= this.desde)
      && (!this.hasta || apiDay(salida.FechaSalida) <= this.hasta)
      && coincideBusqueda(this.searchTerm, salida.Empleado, salida.Cargo, salida.Lugar, salida.Asunto, String(salida.IdSalida)));
  }

  // Cuántas siguen fuera del puesto ahora mismo: es el dato que se vigila en esta sección.
  get enCurso(): number {
    return this.salidasAlcance.filter((salida) => this.estado(salida) === 'EN CURSO').length;
  }

  updateSearch(term: string): void {
    this.searchTerm = term;
    this.page = 1;
  }

  // Un "desde" anterior a lo cargado pide a la API las salidas que faltan.
  updateFilter(): void {
    this.page = 1;
    if (this.desde && this.desde < this.cargadoDesde) this.loadSalidas(this.desde);
  }

  get hayFiltroFechas(): boolean { return Boolean(this.desde || this.hasta); }

  clearFechas(): void {
    this.desde = '';
    this.hasta = '';
    this.page = 1;
  }

  // ---- Carga ---------------------------------------------------------------------------

  loadSalidas(desde = this.cargadoDesde): void {
    const request = ++this.salidasRequest;
    this.isLoading = true;
    this.salidasService.getSalidas({ desde }).pipe(
      finalize(() => {
        if (request === this.salidasRequest) this.isLoading = false;
        this.changeDetector.markForCheck();
      })
    ).subscribe({
      next: (salidas) => {
        if (request !== this.salidasRequest) return;
        this.salidas = salidas;
        this.cargadoDesde = desde;
      },
      error: (error) => { this.errorMessage = apiErrorMessage(error, 'No se pudieron cargar las salidas.'); },
    });
  }

  // ---- Formulario ----------------------------------------------------------------------

  // Empleados a los que se les puede registrar una salida: los que tienen área dentro del
  // alcance de los filtros (la cuenta de empleado solo recibe su propia ficha de la API).
  get empleadosForm(): PermisoEmpleado[] {
    if (this.esEmpleado) return this.empleados();
    const { idDepartamento, idsArea } = this.alcance();
    const areas = idsArea === null ? null : new Set(idsArea);
    const disponibles = this.empleados().filter((empleado) =>
      // El jefe solo a los de su área; los demás, los del área elegida arriba y, con "Todas las
      // áreas" y si manejan personal (no la secretaría), también a los que aún no tienen área.
      (this.nivel === 'JEFE'
        ? empleado.IdArea !== null && empleado.IdArea === this.sesion().IdArea
        : empleado.IdArea === null
          ? this.modificaRegistros && (idsArea === null || this.alcance().todasLasAreas === true)
          : areas === null || areas.has(empleado.IdArea))
      && (idDepartamento === 0 || empleado.IdDepartamento === idDepartamento));
    const salida = this.salidas.find((item) => item.IdSalida === this.editingId);
    if (!salida || disponibles.some((empleado) => empleado.IdEmpleado === salida.IdEmpleado)) return disponibles;
    // Al editar se agrega el empleado de la salida aunque ya no esté en el área, para que el
    // selector lo muestre.
    return [{
      IdEmpleado: salida.IdEmpleado, NombreCompleto: salida.Empleado, NoPago: null,
      IdDepartamento: salida.IdDepartamento ?? 0, IdArea: salida.IdArea, NombreArea: salida.NombreArea,
    }, ...disponibles];
  }

  // Todo registro necesita el área del empleado: si el elegido no tiene, se elige aquí y se le
  // asigna al guardar, como en permisos (la secretaría no asigna áreas, así que no los ve).
  necesitaArea(idEmpleado: number): boolean {
    const empleado = this.empleados().find((item) => item.IdEmpleado === idEmpleado);
    if (!empleado || empleado.IdArea !== null || !this.modificaRegistros) return false;
    const editada = this.salidas.find((salida) => salida.IdSalida === this.editingId);
    return editada?.IdEmpleado !== idEmpleado;
  }

  // Áreas activas del departamento del empleado dentro del alcance elegido arriba.
  areasAsignables(idEmpleado: number): PermisoArea[] {
    const empleado = this.empleados().find((item) => item.IdEmpleado === idEmpleado);
    if (!empleado) return [];
    const { idsArea } = this.alcance();
    return (this.sesion().Areas ?? []).filter((area) => area.Estado === 'ACTIVO'
      && area.IdDepartamento === empleado.IdDepartamento
      && (this.nivel !== 'JEFE' || area.IdArea === this.sesion().IdArea)
      && (idsArea === null || idsArea.includes(area.IdArea)));
  }

  areaAsignarDe(idEmpleado: number): number {
    const areas = this.areasAsignables(idEmpleado);
    if (areas.some((area) => area.IdArea === this.areaAsignar)) return this.areaAsignar;
    return areas.length === 1 ? areas[0].IdArea : 0;
  }

  // La cuenta de empleado solo registra salidas para su propia ficha.
  get empleadoPropio(): number { return this.esEmpleado ? this.sesion().IdEmpleado ?? 0 : 0; }

  openNew(): void {
    if (this.soloLectura || this.faltaFiltro) return;
    this.clearMessages();
    this.editingId = null;
    // La salida empieza propuesta para ahora; se cambia a cualquier día y hora (también mañana).
    this.salidaForm = { ...emptySalida(), IdEmpleado: this.empleadoPropio, FechaSalida: minutoLocal(new Date()) };
    this.activeWindow = 'salida';
  }

  openEdit(salida: Salida): void {
    if (!this.puedeModificar(salida)) return;
    this.clearMessages();
    this.editingId = salida.IdSalida;
    this.salidaForm = {
      IdEmpleado: salida.IdEmpleado,
      Cargo: salida.Cargo,
      Lugar: salida.Lugar,
      Asunto: salida.Asunto,
      FechaSalida: apiMinuto(salida.FechaSalida),
    };
    this.activeWindow = 'salida';
  }

  // Fecha y hora de este momento, como las muestra la pantalla ("21/11/2026 20:00").
  get ahoraTexto(): string { return formatMinuto(minutoLocal(this.now)); }

  // La fecha y hora de solicitud no se escriben: las toma del sistema la API al registrar, y al
  // editar se muestra la que ya quedó guardada.
  get fechaSolicitudForm(): string {
    if (this.editingId === null) return this.ahoraTexto;
    const salida = this.salidas.find((item) => item.IdSalida === this.editingId);
    return formatMinuto(salida?.FechaSolicitud ?? null);
  }

  get formularioCompleto(): boolean {
    const { IdEmpleado, Cargo, Lugar, Asunto, FechaSalida } = this.salidaForm;
    return IdEmpleado > 0 && !(this.necesitaArea(IdEmpleado) && !this.areaAsignarDe(IdEmpleado))
      && Boolean(Cargo.trim() && Lugar.trim() && Asunto.trim() && FechaSalida);
  }

  save(): void {
    this.clearMessages();
    const form = this.salidaForm;
    if (form.IdEmpleado <= 0) {
      this.errorMessage = 'Selecciona el empleado.';
      return;
    }
    const idArea = this.necesitaArea(form.IdEmpleado) ? this.areaAsignarDe(form.IdEmpleado) : 0;
    if (this.necesitaArea(form.IdEmpleado) && !idArea) {
      this.errorMessage = 'Elige el área a la que se agrega el empleado.';
      return;
    }
    if (!form.Cargo.trim()) {
      this.errorMessage = 'Escribe el cargo del empleado.';
      return;
    }
    if (!form.Lugar.trim()) {
      this.errorMessage = 'Escribe el lugar donde se desarrollará la reunión.';
      return;
    }
    if (!form.Asunto.trim()) {
      this.errorMessage = 'Escribe la descripción o el asunto a tratar.';
      return;
    }
    if (!form.FechaSalida) {
      this.errorMessage = 'Indica la fecha y la hora de salida del puesto de trabajo.';
      return;
    }
    if (form.FechaSalida > this.maxFechaSalida) {
      this.errorMessage = 'La fecha de salida no puede ser de más de un año adelante: revisa el año que escribiste.';
      return;
    }
    if (form.FechaSalida < this.minFechaSalida) {
      this.errorMessage = 'La fecha de salida no puede ser de más de un año atrás: revisa el año que escribiste.';
      return;
    }
    const editing = this.editingId !== null;
    let request = this.salidasService.saveSalida(this.editingId, {
        IdEmpleado: form.IdEmpleado,
        Cargo: form.Cargo.trim().toLocaleUpperCase('es'),
        Lugar: form.Lugar.trim().toLocaleUpperCase('es'),
        Asunto: form.Asunto.trim().toLocaleUpperCase('es'),
        FechaSalida: form.FechaSalida,
      });
    const registro = request;
    if (idArea) request = this.permisosService.asignarArea(form.IdEmpleado, idArea).pipe(switchMap(() => registro));
    this.run(request, editing ? 'Salida actualizada.' : 'Salida registrada.', 'No se pudo guardar la salida.',
      () => { if (idArea) this.personalChanged.emit(); });
  }

  // ---- Regreso y anulación -------------------------------------------------------------

  openRegreso(salida: Salida): void {
    if (!this.puedeRegistrarRegreso(salida)) return;
    this.clearMessages();
    this.selectedSalida = salida;
    this.activeWindow = 'regreso';
  }

  confirmRegreso(): void {
    const salida = this.selectedSalida;
    if (!salida) return;
    this.run(
      this.salidasService.registrarRegreso(salida.IdSalida),
      `Regreso de ${salida.Empleado} registrado.`,
      'No se pudo registrar el regreso.');
  }

  openAnular(salida: Salida): void {
    if (!this.puedeModificar(salida)) return;
    this.clearMessages();
    this.selectedSalida = salida;
    this.activeWindow = 'anular';
  }

  confirmAnular(): void {
    const salida = this.selectedSalida;
    if (!salida) return;
    this.run(this.salidasService.anularSalida(salida.IdSalida), 'Salida anulada.', 'No se pudo anular la salida.');
  }

  // ---- Reporte -------------------------------------------------------------------------

  openReport(): void {
    if (!this.exportaReporte || this.faltaFiltro) return;
    this.clearMessages();
    this.reportFilters = emptySalidaReportFilters();
    this.activeWindow = 'report';
  }

  // El reporte pide el rango completo; mientras haya aviso, el botón queda deshabilitado.
  get reportRangoAviso(): string {
    const { desde, hasta } = this.reportFilters;
    if (!desde || !hasta) return 'Elige la fecha "desde" y la fecha "hasta" para exportar el reporte.';
    return desde > hasta ? 'La fecha "desde" no puede ser posterior a la fecha "hasta".' : '';
  }

  // Pide a la API las salidas del rango (pueden ser anteriores a lo cargado en pantalla), les
  // aplica el alcance y los filtros de la ventana, y descarga el Excel.
  async exportReport(): Promise<void> {
    this.clearMessages();
    if (this.reportRangoAviso) {
      this.errorMessage = this.reportRangoAviso;
      return;
    }
    const filtros = this.reportFilters;
    this.isExporting = true;
    try {
      const delRango = await firstValueFrom(this.salidasService.getSalidas({ desde: filtros.desde, hasta: filtros.hasta }));
      const salidas = filterSalidasForReport(this.filtrarAlcance(delRango), filtros, (salida) => this.estado(salida));
      await exportSalidasReport(salidas, filtros, this.alcance().nombre, (salida) => this.estado(salida), this.now);
      this.closeWindow();
      this.message = `Reporte de salidas exportado: ${salidas.length} salidas.`;
    } catch (error) {
      this.errorMessage = error instanceof HttpErrorResponse
        ? apiErrorMessage(error, 'No se pudieron cargar las salidas para el reporte.')
        : 'No se pudo generar el archivo de Excel.';
    } finally {
      this.isExporting = false;
      this.changeDetector.markForCheck();
    }
  }

  // ---- General -------------------------------------------------------------------------

  private run(request: Observable<void>, success: string, errorFallback: string, despues?: () => void): void {
    this.isSaving = true;
    request.pipe(
      finalize(() => { this.isSaving = false; this.changeDetector.markForCheck(); })
    ).subscribe({
      next: () => {
        this.closeWindow();
        this.message = success;
        this.loadSalidas();
        despues?.();
      },
      error: (error) => { this.errorMessage = apiErrorMessage(error, errorFallback); despues?.(); },
    });
  }

  closeWindow(): void {
    this.areaAsignar = 0;
    this.activeWindow = 'none';
    this.editingId = null;
    this.selectedSalida = null;
  }

  // Topes del campo de fecha de salida en el formulario: un año a cada lado alcanza para programar
  // una reunión o registrar una salida vieja, y evita fechas escritas por error (2206 en lugar de
  // 2026, o 1026). Los mismos límites los revisa la API.
  get maxFechaSalida(): string {
    const fecha = new Date();
    fecha.setFullYear(fecha.getFullYear() + 1);
    return `${dayKey(fecha)}T23:59`;
  }

  get minFechaSalida(): string {
    const fecha = new Date();
    fecha.setFullYear(fecha.getFullYear() - 1);
    return `${dayKey(fecha)}T00:00`;
  }

  private clearMessages(): void {
    this.message = '';
    this.errorMessage = '';
  }
}
