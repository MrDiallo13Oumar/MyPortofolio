import { Injectable, NgZone, computed, signal } from '@angular/core';
import { BookStateService } from './book-state.service';
import { CONTACT_SPREAD, SPREADS, folio } from './pages/page-model';

export type PageSide = 'left' | 'right';

/** Ce que la scène 3D sait faire (implémenté par BookScene). */
export interface BookDriver {
  /** Tourne les pages jusqu'à la double page `target` ; `fast` = défilement rapide. */
  turnTo(target: number, fast?: boolean): Promise<void>;
  /** Mode une page (mobile) : centre la caméra sur une page. */
  focus(side: PageSide): Promise<void>;
}

/**
 * Navigation du livre, centralisée.
 *
 * Toutes les entrées (clic, glisser, molette, clavier, swipe, sommaire, boutons HTML)
 * passent par ici. Une seule animation à la fois : pendant `isAnimating`, les demandes
 * page suivante / précédente sont ignorées (sinon une molette tournerait dix pages),
 * et un saut direct (sommaire, « Me contacter ») est mis en attente puis exécuté.
 */
@Injectable({ providedIn: 'root' })
export class BookNavigationService {
  readonly totalSpreads = signal(SPREADS.length);
  readonly currentSpread = signal(0);
  readonly isOpen = signal(false);
  readonly isAnimating = signal(false);
  /** Mode une page à la fois (écran étroit / portrait). */
  readonly single = signal(false);
  /** En mode une page : page affichée. */
  readonly side = signal<PageSide>('right');

  readonly spreads = SPREADS;
  readonly currentProject = computed(() => SPREADS[this.currentSpread()].project ?? null);
  readonly currentLabel = computed(() => SPREADS[this.currentSpread()].label);

  readonly canNext = computed(() =>
    this.single()
      ? this.side() === 'left' || this.currentSpread() < this.totalSpreads() - 1
      : this.currentSpread() < this.totalSpreads() - 1,
  );
  readonly canPrev = computed(() =>
    this.single() ? this.currentSpread() > 0 || this.side() === 'left' : this.currentSpread() > 0,
  );

