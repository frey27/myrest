// `npm test` no corre bien un `posttest` de limpieza cuando el paso previo
// falla (depende de la versión de npm) — este wrapper corre Playwright y
// SIEMPRE llama a la limpieza después, conservando el código de salida
// real de Playwright (no el de la limpieza).
import { spawnSync } from 'node:child_process';

const resultado = spawnSync('npx', ['playwright', 'test'], { stdio: 'inherit', shell: true });

spawnSync('node', ['teardown-db.mjs'], { stdio: 'inherit', shell: true });

process.exit(resultado.status ?? 1);
