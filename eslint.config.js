import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';

// Todas las rutas se anclan a la ubicación de este archivo, no al cwd del
// proceso que invoca a ESLint (puede ser otro, p. ej. desde una prueba).
const here = path.dirname(fileURLToPath(import.meta.url));

function listPackageNames(base) {
  const abs = path.join(here, base);
  if (!fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${base}/${entry.name}`);
}

const packageDirs = [...listPackageNames('apps'), ...listPackageNames('modules')];

// Cada paquete solo puede importar su propio src; cruzar hacia el src de
// cualquier otro paquete rompe el build (regla 2 de docs/referencia/02-arquitectura.md).
const boundaryZones = packageDirs.map((dir) => ({
  target: `./${dir}/src`,
  from: packageDirs.filter((other) => other !== dir).map((other) => `./${other}/src`),
}));

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**'],
  },
  ...tseslint.configs.recommended,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.typescript,
  {
    // Nuestro código escribe imports con extensión .js que apuntan a
    // archivos .ts (convención NodeNext); el resolver "node" plano no
    // hace ese mapeo, así que usamos el resolver consciente de TypeScript.
    settings: {
      'import/resolver': {
        typescript: true,
      },
    },
    rules: {
      // import/no-cycle queda fuera: con nuestra convención de imports
      // (.js en el specifier apuntando a un archivo .ts, estilo NodeNext),
      // su resolución interna falla en silencio y nunca reporta nada. La
      // dependencia circular se detecta en tests/architecture en su lugar.
      'import/no-restricted-paths': ['error', { basePath: here, zones: boundaryZones }],
      // Falso positivo contra el propio patrón recomendado por typescript-eslint
      // (import tseslint from 'typescript-eslint'; tseslint.configs.recommended).
      'import/no-named-as-default-member': 'off',
    },
  },
);