  /** « 03 / 18 » (doubles pages) ou, en mode une page, « 05 / 35 » (pages). */
  readonly indicator = computed(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    if (this.single()) {
      const total = this.totalSpreads() * 2 - 1;
      return `${pad(folio(this.currentSpread(), this.side()))} / ${pad(total)}`;
    }
    return `${pad(this.currentSpread() + 1)} / ${pad(this.totalSpreads())}`;
  });

  private driver: BookDriver | null = null;
  private pendingJump: number | null = null;
  private jumpAfterOpen: number | null = null;
  private closeRequested = false;

  constructor(
    private readonly state: BookStateService,
    private readonly zone: NgZone,
  ) {
    state.phase$.subscribe((p) => {
      this.isOpen.set(p === 'open');
      if (p === 'open') {
        const target = this.jumpAfterOpen;
        this.jumpAfterOpen = null;
        if (target !== null) this.goTo(target);
      }
      if (p === 'closed') {
        this.currentSpread.set(0);
        this.side.set('right');
      }
    });
  }

  attach(driver: BookDriver): void {
    this.driver = driver;
    if (this.single()) void driver.focus(this.side());
  }

  detach(): void {
    this.driver = null;
    this.isAnimating.set(false);
    this.pendingJump = null;
  }

  setSingle(single: boolean): void {
    if (single === this.single()) return;
    this.single.set(single);
    // simple recadrage : pas besoin de bloquer la navigation
    if (single && this.driver) void this.zone.runOutsideAngular(() => this.driver!.focus(this.side()));
  }

  /** Page suivante (en mode une page : d'abord la page de droite, puis on tourne). */
  next(): void {
    if (!this.ready() || !this.canNext()) return;
    if (this.single() && this.side() === 'left') {
      this.side.set('right');
      void this.run(() => this.driver!.focus('right'));
      return;
    }
    const target = this.currentSpread() + 1;
    this.currentSpread.set(target);
    if (this.single()) this.side.set('left');
    void this.run(async () => {
      if (this.single()) void this.driver!.focus('left');
      await this.driver!.turnTo(target);
    });
  }

  previous(): void {
    if (!this.ready() || !this.canPrev()) return;
    if (this.single() && this.side() === 'right' && this.currentSpread() > 0) {
      this.side.set('left');
      void this.run(() => this.driver!.focus('left'));
      return;
    }
    if (this.single() && this.side() === 'right') return;
    const target = this.currentSpread() - 1;
    this.currentSpread.set(target);
    if (this.single()) this.side.set('right');
    void this.run(async () => {
      if (this.single()) void this.driver!.focus('right');
      await this.driver!.turnTo(target);
    });
  }

  /** Saut direct (sommaire). Mis en attente si une animation est en cours. */
  goTo(spread: number): void {
    spread = Math.max(0, Math.min(this.totalSpreads() - 1, spread));
    if (!this.isOpen()) {
      this.jumpAfterOpen = spread;
      this.state.open();
      return;
    }
    if (this.isAnimating()) {
      this.pendingJump = spread;
      return;
    }
    if (spread === this.currentSpread()) {
      if (this.single()) this.showSide(spread === 0 ? 'right' : 'left');
      return;
    }
    const fast = Math.abs(spread - this.currentSpread()) > 1;
    this.currentSpread.set(spread);
    const side: PageSide = spread === 0 ? 'right' : 'left';
    if (this.single()) this.side.set(side);
    void this.run(async () => {
      if (this.single()) void this.driver!.focus(side);
      await this.driver!.turnTo(spread, fast);
    });
  }

  goToContact(): void {
    if (this.single()) {
      // la page contact est à droite de la dernière double page
      this.goTo(CONTACT_SPREAD);
      this.pendingSideAfter = 'right';
    } else this.goTo(CONTACT_SPREAD);
  }

  /** Échap / « Fermer » : revient au début en feuilletant, puis referme la couverture. */
  close(): void {
    if (!this.isOpen()) return;
    if (this.isAnimating()) {
      this.closeRequested = true;
      return;
    }
    if (this.currentSpread() === 0) {
      this.state.close();
      return;
    }
    this.currentSpread.set(0);
    this.side.set('right');
    void this.run(async () => {
      if (this.single()) void this.driver!.focus('right');
      await this.driver!.turnTo(0, true);
    }).then(() => this.state.close());
  }

  /* Glisser géré par la scène (la page suit le doigt) --------------------- */

  /** Réserve l'animation pour un glisser. false si impossible maintenant. */
  beginManual(): boolean {
    if (!this.ready()) return false;
    this.isAnimating.set(true);
    return true;
  }

  endManual(spread: number): void {
    const before = this.currentSpread();
    if (spread !== before) {
      this.currentSpread.set(spread);
      if (this.single()) this.side.set(spread > before ? 'left' : 'right');
    }
    this.finish();
  }

  /* ---------------------------------------------------------------- */

  private pendingSideAfter: PageSide | null = null;

  private ready(): boolean {
    return !!this.driver && this.isOpen() && !this.isAnimating();
  }

  private showSide(side: PageSide): void {
    if (this.side() === side) return;
    this.side.set(side);
    void this.run(() => this.driver!.focus(side));
  }

  /** Exécute une animation hors d'Angular (pas de détection de changements à 60 fps). */
  private async run(anim: () => Promise<void>): Promise<void> {
    this.isAnimating.set(true);
    try {
      await this.zone.runOutsideAngular(anim);
    } finally {
      this.zone.run(() => this.finish());
    }
  }

  private finish(): void {
    this.isAnimating.set(false);
    if (this.pendingSideAfter && this.single()) {
      const side = this.pendingSideAfter;
      this.pendingSideAfter = null;
      this.showSide(side);
      return;
    }
    this.pendingSideAfter = null;
    if (this.closeRequested) {
      this.closeRequested = false;
      this.close();
      return;
    }
    if (this.pendingJump !== null) {
      const s = this.pendingJump;
      this.pendingJump = null;
      this.goTo(s);
    }
  }
}
