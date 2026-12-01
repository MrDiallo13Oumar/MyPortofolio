import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BookPageComponent } from './book-page/book-page.component';

/** Module chargé à la demande : three.js n'alourdit pas le reste du site. */
@NgModule({
  declarations: [BookPageComponent],
  imports: [CommonModule, RouterModule.forChild([{ path: '', component: BookPageComponent }])],
})
export class BookModule {}
