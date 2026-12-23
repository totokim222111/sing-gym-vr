import type { LobbyChoiceKind } from '../flow/songConditions';
import { clampListScroll } from './lobbySongs';

export const quickScrollbarId = 'quickScrollbar';
const columnsByKind = { venue: 5, mood: 3, coach: 3, housing: 3, gear: 2 };
const heightByKind = { mood: 410, coach: 315, housing: 211, gear: 329 };

export function quickListLayout(kind: LobbyChoiceKind, count: number) {
  // A fourth column keeps the whole target family of boxing on one page. The few cones of dual sword fill it with tall tiles.
  const columns = kind === 'housing' && count > 9 ? 4 : columnsByKind[kind], gap = 14;
  const y = kind === 'mood' ? 206 : 100;
  const bounds = { x: 25, y, w: 908, h: 773 - y };
  const height = kind === 'venue' ? (bounds.h - 2 * gap) / 3 : heightByKind[kind === 'housing' && count <= 6 ? 'gear' : kind];
  const width = (bounds.w - (columns - 1) * gap) / columns;
  const content = Math.max(0, Math.ceil(count / columns) * (height + gap) - gap);
  const itemTop = (i: number) => Math.floor(i / columns) * (height + gap);
  return { bounds, content, height, itemTop, tiles(offset: number) {
    offset = clampListScroll(offset, content, bounds.h);
    const tiles = [];
    for (let index = 0; index < count; index++) {
      const y = bounds.y + itemTop(index) - offset;
      const top = Math.max(y, bounds.y);
      const bottom = Math.min(y + height, bounds.y + bounds.h);
      if (bottom <= top) continue;
      const x = bounds.x + (index % columns) * (width + gap);
      tiles.push({
        index,
        rect: { x, y, w: width, h: height },
        hit: { x, y: top, w: width, h: bottom - top },
      });
    }
    return tiles;
  } };
}
