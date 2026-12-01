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
import { PROJECTS } from '../../data/projects';
import { EDUCATION, EXPERIENCE, HIGHLIGHTS, NOTABLE_PROJECTS, PROFILE } from '../../data/profile';
import { SKILLS, SKILLS_NOTE } from '../../data/skills';
import { BookNavigationService } from '../book-navigation.service';
import { BookPhase, BookStateService } from '../book-state.service';
import { SITE } from '../data/site';
import { tocEntries } from '../pages/page-model';
import { displayUrl, shown } from '../pages/format';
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
  readonly projects = PROJECTS;
  readonly profile = PROFILE;
  readonly experience = EXPERIENCE;
  readonly highlights = HIGHLIGHTS;
  readonly notable = NOTABLE_PROJECTS;
  readonly education = EDUCATION;
  readonly skills = SKILLS;
  readonly skillsNote = SKILLS_NOTE;
  readonly toc = tocEntries();
  readonly displayUrl = displayUrl;
  readonly shown = shown;
  mode: Mode = 'pending';
  tocOpen = false;
  /** Pourcentage affiché par le loader (rattrape la progression réelle en douceur). */
  shownProgress = 0;
  loaderGone = false;

  private scene?: BookScene;
  private readonly subs = new Subscription();
  private loaderRaf = 0;

  constructor(
    readonly state: BookStateService,
    readonly nav: BookNavigationService,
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
    this.nav.detach();
    this.scene?.dispose();
    this.state.phase$.next('closed');
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.mode !== 'webgl') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) return;
    const onButton = !!target?.closest('button, a');
    switch (e.key) {
      case 'Enter':
      case ' ':
        if (!onButton && this.state.phase === 'closed') {
          e.preventDefault();
          this.state.open();
        }
        break;
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault();
        this.nav.next();
        break;
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault();
        this.nav.previous();
        break;
      case 'Home':
        this.nav.goTo(0);
        break;
      case 'End':
        this.nav.goTo(this.nav.totalSpreads() - 1);
        break;
      case 'Escape':
        if (this.tocOpen) this.tocOpen = false;
        else this.nav.close();
        break;
    }
  }

  /** « Me contacter » : ouvre le livre si besoin et va à la page contact. */
  contact(e: Event): void {
    if (this.mode !== 'webgl') return;
    e.preventDefault();
    this.nav.goToContact();
  }

  goTo(spread: number): void {
    this.tocOpen = false;
    this.nav.goTo(spread);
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
    const scene = this.scene!;
    this.nav.attach(scene);
    const z = <T>(fn: () => T): T => this.zone.run(fn);
    // la scène (hors zone) appelle la navigation dans la zone → l'UI se met à jour
    scene.connect({
      next: () => z(() => this.nav.next()),
      previous: () => z(() => this.nav.previous()),
      goTo: (s) => z(() => this.nav.goTo(s)),
      beginManual: () => z(() => this.nav.beginManual()),
      endManual: (s) => z(() => this.nav.endManual(s)),
      isAnimating: () => this.nav.isAnimating(),
      single: () => this.nav.single(),
      setSingle: (v) => z(() => this.nav.setSingle(v)),
      soundOn: () => this.state.sound$.value,
    });
    // les animations GSAP démarrent hors zone (sinon détection de changements à chaque frame)
    this.subs.add(this.state.phase$.subscribe((p) => this.zone.runOutsideAngular(() => scene.setPhase(p))));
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
