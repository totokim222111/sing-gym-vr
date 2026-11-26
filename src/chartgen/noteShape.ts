import type { Note } from '../game/types';
import { round } from './analysis';

export function noteShape(note: Note): string {
  switch (note.k) {
    case 'punch': return [note.k, note.hand, note.dir, note.row, note.col].join('/');
    case 'squat': return [note.k, round(note.len)].join('/');
    case 'guard': return [note.k, note.count, round(note.interval)].join('/');
    case 'step': return [note.k, note.side].join('/');
    case 'weave': return [note.k, note.dir].join('/');
  }
}
