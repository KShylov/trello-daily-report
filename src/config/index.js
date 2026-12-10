import { loadEnvironment } from './env.js';
import { validateConfig } from './validate.js';

loadEnvironment();

export const config = validateConfig();
