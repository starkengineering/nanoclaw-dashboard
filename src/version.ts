/**
 * This package's version, read from its package.json (dist/version.js and
 * src/version.ts both sit one level below the package root).
 */
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export const DASHBOARD_VERSION: string = (require('../package.json') as { version: string }).version;
