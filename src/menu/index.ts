import { createMenu as createController } from './controller';
import type { MenuHost, MenuView } from './types';
import { updateGlassBoards } from '../ui/menuGlass';

export function createMenu(host: MenuHost) {
  const menu = createController(host);
  const update = menu.update.bind(menu);
  let view: MenuView | null = null;
  let age = 0;
  menu.update = (time, dt) => {
    const before = menu.view;
    if (view !== before) age = 0;
    else age += Math.max(0, dt);
    view = before;
    updateGlassBoards(menu.root, time, age);
    update(time, dt);
    if (menu.view !== view) {
      view = menu.view;
      age = 0;
    }
    updateGlassBoards(menu.root, time, age);
  };
  return menu;
}
export { defaultSettings } from './settings';
export type {
  MenuController, MenuEvents, MenuHand, MenuHost, MenuInput, MenuSettings, MenuView, PunchTarget, Selection, SongEntry,
} from './types';
export type { Difficulty, MenuChart } from '../records';
