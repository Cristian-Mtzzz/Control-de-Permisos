import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { apiUrl } from '../../../core/api-url';
import { toPascalCase } from '../../../shared/utils/api-response';
import { Salida, SaveSalidaRequest } from '../models/salidas.models';

const API_SALIDAS_URL = apiUrl('salidas');

// Cliente HTTP del módulo Salidas. El alcance lo aplica la API: cada usuario recibe y modifica
// solo las salidas de su área o departamento, el empleado solo las suyas, la secretaría registra
// las de su departamento sin modificarlas y la consulta no registra nada.
@Injectable({ providedIn: 'root' })
export class SalidasService {
  private readonly httpClient = inject(HttpClient);

  // desde (yyyy-mm-dd): las salidas de ese día o después; hasta: las de ese día o antes;
  // idEmpleado: las de un empleado. Sin filtros llega todo el historial del alcance.
  getSalidas(filtro: { desde?: string; hasta?: string; idEmpleado?: number } = {}): Observable<Salida[]> {
    const params: Record<string, string> = {};
    if (filtro.desde) params['desde'] = filtro.desde;
    if (filtro.hasta) params['hasta'] = filtro.hasta;
    if (filtro.idEmpleado) params['idEmpleado'] = String(filtro.idEmpleado);
    return this.httpClient.get<unknown>(API_SALIDAS_URL, { params }).pipe(map((body) => toPascalCase<Salida[]>(body)));
  }

  // El área del empleado y los cruces con otras salidas los valida la API.
  saveSalida(idSalida: number | null, salida: SaveSalidaRequest): Observable<void> {
    return idSalida === null
      ? this.httpClient.post<void>(API_SALIDAS_URL, salida)
      : this.httpClient.put<void>(`${API_SALIDAS_URL}/${idSalida}`, salida);
  }

  // Cierra la visita: la API guarda la hora del servidor en que el empleado volvió.
  registrarRegreso(idSalida: number): Observable<void> {
    return this.httpClient.put<void>(`${API_SALIDAS_URL}/${idSalida}/regreso`, {});
  }

  anularSalida(idSalida: number): Observable<void> {
    return this.httpClient.put<void>(`${API_SALIDAS_URL}/${idSalida}/anular`, {});
  }
}
