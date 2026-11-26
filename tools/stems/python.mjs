import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function stemsPython() {
  const executable = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
  const path = fileURLToPath(new URL('../../.local/stems-venv/' + executable, import.meta.url));
  return existsSync(path) ? path : undefined;
}
