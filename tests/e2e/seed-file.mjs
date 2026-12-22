import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ARCHIVO_SEMILLA = path.join(here, '.seed.json');
