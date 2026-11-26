import type { Script } from './index.mjs';
export function buildVoice(dir: string, scripts: Script[], output: string, cache: string, warn: (message: string) => void): Promise<void>;
