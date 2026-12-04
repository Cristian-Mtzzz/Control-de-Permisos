import { ChangeDetectorRef, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../shared/utils/api-response';
import { FiltroEstado, coincideBusqueda } from '../../../shared/utils/busqueda';
import { SearchableSelectDirective } from '../../../shared/directives/searchable-select.directive';
import { PagePipe, TablePageSizeComponent, TablePaginatorComponent } from '../../../shared/components/table-paginator';
import { PermisoDepartamento, PermisoDepartamentoDisponible, PermisoSesion } from '../../permisos/models/permisos.models';
import { PermisosService } from '../../permisos/services/permisos.service';
import { OpcionFiltro, edificiosDe, filtrarDisponibles, regionalesDe } from '../utils/departamentos-disponibles';

@Component({
  selector: 'app-permisos-departamentos',
  imports: [FormsModule, SearchableSelectDirective, PagePipe, TablePageSizeComponent, TablePaginatorComponent],
  templateUrl: './permisos-departamentos.component.html',
})
// Departamentos que usan el control de permisos. Solo el administrador general (la API rechaza al resto).
export class PermisosDepartamentosComponent {
  private readonly permisosService = inject(PermisosService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly sesion = input.required<PermisoSesion>();
  // Avisa al panel para que recargue la sesión (departamentos y conteos).
  readonly changed = output<void>();

  isSaving = false;
  message = '';
  errorMessage = '';
  ventanaAbierta = false;

  busqueda = '';
  estadoFiltro: FiltroEstado = '';
  page = 1;
  pageSize = 25;

  departamentosDisponibles: PermisoDepartamentoDisponible[] = [];
  nuevoDepartamentoId = 0;
  // Filtros de "Agregar departamento" (0 = ninguno elegido).
  regionalFiltro = 0;
  edificioFiltro = 0;

  get filtrados(): PermisoDepartamento[] {
    return this.sesion().Departamentos.filter((departamento) =>
      (!this.estadoFiltro || departamento.Estado === this.estadoFiltro)
      && coincideBusqueda(this.busqueda, departamento.Nombre));
  }

  // Cualquier cambio de búsqueda o filtro vuelve a la primera página.
  actualizarFiltro(): void {
    this.page = 1;
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.estadoFiltro = '';
    this.actualizarFiltro();
  }

  get regionales(): OpcionFiltro[] { return regionalesDe(this.departamentosDisponibles); }

  // En orden: sin regional no hay edificios, y sin edificio no hay departamentos.
  get edificios(): OpcionFiltro[] {
    return this.regionalFiltro === 0 ? [] : edificiosDe(this.departamentosDisponibles, this.regionalFiltro);
  }

  get departamentosFiltrados(): PermisoDepartamentoDisponible[] {
    return this.edificioFiltro === 0 ? [] : filtrarDisponibles(this.departamentosDisponibles, this.regionalFiltro, this.edificioFiltro);
  }

  // Al cambiar un filtro se quitan el edificio y el departamento elegidos si ya no están en la lista.
  cambiarFiltroDepartamento(): void {
    if (this.edificioFiltro !== 0 && !this.edificios.some((edificio) => edificio.Id === this.edificioFiltro)) {
      this.edificioFiltro = 0;
    }
    if (!this.departamentosFiltrados.some((departamento) => departamento.IdDepartamento === this.nuevoDepartamentoId)) {
      this.nuevoDepartamentoId = 0;
    }
  }

  openDepartamentoWindow(): void {
    this.clearMessages();
    this.nuevoDepartamentoId = 0;
    this.regionalFiltro = 0;
    this.edificioFiltro = 0;
    this.departamentosDisponibles = [];
    this.permisosService.getDepartamentosDisponibles().subscribe({
      next: (departamentos) => { this.departamentosDisponibles = departamentos; this.changeDetector.markForCheck(); },
      error: (error) => {
        this.errorMessage = apiErrorMessage(error, 'No se pudieron cargar los departamentos.');
        this.changeDetector.markForCheck();
      },
    });
    this.ventanaAbierta = true;
  }

  agregarDepartamento(): void {
    this.clearMessages();
    const departamento = this.departamentosDisponibles.find((item) => item.IdDepartamento === this.nuevoDepartamentoId);
    if (!departamento) {
      this.errorMessage = 'Selecciona el departamento.';
      return;
    }
    this.run(this.permisosService.agregarDepartamento(departamento.IdDepartamento),
      `${departamento.Nombre} ya usa el control de permisos. Crea sus áreas y nombra a su administrador.`, true);
  }

  // La API rechaza desactivar un departamento con áreas activas o administradores.
  toggleDepartamento(departamento: PermisoDepartamento): void {
    this.clearMessages();
    const estado = departamento.Estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    this.run(this.permisosService.saveDepartamentoEstado(departamento.IdDepartamento, estado),
      estado === 'ACTIVO' ? `${departamento.Nombre} activado.` : `${departamento.Nombre} desactivado.`, false);
  }

  closeWindow(): void {
    this.ventanaAbierta = false;
  }

  private run(request: Observable<void>, success: string, closeOnSuccess: boolean): void {
    this.isSaving = true;
    request.pipe(
      finalize(() => { this.isSaving = false; this.changeDetector.markForCheck(); })
    ).subscribe({
      next: () => {
        if (closeOnSuccess) this.closeWindow();
        this.message = success;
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
