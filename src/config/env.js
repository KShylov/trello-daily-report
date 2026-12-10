import { existsSync } from 'node:fs';

export function loadEnvironment(envPath = '.env') {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}
