import { Component, NgZone, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge, throttleTime } from 'rxjs';
import { AuthService } from './core/auth/auth.service';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
// Componente raíz: aloja el outlet y vigila la actividad del usuario para mantener o cerrar la sesión.
export class App {
  private readonly authService = inject(AuthService);

  constructor() {
    fromEvent<StorageEvent>(window, 'storage').pipe(
      takeUntilDestroyed(),
    ).subscribe((event) => this.authService.handleStorageChange(event.key, event.newValue));

    // Fuera de Angular: dentro, cada movimiento del mouse volvería a calcular toda la pantalla
    // (el throttleTime solo limita la llamada, no la detección de cambios del evento). Registrar
    // la actividad no cambia nada en pantalla; si la sesión vence, AuthService vuelve a Angular.
    const destroyed = takeUntilDestroyed();
    inject(NgZone).runOutsideAngular(() => merge(
      fromEvent(document, 'pointerdown'),
      fromEvent(document, 'pointermove'),
      fromEvent(document, 'keydown'),
      fromEvent(document, 'input'),
      fromEvent(document, 'touchstart'),
      fromEvent(document, 'wheel'),
    ).pipe(
      throttleTime(1000),
      destroyed,
    ).subscribe(() => this.authService.recordActivity()));
  }
}
