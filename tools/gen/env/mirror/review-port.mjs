import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Use the shared reviewer with ENV-NEW-1b's assigned port.
const review = new URL('../../../env-review-sheets.mjs', import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url !== review) return nextLoad(url, context);
    const source = readFileSync(new URL(url), 'utf8');
    if (!source.includes('const port = 5321;')) throw Error('Review tool port declaration changed');
    return { format: 'module', shortCircuit: true, source: source.replace('const port = 5321;', 'const port = 5351;') };
  },
});
