import { createMenu as createController } from './controller';
import type { MenuHost } from './types';
import { updateGlassBoards } from '../ui/menuGlass';

export function createMenu(host: MenuHost) {
  const menu = createController(host);
  const update = menu.update.bind(menu);
  menu.update = (time, dt) => {
    updateGlassBoards(menu.root, time);
    update(time, dt);
  };
  return menu;
}
export { defaultSettings } from './settings';
export type {
  MenuController, MenuEvents, MenuHand, MenuHost, MenuInput, MenuSettings, MenuView, PunchTarget, Selection, SongEntry,
} from './types';
export type { Difficulty, MenuChart } from '../records';
