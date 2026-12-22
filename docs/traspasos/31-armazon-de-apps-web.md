# Traspaso — Ticket 31: Armazón de apps/web

## Qué se construyó
Proyecto Next.js 16 (App Router) en `apps/web`: tema oscuro aprobado (`#0c0c0d`/`#facc15`, Bebas Neue + Inter vía Google Fonts, logo real como ícono), manifest PWA instalable y service worker mínimo. Sin pantallas de negocio — una sola página (`/`) que solo confirma que el tema está bien montado.

- `public/manifest.json`: `name`, `start_url: "/"`, `display: "standalone"`, íconos 192×192 y 512×512 generados desde el logo real (`prompts/frontend/assets/logo-las-nieves.png`) sobre fondo oscuro, en `public/icons/`.
- `public/sw.js`: service worker mínimo (`install`/`activate`), sin caché de negocio todavía — eso lo deciden las pantallas reales (21/29) según qué de verdad necesiten seguir funcionando con poca conexión.
- `src/app/layout.tsx` + `globals.css`: fuentes y colores del tema, enlaza el manifest, registra el service worker (`registrar-service-worker.tsx`, componente cliente).
- `src/app/page.tsx`: placeholder (logo + "MyRest"), reemplazado por tickets 21/29.

## Decisión técnica: Next.js queda fuera de `tsc -b`
Next.js usa su propio compilador (Turbopack) y su propio `tsconfig` (`jsx: react-jsx`, `moduleResolution: bundler`, sin `composite`) — no encaja en el grafo de referencias compuestas de TypeScript que usa el resto del monorepo. Se sacó `apps/web` de las `references` de `tsconfig.json` raíz; el `build` raíz ahora es `tsc -b && npm run build --workspace=@myrest/web`, así que `next build` (que ya hace su propio chequeo de tipos) sigue corriendo como parte de "build" igual que todos los demás paquetes, solo que con su propia herramienta.

`npm run lint` (raíz) necesitó excluir `.next/**` además de `dist/**`/`node_modules/**` — sin eso, ESLint entraba a los artefactos generados por Next (minificados, con su propio estilo) y los reportaba como si fueran código del proyecto.

## Bug real encontrado y corregido antes de poder auditar en verde
Fijar `next@^15.1.6` (versión estable conocida al momento de escribir) traía una vulnerabilidad `high` real en `postcss` (XSS y lectura arbitraria de archivos vía `sourceMappingURL`, transitiva de esa versión de Next). `npm audit --audit-level=high` —que corre en cada CI— habría fallado. Corregido usando `next@^16.5.3` en su lugar, que ya trae una versión de `postcss` sin esas vulnerabilidades. `npm audit --audit-level=high` quedó en 0 vulnerabilidades.

## Decisiones de alcance, no inventado
- Sin `eslint-config-next` (reglas específicas de Next como `no-img-element`) — el proyecto no lo tenía y agregarlo es una decisión aparte; se usa un `<img>` simple en el placeholder, sin inventar una regla de lint para una sola página que de todos modos se va a reemplazar.
- `next-env.d.ts` se commitea (convención estándar de Next: es solo una referencia de tipos, no build output); `.next/` sí se ignora (agregado a `.gitignore`).

## Pendiente
- Siguiente paso sugerido: tickets 21 (pantalla de administración de la carta) y 29 (pantalla de toma de pedidos), ahora que `apps/api` (ticket 30) y `apps/web` (este ticket) ya existen.
