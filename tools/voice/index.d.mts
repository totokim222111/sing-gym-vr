export function isRecording(name: string): boolean;
export type Script = {lines: {id: string; ko: string; en: string}[]};
export function readScripts(root: string): Script[];
export function writeVoiceIndex(dir: string, scripts: Script[]): void;

