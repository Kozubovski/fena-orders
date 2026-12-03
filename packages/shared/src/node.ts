import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT_ENV_PATH = resolve(import.meta.dirname, '../../../.env');

export function loadRootEnv(): void {
  if (existsSync(ROOT_ENV_PATH)) {
    process.loadEnvFile(ROOT_ENV_PATH);
  }
}
