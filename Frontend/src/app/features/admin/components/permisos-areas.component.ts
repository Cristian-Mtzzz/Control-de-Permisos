import { ChangeDetectorRef, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../shared/utils/api-response';
import { FiltroEstado, coincideBusqueda } from '../../../shared/utils/busqueda';
import { SearchableSelectDirective } from '../../../shared/directives/searchable-select.directive';
import { MayusculasDirective } from '../../../shared/directives/mayusculas.directive';
import { PagePipe, TablePageSizeComponent, TablePaginatorComponent } from '../../../shared/components/table-paginator';
import { PermisoArea, PermisoDepartamento, PermisoSesion } from '../../permisos/models/permisos.models';
import { PermisosService } from '../../permisos/services/permisos.service';

@Component({
  selector: 'app-permisos-areas',
  imports: [FormsModule, SearchableSelectDirective, MayusculasDirective, PagePipe, TablePageSizeComponent, TablePaginatorComponent],
  templateUrl: './permisos-areas.component.html',
})
// Áreas (jefaturas) de los departamentos. El administrador general maneja las de todos; el
// administrador de departamento, solo las del suyo (la API lo valida igual).
export class PermisosAreasComponent {
  private readonly permisosService = inject(PermisosService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly sesion = input.required<PermisoSesion>();
  // Avisa al panel para que recargue la sesión (áreas y conteos).
  readonly changed = output<void>();

  isSaving = false;
  message = '';
  errorMessage = '';
  ventanaAbierta = false;

  busqueda = '';
  // Filtro de departamento (0 = todos); solo se ofrece con varios departamentos.
  deptoFiltro = 0;
  estadoFiltro: FiltroEstado = '';
  page = 1;
  pageSize = 25;

  editingAreaId: number | null = null;
  areaNombre = '';
  areaDepartamentoId: number | null = null;

  get esAdmin(): boolean { return this.sesion().Nivel === 'ADMIN'; }

  get variosDepartamentos(): boolean { return this.sesion().Departamentos.length > 1; }

  get departamentosActivos(): PermisoDepartamento[] {
    return this.sesion().Departamentos.filter((departamento) => departamento.Estado === 'ACTIVO');
  }

  get filtradas(): PermisoArea[] {
    return this.sesion().Areas.filter((area) =>
      (this.deptoFiltro === 0 || area.IdDepartamento === this.deptoFiltro)
      && (!this.estadoFiltro || area.Estado === this.estadoFiltro)
      && coincideBusqueda(this.busqueda, area.Nombre, this.variosDepartamentos ? this.departamentoNombre(area.IdDepartamento) : ''));
  }

  // Cualquier cambio de búsqueda o filtro vuelve a la primera página.
  actualizarFiltro(): void {
    this.page = 1;
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.deptoFiltro = 0;
    this.estadoFiltro = '';
    this.actualizarFiltro();
  }

  departamentoNombre(idDepartamento: number | null): string {
    return this.sesion().Departamentos.find((departamento) => departamento.IdDepartamento === idDepartamento)?.Nombre ?? '-';
  }

  openAreaWindow(area: PermisoArea | null = null): void {
    this.clearMessages();
    this.editingAreaId = area?.IdArea ?? null;
    this.areaNombre = area?.Nombre ?? '';
    // Con un solo departamento a la vista, o con el filtro puesto en uno, el área nueva va ahí.
    const unico = this.departamentosActivos.length === 1 ? this.departamentosActivos[0].IdDepartamento : null;
    const filtrado = this.departamentosActivos.some((departamento) => departamento.IdDepartamento === this.deptoFiltro)
      ? this.deptoFiltro : null;
    this.areaDepartamentoId = area?.IdDepartamento ?? unico ?? filtrado;
    this.ventanaAbierta = true;
  }

  saveArea(): void {
    this.clearMessages();
    if (!this.areaNombre.trim()) {
      this.errorMessage = 'Escribe el nombre del área.';
      return;
    }
    const editing = this.editingAreaId !== null;
    if (!editing && this.esAdmin && !this.areaDepartamentoId) {
      this.errorMessage = 'Selecciona el departamento del área.';
      return;
    }
    const estado = this.sesion().Areas.find((area) => area.IdArea === this.editingAreaId)?.Estado ?? null;
    this.run(this.permisosService.saveArea(this.editingAreaId, this.areaNombre.trim().toLocaleUpperCase('es'), estado, this.areaDepartamentoId),
      editing ? 'Área actualizada.' : 'Área creada.', true);
  }

  // La API rechaza desactivar un área que todavía tiene personal o jefe activo.
  toggleArea(area: PermisoArea): void {
    this.clearMessages();
    const estado = area.Estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    this.run(this.permisosService.saveArea(area.IdArea, area.Nombre, estado, null),
      estado === 'ACTIVO' ? `Área ${area.Nombre} activada.` : `Área ${area.Nombre} desactivada.`, false);
  }

  // El botón de guardar se habilita con el formulario completo.
  get areaCompleta(): boolean {
    return Boolean(this.areaNombre.trim()) && (this.editingAreaId !== null || !this.esAdmin || Boolean(this.areaDepartamentoId));
  }

  closeWindow(): void {
    this.ventanaAbierta = false;
    this.editingAreaId = null;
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
