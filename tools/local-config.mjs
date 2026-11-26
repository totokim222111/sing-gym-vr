import { readFileSync } from 'node:fs';

export function localConfig() {
  try {
    return JSON.parse(readFileSync(new URL('../.local/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}
