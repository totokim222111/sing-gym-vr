import {beadStyles,shellStyles,type BeadStyle,type ShellStyle} from '../swordArt/types';

// Sword target styles: ids, Korean labels, menu choices and the profile readers, all exported from here.
// The id lists live with the art (their order is the shader index); this module re-exports them.
export {beadStyles,shellStyles};
export type {BeadStyle,ShellStyle};

/** Cone (원뿔) row: a fixed finish, or a per-song random pick that skips the previous song's finish. */
export const shellChoices = ['random',...shellStyles] as const;
export type ShellChoice = typeof shellChoices[number];
export const shellLabels = {random:'무작위',steel:'강철',rune:'룬석',lacquer:'나전 칠기',bamboo:'죽순'} as const satisfies Record<ShellChoice,string>;
export const DEFAULT_SHELL:ShellStyle = 'steel';
/** A stored 'stone' (the retired 현무암) loads as its successor 'rune'; anything unknown as the default. */
export const readShellStyle = (value:unknown):ShellStyle =>
  value==='stone'?'rune':(shellStyles as readonly unknown[]).includes(value)?value as ShellStyle:DEFAULT_SHELL;
export const readShellChoice = (value:unknown):ShellChoice => value==='random'?value:readShellStyle(value);

/** Bead (구슬) row: one of the three finishes. */
export const beadChoices = beadStyles;
export type BeadChoice = BeadStyle;
export const beadLabels = {gel:'젤리',plasma:'플라스마',crystal:'크리스털'} as const satisfies Record<BeadStyle,string>;
export const DEFAULT_BEAD:BeadStyle = 'gel';
export const isBeadStyle = (value:unknown):value is BeadStyle => (beadStyles as readonly unknown[]).includes(value);
export const readBeadStyle = (value:unknown):BeadStyle => isBeadStyle(value)?value:DEFAULT_BEAD;

/**
 * The player's saved bead and cone from the game profile, for previews outside the game (the studio).
 * A random cone shows the default finish there.
 */
export function savedSwordStyles(storage?:Pick<Storage,'getItem'>){
  let saved:{swordBead?:unknown;swordShell?:unknown}={};
  try{saved=JSON.parse((storage??globalThis.localStorage)?.getItem('vrgym.profile')||'{}')??{};}catch{/* no or unreadable profile */}
  return {bead:readBeadStyle(saved.swordBead),shell:readShellStyle(saved.swordShell)};
}
