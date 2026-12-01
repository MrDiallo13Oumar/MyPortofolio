import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type BookPhase = 'closed' | 'opening' | 'open' | 'closing';

/** État partagé entre la scène 3D et l'interface HTML (HUD, loader). */
@Injectable({ providedIn: 'root' })
export class BookStateService {
  readonly phase$ = new BehaviorSubject<BookPhase>('closed');
  /** 0 → 100 : polices, textures, premières frames */
  readonly progress$ = new BehaviorSubject<number>(0);
  readonly ready$ = new BehaviorSubject<boolean>(false);
  readonly sound$ = new BehaviorSubject<boolean>(false);

  get phase(): BookPhase {
    return this.phase$.value;
  }

  setProgress(p: number): void {
    if (p > this.progress$.value) this.progress$.next(p);
  }

  setReady(): void {
    this.progress$.next(100);
    this.ready$.next(true);
  }

  open(): void {
    if (this.phase === 'closed') this.phase$.next('opening');
  }

  close(): void {
    if (this.phase === 'open') this.phase$.next('closing');
  }

  toggleSound(): void {
    this.sound$.next(!this.sound$.value);
  }
}
