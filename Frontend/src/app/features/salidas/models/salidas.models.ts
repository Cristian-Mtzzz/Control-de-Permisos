// Contratos del módulo Salidas. Deben coincidir con SalidaDtos.cs del backend.
// Una salida es la autorización para dejar el puesto de trabajo e ir a una reunión o diligencia:
// no es un permiso ni vacaciones, así que no cuenta días hábiles ni suma en los límites de
// permisos. Comparte con ellos el alcance: el área del empleado decide quién la ve y la modifica.

// En la base solo se guarda ACTIVO o ANULADO; los demás estados los calcula la pantalla con la
// fecha de salida y la de regreso.
export type SalidaEstado = 'ACTIVO' | 'ANULADO';

// Estado que se muestra:
//  - PROGRAMADA: todavía no llega la fecha y hora de salida.
//  - EN CURSO: ya salió y no se ha registrado el regreso (el tiempo fuera corre).
//  - FINALIZADA: el regreso ya está registrado.
//  - ANULADA: se anuló; se conserva, pero deja de contar.
export type SalidaEstadoVista = 'PROGRAMADA' | 'EN CURSO' | 'FINALIZADA' | 'ANULADA';

export const SALIDA_ESTADOS: { value: SalidaEstadoVista; label: string }[] = [
  { value: 'PROGRAMADA', label: 'Programadas' },
  { value: 'EN CURSO', label: 'En curso' },
  { value: 'FINALIZADA', label: 'Finalizadas' },
  { value: 'ANULADA', label: 'Anuladas' },
];

// FechaSalida y FechaRegreso llegan con fecha y hora. FechaRegreso es null mientras la salida
// sigue abierta; MinutosFuera es 0 hasta que se registra el regreso.
export interface Salida {
  IdSalida: number;
  IdEmpleado: number;
  Empleado: string;
  NoPago: string | null;
  Cargo: string;
  Lugar: string;
  Asunto: string;
  FechaSalida: string;
  FechaRegreso: string | null;
  MinutosFuera: number;
  FechaSolicitud: string;
  Estado: SalidaEstado;
  FechaRegistro: string;
  IdArea: number | null;
  NombreArea: string | null;
  IdDepartamento: number | null;
  NombreDepartamento: string | null;
}

// Alta o edición. FechaSalida va como yyyy-mm-ddTHH:mm (valor del input datetime-local). La fecha
// y hora de solicitud las pone el servidor; la de regreso la escribe "Registrar regreso".
export interface SaveSalidaRequest {
  IdEmpleado: number;
  Cargo: string;
  Lugar: string;
  Asunto: string;
  FechaSalida: string;
}

// Qué parte de la pantalla puede ver el usuario, según los filtros de departamento y área de
// arriba. falta: todavía no eligió, así que no se muestra nada. idsArea null = todas las áreas
// (el jefe y el empleado reciben de la API solo lo suyo).
export interface SalidaAlcance {
  falta: boolean;
  idDepartamento: number;
  idsArea: number[] | null;
  // Arriba está elegido "Todas las áreas": solo entonces se ofrecen los empleados sin área.
  todasLasAreas?: boolean;
  // Departamento y área a la vista ("GERENCIA DE INFORMATICA · Todas las áreas"), para el reporte.
  nombre: string;
}
