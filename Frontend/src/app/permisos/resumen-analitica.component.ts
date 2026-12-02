import { ChangeDetectorRef, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../shared/api-response';
import { Permiso } from './permisos.models';
import { Salida, SalidaAlcance } from './salidas.models';
import { SalidasService } from './salidas.service';
import {
  ANALITICA_PERIODOS, AnaliticaPeriodo, AnaliticaTotales, BarraArea, COLOR_DIA, COLOR_HORA, COLOR_SALIDA, COLOR_VAC,
  PorcionTipo, PuntoTendencia, analiticaTotales, distribucionPorTipo, lineaTendencia, porArea, rangoPeriodo,
  tendenciaMensual,
} from './resumen-analitica';
import { imprimirAnalitica } from './resumen-analitica-impresion';

// Alto y ancho del lienzo de la tendencia (coordenadas internas del SVG).
const TENDENCIA_ANCHO = 560;
const TENDENCIA_ALTO = 150;
// Áreas o departamentos que se dibujan en la comparación; el resto se resume en "Otras".
const MAX_BARRAS = 6;

@Component({
  selector: 'app-resumen-analitica',
  imports: [FormsModule],
  templateUrl: './resumen-analitica.component.html',
  styleUrl: './resumen-analitica.component.css',
})
// Panel de analítica del resumen: tarjetas con los totales del período, distribución por tipo,
// tendencia de los últimos doce meses y comparación por área o departamento. Toma los permisos y
// las vacaciones que la pantalla ya cargó (dentro del alcance del usuario) y pide por su cuenta
// las salidas, que viven en otra tabla. El botón de PDF manda a imprimir una hoja con lo mismo
// que se ve, para guardarla como PDF.
export class ResumenAnaliticaComponent implements OnInit {
  private readonly salidasService = inject(SalidasService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  // Permisos y vacaciones del alcance (los mismos de las tarjetas del resumen).
  readonly permisos = input.required<readonly Permiso[]>();
  // Departamento y área elegidos arriba: filtran las salidas igual que en su sección.
  readonly alcance = input.required<SalidaAlcance>();
  // Si la pantalla muestra varios departamentos, la comparación se hace por departamento.
  readonly porDepartamento = input(false);

  // Período del panel; es su propio filtro, aparte de las pestañas del resumen.
  readonly periodo = signal<AnaliticaPeriodo>('mes');
  readonly periodos = ANALITICA_PERIODOS;

  // Las salidas se recargan solas al entrar; un error no deja el panel a medias, solo sin salidas.
  private readonly salidas = signal<readonly Salida[]>([]);
  errorMessage = '';
  isLoading = false;

  // Hora del cálculo: se fija al cargar y al cambiar de período (no hace falta que corra al segundo).
  private readonly ahora = signal(new Date());

  ngOnInit(): void {
    this.cargarSalidas();
  }

  cargarSalidas(): void {
    this.isLoading = true;
    // El panel mira hasta doce meses atrás: se piden desde el año anterior.
    const desde = `${new Date().getFullYear() - 1}-01-01`;
    this.salidasService.getSalidas({ desde }).subscribe({
      next: (salidas) => {
        this.salidas.set(salidas);
        this.isLoading = false;
        this.ahora.set(new Date());
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.isLoading = false;
        this.errorMessage = apiErrorMessage(error, 'No se pudieron cargar las salidas del panel.');
        this.changeDetector.markForCheck();
      },
    });
  }

  elegirPeriodo(periodo: AnaliticaPeriodo): void {
    this.periodo.set(periodo);
    this.ahora.set(new Date());
  }

  // Salidas dentro del departamento y el área elegidos arriba.
  private readonly salidasAlcance = computed<readonly Salida[]>(() => {
    const { falta, idDepartamento, idsArea } = this.alcance();
    if (falta) return [];
    const salidas = this.salidas();
    if (idsArea === null) return salidas;
    const areas = new Set(idsArea);
    return salidas.filter((salida) =>
      (idDepartamento === 0 || salida.IdDepartamento === idDepartamento)
      && salida.IdArea !== null && areas.has(salida.IdArea));
  });

  readonly rango = computed(() => rangoPeriodo(this.periodo(), this.ahora()));

  readonly totales = computed<AnaliticaTotales>(() =>
    analiticaTotales(this.permisos(), this.salidasAlcance(), this.rango(), this.ahora()));

  readonly distribucion = computed<PorcionTipo[]>(() =>
    distribucionPorTipo(this.permisos(), this.salidasAlcance(), this.rango()));

  readonly tendencia = computed<PuntoTendencia[]>(() =>
    tendenciaMensual(this.permisos(), this.salidasAlcance(), this.ahora()));

  readonly areas = computed<BarraArea[]>(() => {
    const filas = porArea(this.permisos(), this.salidasAlcance(), this.rango(), this.porDepartamento());
    if (filas.length <= MAX_BARRAS) return filas;
    const resto = filas.slice(MAX_BARRAS);
    return [...filas.slice(0, MAX_BARRAS), {
      Nombre: `Otras (${resto.length})`,
      Permisos: resto.reduce((total, fila) => total + fila.Permisos, 0),
      Vacaciones: resto.reduce((total, fila) => total + fila.Vacaciones, 0),
      Salidas: resto.reduce((total, fila) => total + fila.Salidas, 0),
      Total: resto.reduce((total, fila) => total + fila.Total, 0),
    }];
  });

  // ---- Gráficas ------------------------------------------------------------------------

  readonly colorPermiso = COLOR_DIA;
  readonly colorHora = COLOR_HORA;
  readonly colorVacacion = COLOR_VAC;
  readonly colorSalida = COLOR_SALIDA;
  readonly tendenciaAncho = TENDENCIA_ANCHO;
  readonly tendenciaAlto = TENDENCIA_ALTO;

  readonly hayDatos = computed(() => this.totales().Solicitudes > 0);

  readonly tendenciaMaximo = computed(() => Math.max(1, ...this.tendencia().map((punto) => punto.Total)));

  readonly lineaTotal = computed(() =>
    lineaTendencia(this.tendencia().map((punto) => punto.Total), TENDENCIA_ANCHO, TENDENCIA_ALTO, this.tendenciaMaximo()));

  readonly lineaPermisos = computed(() =>
    lineaTendencia(this.tendencia().map((punto) => punto.Permisos), TENDENCIA_ANCHO, TENDENCIA_ALTO, this.tendenciaMaximo()));

  readonly lineaSalidas = computed(() =>
    lineaTendencia(this.tendencia().map((punto) => punto.Salidas), TENDENCIA_ANCHO, TENDENCIA_ALTO, this.tendenciaMaximo()));

  // Posición de cada etiqueta del eje de meses, en porcentaje del ancho.
  readonly etiquetasTendencia = computed(() => {
    const puntos = this.tendencia();
    return puntos.map((punto, indice) => ({
      Etiqueta: punto.Etiqueta,
      Posicion: puntos.length > 1 ? (indice / (puntos.length - 1)) * 100 : 50,
      Total: punto.Total,
    }));
  });

  // Ancho de cada tramo de la barra, en porcentaje del máximo de la comparación.
  readonly areaMaximo = computed(() => Math.max(1, ...this.areas().map((fila) => fila.Total)));

  ancho(valor: number): string { return `${(valor / this.areaMaximo()) * 100}%`; }

  // ---- PDF -----------------------------------------------------------------------------

  // Abre la hoja de impresión con lo mismo que muestra el panel: desde ahí se guarda como PDF.
  generarPdf(): void {
    imprimirAnalitica({
      Alcance: this.alcance().nombre,
      Periodo: this.periodos.find((item) => item.value === this.periodo())?.label ?? '',
      Rango: this.rango().etiqueta,
      Totales: this.totales(),
      Distribucion: this.distribucion(),
      Tendencia: this.tendencia(),
      Areas: this.areas(),
      PorDepartamento: this.porDepartamento(),
    });
  }
}
