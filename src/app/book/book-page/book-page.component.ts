import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { BookPhase, BookStateService } from '../book-state.service';
import { SITE } from '../data/site';
import type { BookScene } from '../scene/book-scene';

type Mode = 'pending' | 'webgl' | 'fallback';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-book-page',
  templateUrl: './book-page.component.html',
  styleUrls: ['./book-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookPageComponent implements AfterViewInit, OnDestroy {
  @ViewChild('stage') stage?: ElementRef<HTMLDivElement>;

  readonly site = SITE;
  mode: Mode = 'pending';
  /** Pourcentage affiché par le loader (rattrape la progression réelle en douceur). */
  shownProgress = 0;
  loaderGone = false;

  private scene?: BookScene;
  private readonly subs = new Subscription();
  private loaderRaf = 0;

  constructor(
    readonly state: BookStateService,
    private readonly zone: NgZone,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngAfterViewInit(): void {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const forced = new URLSearchParams(window.location.search).has('classic');
    this.mode = !reduced && !forced && hasWebGL() ? 'webgl' : 'fallback';
    this.cdr.detectChanges();
    if (this.mode === 'webgl') void this.startScene();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.loaderRaf);
    this.subs.unsubscribe();
    this.scene?.dispose();
    this.state.phase$.next('closed');
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.mode !== 'webgl') return;
    if ((e.key === 'Enter' || e.key === ' ') && this.state.phase === 'closed') {
      e.preventDefault();
      this.state.open();
    }
    if (e.key === 'Escape') this.state.close();
  }

  isOpen(phase: BookPhase | null): boolean {
    return phase === 'open' || phase === 'opening';
  }

  private async startScene(): Promise<void> {
    this.state.setProgress(10);
    this.animateLoader();
    // import dynamique : three.js est dans un chunk séparé
    const { BookScene } = await import('../scene/book-scene');
    const host = this.stage?.nativeElement;
    if (!host) return;
    const mobile = window.matchMedia('(max-width: 767px)').matches;

    // la boucle de rendu tourne hors d'Angular : pas de détection de changements à 60 fps
    this.zone.runOutsideAngular(() => {
      this.scene = new BookScene(host, mobile, {
        onProgress: (p) => this.zone.run(() => this.state.setProgress(p)),
        onReady: () => this.zone.run(() => this.state.setReady()),
        onPhase: (p) => this.zone.run(() => this.state.phase$.next(p)),
      });
    });
    this.subs.add(this.state.phase$.subscribe((p) => this.scene?.setPhase(p)));
  }

  private animateLoader(): void {
    this.zone.runOutsideAngular(() => {
      let v = 0;
      let doneAt = 0;
      const tick = (now: number) => {
        const target = this.state.progress$.value;
        v = Math.min(v + (target - v) * 0.08 + 0.15, target);
        this.shownProgress = v;
        if (v >= 99.5 && this.state.ready$.value && !doneAt) doneAt = now;
        if (doneAt && now - doneAt > 1200) {
          this.loaderGone = true;
          this.zone.run(() => this.cdr.markForCheck());
          return;
        }
        this.cdr.detectChanges();
        this.loaderRaf = requestAnimationFrame(tick);
      };
      this.loaderRaf = requestAnimationFrame(tick);
    });
  }
}
